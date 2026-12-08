import { createHmac } from "node:crypto";
import { eq, desc } from "drizzle-orm";
import { ORPCError } from "@orpc/server";
import { z } from "zod";
import {
  db,
  installedPlugins,
  type InstalledPluginFile,
  type PluginManifest,
} from "@struxa/db";
import { adminProcedure, protectedProcedure } from "../index";
import { buildZipBuffer, parseZipBuffer } from "../lib/zip";
import { parseUniversalPluginArchive } from "../lib/plugin-parser";
import {
  BridgeError,
  decryptBridgeSecret,
  generateBridgeSecret,
  invalidatePluginCache,
  pinnedFetch,
  runBridgeHealthCheck,
  signBridgeRequest,
  validateAndResolveBridgeTarget,
} from "../lib/plugin-bridge";

const configFieldSchema = z.object({
  key: z.string().regex(/^[a-zA-Z0-9_]{1,64}$/),
  label: z.string().min(1).max(120),
  type: z.enum(["text", "password", "number", "boolean", "url"]).default("text"),
  placeholder: z.string().max(200).optional(),
  required: z.boolean().optional(),
  defaultValue: z.union([z.string(), z.number(), z.boolean()]).optional(),
});

const manifestSchema = z.object({
  id: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-_]{1,62}$/, "ID plugin harus huruf kecil/angka/tanda hubung (2-63 karakter)"),
  name: z.string().min(2).max(128),
  version: z.string().min(1).max(32),
  description: z.string().max(1000).optional(),
  author: z.string().max(128).optional(),
  category: z
    .enum(["payment", "notification", "automation", "security", "general"])
    .optional()
    .default("general"),
  homepage: z.string().url().optional(),
  webhookUrl: z.string().url().optional(),
  configSchema: z.array(configFieldSchema).max(30).optional().default([]),
});

const TEXT_EXTENSIONS = new Set([
  ".json",
  ".js",
  ".mjs",
  ".ts",
  ".md",
  ".txt",
  ".yml",
  ".yaml",
  ".css",
  ".html",
]);

function isTextFile(path: string): boolean {
  const lower = path.toLowerCase();
  for (const ext of TEXT_EXTENSIONS) {
    if (lower.endsWith(ext)) return true;
  }
  return false;
}

/**
 * Forward panel events (invoice.paid, server.created, etc.) to active ZIP plugins that define a webhookUrl.
 */
export async function dispatchPluginEvent(
  event: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const plugins = await db
    .select()
    .from(installedPlugins)
    .where(eq(installedPlugins.isActive, true));

  const bodyStr = JSON.stringify({
    event,
    timestamp: new Date().toISOString(),
    data: payload,
  });

  await Promise.allSettled(
    plugins
      .filter((p) => {
        const bridgeUrl =
          typeof p.config?.webhookBridgeUrl === "string" ? p.config.webhookBridgeUrl : "";
        return Boolean(p.manifest?.webhookUrl || bridgeUrl);
      })
      .map(async (p) => {
        const bridgeUrl =
          typeof p.config?.webhookBridgeUrl === "string" ? p.config.webhookBridgeUrl : "";
        const webhookUrl = p.manifest.webhookUrl || bridgeUrl;
        if (!webhookUrl) return;
        const secret =
          typeof p.config?.webhookSecret === "string" ? p.config.webhookSecret : p.id;
        const signature = createHmac("sha256", secret).update(bodyStr).digest("hex");

        await fetch(webhookUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Arjunactyl-Event": event,
            "X-Arjunactyl-Plugin": p.id,
            "X-Arjunactyl-Signature": signature,
          },
          body: bodyStr,
          signal: AbortSignal.timeout(5000),
        });
      }),
  );
}

