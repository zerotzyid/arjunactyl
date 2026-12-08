"use client";

import { useEffect } from "react";

export default function GlobalError({
  error,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[global-error]", error);
    try {
      const msg = String(error?.message ?? "").toLowerCase();
      if (msg.includes("unauthorized")) {
        window.location.replace("/login");
        return;
      }
      const key = "arj_global_reload_ts";
      const last = Number(sessionStorage.getItem(key) ?? "0");
      const now = Date.now();
      if (now - last > 15_000) {
        sessionStorage.setItem(key, String(now));
        window.location.reload();
      }
    } catch {}
  }, [error]);

  return (
    <html lang="id">
      <body
        style={{
          margin: 0,
          minHeight: "100svh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: "14px",
          padding: "24px",
          background: "#0a0a0a",
          color: "#ededed",
          fontFamily: "system-ui, -apple-system, sans-serif",
          textAlign: "center",
        }}
      >
        <h1 style={{ fontSize: "20px", fontWeight: 700, margin: 0 }}>Halaman gagal dimuat</h1>
        <p style={{ fontSize: "14px", color: "#a1a1a1", maxWidth: "400px", margin: 0 }}>
          {error?.message || "Silakan muat ulang halaman atau kembali ke halaman masuk."}
        </p>
        <div style={{ display: "flex", gap: "10px", marginTop: "6px" }}>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              height: "38px",
              padding: "0 16px",
              borderRadius: "6px",
              border: "none",
              background: "#ededed",
              color: "#000000",
              fontWeight: 600,
              fontSize: "14px",
              cursor: "pointer",
            }}
          >
            Muat ulang
          </button>
          <a
            href="/login"
            style={{
              display: "inline-flex",
              alignItems: "center",
              height: "38px",
              padding: "0 16px",
              borderRadius: "6px",
              border: "1px solid #2a2a2a",
              background: "#141414",
              color: "#ededed",
              fontWeight: 600,
              fontSize: "14px",
              textDecoration: "none",
            }}
          >
            Ke halaman masuk
          </a>
        </div>
      </body>
    </html>
  );
}
