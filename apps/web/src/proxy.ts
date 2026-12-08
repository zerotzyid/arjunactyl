import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { evlogMiddleware } from "evlog/next";
import { checkRateLimit } from "@struxa/api/lib/rate-limit";

const evlog = evlogMiddleware();

function getClientIp(req: NextRequest): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    req.headers.get("x-real-ip") ??
    "unknown"
  );
}

function getLimitPolicy(pathname: string): { bucket: string; limit: number; windowMs: number } | null {
  if (
    pathname.startsWith("/api/auth/sign-in") ||
    pathname.startsWith("/api/auth/sign-up") ||
    pathname.startsWith("/api/auth/forget-password") ||
    pathname.startsWith("/api/auth/request-password-reset")
  ) {
    return { bucket: "auth", limit: 20, windowMs: 60_000 };
  }
  if (pathname.startsWith("/api/v1")) {
    return { bucket: "api-v1", limit: 120, windowMs: 60_000 };
  }
  return null;
}

function attachCorsHeaders<T extends { headers: { set(name: string, value: string): void } }>(
  res: T,
  req: NextRequest,
): T {
  const origin = req.headers.get("origin");
  if (origin) {
    res.headers.set("Access-Control-Allow-Origin", origin);
    res.headers.set("Access-Control-Allow-Credentials", "true");
    res.headers.set("Vary", "Origin");
  }
  return res;
}

export async function proxy(req: NextRequest) {
  if (req.method === "OPTIONS") {
    const origin = req.headers.get("origin");
    const reqHeaders = req.headers.get("access-control-request-headers") ?? "*";
    return new NextResponse(null, {
      status: 204,
      headers: {
        ...(origin
          ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true" }
          : { "Access-Control-Allow-Origin": "*" }),
        "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": reqHeaders,
        "Access-Control-Max-Age": "86400",
        Vary: "Origin",
      },
    });
  }

  const pathname = req.nextUrl.pathname;

  if (!pathname.startsWith("/api/")) {
    const requestHeaders = new Headers(req.headers);
    requestHeaders.set("x-pathname", pathname);
    const res = NextResponse.next({
      request: { headers: requestHeaders },
    });
    return attachCorsHeaders(res, req);
  }

  const policy = getLimitPolicy(pathname);
  if (policy) {
    const ip = getClientIp(req);
    const result = checkRateLimit(`${policy.bucket}:${ip}`, policy.limit, policy.windowMs);
    if (!result.allowed) {
      return attachCorsHeaders(
        NextResponse.json(
          {
            error: "Too many requests",
            message: "Terlalu banyak permintaan. Coba lagi beberapa saat.",
            retryAfterSeconds: result.retryAfterSeconds,
          },
          {
            status: 429,
            headers: {
              "Retry-After": String(result.retryAfterSeconds),
              "X-RateLimit-Limit": String(result.limit),
              "X-RateLimit-Remaining": "0",
            },
          },
        ),
        req,
      );
    }
  }

  const res = await evlog(req);
  return attachCorsHeaders(res, req);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
