"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { API_SECTIONS } from "./api-endpoints-data";

export function ApiDocsView({ panelName }: { panelName: string }) {
  const [activeId, setActiveId] = useState<string>("application");
  const [query, setQuery] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandAll, setExpandAll] = useState(false);
  const [openKeys, setOpenKeys] = useState<Record<string, boolean>>({
    "GET-/api/application/users": true,
    "GET-/api/client": true,
    "GET-/api/reseller/balance": true,
  });

  const filteredSections = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return API_SECTIONS;
    return API_SECTIONS.map((sec) => ({
      ...sec,
      endpoints: sec.endpoints.filter(
        (ep) =>
          ep.path.toLowerCase().includes(q) ||
          ep.summary.toLowerCase().includes(q) ||
          ep.method.toLowerCase().includes(q) ||
          ep.result.toLowerCase().includes(q),
      ),
    })).filter((sec) => sec.endpoints.length > 0);
  }, [query]);

  async function copyCode(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {}
  }

  function isEndpointOpen(key: string) {
    return expandAll || Boolean(openKeys[key]);
  }

  function toggleEndpoint(key: string) {
    if (expandAll) {
      setExpandAll(false);
      setOpenKeys({ [key]: false });
      return;
    }
    setOpenKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  return (
    <div className="arj-docs min-h-screen">
      <style>{`
        .arj-docs {
          --d-bg: #ffffff;
          --d-fg: #000000;
          --d-mut: #666666;
          --d-line: #eaeaea;
          --d-soft: #fafafa;
          --d-inv-bg: #000000;
          --d-inv-fg: #ffffff;
          background: var(--d-bg);
          color: var(--d-fg);
          -webkit-font-smoothing: antialiased;
        }
        @media (prefers-color-scheme: dark) {
          :root:not(.light) .arj-docs {
            --d-bg: #000000;
            --d-fg: #ededed;
            --d-mut: #a1a1a1;
            --d-line: #2a2a2a;
            --d-soft: #0d0d0d;
            --d-inv-bg: #ededed;
            --d-inv-fg: #000000;
          }
        }
        :root.dark .arj-docs {
          --d-bg: #000000;
          --d-fg: #ededed;
          --d-mut: #a1a1a1;
          --d-line: #2a2a2a;
          --d-soft: #0d0d0d;
          --d-inv-bg: #ededed;
          --d-inv-fg: #000000;
        }
      `}</style>

      {/* Header */}
      <header
        className="sticky top-0 z-20"
        style={{ background: "var(--d-bg)", borderBottom: "1px solid var(--d-line)" }}
      >
        <div className="mx-auto flex h-14 max-w-[1120px] items-center justify-between gap-4 px-5">
          <div className="flex items-center gap-6">
            <Link
              href={"/landing" as never}
              className="text-[17px] font-extrabold tracking-[-0.02em] no-underline"
              style={{ color: "var(--d-fg)" }}
            >
              {panelName}
            </Link>
            <span className="text-xs font-mono" style={{ color: "var(--d-mut)" }}>
              /docs
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href={"/api/v1" as never}
              className="inline-flex h-9 items-center rounded-[6px] px-3 text-xs font-semibold no-underline"
              style={{ border: "1px solid var(--d-line)", color: "var(--d-fg)" }}
            >
              OpenAPI v1
            </Link>
            <Link
              href="/login"
              className="inline-flex h-9 items-center rounded-[6px] px-3.5 text-xs font-semibold no-underline"
              style={{ background: "var(--d-inv-bg)", color: "var(--d-inv-fg)" }}
            >
              Masuk panel
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1120px] gap-8 px-5 py-10 md:grid-cols-12">
        {/* Sidebar */}
        <aside className="space-y-3 md:col-span-3">
          <div>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari endpoint..."
              aria-label="Cari endpoint"
              className="h-9 w-full rounded-[6px] px-3 text-xs outline-none"
              style={{
                border: "1px solid var(--d-line)",
                background: "var(--d-soft)",
                color: "var(--d-fg)",
              }}
            />
          </div>
          <button
            type="button"
            onClick={() => setExpandAll((v) => !v)}
            className="h-8 w-full cursor-pointer rounded-[6px] px-3 text-left text-xs font-medium"
            style={{
              border: "1px solid var(--d-line)",
              background: "var(--d-bg)",
              color: "var(--d-fg)",
            }}
          >
            {expandAll ? "Tutup semua result" : "Buka semua result"}
          </button>
          <nav className="space-y-1">
            {API_SECTIONS.map((s) => (
              <a
                key={s.id}
                href={`#${s.id}`}
                onClick={() => setActiveId(s.id)}
                className="block rounded-[6px] px-3 py-2 text-xs font-medium no-underline transition-colors"
                style={{
                  background: activeId === s.id ? "var(--d-soft)" : "transparent",
                  color: activeId === s.id ? "var(--d-fg)" : "var(--d-mut)",
                  border: activeId === s.id ? "1px solid var(--d-line)" : "1px solid transparent",
                }}
              >
                {s.title}
              </a>
            ))}
          </nav>
        </aside>

        {/* Main Docs */}
        <main className="space-y-12 md:col-span-9">
          <div className="pb-6" style={{ borderBottom: "1px solid var(--d-line)" }}>
            <h1 className="m-0 text-3xl font-extrabold tracking-[-0.03em]">
              Referensi API {panelName}
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed" style={{ color: "var(--d-mut)" }}>
              Dokumentasi seluruh endpoint REST beserta contoh payload dan result JSON untuk Pterodactyl v1 (Application &amp; Client), Reseller API, Plugin Bridge bertanda tangan HMAC, dan OpenAPI v1. Klik endpoint mana saja untuk melihat contoh result.
            </p>
          </div>

          {filteredSections.map((section) => (
            <section key={section.id} id={section.id} className="space-y-4 scroll-mt-20">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="m-0 text-xl font-bold tracking-[-0.02em]">{section.title}</h2>
                <code
                  className="rounded px-2 py-1 text-[11px] font-mono"
                  style={{ border: "1px solid var(--d-line)", background: "var(--d-soft)" }}
                >
                  {section.auth}
                </code>
              </div>
              <p className="m-0 text-sm leading-relaxed" style={{ color: "var(--d-mut)" }}>
                {section.description}
              </p>

              {/* cURL block */}
              <div
                className="overflow-hidden rounded-[8px]"
                style={{ border: "1px solid var(--d-line)", background: "var(--d-soft)" }}
              >
                <div
                  className="flex items-center justify-between px-4 py-2 text-[11px] font-mono"
                  style={{ borderBottom: "1px solid var(--d-line)", color: "var(--d-mut)" }}
                >
                  <span>Contoh permintaan</span>
                  <button
                    type="button"
                    onClick={() => void copyCode(section.id, section.curlExample)}
                    className="cursor-pointer bg-transparent border-0 text-[11px] font-semibold"
                    style={{ color: "var(--d-fg)" }}
                  >
                    {copiedId === section.id ? "Tersalin" : "Salin"}
                  </button>
                </div>
                <pre className="m-0 overflow-x-auto p-4 font-mono text-xs leading-relaxed">
                  {section.curlExample}
                </pre>
              </div>

              {/* Endpoint table */}
              <div
                className="overflow-hidden rounded-[8px]"
                style={{ border: "1px solid var(--d-line)" }}
              >
                {section.endpoints.map((ep, idx) => {
                  const key = `${ep.method}-${ep.path}`;
                  const open = isEndpointOpen(key);
                  return (
                    <div
                      key={key}
                      style={{
                        borderTop: idx > 0 ? "1px solid var(--d-line)" : "none",
                        background: "var(--d-bg)",
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => toggleEndpoint(key)}
                        aria-expanded={open}
                        className="flex w-full cursor-pointer flex-col gap-1 border-0 bg-transparent px-4 py-3 text-left sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                        style={{ color: "var(--d-fg)" }}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="inline-block w-14 shrink-0 rounded px-1.5 py-0.5 text-center font-mono text-[10px] font-bold"
                            style={{
                              border: "1px solid var(--d-line)",
                              background: "var(--d-soft)",
                              color: "var(--d-fg)",
                            }}
                          >
                            {ep.method}
                          </span>
                          <code className="truncate font-mono text-xs" style={{ color: "var(--d-fg)" }}>
                            {ep.path}
                          </code>
                        </div>
                        <div className="flex items-center gap-2 sm:justify-end">
                          <span className="text-xs sm:text-right" style={{ color: "var(--d-mut)" }}>
                            {ep.summary}
                          </span>
                          <span
                            className="shrink-0 font-mono text-[11px]"
                            style={{ color: "var(--d-mut)" }}
                          >
                            {open ? "−" : "+"}
                          </span>
                        </div>
                      </button>

                      {open && (
                        <div
                          className="space-y-3 px-4 py-3"
                          style={{
                            borderTop: "1px solid var(--d-line)",
                            background: "var(--d-soft)",
                          }}
                        >
                          {ep.body && (
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[11px] font-mono" style={{ color: "var(--d-mut)" }}>
                                <span>Request Body</span>
                                <button
                                  type="button"
                                  onClick={() => void copyCode(`${key}-body`, ep.body!)}
                                  className="cursor-pointer border-0 bg-transparent text-[11px] font-semibold"
                                  style={{ color: "var(--d-fg)" }}
                                >
                                  {copiedId === `${key}-body` ? "Tersalin" : "Salin"}
                                </button>
                              </div>
                              <pre
                                className="m-0 overflow-x-auto rounded-[6px] p-3 font-mono text-xs leading-relaxed"
                                style={{ border: "1px solid var(--d-line)", background: "var(--d-bg)" }}
                              >
                                {ep.body}
                              </pre>
                            </div>
                          )}

                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px] font-mono" style={{ color: "var(--d-mut)" }}>
                              <span>Contoh Result</span>
                              <button
                                type="button"
                                onClick={() => void copyCode(`${key}-res`, ep.result)}
                                className="cursor-pointer border-0 bg-transparent text-[11px] font-semibold"
                                style={{ color: "var(--d-fg)" }}
                              >
                                {copiedId === `${key}-res` ? "Tersalin" : "Salin"}
                              </button>
                            </div>
                            <pre
                              className="m-0 overflow-x-auto rounded-[6px] p-3 font-mono text-xs leading-relaxed"
                              style={{ border: "1px solid var(--d-line)", background: "var(--d-bg)" }}
                            >
                              {ep.result}
                            </pre>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </main>
      </div>
    </div>
  );
}
