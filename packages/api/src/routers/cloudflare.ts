import { createHash, randomUUID } from "crypto";
import { resolveTxt } from "dns/promises";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { ORPCError } from "@orpc/server";
import { db, domainRecords, servers, settings } from "@struxa/db";
import { decrypt, encrypt } from "../lib/crypto";
import { adminProcedure, protectedProcedure } from "../index";
import { recordActivity } from "../services/activity";

const RESERVED_SUBDOMAINS = new Set([
  "www",
  "api",
  "panel",
  "admin",
  "mail",
  "smtp",
  "imap",
  "pop",
  "status",
  "ns1",
  "ns2",
  "ftp",
  "ssh",
  "billing",
  "checkout",
  "support",
]);

export function validateSubdomainName(raw: string): { valid: boolean; normalized: string; reason?: string } {
  const normalized = raw.trim().toLowerCase();
  if (normalized.length < 3 || normalized.length > 32) {
    return { valid: false, normalized, reason: "Subdomain harus 3–32 karakter." };
  }
  if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(normalized)) {
    return { valid: false, normalized, reason: "Hanya huruf kecil, angka, dan tanda hubung (-)." };
  }
  if (RESERVED_SUBDOMAINS.has(normalized)) {
    return { valid: false, normalized, reason: "Nama subdomain ini dicadangkan oleh sistem." };
  }
  return { valid: true, normalized };
}

async function upsertSetting(key: string, value: string) {
  await db
    .insert(settings)
    .values({ key, value, updatedAt: new Date() })
    .onDuplicateKeyUpdate({ set: { value, updatedAt: new Date() } });
}

export async function getCloudflareConfig() {
  const rows = await db.select().from(settings);
  const s = Object.fromEntries(rows.map((r) => [r.key, r.value ?? ""]));
  return {
    enabled: s.cloudflare_enabled === "true",
    zoneId: s.cloudflare_zone_id ?? "",
    baseDomain: s.cloudflare_base_domain ?? "",
    token: s.cloudflare_api_token ? decrypt(s.cloudflare_api_token) : "",
    tokenSet: !!s.cloudflare_api_token,
  };
}

