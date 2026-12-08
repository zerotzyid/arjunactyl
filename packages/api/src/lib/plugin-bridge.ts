import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { eq } from "drizzle-orm";
import { db, installedPlugins } from "@struxa/db";
import { encrypt, safeDecrypt } from "./crypto";

export type BridgeStatus = "pending" | "ready" | "degraded" | "failed";

// ── In-memory plugin cache & rate limiter ────────────────────────────────────
const CACHE_TTL_MS = 30_000;
const pluginCache = new Map<
  string,
  { expiresAt: number; row: typeof installedPlugins.$inferSelect | null }
>();

export function invalidatePluginCache(pluginId?: string) {
  if (pluginId) pluginCache.delete(pluginId);
  else pluginCache.clear();
}

export async function getCachedPlugin(
  pluginId: string,
): Promise<typeof installedPlugins.$inferSelect | null> {
  const now = Date.now();
  const hit = pluginCache.get(pluginId);
  if (hit && hit.expiresAt > now) return hit.row;

  const row =
    (await db.query.installedPlugins.findFirst({
      where: eq(installedPlugins.id, pluginId),
    })) ?? null;

  pluginCache.set(pluginId, { expiresAt: now + CACHE_TTL_MS, row });
  return row;
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function checkBridgeRateLimit(
  userId: string,
  pluginId: string,
  limit = 60,
  windowMs = 60_000,
): boolean {
  const key = `${userId}:${pluginId}`;
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= limit) return false;
  bucket.count += 1;
  return true;
}

// ── HMAC Secret & Signature ──────────────────────────────────────────────────
export function generateBridgeSecret(): { raw: string; encrypted: string } {
  const raw = randomBytes(32).toString("hex");
  return { raw, encrypted: encrypt(raw) };
}

export function decryptBridgeSecret(enc: string | null | undefined, fallbackId: string): string {
  if (!enc) return fallbackId;
  try {
    return safeDecrypt(enc);
  } catch {
    return fallbackId;
  }
}

export function sha256Hex(input: string | Buffer): string {
  return createHash("sha256").update(input).digest("hex");
}

export function signBridgeRequest(opts: {
  secret: string;
  timestamp: string;
  method: string;
  path: string;
  body: string | Buffer;
}): string {
  const bodyHash = sha256Hex(opts.body);
  const canonical = `${opts.timestamp}.${opts.method.toUpperCase()}.${opts.path}.${bodyHash}`;
  return createHmac("sha256", opts.secret).update(canonical).digest("hex");
}

export function verifyBridgeSignature(opts: {
  secret: string;
  timestamp: string;
  method: string;
  path: string;
  body: string | Buffer;
  signature: string;
  nowSec?: number;
  maxAgeSec?: number;
}): { ok: boolean; reason?: string } {
  const ts = Number(opts.timestamp);
  const now = opts.nowSec ?? Math.floor(Date.now() / 1000);
  const maxAge = opts.maxAgeSec ?? 300;
  if (!Number.isFinite(ts) || Math.abs(now - ts) > maxAge) {
    return { ok: false, reason: "TIMESTAMP_EXPIRED" };
  }
  const expected = signBridgeRequest(opts);
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(opts.signature, "hex");
  if (a.length === 0 || a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, reason: "INVALID_SIGNATURE" };
  }
  return { ok: true };
}

// ── SSRF Guard & IP Pinning ──────────────────────────────────────────────────
export function isBlockedIp(ip: string): boolean {
  const cleaned = ip.replace(/^::ffff:/i, "");
  if (net.isIPv4(cleaned)) {
    const parts = cleaned.split(".").map(Number);
    const [a = 0, b = 0] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a >= 224) return true; // multicast/reserved
    return false;
  }
  if (net.isIPv6(cleaned)) {
    const lower = cleaned.toLowerCase();
    if (lower === "::1" || lower === "::") return true;
    if (lower.startsWith("fe80:") || lower.startsWith("fc") || lower.startsWith("fd")) {
      return true;
    }
    return false;
  }
  return true;
}

