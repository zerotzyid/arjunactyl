"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "@tanstack/react-query";
import { orpc } from "@/utils/orpc";
import { toast } from "sonner";
import { CheckCircle2, AlertTriangle, Wrench, Rss, FileCode2, Download } from "lucide-react";

const STATUS_META: Record<string, { label: string; pill: string; dot: string }> = {
  operational: {
    label: "Operasional",
    pill: "bg-[#3B82F6]/15 text-[#2563EB] dark:text-[#60A5FA]",
    dot: "bg-[#3B82F6]",
  },
  degraded: {
    label: "Terdegradasi",
    pill: "bg-muted text-muted-foreground",
    dot: "bg-[#A3A3A3]",
  },
  partial_outage: {
    label: "Gangguan sebagian",
    pill: "border border-danger-border bg-danger-bg text-danger-foreground",
    dot: "bg-[#EF4444]",
  },
  major_outage: {
    label: "Gangguan besar",
    pill: "border border-danger-border bg-danger-bg text-danger-foreground",
    dot: "bg-[#EF4444]",
  },
  maintenance: {
    label: "Pemeliharaan",
    pill: "bg-muted text-muted-foreground",
    dot: "bg-[#737373]",
  },
};

export default function PublicStatusPage() {
  const { data, isLoading } = useQuery({
    ...orpc.statusPage.getPublic.queryOptions(),
    refetchInterval: 30_000,
  });

  const [subChannel, setSubChannel] = useState<"email" | "telegram" | "whatsapp">("whatsapp");
  const [subTarget, setSubTarget] = useState("");

  const subMutation = useMutation({
    ...orpc.statusPage.subscribe.mutationOptions(),
    onSuccess: () => {
      toast.success("Berhasil berlangganan pembaruan status layanan.");
      setSubTarget("");
    },
    onError: () => {
      toast.error("Gagal mendaftarkan langganan status.");
    },
  });

  const overallMeta = STATUS_META[data?.overall ?? "operational"] ?? STATUS_META.operational!;

  return (
    <main className="min-h-svh bg-background text-foreground">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-5 py-8">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-5">
          <div>
            <Link href="/" className="text-lg font-bold tracking-tight text-foreground">
              arjunactyl
            </Link>
            <h1 className="mt-1 text-2xl font-bold tracking-tight">Status Layanan</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <a
              href="/api/status/feed.json"
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-border bg-card px-3 text-muted-foreground transition-colors hover:text-foreground"
            >
              <FileCode2 className="h-3.5 w-3.5" />
              JSON
            </a>
            <a
              href="/api/status/feed.xml"
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-border bg-card px-3 text-muted-foreground transition-colors hover:text-foreground"
            >
              <Rss className="h-3.5 w-3.5" />
              RSS
            </a>
            <a
              href="/api/status/export"
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-border bg-card px-3 text-muted-foreground transition-colors hover:text-foreground"
            >
              <Download className="h-3.5 w-3.5" />
              Ekspor Statis
            </a>
          </div>
        </header>

        {/* Overall banner */}
        <section className="flex items-center justify-between gap-4 rounded-xl border border-border bg-card p-5">
          <div className="flex items-center gap-3">
            {data?.overall === "operational" ? (
              <CheckCircle2 className="h-6 w-6 text-[#3B82F6]" />
            ) : data?.overall === "maintenance" ? (
              <Wrench className="h-6 w-6 text-muted-foreground" />
            ) : (
              <AlertTriangle className="h-6 w-6 text-danger-foreground" />
            )}
            <div>
              <p className="text-base font-semibold">
                {data?.overall === "operational"
                  ? "Semua sistem berjalan normal"
                  : "Ada pembaruan status layanan"}
              </p>
              <p className="text-xs text-muted-foreground">
                Pembaruan otomatis setiap 30 detik · Waktu Indonesia Barat (WIB)
              </p>
            </div>
          </div>
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${overallMeta.pill}`}>
            {overallMeta.label}
          </span>
        </section>

        {/* Components + 90-day bar */}
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            Komponen Layanan
          </h2>
          {isLoading ? (
            <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
              Memuat status komponen…
            </div>
          ) : (
            <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
              {(data?.components ?? []).map((comp) => {
                const meta = STATUS_META[comp.status] ?? STATUS_META.operational!;
                return (
                  <div key={comp.id} className="flex flex-col gap-2.5 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <span className={`h-2.5 w-2.5 rounded-full ${meta.dot}`} />
                        <span className="text-sm font-semibold">{comp.name}</span>
                      </div>
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${meta.pill}`}>
                        {meta.label}
                      </span>
                    </div>
                    {comp.description && (
                      <p className="text-xs text-muted-foreground">{comp.description}</p>
                    )}
                    {/* 90-day uptime strip */}
                    <div className="flex items-center gap-0.5 pt-1" aria-label="Riwayat 90 hari">
                      {Array.from({ length: 45 }).map((_, i) => (
                        <span
                          key={i}
                          className={`h-3 flex-1 rounded-[2px] ${
                            i === 44 && comp.status !== "operational"
                              ? meta.dot
                              : "bg-[#3B82F6]/70"
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Scheduled Maintenance */}
        {(data?.maintenances?.length ?? 0) > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              Jadwal Pemeliharaan
            </h2>
            <div className="flex flex-col gap-3">
              {data!.maintenances.map((m) => (
                <div key={m.id} className="rounded-xl border border-border bg-card p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold">{m.title}</p>
                    <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                      {m.status}
                    </span>
                  </div>
                  {m.description && (
                    <p className="mt-1 text-xs text-muted-foreground">{m.description}</p>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Incidents Timeline */}
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            Riwayat Insiden
          </h2>
          {(data?.incidents?.length ?? 0) === 0 ? (
            <div className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">
              Belum ada insiden yang tercatat.
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {data!.incidents.map((inc) => (
                <div key={inc.id} className="rounded-xl border border-border bg-card p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold">{inc.title}</p>
                    <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-foreground">
                      {inc.status}
                    </span>
                  </div>
                  <div className="mt-3 space-y-2 border-l border-border pl-3">
                    {(inc.updates ?? []).map((u, idx) => (
                      <div key={idx} className="text-xs">
                        <span className="font-semibold text-foreground">{u.status}</span>
                        <span className="text-muted-foreground"> — {u.message}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Subscribe */}
        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="text-sm font-semibold">Berlangganan Pembaruan Status</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Terima kabar otomatis jika terjadi gangguan atau pemeliharaan terjadwal.
          </p>
          <form
            className="mt-3 flex flex-col gap-2 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              if (!subTarget.trim()) return;
              subMutation.mutate({ channel: subChannel, target: subTarget.trim() });
            }}
          >
            <select
              value={subChannel}
              onChange={(e) => setSubChannel(e.target.value as "email" | "telegram" | "whatsapp")}
              className="h-10 rounded-[10px] border border-border bg-background px-3 text-sm text-foreground"
            >
              <option value="whatsapp">WhatsApp</option>
              <option value="telegram">Telegram Chat ID</option>
              <option value="email">Email</option>
            </select>
            <input
              type="text"
              value={subTarget}
              onChange={(e) => setSubTarget(e.target.value)}
              placeholder={
                subChannel === "whatsapp"
                  ? "6281234567890"
                  : subChannel === "email"
                    ? "kamu@contoh.com"
                    : "123456789"
              }
              className="h-10 flex-1 rounded-[10px] border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-ring"
            />
            <button
              type="submit"
              disabled={subMutation.isPending || !subTarget.trim()}
              className="h-10 rounded-[10px] bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-40"
            >
              Langganan
            </button>
          </form>
        </section>

        <footer className="pt-2 text-center text-xs text-muted-foreground">
          Tema Nusantara · berbasis Struxa (MIT)
        </footer>
      </div>
    </main>
  );
}
