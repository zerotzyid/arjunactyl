import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getAuth } from "@struxa/auth";
import {
  BridgeError,
  checkBridgeRateLimit,
  decryptBridgeSecret,
  getCachedPlugin,
  pinnedFetch,
  signBridgeRequest,
  validateAndResolveBridgeTarget,
} from "@struxa/api/lib/plugin-bridge";

type Params = { params: Promise<{ pluginId: string; path?: string[] }> };

const MAX_BODY_BYTES = 1024 * 1024; // 1 MB
const HOP_BY_HOP = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailers",
  "transfer-encoding",
  "upgrade",
  "host",
  "cookie",
  "authorization",
]);

function bridgeJsonError(status: number, code: string, message: string, hint?: string) {
  return NextResponse.json({ error: { code, message, ...(hint ? { hint } : {}) } }, { status });
}

async function handle(req: NextRequest, { params }: Params) {
  const startedAt = Date.now();
  const { pluginId, path = [] } = await params;

  const auth = await getAuth();
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session?.user) {
    if (req.method === "GET" && (req.headers.get("accept") ?? "").includes("text/html")) {
      return new NextResponse(null, {
        status: 302,
        headers: { Location: `/login?next=${encodeURIComponent(`/plugins/${pluginId}`)}` },
      });
    }
    return bridgeJsonError(401, "UNAUTHORIZED", "Sesi login diperlukan untuk mengakses bridge plugin.");
  }

  const userId = session.user.id;
  const userRole = String(session.user.role ?? "user");

  if (!checkBridgeRateLimit(userId, pluginId)) {
    return bridgeJsonError(
      429,
      "RATE_LIMITED",
      "Terlalu banyak permintaan ke bridge plugin.",
      "Tunggu sebentar sebelum mencoba lagi.",
    );
  }

  const plugin = await getCachedPlugin(pluginId);
  if (!plugin || (!plugin.isActive && userRole !== "admin")) {
    return bridgeJsonError(
      404,
      "PLUGIN_NOT_FOUND",
      "Plugin tidak ditemukan atau sedang nonaktif.",
    );
  }

  // Enforce role against plugin placement (admin-only plugin -> 403 for non-admin)
  const adminSidebar = plugin.manifest?.bridge?.adminSidebar ?? true;
  const userSidebar = plugin.manifest?.bridge?.userSidebar ?? false;
  if (adminSidebar && !userSidebar && userRole !== "admin") {
    return bridgeJsonError(
      403,
      "FORBIDDEN",
      "Plugin ini hanya dapat diakses oleh administrator.",
    );
  }

  let bodyBuf: Buffer = Buffer.alloc(0);
  if (req.method !== "GET" && req.method !== "HEAD") {
    const ab = await req.arrayBuffer();
    if (ab.byteLength > MAX_BODY_BYTES) {
      return bridgeJsonError(
        413,
        "PAYLOAD_TOO_LARGE",
        "Ukuran body melebihi batas maksimal 1 MB.",
      );
    }
    bodyBuf = Buffer.from(ab);
  }

  const subPath = `/${path.join("/")}`;
  const bridgeUrl =
    plugin.manifest?.webhookUrl ||
    (typeof plugin.config?.webhookBridgeUrl === "string"
      ? plugin.config.webhookBridgeUrl
      : "");

  // Local in-process adapter
  if (!bridgeUrl) {
    const durationMs = Date.now() - startedAt;
    console.info(
      `[plugin-bridge] pluginId=${plugin.id} userId=${userId} status=200 durationMs=${durationMs}`,
    );
    return NextResponse.json({
      ok: true,
      mode: "local-adapter",
      pluginId: plugin.id,
      ecosystem: plugin.manifest?.ecosystem ?? "Arjunactyl",
      path: subPath,
      method: req.method,
      user: { id: userId, email: session.user.email, role: userRole },
      manifest: {
        name: plugin.name,
        version: plugin.version,
        endpoints: plugin.manifest?.bridge?.endpoints ?? [],
      },
    });
  }

  const allowlist = (process.env.BRIDGE_ALLOWLIST ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const targetRaw = `${bridgeUrl.replace(/\/+$/, "")}${subPath}${req.nextUrl.search}`;

  try {
    const resolved = await validateAndResolveBridgeTarget(targetRaw, allowlist);
    const ts = String(Math.floor(Date.now() / 1000));
    const secret = decryptBridgeSecret(plugin.bridgeSecretEnc, plugin.id);
    const sig = signBridgeRequest({
      secret,
      timestamp: ts,
      method: req.method,
      path: resolved.url.pathname,
      body: bodyBuf,
    });

    const fwdHeaders: Record<string, string> = {};
    for (const [k, v] of req.headers.entries()) {
      if (!HOP_BY_HOP.has(k.toLowerCase())) {
        fwdHeaders[k] = v;
      }
    }
    fwdHeaders["X-Arjuna-Plugin"] = plugin.id;
    fwdHeaders["X-Arjuna-User"] = userId;
    fwdHeaders["X-Arjuna-Role"] = userRole;
    fwdHeaders["X-Arjuna-Timestamp"] = ts;
    fwdHeaders["X-Arjuna-Signature"] = sig;

    const upstream = await pinnedFetch({
      url: resolved.url,
      pinnedIp: resolved.pinnedIp,
      family: resolved.family,
      method: req.method,
      headers: fwdHeaders,
      body: bodyBuf,
      timeoutMs: 10_000,
    });

    const durationMs = Date.now() - startedAt;
    console.info(
      `[plugin-bridge] pluginId=${plugin.id} userId=${userId} status=${upstream.status} durationMs=${durationMs}`,
    );

    const contentType = upstream.headers["content-type"] ?? "application/json";
    return new NextResponse(new Uint8Array(upstream.body), {
      status: upstream.status,
      headers: { "Content-Type": contentType },
    });
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    if (err instanceof BridgeError) {
      console.info(
        `[plugin-bridge] pluginId=${plugin.id} userId=${userId} status=${err.status} durationMs=${durationMs}`,
      );
      return bridgeJsonError(err.status, err.code, err.message, err.hint);
    }
    console.info(
      `[plugin-bridge] pluginId=${plugin.id} userId=${userId} status=502 durationMs=${durationMs}`,
    );
    return bridgeJsonError(
      502,
      "BRIDGE_ERROR",
      "Terjadi kesalahan saat meneruskan permintaan ke upstream bridge.",
    );
  }
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
