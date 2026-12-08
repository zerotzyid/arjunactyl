import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import type { AppRouterClient } from "@struxa/api/routers/index";
import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

declare module "@tanstack/react-query" {
  interface Register {
    mutationMeta: {
      customError?: boolean;
    };
  }
}

const PUBLIC_PATH_PREFIXES = [
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/2fa",
  "/landing",
  "/docs",
  "/status",
  "/pay",
  "/report-abuse",
  "/setup",
];

function isUnauthorizedError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: string; status?: number; message?: string };
  return (
    e.code === "UNAUTHORIZED" ||
    e.status === 401 ||
    (typeof e.message === "string" && e.message.trim().toLowerCase() === "unauthorized")
  );
}

function redirectToLoginIfProtected(): boolean {
  if (typeof window === "undefined") return false;
  const pathname = window.location.pathname;
  if (PUBLIC_PATH_PREFIXES.some((p) => pathname.startsWith(p))) {
    return true;
  }
  const next = pathname && pathname !== "/" ? `?next=${encodeURIComponent(pathname)}` : "";
  window.location.replace(`/login${next}`);
  return true;
}

export const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error, query) => {
      if (isUnauthorizedError(error)) {
        redirectToLoginIfProtected();
        return;
      }
      toast.error(`Error: ${error.message}`, {
        action: {
          label: "Coba lagi",
          onClick: query.invalidate,
        },
      });
    },
  }),
  mutationCache: new MutationCache({
    onError: (error, _vars, _ctx, mutation) => {
      if (isUnauthorizedError(error)) {
        redirectToLoginIfProtected();
        return;
      }
      if (mutation.meta?.customError) return;
      toast.error(error.message);
    },
  }),
});

export const link = new RPCLink({
  url: `${typeof window !== "undefined" ? window.location.origin : "http://localhost:3001"}/api/rpc`,
  fetch(url, options) {
    return fetch(url, {
      ...options,
      credentials: "include",
    });
  },
  headers: async () => {
    if (typeof window !== "undefined") {
      return {};
    }

    const { headers } = await import("next/headers");
    return Object.fromEntries(await headers());
  },
});

export const client: AppRouterClient = createORPCClient(link);

export const orpc = createTanstackQueryUtils(client);
