"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { orpc } from "@/utils/orpc";

export default function ReportAbusePage() {
  const [reporterEmail, setReporterEmail] = useState("");
  const [targetIpOrDomain, setTargetIpOrDomain] = useState("");
  const [category, setCategory] = useState<"mining" | "spam" | "ddos" | "phishing" | "other">("spam");
  const [description, setDescription] = useState("");
  const [submittedId, setSubmittedId] = useState<string | null>(null);

  const reportMutation = useMutation({
    ...orpc.abuse.submitPublicReport.mutationOptions(),
    onSuccess: (res) => {
      setSubmittedId(res.id);
      toast.success("Laporan penyalahgunaan berhasil dikirim.");
    },
    onError: (err: Error) => {
      toast.error(err.message || "Gagal mengirim laporan.");
    },
  });

  return (
    <main className="flex min-h-svh items-center justify-center bg-background px-5 py-10 text-foreground">
      <div className="w-full max-w-lg rounded-xl border border-border bg-card p-6">
        <Link href="/" className="text-lg font-bold tracking-tight">
          arjunactyl
        </Link>
        <h1 className="mt-4 text-2xl font-bold">Laporkan Penyalahgunaan (Abuse)</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Laporkan spam, serangan DDoS, phishing, atau aktivitas ilegal dari node/domain layanan kami.
        </p>

        {submittedId ? (
          <div className="mt-6 rounded-xl border border-[#3B82F6]/30 bg-[#3B82F6]/10 p-4 text-sm">
            <p className="font-semibold">Laporan diterima</p>
            <p className="mt-1 text-xs text-muted-foreground">
              ID Tiket: <span className="font-mono">{submittedId}</span>. Tim operator akan meninjau bukti yang kamu kirim.
            </p>
          </div>
        ) : (
          <form
            className="mt-6 flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              reportMutation.mutate({
                reporterEmail,
                targetIpOrDomain,
                category,
                description,
              });
            }}
          >
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium">Email Pelapor</label>
              <input
                type="email"
                required
                value={reporterEmail}
                onChange={(e) => setReporterEmail(e.target.value)}
                placeholder="abuse-reporter@contoh.com"
                className="h-11 rounded-[10px] border border-border bg-background px-3.5 text-sm outline-none focus:border-ring"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium">IP / Subdomain Target</label>
              <input
                type="text"
                required
                value={targetIpOrDomain}
                onChange={(e) => setTargetIpOrDomain(e.target.value)}
                placeholder="103.x.x.x atau bot.contoh.id"
                className="h-11 rounded-[10px] border border-border bg-background px-3.5 font-mono text-sm outline-none focus:border-ring"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium">Kategori</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as typeof category)}
                className="h-11 rounded-[10px] border border-border bg-background px-3.5 text-sm outline-none focus:border-ring"
              >
                <option value="spam">Spam / Email Massal</option>
                <option value="ddos">Serangan Keluar / DDoS</option>
                <option value="mining">Crypto Mining</option>
                <option value="phishing">Phishing / Malware</option>
                <option value="other">Lainnya</option>
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium">Kronologi & Bukti Log</label>
              <textarea
                required
                minLength={10}
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Sertakan timestamp UTC/WIB, port tujuan, atau cuplikan log..."
                className="rounded-[10px] border border-border bg-background p-3.5 text-sm outline-none focus:border-ring"
              />
            </div>

            <button
              type="submit"
              disabled={reportMutation.isPending}
              className="h-12 rounded-[10px] bg-primary text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-40"
            >
              {reportMutation.isPending ? "Mengirim…" : "Kirim Laporan Abuse"}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
