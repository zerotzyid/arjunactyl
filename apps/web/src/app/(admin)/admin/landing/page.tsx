"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery, useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { LayoutTemplate, ExternalLink, Loader2, Plus, Trash2 } from "lucide-react";
import { orpc, queryClient } from "@/utils/orpc";

const inputCls =
  "w-full rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground outline-none focus:border-ring";

export default function AdminLandingPage() {
  const { data: cfg, isLoading } = useQuery(orpc.landing.getConfig.queryOptions());

  const [enabled, setEnabled] = useState(true);
  const [useAsHomeForGuests, setUseAsHomeForGuests] = useState(false);
  const [heroBadge, setHeroBadge] = useState("");
  const [heroTitle, setHeroTitle] = useState("");
  const [heroSubtitle, setHeroSubtitle] = useState("");
  const [primaryCtaText, setPrimaryCtaText] = useState("");
  const [primaryCtaHref, setPrimaryCtaHref] = useState("/billing");
  const [secondaryCtaText, setSecondaryCtaText] = useState("");
  const [secondaryCtaHref, setSecondaryCtaHref] = useState("/login");
  const [features, setFeatures] = useState<Array<{ title: string; description: string }>>([]);
  const [faqs, setFaqs] = useState<Array<{ question: string; answer: string }>>([]);

  useEffect(() => {
    if (!cfg) return;
    setEnabled(cfg.enabled);
    setUseAsHomeForGuests(cfg.useAsHomeForGuests);
    setHeroBadge(cfg.heroBadge);
    setHeroTitle(cfg.heroTitle);
    setHeroSubtitle(cfg.heroSubtitle);
    setPrimaryCtaText(cfg.primaryCtaText);
    setPrimaryCtaHref(cfg.primaryCtaHref);
    setSecondaryCtaText(cfg.secondaryCtaText);
    setSecondaryCtaHref(cfg.secondaryCtaHref);
    setFeatures(cfg.features);
    setFaqs(cfg.faqs);
  }, [cfg]);

  const saveMut = useMutation(
    orpc.landing.saveConfig.mutationOptions({
      onSuccess: () => {
        toast.success("Pengaturan Landing Page disimpan");
        void queryClient.invalidateQueries({ queryKey: orpc.landing.getConfig.queryKey() });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center text-xs text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin mr-2" /> Memuat...
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-auto px-4 py-5 md:px-6">
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <LayoutTemplate className="h-5 w-5 text-primary" />
            <div>
              <h1 className="text-base font-semibold text-foreground">Pengaturan Landing Page</h1>
              <p className="text-xs text-muted-foreground">Kustomisasi halaman depan publik (/landing).</p>
            </div>
          </div>
          <Link href={"/landing" as never} target="_blank" className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted">
            Pratinjau /landing <ExternalLink className="h-3 w-3" />
          </Link>
        </div>

        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <div className="flex flex-wrap gap-4 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
              Aktifkan halaman /landing
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={useAsHomeForGuests} onChange={(e) => setUseAsHomeForGuests(e.target.checked)} />
              Tampilkan /landing otomatis saat tamu belum login membuka halaman utama (/)
            </label>
          </div>
          <input type="text" value={heroBadge} onChange={(e) => setHeroBadge(e.target.value)} placeholder="Badge Hero" className={inputCls} />
          <input type="text" value={heroTitle} onChange={(e) => setHeroTitle(e.target.value)} placeholder="Judul Utama Hero" className={inputCls} />
          <textarea rows={2} value={heroSubtitle} onChange={(e) => setHeroSubtitle(e.target.value)} placeholder="Subjudul Hero" className={inputCls} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input type="text" value={primaryCtaText} onChange={(e) => setPrimaryCtaText(e.target.value)} placeholder="Teks Tombol 1" className={inputCls} />
            <input type="text" value={primaryCtaHref} onChange={(e) => setPrimaryCtaHref(e.target.value)} placeholder="Link Tombol 1" className={inputCls} />
            <input type="text" value={secondaryCtaText} onChange={(e) => setSecondaryCtaText(e.target.value)} placeholder="Teks Tombol 2" className={inputCls} />
            <input type="text" value={secondaryCtaHref} onChange={(e) => setSecondaryCtaHref(e.target.value)} placeholder="Link Tombol 2" className={inputCls} />
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground">Kartu Fitur Unggulan</h2>
            <button type="button" onClick={() => setFeatures((p) => [...p, { title: "", description: "" }])} className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-xs">
              <Plus className="h-3 w-3" /> Tambah
            </button>
          </div>
          {features.map((f, i) => (
            <div key={i} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
              <input type="text" value={f.title} onChange={(e) => setFeatures((p) => p.map((x, idx) => idx === i ? { ...x, title: e.target.value } : x))} placeholder="Judul fitur" className={`${inputCls} sm:col-span-4`} />
              <input type="text" value={f.description} onChange={(e) => setFeatures((p) => p.map((x, idx) => idx === i ? { ...x, description: e.target.value } : x))} placeholder="Deskripsi" className={`${inputCls} sm:col-span-7`} />
              <button type="button" onClick={() => setFeatures((p) => p.filter((_, idx) => idx !== i))} className="sm:col-span-1 text-muted-foreground hover:text-destructive justify-self-end">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>

        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground">FAQ Landing Page</h2>
            <button type="button" onClick={() => setFaqs((p) => [...p, { question: "", answer: "" }])} className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-xs">
              <Plus className="h-3 w-3" /> Tambah
            </button>
          </div>
          {faqs.map((f, i) => (
            <div key={i} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
              <input type="text" value={f.question} onChange={(e) => setFaqs((p) => p.map((x, idx) => idx === i ? { ...x, question: e.target.value } : x))} placeholder="Pertanyaan" className={`${inputCls} sm:col-span-5`} />
              <input type="text" value={f.answer} onChange={(e) => setFaqs((p) => p.map((x, idx) => idx === i ? { ...x, answer: e.target.value } : x))} placeholder="Jawaban" className={`${inputCls} sm:col-span-6`} />
              <button type="button" onClick={() => setFaqs((p) => p.filter((_, idx) => idx !== i))} className="sm:col-span-1 text-muted-foreground hover:text-destructive justify-self-end">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            disabled={saveMut.isPending}
            onClick={() =>
              saveMut.mutate({
                enabled,
                useAsHomeForGuests,
                heroBadge,
                heroTitle,
                heroSubtitle,
                primaryCtaText,
                primaryCtaHref,
                secondaryCtaText,
                secondaryCtaHref,
                features,
                faqs,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-foreground px-4 py-2 text-xs font-medium text-background disabled:opacity-50"
          >
            {saveMut.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Simpan Landing Page
          </button>
        </div>
      </div>
    </div>
  );
}