export async function validateAndResolveBridgeTarget(
  rawUrl: string,
  allowlistHosts: string[] = [],
): Promise<{ url: URL; pinnedIp: string; family: 4 | 6 }> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new BridgeError("BRIDGE_INVALID_URL", "URL target bridge tidak valid.", 400);
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new BridgeError(
      "BRIDGE_INVALID_SCHEME",
      "Hanya protokol http dan https yang diizinkan untuk bridge.",
      400,
    );
  }

  const hostname = url.hostname.toLowerCase();
  const isAllowlisted = allowlistHosts.some((h) => h.toLowerCase() === hostname);

  if (net.isIP(hostname)) {
    if (!isAllowlisted && isBlockedIp(hostname)) {
      throw new BridgeError(
        "BRIDGE_SSRF_BLOCKED",
        `Target IP (${hostname}) diblokir oleh kebijakan keamanan jaringan privat.`,
        403,
        "Gunakan domain publik atau tambahkan host ke allowlist admin.",
      );
    }
    return { url, pinnedIp: hostname, family: net.isIPv6(hostname) ? 6 : 4 };
  }

  if (!isAllowlisted && (hostname === "localhost" || hostname.endsWith(".local"))) {
    throw new BridgeError(
      "BRIDGE_SSRF_BLOCKED",
      `Host (${hostname}) diblokir oleh kebijakan keamanan SSRF.`,
      403,
    );
  }

  let resolved: Array<{ address: string; family: number }>;
  try {
    resolved = await dns.lookup(hostname, { all: true });
  } catch {
    throw new BridgeError(
      "BRIDGE_DNS_FAILED",
      `Gagal me-resolve DNS untuk host ${hostname}.`,
      502,
    );
  }

  if (!resolved.length) {
    throw new BridgeError("BRIDGE_DNS_FAILED", `Host ${hostname} tidak memiliki record IP.`, 502);
  }

  for (const r of resolved) {
    if (!isAllowlisted && isBlockedIp(r.address)) {
      throw new BridgeError(
        "BRIDGE_SSRF_BLOCKED",
        `Alamat IP hasil resolve (${r.address}) termasuk jaringan privat/loopback.`,
        403,
      );
    }
  }

  const first = resolved[0]!;
  return {
    url,
    pinnedIp: first.address,
    family: first.family === 6 ? 6 : 4,
  };
}

export class BridgeError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
    public readonly hint?: string,
  ) {
    super(message);
    this.name = "BridgeError";
  }
}

export async function pinnedFetch(opts: {
  url: URL;
  pinnedIp: string;
  family: 4 | 6;
  method: string;
  headers: Record<string, string>;
  body?: string | Buffer;
  timeoutMs?: number;
}): Promise<{ status: number; headers: Record<string, string>; body: Buffer }> {
  const timeoutMs = opts.timeoutMs ?? 10_000;
  const isHttps = opts.url.protocol === "https:";
  const lib = isHttps ? https : http;

  return new Promise((resolve, reject) => {
    const req = lib.request(
      {
        hostname: opts.url.hostname,
        port: opts.url.port || (isHttps ? 443 : 80),
        path: `${opts.url.pathname}${opts.url.search}`,
        method: opts.method,
        headers: {
          ...opts.headers,
          Host: opts.url.host,
        },
        lookup: (_hostname, _options, cb) => {
          cb(null, opts.pinnedIp, opts.family);
        },
        timeout: timeoutMs,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          const hdrs: Record<string, string> = {};
          for (const [k, v] of Object.entries(res.headers)) {
            if (typeof v === "string") hdrs[k] = v;
            else if (Array.isArray(v)) hdrs[k] = v.join(", ");
          }
          resolve({
            status: res.statusCode ?? 502,
            headers: hdrs,
            body: Buffer.concat(chunks),
          });
        });
      },
    );

    req.on("timeout", () => {
      req.destroy(new BridgeError("BRIDGE_TIMEOUT", "Permintaan ke bridge melebihi batas waktu.", 504));
    });

    req.on("error", (err) => {
      if (err instanceof BridgeError) reject(err);
      else reject(new BridgeError("BRIDGE_UNREACHABLE", `Gagal terhubung ke upstream: ${err.message}`, 502));
    });

    if (opts.body && opts.method !== "GET" && opts.method !== "HEAD") {
      req.write(opts.body);
    }
    req.end();
  });
}

