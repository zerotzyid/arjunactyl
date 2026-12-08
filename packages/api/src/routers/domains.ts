import { randomUUID } from "crypto";
import { isIP } from "net";
import { and, count, desc, eq, sql } from "drizzle-orm";
import { ORPCError } from "@orpc/server";
import { z } from "zod";
import {
  billingPaymentGateways,
  billingTransactions,
  billingWallet,
  billingWalletTransactions,
  db,
  domainRecords,
  servers,
  settings,
  userDomains,
} from "@struxa/db";
import { getPaymentPlugin } from "@struxa/payments";
import { adminProcedure, protectedProcedure } from "../index";
import { getCloudflareConfig, validateSubdomainName } from "./cloudflare";
import { encrypt, safeDecrypt } from "../lib/crypto";
import { decryptGatewayConfig, type RawGatewayConfig } from "../services/billing-reconcile";
import { recordActivity } from "../services/activity";

const ALL_RECORD_TYPES = ["A", "AAAA", "CNAME", "TXT", "SRV"] as const;
export type AllowedRecordType = (typeof ALL_RECORD_TYPES)[number];

export interface CfZoneConfig {
  id: string;
  baseDomain: string;
  zoneId: string;
  encryptedApiToken: string;
  enabled: boolean;
}

async function getCfZones(): Promise<CfZoneConfig[]> {
  const rows = await db.select().from(settings);
  const s = Object.fromEntries(rows.map((r) => [r.key, r.value ?? ""]));
  let zones: CfZoneConfig[] = [];
  if (s.domains_cf_zones) {
    try {
      const parsed = JSON.parse(s.domains_cf_zones) as CfZoneConfig[];
      if (Array.isArray(parsed)) zones = parsed;
    } catch {
      zones = [];
    }
  }
  if (zones.length === 0 && s.cloudflare_zone_id && s.cloudflare_base_domain && s.cloudflare_api_token) {
    zones = [
      {
        id: "default",
        baseDomain: s.cloudflare_base_domain.trim().toLowerCase(),
        zoneId: s.cloudflare_zone_id.trim(),
        encryptedApiToken: s.cloudflare_api_token,
        enabled: s.cloudflare_enabled === "true",
      },
    ];
  }
  return zones;
}

const HOSTNAME_RE =
  /^(?=.{1,253}$)(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/i;

async function getDomainSettings() {
  const rows = await db.select().from(settings);
  const s = Object.fromEntries(rows.map((r) => [r.key, r.value ?? ""]));
  const max = Number.parseInt(s.domains_max_per_user ?? "", 10);
  const free = Number.parseInt(s.domains_free_quota ?? "", 10);
  const price = Number.parseInt(s.domains_price_cents ?? "", 10);

  let allowedRecordTypes: AllowedRecordType[] = ["A", "AAAA", "CNAME", "TXT", "SRV"];
  if (s.domains_allowed_types) {
    try {
      const parsed = JSON.parse(s.domains_allowed_types) as string[];
      const valid = parsed.filter((t): t is AllowedRecordType =>
        (ALL_RECORD_TYPES as readonly string[]).includes(t),
      );
      if (valid.length > 0) allowedRecordTypes = valid;
    } catch {
      // keep default
    }
  }

  return {
    maxPerUser: Number.isFinite(max) && max > 0 ? max : 5,
    freeQuota: Number.isFinite(free) && free >= 0 ? free : 1,
    paidEnabled: s.domains_paid_enabled === "true",
    pricePerSubdomainCents: Number.isFinite(price) && price >= 0 ? price : 500_000,
    allowCustomTarget: s.domains_allow_custom_target !== "false",
    allowedRecordTypes,
  };
}

async function upsertSetting(key: string, value: string) {
  await db
    .insert(settings)
    .values({ key, value, updatedAt: new Date() })
    .onDuplicateKeyUpdate({ set: { value, updatedAt: new Date() } });
}

function isPrivateIp(ip: string): boolean {
  return (
    /^(10\.|127\.|0\.|169\.254\.|192\.168\.)/.test(ip) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ||
    ip === "::1" ||
    ip.toLowerCase().startsWith("fc") ||
    ip.toLowerCase().startsWith("fd")
  );
}

const claimItemSchema = z.object({
  subdomain: z.string().min(3).max(32),
  domainZoneId: z.string().optional(),
  recordType: z.enum(ALL_RECORD_TYPES).default("A"),
  serverId: z.string().uuid().optional(),
  target: z.string().max(255).optional(),
  port: z.number().int().min(1).max(65535).optional(),
  srvService: z.string().regex(/^_[a-z0-9-]{1,30}\._(tcp|udp)$/i).optional(),
  proxied: z.boolean().default(false),
});

type ClaimItemInput = z.infer<typeof claimItemSchema>;

async function cfRequest(
  cfg: { zoneId: string; token: string },
  path: string,
  init: RequestInit,
) {
  const res = await fetch(
    `https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(cfg.zoneId)}${path}`,
    {
      ...init,
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        "Content-Type": "application/json",
        ...(init.headers ?? {}),
      },
      signal: AbortSignal.timeout(10_000),
    },
  );
  const data = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    result?: { id?: string } | Array<{ id?: string; name?: string }>;
    errors?: Array<{ message?: string }>;
  };
  return { ok: res.ok && Boolean(data.success), data };
}