export const pluginsRouter = {
  list: adminProcedure.handler(async () => {
    return db
      .select()
      .from(installedPlugins)
      .orderBy(desc(installedPlugins.updatedAt));
  }),

  listNavigation: protectedProcedure.handler(async () => {
    const rows = await db
      .select()
      .from(installedPlugins)
      .where(eq(installedPlugins.isActive, true))
      .orderBy(desc(installedPlugins.updatedAt));

    return rows.map((p) => {
      const bridge = p.manifest?.bridge;
      const adminSidebar = bridge?.adminSidebar ?? true;
      const userSidebar = bridge?.userSidebar ?? false;
      const label = bridge?.sidebarLabel || p.name;
      return {
        id: p.id,
        name: p.name,
        label,
        version: p.version,
        ecosystem: p.manifest?.ecosystem ?? "Arjunactyl",
        adminSidebar,
        userSidebar,
        adminHref: `/admin/plugins/${p.id}`,
        userHref: `/plugins/${p.id}`,
      };
    });
  }),

  getBridgePage: protectedProcedure
    .input(z.object({ id: z.string(), scope: z.enum(["admin", "user"]).default("user") }))
    .handler(async ({ input, context }) => {
      const p = await db.query.installedPlugins.findFirst({
        where: eq(installedPlugins.id, input.id),
      });
      if (!p) throw new ORPCError("NOT_FOUND", { message: "Plugin tidak ditemukan" });

      const isAdmin = context.session.user.role === "admin";
      if (input.scope === "admin" && !isAdmin) {
        throw new ORPCError("FORBIDDEN", { message: "Hanya admin yang dapat mengakses halaman ini" });
      }
      if (!p.isActive && !isAdmin) {
        throw new ORPCError("FORBIDDEN", { message: "Plugin sedang dinonaktifkan" });
      }

      const bridge = p.manifest?.bridge;
      const entryPath = input.scope === "admin" ? bridge?.adminEntry : bridge?.clientEntry;
      const entryFile = entryPath ? p.files.find((f) => f.path === entryPath) : undefined;
      const cssFiles = p.files.filter((f) => f.path.toLowerCase().endsWith(".css") && f.preview);

      const bridgeUrl =
        p.manifest?.webhookUrl ||
        (typeof p.config?.webhookBridgeUrl === "string" ? p.config.webhookBridgeUrl : "");

      const publicConfig: Record<string, string | number | boolean> = {};
      for (const [k, v] of Object.entries(p.config ?? {})) {
        if (!/secret|token|password|key/i.test(k)) {
          publicConfig[k] = v;
        }
      }

      return {
        id: p.id,
        name: p.name,
        version: p.version,
        description: p.description,
        author: p.author,
        category: p.category,
        isActive: p.isActive,
        manifest: p.manifest,
        hasWebhookBridge: Boolean(bridgeUrl),
        entryFile,
        cssPreviews: cssFiles.map((c) => c.preview ?? "").join("\n"),
        publicConfig,
        bridgeStatus: p.bridgeStatus,
        bridgeLastCheckAt: p.bridgeLastCheckAt,
        bridgeLastError: p.bridgeLastError,
        bridgeLatencyMs: p.bridgeLatencyMs,
        files: isAdmin ? p.files : p.files.map((f) => ({ path: f.path, size: f.size })),
      };
    }),

  invokeBridgeAction: protectedProcedure
    .input(
      z.object({
        id: z.string(),
        action: z.string().min(1).max(120),
        method: z.enum(["GET", "POST", "PUT", "DELETE"]).default("POST"),
        payload: z.record(z.string(), z.unknown()).optional().default({}),
      }),
    )
    .handler(async ({ input, context }) => {
      const p = await db.query.installedPlugins.findFirst({
        where: eq(installedPlugins.id, input.id),
      });
      if (!p) throw new ORPCError("NOT_FOUND", { message: "Plugin tidak ditemukan" });
      if (!p.isActive && context.session.user.role !== "admin") {
        throw new ORPCError("FORBIDDEN", { message: "Plugin tidak aktif" });
      }

      const bridgeUrl =
        p.manifest?.webhookUrl ||
        (typeof p.config?.webhookBridgeUrl === "string" ? p.config.webhookBridgeUrl : "");

      const eventPayload = {
        pluginId: p.id,
        ecosystem: p.manifest?.ecosystem ?? "Arjunactyl",
        action: input.action,
        method: input.method,
        user: {
          id: context.session.user.id,
          email: context.session.user.email,
          name: context.session.user.name,
          role: context.session.user.role,
        },
        payload: input.payload,
        timestamp: new Date().toISOString(),
      };

      if (!bridgeUrl) {
        return {
          ok: true,
          mode: "local-adapter",
          status: 200,
          message:
            "Webhook Bridge URL belum diisi; aksi diproses oleh adapter lokal Arjunactyl.",
          response: eventPayload,
        };
      }

      const bodyStr = JSON.stringify(eventPayload);
      const secret = decryptBridgeSecret(p.bridgeSecretEnc, p.id);
      const targetUrl =
        input.action.startsWith("/") && !bridgeUrl.endsWith("/")
          ? `${bridgeUrl}${input.action}`
          : bridgeUrl;

      const allowlist = (process.env.BRIDGE_ALLOWLIST ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      let resolved;
      try {
        resolved = await validateAndResolveBridgeTarget(targetUrl, allowlist);
      } catch (err) {
        if (err instanceof BridgeError) {
          throw new ORPCError("BAD_REQUEST", { message: err.message });
        }
        throw err;
      }

      const ts = String(Math.floor(Date.now() / 1000));
      const signature = signBridgeRequest({
        secret,
        timestamp: ts,
        method: input.method,
        path: resolved.url.pathname,
        body: input.method === "GET" ? "" : bodyStr,
      });

      const res = await pinnedFetch({
        url: resolved.url,
        pinnedIp: resolved.pinnedIp,
        family: resolved.family,
        method: input.method,
        headers: {
          "Content-Type": "application/json",
          "X-Arjuna-Plugin": p.id,
          "X-Arjuna-User": context.session.user.id,
          "X-Arjuna-Role": String(context.session.user.role ?? "user"),
          "X-Arjuna-Timestamp": ts,
          "X-Arjuna-Signature": signature,
        },
        ...(input.method !== "GET" ? { body: bodyStr } : {}),
        timeoutMs: 10_000,
      });

      const rawText = res.body.toString("utf8");
      let parsed: unknown = rawText;
      try {
        parsed = JSON.parse(rawText);
      } catch {}

      return {
        ok: res.status >= 200 && res.status < 300,
        mode: "remote-bridge",
        status: res.status,
        response: parsed,
      };
    }),

  updatePlacement: adminProcedure
    .input(
      z.object({
        id: z.string(),
        adminSidebar: z.boolean(),
        userSidebar: z.boolean(),
        sidebarLabel: z.string().min(1).max(40).optional(),
      }),
    )
    .handler(async ({ input }) => {
      const p = await db.query.installedPlugins.findFirst({
        where: eq(installedPlugins.id, input.id),
      });
      if (!p) throw new ORPCError("NOT_FOUND", { message: "Plugin tidak ditemukan" });

      const nextManifest: PluginManifest = {
        ...p.manifest,
        bridge: {
          ...(p.manifest.bridge ?? {}),
          adminSidebar: input.adminSidebar,
          userSidebar: input.userSidebar,
          ...(input.sidebarLabel ? { sidebarLabel: input.sidebarLabel } : {}),
        },
      };

      await db
        .update(installedPlugins)
        .set({ manifest: nextManifest })
        .where(eq(installedPlugins.id, p.id));

      invalidatePluginCache(p.id);
      return { ok: true };
    }),

  retryHealthCheck: adminProcedure
    .input(z.object({ id: z.string() }))
    .handler(async ({ input }) => {
      return runBridgeHealthCheck(input.id);
    }),

  rotateSecret: adminProcedure
    .input(z.object({ id: z.string() }))
    .handler(async ({ input }) => {
      const p = await db.query.installedPlugins.findFirst({
        where: eq(installedPlugins.id, input.id),
      });
      if (!p) throw new ORPCError("NOT_FOUND", { message: "Plugin tidak ditemukan" });
      const { raw, encrypted } = generateBridgeSecret();
      await db
        .update(installedPlugins)
        .set({ bridgeSecretEnc: encrypted })
        .where(eq(installedPlugins.id, p.id));
      invalidatePluginCache(p.id);
      return { ok: true, secret: raw };
    }),

  inspectPackage: adminProcedure
    .input(
      z.object({
        fileName: z.string().min(1).max(255),
        base64: z.string().min(10).max(12 * 1024 * 1024),
      }),
    )
    .handler(async ({ input }) => {
      const lower = input.fileName.toLowerCase();
      if (!lower.endsWith(".zip") && !lower.endsWith(".blueprint")) {
        throw new ORPCError("BAD_REQUEST", {
          message: "File harus berformat .zip atau .blueprint",
        });
      }
      const rawBase64 = input.base64.includes(",")
        ? input.base64.split(",")[1]!
        : input.base64;
      const entries = parseZipBuffer(Buffer.from(rawBase64, "base64"));
      if (entries.length === 0) {
        throw new ORPCError("BAD_REQUEST", { message: "Arsip paket kosong" });
      }
      try {
        return parseUniversalPluginArchive(entries);
      } catch (err) {
        throw new ORPCError("BAD_REQUEST", {
          message: err instanceof Error ? err.message : "Format paket tidak dikenali",
        });
      }
    }),

  uploadZip: adminProcedure
    .input(
      z.object({
        fileName: z.string().min(1).max(255),
        base64: z.string().min(10).max(12 * 1024 * 1024),
        autoActivate: z.boolean().optional().default(true),
      }),
    )
    .handler(async ({ input, context }) => {
      const lowerName = input.fileName.toLowerCase();
      if (!lowerName.endsWith(".zip") && !lowerName.endsWith(".blueprint")) {
        throw new ORPCError("BAD_REQUEST", {
          message: "File harus berformat .zip atau .blueprint",
        });
      }

      const rawBase64 = input.base64.includes(",")
        ? input.base64.split(",")[1]!
        : input.base64;
      const zipBuffer = Buffer.from(rawBase64, "base64");
      const entries = parseZipBuffer(zipBuffer);

      if (entries.length === 0) {
        throw new ORPCError("BAD_REQUEST", {
          message: "Arsip ZIP/Blueprint kosong",
        });
      }

      let parsedPkg;
      try {
        parsedPkg = parseUniversalPluginArchive(entries);
      } catch (err) {
        throw new ORPCError("BAD_REQUEST", {
          message: err instanceof Error ? err.message : "Manifest plugin tidak valid",
        });
      }

      const { manifest, filesMeta, sourceFormat } = parsedPkg;

      const existing = await db.query.installedPlugins.findFirst({
        where: eq(installedPlugins.id, manifest.id),
      });

      const defaultConfig: Record<string, string | number | boolean> = {};
      for (const field of manifest.configSchema ?? []) {
        if (field.defaultValue !== undefined) {
          defaultConfig[field.key] = field.defaultValue;
        }
      }
      const mergedConfig = {
        ...defaultConfig,
        ...(existing?.config ?? {}),
      };

      // Idempotent re-upload: preserve existing sidebar placement and bridge secret
      const mergedManifest: PluginManifest = existing
        ? {
            ...manifest,
            bridge: {
              ...(manifest.bridge ?? {}),
              ...(existing.manifest?.bridge
                ? {
                    adminSidebar: existing.manifest.bridge.adminSidebar,
                    userSidebar: existing.manifest.bridge.userSidebar,
                    sidebarLabel: existing.manifest.bridge.sidebarLabel,
                  }
                : {}),
            },
          }
        : manifest;

      await db.transaction(async (tx) => {
        if (existing) {
          await tx
            .update(installedPlugins)
            .set({
              name: mergedManifest.name,
              version: mergedManifest.version,
              description: mergedManifest.description ?? null,
              author: mergedManifest.author ?? null,
              category: mergedManifest.category ?? "general",
              manifest: mergedManifest,
              config: mergedConfig,
              files: filesMeta,
              isActive: input.autoActivate,
              installedBy: context.session.user.id,
              bridgeStatus: "pending",
              bridgeSecretEnc: existing.bridgeSecretEnc ?? generateBridgeSecret().encrypted,
            })
            .where(eq(installedPlugins.id, mergedManifest.id));
        } else {
          const { encrypted } = generateBridgeSecret();
          await tx.insert(installedPlugins).values({
            id: mergedManifest.id,
            name: mergedManifest.name,
            version: mergedManifest.version,
            description: mergedManifest.description ?? null,
            author: mergedManifest.author ?? null,
            category: mergedManifest.category ?? "general",
            manifest: mergedManifest,
            config: mergedConfig,
            files: filesMeta,
            isActive: input.autoActivate,
            installedBy: context.session.user.id,
            bridgeStatus: "pending",
            bridgeSecretEnc: encrypted,
          });
        }
      });

      invalidatePluginCache(mergedManifest.id);

      const hasExternalBridge = Boolean(
        mergedManifest.webhookUrl ||
          (typeof mergedConfig.webhookBridgeUrl === "string" && mergedConfig.webhookBridgeUrl),
      );
      if (hasExternalBridge) {
        // Non-blocking health check for external bridge target
        void runBridgeHealthCheck(mergedManifest.id);
      } else {
        // Local in-process adapter completes synchronously in < 5ms
        await runBridgeHealthCheck(mergedManifest.id);
      }

      return {
        ok: true,
        updated: Boolean(existing),
        pluginId: mergedManifest.id,
        name: mergedManifest.name,
        version: mergedManifest.version,
        sourceFormat,
        ecosystem: mergedManifest.ecosystem ?? "Arjunactyl",
        filesCount: filesMeta.length,
      };
    }),

  toggle: adminProcedure
    .input(z.object({ id: z.string(), isActive: z.boolean() }))
    .handler(async ({ input }) => {
      await db
        .update(installedPlugins)
        .set({ isActive: input.isActive })
        .where(eq(installedPlugins.id, input.id));
      invalidatePluginCache(input.id);
      return { ok: true };
    }),

  updateConfig: adminProcedure
    .input(
      z.object({
        id: z.string(),
        config: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
      }),
    )
    .handler(async ({ input }) => {
      await db
        .update(installedPlugins)
        .set({ config: input.config })
        .where(eq(installedPlugins.id, input.id));
      invalidatePluginCache(input.id);
      void runBridgeHealthCheck(input.id);
      return { ok: true };
    }),

  remove: adminProcedure
    .input(z.object({ id: z.string() }))
    .handler(async ({ input }) => {
      await db.delete(installedPlugins).where(eq(installedPlugins.id, input.id));
      invalidatePluginCache(input.id);
      return { ok: true };
    }),

  downloadSampleZip: adminProcedure.handler(async () => {
    const sampleManifest: PluginManifest = {
      id: "arjunactyl-sample-notifier",
      name: "Sample Event Notifier",
      version: "1.0.0",
      description: "Contoh plugin ZIP siap deploy yang meneruskan event panel ke webhook kustom kamu.",
      author: "Arjunactyl",
      category: "automation",
      webhookUrl: "https://example.com/arjunactyl-plugin-hook",
      configSchema: [
        {
          key: "webhookSecret",
          label: "HMAC Secret",
          type: "password",
          placeholder: "Minimal 8 karakter",
          required: true,
        },
        {
          key: "prefixTag",
          label: "Tag Pesan",
          type: "text",
          defaultValue: "[ARJUNACTYL]",
        },
        {
          key: "enableLogs",
          label: "Aktifkan Log Verbose",
          type: "boolean",
          defaultValue: true,
        },
      ],
    };

    const readme = `# Sample Plugin Arjunactyl

Unggah file .zip ini melalui halaman Admin -> Plugin -> Auto-Deploy .ZIP.
Panel akan otomatis mengekstrak manifest plugin.json, menampilkan form konfigurasi dinamis, dan mengaktifkan webhook event dispatcher.
`;

    const zipBuf = buildZipBuffer([
      { path: "plugin.json", content: JSON.stringify(sampleManifest, null, 2) },
      { path: "README.md", content: readme },
    ]);

    return {
      fileName: "arjunactyl-sample-plugin.zip",
      base64: zipBuf.toString("base64"),
    };
  }),
};