// ── Health Check (3x retry with 0.5 / 1 / 2s backoff) ────────────────────────
export async function runBridgeHealthCheck(pluginId: string): Promise<{
  status: BridgeStatus;
  latencyMs: number;
  error: string | null;
}> {
  const plugin = await db.query.installedPlugins.findFirst({
    where: eq(installedPlugins.id, pluginId),
  });
  if (!plugin) {
    return { status: "failed", latencyMs: 0, error: "Plugin tidak ditemukan" };
  }

  const bridgeUrl =
    plugin.manifest?.webhookUrl ||
    (typeof plugin.config?.webhookBridgeUrl === "string"
      ? plugin.config.webhookBridgeUrl
      : "");

  // Local in-process adapter: always ready immediately
  if (!bridgeUrl) {
    await db
      .update(installedPlugins)
      .set({
        bridgeStatus: "ready",
        bridgeLastCheckAt: new Date(),
        bridgeLastError: null,
        bridgeLatencyMs: 0,
      })
      .where(eq(installedPlugins.id, plugin.id));
    invalidatePluginCache(plugin.id);
    return { status: "ready", latencyMs: 0, error: null };
  }

  const allowlist = (process.env.BRIDGE_ALLOWLIST ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  let target;
  try {
    const healthUrl = `${bridgeUrl.replace(/\/+$/, "")}/__health`;
    target = await validateAndResolveBridgeTarget(healthUrl, allowlist);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Target tidak valid";
    await db
      .update(installedPlugins)
      .set({
        bridgeStatus: "failed",
        bridgeLastCheckAt: new Date(),
        bridgeLastError: msg,
        bridgeLatencyMs: null,
      })
      .where(eq(installedPlugins.id, plugin.id));
    invalidatePluginCache(plugin.id);
    return { status: "failed", latencyMs: 0, error: msg };
  }

  const secret = decryptBridgeSecret(plugin.bridgeSecretEnc, plugin.id);
  const backoffs = [500, 1000, 2000];
  let lastError = "Health check gagal";
  let finalStatus: BridgeStatus = "failed";
  let latencyMs = 0;

  for (let attempt = 0; attempt < 3; attempt++) {
    const started = Date.now();
    const ts = String(Math.floor(started / 1000));
    const sig = signBridgeRequest({
      secret,
      timestamp: ts,
      method: "GET",
      path: target.url.pathname,
      body: "",
    });

    try {
      const res = await pinnedFetch({
        url: target.url,
        pinnedIp: target.pinnedIp,
        family: target.family,
        method: "GET",
        timeoutMs: 3000,
        headers: {
          "X-Arjuna-Plugin": plugin.id,
          "X-Arjuna-User": "system",
          "X-Arjuna-Role": "admin",
          "X-Arjuna-Timestamp": ts,
          "X-Arjuna-Signature": sig,
        },
      });
      latencyMs = Date.now() - started;

      if (res.status >= 200 && res.status < 300) {
        finalStatus = latencyMs > 2000 ? "degraded" : "ready";
        lastError = "";
        break;
      }
      if (res.status >= 500) {
        finalStatus = "degraded";
        lastError = `Upstream HTTP ${res.status}`;
      } else {
        finalStatus = "failed";
        lastError = `Upstream HTTP ${res.status}`;
        break;
      }
    } catch (err) {
      latencyMs = Date.now() - started;
      lastError = err instanceof Error ? err.message : "Koneksi gagal";
      finalStatus = "failed";
    }

    if (attempt < 2) {
      await new Promise((r) => setTimeout(r, backoffs[attempt]!));
    }
  }

  await db
    .update(installedPlugins)
    .set({
      bridgeStatus: finalStatus,
      bridgeLastCheckAt: new Date(),
      bridgeLastError: lastError || null,
      bridgeLatencyMs: latencyMs,
    })
    .where(eq(installedPlugins.id, plugin.id));
  invalidatePluginCache(plugin.id);

  return { status: finalStatus, latencyMs, error: lastError || null };
}