async function validateAndProvisionItems(params: {
  items: ClaimItemInput[];
  userId: string;
  isAdmin: boolean;
  ip?: string | null;
}) {
  const allZones = await getCfZones();
  const activeZones = allZones.filter((z) => z.enabled && z.zoneId && z.baseDomain && z.encryptedApiToken);
  if (activeZones.length === 0) {
    throw new ORPCError("BAD_REQUEST", {
      message: "Belum ada API Domain Cloudflare yang aktif.",
    });
  }
  const ds = await getDomainSettings();

  const results: Array<{
    subdomain: string;
    ok: boolean;
    fullDomain?: string;
    error?: string;
  }> = [];
  const seen = new Set<string>();

  for (const item of params.items) {
    try {
      const zoneEntry =
        (item.domainZoneId ? activeZones.find((z) => z.id === item.domainZoneId) : activeZones[0]) ??
        activeZones[0]!;
      const cfg = {
        zoneId: zoneEntry.zoneId,
        baseDomain: zoneEntry.baseDomain,
        token: safeDecrypt(zoneEntry.encryptedApiToken),
      };
      if (!cfg.token) throw new Error(`Token Cloudflare untuk ${cfg.baseDomain} tidak valid.`);

      if (!ds.allowedRecordTypes.includes(item.recordType) && !params.isAdmin) {
        throw new Error(`Tipe record ${item.recordType} tidak diizinkan oleh admin.`);
      }

      const check = validateSubdomainName(item.subdomain);
      if (!check.valid) throw new Error(check.reason);
      const fullDomain = `${check.normalized}.${cfg.baseDomain}`;
      const dedupeKey = `${item.recordType}:${fullDomain}`;
      if (seen.has(dedupeKey)) throw new Error("Duplikat dalam permintaan.");
      seen.add(dedupeKey);

      const [dupA, dupB] = await Promise.all([
        db.query.userDomains.findFirst({ where: eq(userDomains.fullDomain, fullDomain) }),
        db.query.domainRecords.findFirst({ where: eq(domainRecords.fullDomain, fullDomain) }),
      ]);
      if (dupA || dupB) throw new Error("Subdomain sudah digunakan.");

      let target = item.target?.trim() ?? "";
      let port = item.port ?? null;
      let serverDbId: string | null = null;

      if (item.serverId) {
        const srv = await db.query.servers.findFirst({
          where: eq(servers.uuid, item.serverId),
          with: { allocation: true },
        });
        if (!srv) throw new Error("Server tidak ditemukan.");
        if (srv.userId !== params.userId && !params.isAdmin) {
          throw new Error("Server bukan milik kamu.");
        }
        if (!srv.allocation?.ip) throw new Error("Server belum memiliki alokasi IP.");
        serverDbId = srv.id;
        if (item.recordType === "A" || item.recordType === "SRV") {
          target = srv.allocation.ipAlias ?? srv.allocation.ip;
        }
        port = port ?? srv.allocation.port;
      } else if (!ds.allowCustomTarget && !params.isAdmin) {
        throw new Error("Admin hanya mengizinkan subdomain yang diarahkan ke server kamu.");
      }

      if (!target) throw new Error("Target wajib diisi.");

      let body: Record<string, unknown>;
      if (item.recordType === "A") {
        if (isIP(target) !== 4) throw new Error("Target A record harus alamat IPv4.");
        if (isPrivateIp(target)) throw new Error("IP privat/lokal tidak diizinkan.");
        body = { type: "A", name: fullDomain, content: target, ttl: 120, proxied: item.proxied };
      } else if (item.recordType === "AAAA") {
        if (isIP(target) !== 6) throw new Error("Target AAAA record harus alamat IPv6 valid.");
        if (isPrivateIp(target)) throw new Error("IPv6 lokal tidak diizinkan.");
        body = { type: "AAAA", name: fullDomain, content: target, ttl: 120, proxied: item.proxied };
      } else if (item.recordType === "CNAME") {
        const host = target.toLowerCase();
        if (!HOSTNAME_RE.test(host)) throw new Error("Target CNAME harus hostname valid.");
        body = { type: "CNAME", name: fullDomain, content: host, ttl: 120, proxied: item.proxied };
      } else if (item.recordType === "TXT") {
        if (target.length < 1 || target.length > 255) {
          throw new Error("Nilai TXT harus 1–255 karakter.");
        }
        body = { type: "TXT", name: fullDomain, content: target, ttl: 120 };
      } else {
        if (!port) throw new Error("Port wajib untuk SRV record.");
        const service = (item.srvService ?? "_minecraft._tcp").toLowerCase();
        let srvTarget = target.toLowerCase();
        if (isIP(target)) {
          if (isPrivateIp(target)) throw new Error("IP privat/lokal tidak diizinkan.");
          const helper = await cfRequest(cfg, "/dns_records", {
            method: "POST",
            body: JSON.stringify({
              type: isIP(target) === 6 ? "AAAA" : "A",
              name: fullDomain,
              content: target,
              ttl: 120,
              proxied: false,
            }),
          });
          if (!helper.ok) {
            throw new Error(
              helper.data.errors?.[0]?.message ?? "Gagal membuat A/AAAA record pendamping.",
            );
          }
          srvTarget = fullDomain;
        }
        body = {
          type: "SRV",
          name: `${service}.${fullDomain}`,
          ttl: 120,
          data: { priority: 0, weight: 5, port, target: srvTarget },
        };
      }

      const cf = await cfRequest(cfg, "/dns_records", {
        method: "POST",
        body: JSON.stringify(body),
      });
      const createdId =
        !Array.isArray(cf.data.result) ? cf.data.result?.id : undefined;
      if (!cf.ok || !createdId) {
        throw new Error(
          cf.data.errors?.[0]?.message ?? "Gagal membuat record DNS di Cloudflare.",
        );
      }

      await db.insert(userDomains).values({
        id: randomUUID(),
        userId: params.userId,
        serverId: serverDbId,
        subdomain: check.normalized,
        fullDomain,
        recordType: item.recordType,
        target,
        port,
        srvService:
          item.recordType === "SRV" ? (item.srvService ?? "_minecraft._tcp") : null,
        proxied: item.recordType === "SRV" || item.recordType === "TXT" ? false : item.proxied,
        cloudflareRecordId: createdId,
      });

      recordActivity({
        eventType: "user:subdomain.claim",
        userId: params.userId,
        ip: params.ip ?? undefined,
        properties: { fullDomain, recordType: item.recordType },
      });

      results.push({ subdomain: item.subdomain, ok: true, fullDomain });
    } catch (err) {
      results.push({
        subdomain: item.subdomain,
        ok: false,
        error: err instanceof Error ? err.message : "Gagal",
      });
    }
  }

  return results;
}

