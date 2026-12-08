"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { orpc } from "@/utils/orpc";
import { formatCurrency } from "@/lib/format";

const CURL_SNIPPETS = {
  app: {
    label: "Application API",
    code: `curl https://panel.contoh.id/api/application/users \\
  -H "Authorization: Bearer $APP_KEY" \\
  -H "Accept: application/json"`,
  },
  cli: {
    label: "Client API",
    code: `curl https://panel.contoh.id/api/client/servers/$ID/power \\
  -X POST \\
  -H "Authorization: Bearer $CLIENT_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"signal":"restart"}'`,
  },
  plg: {
    label: "Plugin Bridge",
    code: `curl https://panel.contoh.id/api/plugins/$PLUGIN_ID/status \\
  -H "Authorization: Bearer $CLIENT_KEY"

# diteruskan ke webhook plugin dengan header:
#   X-Arjuna-Signature: HMAC-SHA256
#   X-Arjuna-User, X-Arjuna-Role`,
  },
} as const;

export function LandingView() {
  const { data: cfg } = useQuery(orpc.landing.getConfig.queryOptions());
  const { data: plans = [] } = useQuery(orpc.landing.listPublicPlans.queryOptions());
  const { data: nodeList = [] } = useQuery(orpc.landing.listPublicNodes.queryOptions());
  const { data: branding } = useQuery(orpc.settings.getBranding.queryOptions());

  const panelName = branding?.appName || "arjunactyl";

  const [selectedPlanIdx, setSelectedPlanIdx] = useState(0);
  const [selectedNodeIdx, setSelectedNodeIdx] = useState(0);
  const [configured, setConfigured] = useState(false);
  const [apiTab, setApiTab] = useState<keyof typeof CURL_SNIPPETS>("app");
  const [copyLabel, setCopyLabel] = useState("Salin");

  const activePlan = plans[selectedPlanIdx] ?? plans[0];
  const activeLimits = (activePlan?.resourceLimits ?? {}) as {
    memory?: number;
    cpu?: number;
    disk?: number;
  };
  const activePrice = activePlan?.prices?.[0];
  const activePriceText =
    activePlan && activePrice
      ? formatCurrency(activePrice.priceCents, activePlan.currency)
      : "Hubungi admin";

  const activeNode = nodeList[selectedNodeIdx] ?? nodeList[0];

  const deploySnippet = activePlan
    ? `$ arjunactyl deploy \\\n    --paket="${activePlan.name}" \\\n    --node=${activeNode ? activeNode.locationShort || activeNode.name : "otomatis"}\n\n  RAM      ${activeLimits.memory ?? 0} MB\n  CPU      ${activeLimits.cpu ?? 0}%\n  NVMe     ${activeLimits.disk ?? 0} MB\n  Node     ${activeNode ? `${activeNode.name} (${activeNode.locationShort || "aktif"})` : "Menunggu node aktif"}\n  Harga    ${activePriceText}${activePrice ? ` / ${activePrice.duration}` : ""}\n\n  Aktif otomatis setelah pembayaran.`
    : `$ arjunactyl deploy\n\n  Belum ada paket publik tersedia.\n  Tambahkan paket dari menu Admin > Billing.`;

  async function handleCopyCurl() {
    try {
      await navigator.clipboard.writeText(CURL_SNIPPETS[apiTab].code);
      setCopyLabel("Tersalin");
    } catch {
      setCopyLabel("Gagal menyalin");
    }
    setTimeout(() => setCopyLabel("Salin"), 1500);
  }

  return (
    <div className="arj-landing min-h-screen overflow-x-clip">
      <style>{`
        .arj-landing {
          --l-bg: #ffffff;
          --l-fg: #000000;
          --l-mut: #666666;
          --l-line: #eaeaea;
          --l-soft: #fafafa;
          --l-ok: #0a8f4d;
          --l-inv-bg: #000000;
          --l-inv-fg: #ffffff;
          --l-code: #fafafa;
          background: var(--l-bg);
          color: var(--l-fg);
          -webkit-font-smoothing: antialiased;
        }
        @media (prefers-color-scheme: dark) {
          :root:not(.light) .arj-landing {
            --l-bg: #000000;
            --l-fg: #ededed;
            --l-mut: #a1a1a1;
            --l-line: #2a2a2a;
            --l-soft: #0d0d0d;
            --l-ok: #3ddc84;
            --l-inv-bg: #ededed;
            --l-inv-fg: #000000;
            --l-code: #0d0d0d;
          }
        }
        :root.dark .arj-landing {
          --l-bg: #000000;
          --l-fg: #ededed;
          --l-mut: #a1a1a1;
          --l-line: #2a2a2a;
          --l-soft: #0d0d0d;
          --l-ok: #3ddc84;
          --l-inv-bg: #ededed;
          --l-inv-fg: #000000;
          --l-code: #0d0d0d;
        }
        .arj-wrap { max-width: 1080px; margin: 0 auto; padding-left: 20px; padding-right: 20px; }
        .arj-mut { color: var(--l-mut); }
        .arj-bd { border: 1px solid var(--l-line); }
        .arj-bt { border-top: 1px solid var(--l-line); }
        .arj-bb { border-bottom: 1px solid var(--l-line); }
        .arj-bl { border-left: 1px solid var(--l-line); }
        .arj-grid-bg {
          background-image: linear-gradient(var(--l-line) 1px, transparent 1px),
            linear-gradient(90deg, var(--l-line) 1px, transparent 1px);
          background-size: 64px 64px;
          background-position: -1px -1px;
        }
        .arj-btn {
          display: inline-flex; align-items: center; justify-content: center;
          height: 40px; padding: 0 16px; border-radius: 6px;
          font-weight: 600; font-size: 14px;
          border: 1px solid var(--l-line); background: var(--l-bg); color: var(--l-fg);
          cursor: pointer; text-decoration: none;
        }
        .arj-btn.pri { background: var(--l-inv-bg); color: var(--l-inv-fg); border-color: var(--l-inv-bg); }
        .arj-opt {
          border: 1px solid var(--l-line); background: var(--l-bg); color: var(--l-fg);
          border-radius: 6px; padding: 8px 12px; font-weight: 600; font-size: 13px;
          cursor: pointer; text-align: left;
        }
        .arj-opt[aria-pressed="true"] { border-color: var(--l-fg); box-shadow: inset 0 0 0 1px var(--l-fg); }
        .arj-opt:disabled { color: var(--l-mut); cursor: not-allowed; background: var(--l-soft); }
        .arj-tab {
          background: none; border: 0; border-bottom: 2px solid transparent;
          color: var(--l-mut); padding: 10px 14px; font-weight: 600; font-size: 13px; cursor: pointer;
        }
        .arj-tab[aria-selected="true"] { color: var(--l-fg); border-color: var(--l-fg); }
        .arj-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--l-ok); display: inline-block; }
        .arj-faq { border-top: 1px solid var(--l-line); }
        .arj-faq:last-child { border-bottom: 1px solid var(--l-line); }
        .arj-faq summary {
          cursor: pointer; padding: 18px 0; font-weight: 600; list-style: none;
          display: flex; justify-content: space-between; gap: 16px;
        }
        .arj-faq summary::-webkit-details-marker { display: none; }
        .arj-faq summary::after { content: '+'; color: var(--l-mut); font-weight: 400; }
        .arj-faq[open] summary::after { content: '\\2212'; }
        .arj-btn:focus-visible, .arj-opt:focus-visible, .arj-tab:focus-visible, .arj-faq summary:focus-visible, .arj-landing a:focus-visible {
          outline: 2px solid var(--l-fg); outline-offset: 2px;
        }
        @media (prefers-reduced-motion: no-preference) {
          .arj-rise { animation: arj-rise .45s ease both; }
          @keyframes arj-rise { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
        }
      `}</style>

      {/* 1. Sticky Navbar */}
      <header className="arj-bb sticky top-0 z-20" style={{ background: "var(--l-bg)" }}>
        <div className="arj-wrap flex h-14 items-center justify-between">
          <Link
            href={"/landing" as never}
            className="text-[17px] font-extrabold tracking-[-0.02em] no-underline"
            style={{ color: "var(--l-fg)" }}
          >
            {panelName}
          </Link>
          <nav className="hidden md:flex gap-7 text-sm font-medium arj-mut">
            <a href="#paket" className="hover:opacity-80">Paket</a>
            <a href="#api" className="hover:opacity-80">API dan Plugin</a>
            <a href="#node" className="hover:opacity-80">Node</a>
            <a href="#faq" className="hover:opacity-80">FAQ</a>
          </nav>
          <div className="flex gap-2">
            <Link href="/login" className="arj-btn hidden sm:inline-flex">
              Masuk
            </Link>
            <a href="#paket" className="arj-btn pri">
              Mulai deploy
            </a>
          </div>
        </div>
      </header>

      <main>
        {/* 2. Hero + Configurator */}
        <section className="arj-grid-bg arj-bb">
          <div className="arj-wrap py-[72px]">
            <div style={{ maxWidth: 720, background: "var(--l-bg)", padding: "4px 0" }}>
              <h1
                className="m-0 font-extrabold"
                style={{ fontSize: "clamp(36px, 6vw, 64px)", lineHeight: 1.04, letterSpacing: "-0.04em" }}
              >
                {cfg?.heroTitle || "Server bot dan game, aktif dalam 5 detik setelah bayar."}
              </h1>
              <p className="arj-mut my-5 mb-7 max-w-[560px] text-[18px] leading-[1.6]">
                {cfg?.heroSubtitle ||
                  "Pilih paket, bayar lewat QRIS, panel Pterodactyl langsung jadi. Upgrade RAM dan reinstall bisa dilakukan sendiri dari dashboard."}
              </p>
              <div className="flex flex-wrap gap-3">
                <a href="#paket" className="arj-btn pri">
                  {cfg?.primaryCtaText || "Deploy sekarang"}
                </a>
                <Link href={"/docs" as never} className="arj-btn">
                  Lihat dokumentasi API
                </Link>
              </div>
            </div>

            <div
              className="arj-bd arj-rise mt-14 overflow-hidden rounded-[8px]"
              style={{ background: "var(--l-bg)" }}
            >
              <div className="grid md:grid-cols-2">
                <div className="p-6">
                  <div className="text-[14px] font-semibold">Paket</div>
                  <div className="mt-2.5 mb-5 grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {plans.length > 0 ? (
                      plans.slice(0, 3).map((plan, idx) => {
                        const lim = (plan.resourceLimits ?? {}) as { memory?: number };
                        const pr = plan.prices?.[0];
                        return (
                          <button
                            key={plan.id}
                            type="button"
                            className="arj-opt"
                            aria-pressed={idx === selectedPlanIdx}
                            onClick={() => {
                              setSelectedPlanIdx(idx);
                              setConfigured(true);
                            }}
                          >
                            {lim.memory ? `${lim.memory} MB` : plan.name}
                            <br />
                            <span className="arj-mut font-medium">
                              {pr ? formatCurrency(pr.priceCents, plan.currency) : "Hubungi"}
                            </span>
                          </button>
                        );
                      })
                    ) : (
                      <div className="col-span-3 text-[13px] arj-mut">Belum ada paket publik.</div>
                    )}
                  </div>

                  <div className="text-[14px] font-semibold">Lokasi node</div>
                  <div className="mt-2.5 grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {nodeList.length > 0 ? (
                      nodeList.map((n, idx) => (
                        <button
                          key={n.id}
                          type="button"
                          className="arj-opt"
                          disabled={n.maintenanceMode}
                          aria-pressed={idx === selectedNodeIdx && !n.maintenanceMode}
                          onClick={() => {
                            setSelectedNodeIdx(idx);
                            setConfigured(true);
                          }}
                        >
                          {n.locationName || n.name}
                          <br />
                          <span className="arj-mut font-medium">
                            {n.maintenanceMode ? "Segera" : "Aktif"}
                          </span>
                        </button>
                      ))
                    ) : (
                      <button type="button" className="arj-opt" disabled>
                        Node default
                        <br />
                        <span className="arj-mut font-medium">Segera</span>
                      </button>
                    )}
                  </div>
                </div>

                <div
                  className="arj-bt md:border-t-0 md:border-l flex flex-col"
                  style={{ background: "var(--l-code)", borderColor: "var(--l-line)" }}
                >
                  <div className="arj-bb flex items-center justify-between px-5 py-2.5 text-xs">
                    <span className="font-mono arj-mut">deploy.sh</span>
                    <span>
                      <span className="arj-dot" />{" "}
                      <span className="font-semibold">
                        {configured ? "Dikonfigurasi" : "Siap"}
                      </span>
                    </span>
                  </div>
                  <pre className="m-0 flex-1 overflow-x-auto p-5 font-mono text-[12.5px] leading-[1.7]">
                    {deploySnippet}
                  </pre>
                  <div className="arj-bt flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                    <span className="arj-mut text-[13px]">QRIS, saldo akun, dan transfer</span>
                    <Link
                      href={(cfg?.primaryCtaHref || "/billing") as never}
                      className="arj-btn pri"
                    >
                      {activePlan
                        ? `Pesan ${activePlan.name} (${activePriceText})`
                        : "Buka halaman billing"}
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Paket */}
        <section id="paket" className="arj-bb">
          <div className="arj-wrap py-20">
            <h2
              className="m-0 mb-2 font-extrabold"
              style={{ fontSize: 32, letterSpacing: "-0.03em" }}
            >
              Paket server siap deploy
            </h2>
            <p className="arj-mut m-0 mb-8 max-w-[520px]">
              Semua paket memakai storage NVMe, isolasi kontainer Wings, dan upgrade sumber daya langsung dari dashboard.
            </p>
            <div className="arj-bd grid md:grid-cols-3 overflow-hidden rounded-[8px]">
              {plans.length > 0 ? (
                plans.slice(0, 6).map((plan, idx) => {
                  const lim = (plan.resourceLimits ?? {}) as {
                    memory?: number;
                    cpu?: number;
                    disk?: number;
                  };
                  const pr = plan.prices?.[0];
                  const isMiddle = idx === 1;
                  return (
                    <div
                      key={plan.id}
                      className={`p-6 ${idx > 0 ? "arj-bt md:border-t-0 md:border-l" : ""}`}
                      style={{ borderColor: "var(--l-line)" }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="m-0 text-[18px] font-bold">{plan.name}</h3>
                        {isMiddle && (
                          <span
                            className="font-mono text-xs rounded px-1.5 py-0.5"
                            style={{ border: "1px solid var(--l-fg)" }}
                          >
                            Populer
                          </span>
                        )}
                      </div>
                      <p className="arj-mut mt-2 mb-4 min-h-[44px] text-sm leading-[1.6]">
                        {plan.description || "Sumber daya terdedikasi untuk bot dan server game."}
                      </p>
                      <div className="text-[30px] font-extrabold tracking-[-0.03em]">
                        {pr ? formatCurrency(pr.priceCents, plan.currency) : "Hubungi admin"}
                        {pr && (
                          <span className="arj-mut text-sm font-medium"> / {pr.duration}</span>
                        )}
                      </div>
                      <dl className="my-5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                        <dt className="arj-mut">RAM</dt>
                        <dd className="m-0 text-right font-mono">{lim.memory ?? 0} MB</dd>
                        <dt className="arj-mut">CPU</dt>
                        <dd className="m-0 text-right font-mono">{lim.cpu ?? 0}%</dd>
                        <dt className="arj-mut">NVMe</dt>
                        <dd className="m-0 text-right font-mono">{lim.disk ?? 0} MB</dd>
                      </dl>
                      <Link
                        href={"/billing" as never}
                        className={`arj-btn w-full ${isMiddle ? "pri" : ""}`}
                      >
                        Deploy {plan.name}
                      </Link>
                    </div>
                  );
                })
              ) : (
                <div className="p-6 text-sm arj-mut">Belum ada paket server yang dipublikasikan.</div>
              )}
            </div>
          </div>
        </section>

        {/* 4. API dan Plugin */}
        <section id="api" className="arj-bb" style={{ background: "var(--l-soft)" }}>
          <div className="arj-wrap py-20">
            <div className="grid gap-10 md:grid-cols-5">
              <div className="md:col-span-2">
                <h2
                  className="m-0 mb-3 font-extrabold"
                  style={{ fontSize: 32, letterSpacing: "-0.03em" }}
                >
                  Plugin Pelican dan Blueprint tersambung otomatis
                </h2>
                <p className="arj-mut m-0 mb-4 leading-[1.7]">
                  Unggah plugin, {panelName} membaca <span className="font-mono text-[13px]">plugin.json</span> atau{" "}
                  <span className="font-mono text-[13px]">conf.yml</span>, memasang menu di sidebar, lalu membuat jalur webhook bridge berikut tanda tangan HMAC. Tidak perlu restart panel.
                </p>
                <p className="arj-mut m-0 leading-[1.7]">
                  API Application dan Client mengikuti format Pterodactyl, sehingga bot dan skrip lama tetap berjalan.
                </p>
              </div>
              <div
                className="md:col-span-3 arj-bd overflow-hidden rounded-[8px]"
                style={{ background: "var(--l-bg)" }}
              >
                <div className="arj-bb flex flex-wrap" role="tablist" aria-label="Contoh permintaan API">
                  {(Object.keys(CURL_SNIPPETS) as Array<keyof typeof CURL_SNIPPETS>).map((key) => (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={apiTab === key}
                      className="arj-tab"
                      onClick={() => setApiTab(key)}
                    >
                      {CURL_SNIPPETS[key].label}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="arj-tab ml-auto"
                    aria-label="Salin perintah"
                    onClick={() => void handleCopyCurl()}
                  >
                    {copyLabel}
                  </button>
                </div>
                <pre className="m-0 overflow-x-auto p-5 font-mono text-[12.5px] leading-[1.7]">
                  {CURL_SNIPPETS[apiTab].code}
                </pre>
              </div>
            </div>
          </div>
        </section>

        {/* 5. Fitur (4+2, 2+4) */}
        <section className="arj-bb">
          <div className="arj-wrap py-20">
            <h2
              className="m-0 mb-8 font-extrabold"
              style={{ fontSize: 32, letterSpacing: "-0.03em" }}
            >
              Yang kamu dapat di dalam dashboard
            </h2>
            <div className="arj-bd grid md:grid-cols-6 overflow-hidden rounded-[8px]">
              <div className="p-6 md:col-span-4 arj-bb md:border-b-0">
                <h3 className="m-0 mb-2 text-[18px] font-bold">
                  {cfg?.features?.[0]?.title || "Kontrol penuh seperti Cloud VPS"}
                </h3>
                <p className="arj-mut m-0 max-w-[480px] leading-[1.7]">
                  {cfg?.features?.[0]?.description ||
                    "Atur resource, reinstall server, kelola subuser, schedule, backup, dan database kapan saja langsung dari dashboard."}
                </p>
              </div>
              <div
                className="p-6 md:col-span-2 arj-bb md:border-b-0 md:border-l"
                style={{ borderColor: "var(--l-line)" }}
              >
                <h3 className="m-0 mb-2 text-[18px] font-bold">
                  {cfg?.features?.[1]?.title || "Bridge plugin otomatis"}
                </h3>
                <p className="arj-mut m-0 leading-[1.7]">
                  {cfg?.features?.[1]?.description ||
                    "Dukungan paket .zip Pelican dan .blueprint Pterodactyl dengan verifikasi HMAC dan SSRF guard."}
                </p>
              </div>
              <div className="p-6 md:col-span-2 arj-bt">
                <h3 className="m-0 mb-2 text-[18px] font-bold">
                  {cfg?.features?.[2]?.title || "Pembayaran QRIS otomatis"}
                </h3>
                <p className="arj-mut m-0 leading-[1.7]">
                  {cfg?.features?.[2]?.description ||
                    "Satu saldo untuk semua layanan dengan fallback pembayaran langsung."}
                </p>
              </div>
              <div
                className="p-6 md:col-span-4 arj-bt md:border-l"
                style={{ borderColor: "var(--l-line)" }}
              >
                <h3 className="m-0 mb-2 text-[18px] font-bold">Console langsung dan manajemen file</h3>
                <p className="arj-mut m-0 max-w-[480px] leading-[1.7]">
                  Pantau CPU, RAM, dan disk secara langsung lewat WebSocket, lengkap dengan file manager web, kompresi arsip, dan SFTP.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 6. Status node */}
        <section id="node" className="arj-bb" style={{ background: "var(--l-soft)" }}>
          <div className="arj-wrap py-20">
            <h2
              className="m-0 mb-2 font-extrabold"
              style={{ fontSize: 32, letterSpacing: "-0.03em" }}
            >
              Status node
            </h2>
            <p className="arj-mut m-0 mb-7">
              Daftar node terdaftar di panel. Node dalam perawatan ditandai Segera.
            </p>
            <div
              className="arj-bd overflow-x-auto rounded-[8px]"
              style={{ background: "var(--l-bg)" }}
            >
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr>
                    <th className="px-4 py-3.5 text-left font-semibold">Lokasi</th>
                    <th className="px-4 py-3.5 text-left font-semibold">Wilayah</th>
                    <th className="px-4 py-3.5 text-left font-semibold">Status</th>
                    <th className="px-4 py-3.5 text-right font-mono font-semibold">Mode</th>
                  </tr>
                </thead>
                <tbody>
                  {nodeList.length > 0 ? (
                    nodeList.map((n) => (
                      <tr key={n.id} className="arj-bt">
                        <td className="px-4 py-3.5 font-semibold">{n.name}</td>
                        <td className="px-4 py-3.5 arj-mut">
                          {n.locationName || n.locationShort || "Utama"}
                        </td>
                        <td className="px-4 py-3.5">
                          {n.maintenanceMode ? (
                            <span className="arj-mut">Segera</span>
                          ) : (
                            <span>
                              <span className="arj-dot" /> Aktif
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono arj-mut">
                          {n.maintenanceMode ? "Perawatan" : "Online"}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr className="arj-bt">
                      <td colSpan={4} className="px-4 py-4 arj-mut">
                        Belum ada node yang ditambahkan.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* 7. Alur deploy (4 langkah) */}
        <section className="arj-bb">
          <div className="arj-wrap py-20">
            <h2
              className="m-0 mb-8 font-extrabold"
              style={{ fontSize: 32, letterSpacing: "-0.03em" }}
            >
              Dari bayar sampai bot online
            </h2>
            <ol className="arj-bd m-0 grid list-none overflow-hidden rounded-[8px] p-0 md:grid-cols-4">
              <li className="p-6">
                <div className="font-mono text-xs arj-mut">Langkah 1</div>
                <h3 className="my-1.5 font-bold">Pilih paket</h3>
                <p className="arj-mut m-0 text-sm leading-[1.6]">
                  Tentukan RAM, CPU, dan lokasi node.
                </p>
              </li>
              <li className="p-6 arj-bt md:border-t-0 md:border-l" style={{ borderColor: "var(--l-line)" }}>
                <div className="font-mono text-xs arj-mut">Langkah 2</div>
                <h3 className="my-1.5 font-bold">Bayar QRIS</h3>
                <p className="arj-mut m-0 text-sm leading-[1.6]">
                  Scan dari e-wallet atau mobile banking.
                </p>
              </li>
              <li className="p-6 arj-bt md:border-t-0 md:border-l" style={{ borderColor: "var(--l-line)" }}>
                <div className="font-mono text-xs arj-mut">Langkah 3</div>
                <h3 className="my-1.5 font-bold">Server dibuat</h3>
                <p className="arj-mut m-0 text-sm leading-[1.6]">
                  Provisioning otomatis begitu pembayaran terverifikasi.
                </p>
              </li>
              <li className="p-6 arj-bt md:border-t-0 md:border-l" style={{ borderColor: "var(--l-line)" }}>
                <div className="font-mono text-xs arj-mut">Langkah 4</div>
                <h3 className="my-1.5 font-bold">Unggah dan jalankan</h3>
                <p className="arj-mut m-0 text-sm leading-[1.6]">
                  Upload lewat file manager atau SFTP, lalu tekan Start.
                </p>
              </li>
            </ol>
          </div>
        </section>

        {/* 8. Perbandingan */}
        <section className="arj-bb" style={{ background: "var(--l-soft)" }}>
          <div className="arj-wrap py-20">
            <h2
              className="m-0 mb-7 font-extrabold"
              style={{ fontSize: 32, letterSpacing: "-0.03em" }}
            >
              Dibanding beli panel lewat chat
            </h2>
            <div
              className="arj-bd overflow-x-auto rounded-[8px]"
              style={{ background: "var(--l-bg)" }}
            >
              <table className="w-full min-w-[640px] border-collapse text-sm">
                <thead>
                  <tr>
                    <th className="px-4 py-3.5 text-left font-semibold" />
                    <th className="px-4 py-3.5 text-left font-semibold">{panelName}</th>
                    <th className="px-4 py-3.5 text-left font-semibold arj-mut">
                      Penjual panel manual
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="arj-bt">
                    <td className="px-4 py-3.5">Ubah spesifikasi</td>
                    <td className="px-4 py-3.5 font-semibold">Sendiri dari dashboard</td>
                    <td className="px-4 py-3.5 arj-mut">Chat admin setiap kali</td>
                  </tr>
                  <tr className="arj-bt">
                    <td className="px-4 py-3.5">Aktivasi server</td>
                    <td className="px-4 py-3.5 font-semibold">Otomatis setelah bayar</td>
                    <td className="px-4 py-3.5 arj-mut">Menunggu admin online</td>
                  </tr>
                  <tr className="arj-bt">
                    <td className="px-4 py-3.5">Pembayaran</td>
                    <td className="px-4 py-3.5 font-semibold">QRIS dan saldo akun 24 jam</td>
                    <td className="px-4 py-3.5 arj-mut">Transfer dan kirim bukti</td>
                  </tr>
                  <tr className="arj-bt">
                    <td className="px-4 py-3.5">Plugin panel</td>
                    <td className="px-4 py-3.5 font-semibold">Pelican dan Blueprint, tanpa restart</td>
                    <td className="px-4 py-3.5 arj-mut">Pasang manual lewat SSH</td>
                  </tr>
                  <tr className="arj-bt">
                    <td className="px-4 py-3.5">Kompatibilitas API</td>
                    <td className="px-4 py-3.5 font-semibold">Application dan Client API Pterodactyl</td>
                    <td className="px-4 py-3.5 arj-mut">Terbatas atau dimatikan</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* 9. FAQ */}
        <section id="faq" className="arj-bb">
          <div className="arj-wrap py-20" style={{ maxWidth: 760 }}>
            <h2
              className="m-0 mb-7 font-extrabold"
              style={{ fontSize: 32, letterSpacing: "-0.03em" }}
            >
              Pertanyaan umum
            </h2>
            <div>
              {(cfg?.faqs?.length
                ? cfg.faqs
                : [
                    {
                      question: "Berapa lama server aktif setelah pembayaran?",
                      answer:
                        "Server dibuat otomatis begitu gateway pembayaran atau saldo mengonfirmasi transaksi.",
                    },
                    {
                      question: "Bisakah saya memasang plugin Pelican atau Blueprint sendiri?",
                      answer:
                        "Bisa. Unggah arsip .zip atau .blueprint dari halaman admin, dan bridge webhook serta menu sidebar dibuat otomatis.",
                    },
                  ]
              ).map((faq, idx) => (
                <details key={idx} className="arj-faq">
                  <summary>{faq.question}</summary>
                  <p className="arj-mut m-0 pb-4 leading-[1.7]">{faq.answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* 10. CTA akhir */}
        <section>
          <div className="arj-wrap py-[88px] text-center">
            <h2
              className="m-0 mb-5 font-extrabold"
              style={{ fontSize: "clamp(28px, 4vw, 40px)", letterSpacing: "-0.03em" }}
            >
              Deploy server pertamamu hari ini
            </h2>
            <a href="#paket" className="arj-btn pri">
              Mulai deploy
            </a>
          </div>
        </section>
      </main>

      <footer className="arj-bt py-6">
        <div className="arj-wrap flex flex-wrap items-center justify-between gap-3 text-[13px]">
          <span className="arj-mut">&copy; 2026 {panelName}</span>
          <span className="arj-mut flex gap-4">
            <Link href="/login">Masuk</Link>
            <Link href="/register">Daftar</Link>
            <Link href={"/status" as never}>Status</Link>
          </span>
          <span>
            <span className="arj-dot" /> <span className="font-semibold">Semua sistem normal</span>
          </span>
        </div>
      </footer>
    </div>
  );
}
