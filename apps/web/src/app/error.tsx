"use client";

import { useEffect } from "react";

export default function GlobalRouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[route-error]", error);
    try {
      const msg = String(error?.message ?? "").toLowerCase();
      if (msg.includes("unauthorized")) {
        window.location.replace("/login");
        return;
      }
      const key = "arj_err_reload_ts";
      const last = Number(sessionStorage.getItem(key) ?? "0");
      const now = Date.now();
      if (now - last > 15_000) {
        sessionStorage.setItem(key, String(now));
        window.location.reload();
      }
    } catch {}
  }, [error]);

  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-4 bg-background px-6 text-center text-foreground">
      <h1 className="text-xl font-semibold">Halaman gagal dimuat</h1>
      <p className="max-w-md text-sm text-muted-foreground">
        {error?.message || "Terjadi kesalahan saat memuat halaman."}
        {error?.digest ? ` (kode ${error.digest})` : ""}
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => {
            try {
              reset();
            } catch {
              window.location.reload();
            }
          }}
          className="rounded-md border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-muted"
        >
          Muat ulang
        </button>
        <a
          href="/login"
          className="rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background"
        >
          Ke halaman masuk
        </a>
      </div>
    </div>
  );
}