async function chargeUserWallet(userId: string, amountCents: number, description: string) {
  return db.transaction(async (tx) => {
    const wallet = await tx.query.billingWallet.findFirst({
      where: eq(billingWallet.userId, userId),
    });
    if (!wallet || wallet.balanceCents < amountCents) {
      return { ok: false as const, balanceCents: wallet?.balanceCents ?? 0 };
    }
    await tx
      .update(billingWallet)
      .set({ balanceCents: sql`${billingWallet.balanceCents} - ${amountCents}` })
      .where(eq(billingWallet.id, wallet.id));
    await tx.insert(billingWalletTransactions).values({
      id: randomUUID(),
      userId,
      currency: wallet.currency,
      type: "charge",
      amountCents: -amountCents,
      balanceAfterCents: wallet.balanceCents - amountCents,
      description,
    });
    return { ok: true as const, balanceAfterCents: wallet.balanceCents - amountCents };
  });
}

export const domainsRouter = {
  getConfig: protectedProcedure.handler(async ({ context }) => {
    const allZones = await getCfZones();
    const activeZones = allZones.filter((z) => z.enabled && z.zoneId && z.baseDomain && z.encryptedApiToken);
    const ds = await getDomainSettings();
    const [usedRows, wallet, gateways] = await Promise.all([
      db
        .select({ total: count() })
        .from(userDomains)
        .where(eq(userDomains.userId, context.session.user.id)),
      db.query.billingWallet.findFirst({
        where: eq(billingWallet.userId, context.session.user.id),
      }),
      db.query.billingPaymentGateways.findMany({
        where: eq(billingPaymentGateways.isActive, true),
        columns: { id: true, name: true, provider: true },
      }),
    ]);

    return {
      enabled: activeZones.length > 0,
      baseDomain: activeZones[0]?.baseDomain ?? "",
      availableDomains: activeZones.map((z) => ({ id: z.id, baseDomain: z.baseDomain })),
      maxPerUser: ds.maxPerUser,
      freeQuota: ds.freeQuota,
      paidEnabled: ds.paidEnabled,
      pricePerSubdomainCents: ds.pricePerSubdomainCents,
      allowCustomTarget: ds.allowCustomTarget,
      allowedRecordTypes: ds.allowedRecordTypes,
      used: usedRows[0]?.total ?? 0,
      walletBalanceCents: wallet?.balanceCents ?? 0,
      qrisGateways: gateways.filter((g) => Boolean(getPaymentPlugin(g.provider))),
    };
  }),

  listMine: protectedProcedure.handler(async ({ context }) => {
    return db
      .select({
        id: userDomains.id,
        serverId: userDomains.serverId,
        serverName: servers.name,
        subdomain: userDomains.subdomain,
        fullDomain: userDomains.fullDomain,
        recordType: userDomains.recordType,
        target: userDomains.target,
        port: userDomains.port,
        srvService: userDomains.srvService,
        proxied: userDomains.proxied,
        createdAt: userDomains.createdAt,
      })
      .from(userDomains)
      .leftJoin(servers, eq(userDomains.serverId, servers.id))
      .where(eq(userDomains.userId, context.session.user.id))
      .orderBy(desc(userDomains.createdAt));
  }),

  checkAvailability: protectedProcedure
    .input(z.object({ subdomain: z.string().max(64), domainZoneId: z.string().optional() }))
    .handler(async ({ input }) => {
      const check = validateSubdomainName(input.subdomain);
      if (!check.valid) return { available: false, reason: check.reason ?? "Tidak valid" };
      const allZones = await getCfZones();
      const activeZones = allZones.filter((z) => z.enabled && z.zoneId && z.baseDomain && z.encryptedApiToken);
      const zoneEntry =
        (input.domainZoneId ? activeZones.find((z) => z.id === input.domainZoneId) : activeZones[0]) ??
        activeZones[0];
      if (!zoneEntry) return { available: false, reason: "Belum ada domain aktif." };

      const fullDomain = `${check.normalized}.${zoneEntry.baseDomain}`;
      const [a, b] = await Promise.all([
        db.query.userDomains.findFirst({ where: eq(userDomains.fullDomain, fullDomain) }),
        db.query.domainRecords.findFirst({ where: eq(domainRecords.fullDomain, fullDomain) }),
      ]);
      if (a || b) {
        return { available: false, reason: "Subdomain sudah digunakan." };
      }

      const token = safeDecrypt(zoneEntry.encryptedApiToken);
      if (token) {
        try {
          const cf = await cfRequest(
            { zoneId: zoneEntry.zoneId, token },
            `/dns_records?name=${encodeURIComponent(fullDomain)}`,
            { method: "GET" },
          );
          if (cf.ok && Array.isArray(cf.data.result) && cf.data.result.length > 0) {
            return { available: false, reason: "Sudah terdaftar di Cloudflare DNS." };
          }
        } catch {
          // ignore transient CF check failure
        }
      }

      return { available: true, fullDomain };
    }),

  claim: protectedProcedure
    .input(
      z.object({
        items: z.array(claimItemSchema).min(1).max(10),
        paymentMethod: z.enum(["wallet", "qris"]).default("wallet"),
        gatewayId: z.string().optional(),
      }),
    )
    .handler(async ({ context, input }) => {
      const ds = await getDomainSettings();
      const userId = context.session.user.id;
      const isAdmin = context.session.user.role === "admin";

      const [usedRow] = await db
        .select({ total: count() })
        .from(userDomains)
        .where(eq(userDomains.userId, userId));
      const used = usedRow?.total ?? 0;
      const remaining = ds.maxPerUser - used;

      if (!isAdmin && input.items.length > remaining) {
        throw new ORPCError("BAD_REQUEST", {
          message: `Batas subdomain kamu tersisa ${Math.max(remaining, 0)} dari ${ds.maxPerUser}.`,
        });
      }

      const billableCount = ds.paidEnabled && !isAdmin
        ? Math.max(0, used + input.items.length - Math.max(used, ds.freeQuota))
        : 0;
      const totalCostCents = billableCount * ds.pricePerSubdomainCents;

      if (totalCostCents === 0) {
        const results = await validateAndProvisionItems({
          items: input.items,
          userId,
          isAdmin,
          ip: context.ip,
        });
        return { mode: "free" as const, totalCostCents: 0, results };
      }

      if (input.paymentMethod === "wallet") {
        const debit = await chargeUserWallet(
          userId,
          totalCostCents,
          `Klaim ${billableCount} subdomain berbayar`,
        );
        if (!debit.ok) {
          throw new ORPCError("BAD_REQUEST", {
            message: `Saldo wallet tidak cukup. Dibutuhkan Rp${Math.round(totalCostCents / 100).toLocaleString("id-ID")}.`,
          });
        }
        const results = await validateAndProvisionItems({
          items: input.items,
          userId,
          isAdmin,
          ip: context.ip,
        });
        return {
          mode: "wallet" as const,
          totalCostCents,
          results,
        };
      }

      // Payment method QRIS — dengan fallback otomatis ke Saldo Wallet bila QRIS error!
      let qrisErrorReason = "";
      try {
        const gateway = input.gatewayId
          ? await db.query.billingPaymentGateways.findFirst({
              where: and(
                eq(billingPaymentGateways.id, input.gatewayId),
                eq(billingPaymentGateways.isActive, true),
              ),
            })
          : await db.query.billingPaymentGateways.findFirst({
              where: eq(billingPaymentGateways.isActive, true),
            });

        const plugin = gateway ? getPaymentPlugin(gateway.provider) : undefined;
        if (!gateway || !plugin) {
          throw new Error("Gateway QRIS belum aktif atau tidak ditemukan.");
        }

        const pluginConfig = decryptGatewayConfig(gateway.config as RawGatewayConfig);
        const orderId = `DOM-${randomUUID().slice(0, 8).toUpperCase()}-${Date.now().toString(36).toUpperCase()}`;
        const baseUrl = (process.env.APP_URL || "http://127.0.0.1:3001").replace(/\/+$/, "");
        const charge = await plugin.createCharge(pluginConfig, {
          orderId,
          userId,
          amountCents: totalCostCents,
          currency: "IDR",
          gatewayId: gateway.id,
          successUrl: `${baseUrl}/domains`,
          cancelUrl: `${baseUrl}/domains`,
          customerEmail: context.session.user.email,
          customerName: context.session.user.name ?? undefined,
          description: `Klaim ${billableCount} subdomain`,
        });

        const txId = randomUUID();
        await db.insert(billingTransactions).values({
          id: txId,
          userId,
          gatewayId: gateway.id,
          type: "payment",
          status: "pending",
          amountCents: totalCostCents,
          currency: "IDR",
          description: `Order Subdomain ${orderId}`,
          providerTransactionId: charge.providerTransactionId,
          providerChargeId: orderId,
        });

        await upsertSetting(
          `domain_order_${txId}`,
          JSON.stringify({ userId, items: input.items, isAdmin }),
        );

        return {
          mode: "qris" as const,
          transactionId: txId,
          orderId,
          totalCostCents,
          qrisString: charge.qrisString,
          qrisImageUrl: charge.qrisImageUrl,
          paymentUrl: charge.paymentUrl,
          expiresAt: charge.expiresAt,
        };
      } catch (err) {
        qrisErrorReason = err instanceof Error ? err.message : "Gateway QRIS gagal dihubungi";
      }

      // Fallback otomatis ke Saldo Wallet ketika QRIS error!
      const fallbackDebit = await chargeUserWallet(
        userId,
        totalCostCents,
        `Klaim ${billableCount} subdomain (fallback dari QRIS)`,
      );
      if (fallbackDebit.ok) {
        const results = await validateAndProvisionItems({
          items: input.items,
          userId,
          isAdmin,
          ip: context.ip,
        });
        return {
          mode: "fallback_wallet_paid" as const,
          qrisErrorReason,
          totalCostCents,
          results,
        };
      }

      return {
        mode: "fallback_wallet_needed" as const,
        qrisErrorReason,
        totalCostCents,
        walletBalanceCents: fallbackDebit.balanceCents,
      };
    }),

  checkQrisOrder: protectedProcedure
    .input(z.object({ transactionId: z.string() }))
    .handler(async ({ context, input }) => {
      const txRow = await db.query.billingTransactions.findFirst({
        where: and(
          eq(billingTransactions.id, input.transactionId),
          eq(billingTransactions.userId, context.session.user.id),
        ),
      });
      if (!txRow) throw new ORPCError("NOT_FOUND");
      if (txRow.status === "succeeded") {
        return { status: "succeeded" as const, results: [] };
      }

      const gateway = txRow.gatewayId
        ? await db.query.billingPaymentGateways.findFirst({
            where: eq(billingPaymentGateways.id, txRow.gatewayId),
          })
        : null;
      const plugin = gateway ? getPaymentPlugin(gateway.provider) : undefined;
      if (!gateway || !plugin || !txRow.providerTransactionId) {
        return { status: "pending" as const };
      }

      const st = await plugin.getStatus(
        decryptGatewayConfig(gateway.config as RawGatewayConfig),
        txRow.providerTransactionId,
      );

      if (st.status !== "paid") {
        return { status: st.status };
      }

      await db
        .update(billingTransactions)
        .set({ status: "succeeded" })
        .where(eq(billingTransactions.id, txRow.id));

      const orderSetting = await db.query.settings.findFirst({
        where: eq(settings.key, `domain_order_${txRow.id}`),
      });
      let results: Array<{ subdomain: string; ok: boolean; fullDomain?: string; error?: string }> =
        [];
      if (orderSetting?.value) {
        const parsed = JSON.parse(orderSetting.value) as {
          userId: string;
          items: ClaimItemInput[];
          isAdmin: boolean;
        };
        results = await validateAndProvisionItems({
          items: parsed.items,
          userId: parsed.userId,
          isAdmin: parsed.isAdmin,
          ip: context.ip,
        });
        await db.delete(settings).where(eq(settings.key, `domain_order_${txRow.id}`));
      }

      return { status: "succeeded" as const, results };
    }),

  remove: protectedProcedure
    .input(z.object({ id: z.string() }))
    .handler(async ({ context, input }) => {
      const rec = await db.query.userDomains.findFirst({ where: eq(userDomains.id, input.id) });
      if (!rec) throw new ORPCError("NOT_FOUND");
      if (rec.userId !== context.session.user.id && context.session.user.role !== "admin") {
        throw new ORPCError("FORBIDDEN");
      }
      const allZones = await getCfZones();
      const matchedZone = allZones.find((z) => rec.fullDomain.endsWith(`.${z.baseDomain}`));
      const legacyCfg = await getCloudflareConfig();
      const zoneId = matchedZone?.zoneId ?? legacyCfg.zoneId;
      const token = matchedZone?.encryptedApiToken
        ? safeDecrypt(matchedZone.encryptedApiToken)
        : legacyCfg.token;

      if (token && zoneId) {
        const ids = new Set<string>();
        if (rec.cloudflareRecordId) ids.add(rec.cloudflareRecordId);
        if (rec.recordType === "SRV") {
          const look = await cfRequest(
            { zoneId, token },
            `/dns_records?name=${encodeURIComponent(rec.fullDomain)}`,
            { method: "GET" },
          ).catch(() => ({ ok: false, data: { result: [] } }));
          if (Array.isArray(look.data.result)) {
            for (const r of look.data.result) if (r.id) ids.add(r.id);
          }
        }
        await Promise.allSettled(
          [...ids].map((rid) =>
            cfRequest({ zoneId, token }, `/dns_records/${encodeURIComponent(rid)}`, {
              method: "DELETE",
            }),
          ),
        );
      }
      await db.delete(userDomains).where(eq(userDomains.id, rec.id));
      return { ok: true };
    }),

  adminListZones: adminProcedure.handler(async () => {
    const zones = await getCfZones();
    return zones.map((z) => ({
      id: z.id,
      baseDomain: z.baseDomain,
      zoneId: z.zoneId,
      tokenSet: Boolean(z.encryptedApiToken),
      enabled: z.enabled,
    }));
  }),

  adminSaveZone: adminProcedure
    .input(
      z.object({
        id: z.string().optional(),
        baseDomain: z.string().min(3).max(128),
        zoneId: z.string().min(4).max(64),
        apiToken: z.string().max(255).optional(),
        enabled: z.boolean().default(true),
      }),
    )
    .handler(async ({ input }) => {
      const zones = await getCfZones();
      const normDomain = input.baseDomain.trim().toLowerCase();
      const targetId = input.id || randomUUID();
      const existing = zones.find((z) => z.id === targetId);
      const encryptedApiToken = input.apiToken?.trim()
        ? encrypt(input.apiToken.trim())
        : existing?.encryptedApiToken ?? "";
      if (!encryptedApiToken) {
        throw new ORPCError("BAD_REQUEST", { message: "API Token Cloudflare wajib diisi." });
      }

      const nextZones = existing
        ? zones.map((z) =>
            z.id === targetId
              ? {
                  ...z,
                  baseDomain: normDomain,
                  zoneId: input.zoneId.trim(),
                  encryptedApiToken,
                  enabled: input.enabled,
                }
              : z,
          )
        : [
            ...zones,
            {
              id: targetId,
              baseDomain: normDomain,
              zoneId: input.zoneId.trim(),
              encryptedApiToken,
              enabled: input.enabled,
            },
          ];

      await upsertSetting("domains_cf_zones", JSON.stringify(nextZones));
      // Sinkronkan zone pertama ke kunci legacy agar tab Network server tetap bekerja
      const first = nextZones.find((z) => z.enabled) ?? nextZones[0];
      if (first) {
        await Promise.all([
          upsertSetting("cloudflare_enabled", String(first.enabled)),
          upsertSetting("cloudflare_zone_id", first.zoneId),
          upsertSetting("cloudflare_base_domain", first.baseDomain),
          upsertSetting("cloudflare_api_token", first.encryptedApiToken),
        ]);
      }
      return { ok: true, id: targetId };
    }),

  adminDeleteZone: adminProcedure
    .input(z.object({ id: z.string() }))
    .handler(async ({ input }) => {
      const zones = await getCfZones();
      const nextZones = zones.filter((z) => z.id !== input.id);
      await upsertSetting("domains_cf_zones", JSON.stringify(nextZones));
      return { ok: true };
    }),

  adminList: adminProcedure.handler(async () => {
    return db.select().from(userDomains).orderBy(desc(userDomains.createdAt));
  }),

  adminGetSettings: adminProcedure.handler(async () => getDomainSettings()),

  adminSaveSettings: adminProcedure
    .input(
      z.object({
        maxPerUser: z.number().int().min(1).max(100),
        freeQuota: z.number().int().min(0).max(100),
        paidEnabled: z.boolean(),
        pricePerSubdomainCents: z.number().int().min(0).max(100_000_000),
        allowCustomTarget: z.boolean(),
        allowedRecordTypes: z.array(z.enum(ALL_RECORD_TYPES)).min(1),
      }),
    )
    .handler(async ({ input }) => {
      await Promise.all([
        upsertSetting("domains_max_per_user", String(input.maxPerUser)),
        upsertSetting("domains_free_quota", String(input.freeQuota)),
        upsertSetting("domains_paid_enabled", String(input.paidEnabled)),
        upsertSetting("domains_price_cents", String(input.pricePerSubdomainCents)),
        upsertSetting("domains_allow_custom_target", String(input.allowCustomTarget)),
        upsertSetting("domains_allowed_types", JSON.stringify(input.allowedRecordTypes)),
      ]);
      return { ok: true };
    }),
};