export const cloudflareRouter = {
  adminGetConfig: adminProcedure.handler(async () => {
    const cfg = await getCloudflareConfig();
    return {
      enabled: cfg.enabled,
      zoneId: cfg.zoneId,
      baseDomain: cfg.baseDomain,
      tokenSet: cfg.tokenSet,
    };
  }),

  adminSaveConfig: adminProcedure
    .input(
      z.object({
        enabled: z.boolean(),
        zoneId: z.string().max(64),
        baseDomain: z.string().max(128),
        apiToken: z.string().max(255).optional(),
      }),
    )
    .handler(async ({ context, input }) => {
      await upsertSetting("cloudflare_enabled", String(input.enabled));
      await upsertSetting("cloudflare_zone_id", input.zoneId.trim());
      await upsertSetting("cloudflare_base_domain", input.baseDomain.trim().toLowerCase());
      if (input.apiToken && input.apiToken.trim()) {
        await upsertSetting("cloudflare_api_token", encrypt(input.apiToken.trim()));
      }
      recordActivity({
        eventType: "admin:cloudflare.config",
        userId: context.session.user.id,
        ip: context.ip,
      });
    }),

  listServerDomains: protectedProcedure
    .input(z.object({ serverId: z.string().uuid() }))
    .handler(async ({ context, input }) => {
      const server = await db.query.servers.findFirst({
        where: eq(servers.uuid, input.serverId),
      });
      if (!server) throw new ORPCError("NOT_FOUND");
      if (server.userId !== context.session.user.id && context.session.user.role !== "admin") {
        throw new ORPCError("FORBIDDEN");
      }
      return db.query.domainRecords.findMany({
        where: eq(domainRecords.serverId, server.id),
      });
    }),

  createSubdomain: protectedProcedure
    .input(
      z.object({
        serverId: z.string().uuid(),
        subdomain: z.string().min(3).max(32),
        proxiedHttp: z.boolean().default(false),
      }),
    )
    .handler(async ({ context, input }) => {
      const check = validateSubdomainName(input.subdomain);
      if (!check.valid) {
        throw new ORPCError("BAD_REQUEST", { message: check.reason });
      }

      const server = await db.query.servers.findFirst({
        where: eq(servers.uuid, input.serverId),
        with: { allocation: true },
      });
      if (!server) throw new ORPCError("NOT_FOUND");
      if (server.userId !== context.session.user.id && context.session.user.role !== "admin") {
        throw new ORPCError("FORBIDDEN");
      }
      if (!server.allocation?.ip) {
        throw new ORPCError("BAD_REQUEST", { message: "Server belum memiliki alokasi IP." });
      }

      const cfg = await getCloudflareConfig();
      if (!cfg.enabled || !cfg.zoneId || !cfg.baseDomain || !cfg.token) {
        throw new ORPCError("BAD_REQUEST", { message: "Integrasi Cloudflare DNS belum dikonfigurasi operator." });
      }

      const fullDomain = `${check.normalized}.${cfg.baseDomain}`;
      const dup = await db.query.domainRecords.findFirst({
        where: eq(domainRecords.fullDomain, fullDomain),
      });
      if (dup) {
        throw new ORPCError("CONFLICT", { message: "Subdomain sudah digunakan." });
      }

      // Proxy Cloudflare hanya untuk trafik HTTP; port TCP/UDP game tanpa proxy (FR-N4)
      const proxied = Boolean(input.proxiedHttp);
      const cfRes = await fetch(
        `https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(cfg.zoneId)}/dns_records`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${cfg.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            type: "A",
            name: fullDomain,
            content: server.allocation.ipAlias ?? server.allocation.ip,
            ttl: 120,
            proxied,
          }),
          signal: AbortSignal.timeout(10_000),
        },
      );

      const cfData = (await cfRes.json().catch(() => ({}))) as {
        success?: boolean;
        result?: { id?: string };
        errors?: Array<{ message?: string }>;
      };

      if (!cfRes.ok || !cfData.success || !cfData.result?.id) {
        throw new ORPCError("BAD_GATEWAY", {
          message: cfData.errors?.[0]?.message ?? "Gagal membuat record DNS di Cloudflare.",
        });
      }

      const id = randomUUID();
      await db.insert(domainRecords).values({
        id,
        serverId: server.id,
        subdomain: check.normalized,
        fullDomain,
        recordType: "A",
        cloudflareRecordId: cfData.result.id,
        targetIp: server.allocation.ipAlias ?? server.allocation.ip,
        port: server.allocation.port,
        proxied,
      });

      recordActivity({
        eventType: "server:subdomain.create",
        userId: context.session.user.id,
        serverId: server.id,
        ip: context.ip,
        properties: { fullDomain },
      });

      return { id, fullDomain, proxied };
    }),

  deleteSubdomain: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .handler(async ({ context, input }) => {
      const rec = await db.query.domainRecords.findFirst({
        where: eq(domainRecords.id, input.id),
      });
      if (!rec) throw new ORPCError("NOT_FOUND");
      const server = await db.query.servers.findFirst({
        where: eq(servers.id, rec.serverId),
      });
      if (
        server &&
        server.userId !== context.session.user.id &&
        context.session.user.role !== "admin"
      ) {
        throw new ORPCError("FORBIDDEN");
      }

      const cfg = await getCloudflareConfig();
      if (cfg.token && cfg.zoneId && rec.cloudflareRecordId) {
        await fetch(
          `https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(cfg.zoneId)}/dns_records/${encodeURIComponent(rec.cloudflareRecordId)}`,
          {
            method: "DELETE",
            headers: { Authorization: `Bearer ${cfg.token}` },
            signal: AbortSignal.timeout(10_000),
          },
        ).catch(() => {});
      }

      await db.delete(domainRecords).where(eq(domainRecords.id, rec.id));
    }),

  requestCustomDomain: protectedProcedure
    .input(
      z.object({
        serverId: z.string().uuid(),
        domain: z.string().min(4).max(200),
      }),
    )
    .handler(async ({ context, input }) => {
      const domain = input.domain.trim().toLowerCase();
      if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) {
        throw new ORPCError("BAD_REQUEST", { message: "Format domain kustom tidak valid." });
      }
      const server = await db.query.servers.findFirst({
        where: eq(servers.uuid, input.serverId),
        with: { allocation: true },
      });
      if (!server) throw new ORPCError("NOT_FOUND");
      if (server.userId !== context.session.user.id && context.session.user.role !== "admin") {
        throw new ORPCError("FORBIDDEN");
      }

      const txtValue = `arjunactyl-verify=${createHash("sha256").update(`${server.uuid}:${domain}`).digest("hex").slice(0, 24)}`;
      return {
        domain,
        txtHost: `_arjunactyl-verify.${domain}`,
        txtValue,
        targetIp: server.allocation?.ipAlias ?? server.allocation?.ip ?? "",
        port: server.allocation?.port ?? null,
      };
    }),

  verifyCustomDomain: protectedProcedure
    .input(
      z.object({
        serverId: z.string().uuid(),
        domain: z.string().min(4).max(200),
      }),
    )
    .handler(async ({ context, input }) => {
      const domain = input.domain.trim().toLowerCase();
      const server = await db.query.servers.findFirst({
        where: eq(servers.uuid, input.serverId),
        with: { allocation: true },
      });
      if (!server) throw new ORPCError("NOT_FOUND");
      if (server.userId !== context.session.user.id && context.session.user.role !== "admin") {
        throw new ORPCError("FORBIDDEN");
      }

      const expected = `arjunactyl-verify=${createHash("sha256").update(`${server.uuid}:${domain}`).digest("hex").slice(0, 24)}`;
      let records: string[][] = [];
      try {
        records = await resolveTxt(`_arjunactyl-verify.${domain}`);
      } catch {
        throw new ORPCError("BAD_REQUEST", { message: `TXT record _arjunactyl-verify.${domain} belum ditemukan.` });
      }
      const flat = records.flat();
      if (!flat.includes(expected)) {
        throw new ORPCError("BAD_REQUEST", { message: "Nilai TXT record tidak cocok." });
      }

      const id = randomUUID();
      await db
        .insert(domainRecords)
        .values({
          id,
          serverId: server.id,
          subdomain: domain,
          fullDomain: domain,
          recordType: "CUSTOM",
          targetIp: server.allocation?.ipAlias ?? server.allocation?.ip ?? "0.0.0.0",
          port: server.allocation?.port ?? null,
          proxied: false,
        })
        .onDuplicateKeyUpdate({ set: { targetIp: server.allocation?.ipAlias ?? server.allocation?.ip ?? "0.0.0.0" } });

      return { verified: true, domain };
    }),
};
