"use client";

import { useEffect, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Sparkles,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Loader2,
  CheckCircle2,
  XCircle,
  Zap,
  ShieldCheck,
} from "lucide-react";
import { orpc, queryClient } from "@/utils/orpc";
import type { AiProviderTemplateId } from "@struxa/api/services/ai-support";

const inputCls =
  "w-full rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground outline-none placeholder:text-muted-foreground/50 focus:border-ring transition-colors";

function Toggle({
  enabled,
  onChange,
}: {
  enabled: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!enabled);
      }}
      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        enabled ? "bg-foreground" : "bg-input"
      }`}
    >
      <span
        className={`pointer-events-none block h-4 w-4 rounded-full bg-background shadow-sm transition-transform ${
          enabled ? "translate-x-4" : "translate-x-0"
        }`}
      />
    </button>
  );
}

interface PoolProviderDraft {
  id: string;
  name: string;
  template: AiProviderTemplateId;
  baseUrl: string;
  apiKey: string;
  apiKeySet: boolean;
  model: string;
  enabled: boolean;
  priority: number;
  lastStatus?: "ok" | "error";
  lastError?: string;
}

export default function AdminAiSupportPage() {
  const { data: cfg, isLoading } = useQuery(
    orpc.tickets.adminGetAiConfig.queryOptions(),
  );
  const { data: usage } = useQuery(orpc.tickets.adminGetAiUsage.queryOptions());

  const [enabled, setEnabled] = useState(false);
  const [autoReplyEnabled, setAutoReplyEnabled] = useState(true);
  const [systemPrompt, setSystemPrompt] = useState("");
  const [maxTokens, setMaxTokens] = useState(350);
  const [maxChars, setMaxChars] = useState(1200);
  const [dailyReq, setDailyReq] = useState(20);
  const [dailyTok, setDailyTok] = useState(12000);
  const [providers, setProviders] = useState<PoolProviderDraft[]>([]);

  useEffect(() => {
    if (!cfg) return;
    setEnabled(cfg.enabled);
    setAutoReplyEnabled(cfg.autoReplyEnabled);
    setSystemPrompt(cfg.systemPrompt);
    setMaxTokens(cfg.maxCompletionTokens);
    setMaxChars(cfg.maxPromptChars);
    setDailyReq(cfg.dailyRequestLimit);
    setDailyTok(cfg.dailyTokenLimit);
    setProviders(
      cfg.providers.map((p) => ({
        id: p.id,
        name: p.name,
        template: p.template,
        baseUrl: p.baseUrl,
        apiKey: "",
        apiKeySet: p.apiKeySet,
        model: p.model,
        enabled: p.enabled,
        priority: p.priority,
        lastStatus: p.lastStatus,
        lastError: p.lastError,
      })),
    );
  }, [cfg]);

  const saveMut = useMutation(
    orpc.tickets.adminSaveAiConfig.mutationOptions({
      onSuccess: () => {
        toast.success("Konfigurasi AI Support & Provider Pool disimpan");
        void queryClient.invalidateQueries({
          queryKey: orpc.tickets.adminGetAiConfig.queryKey(),
        });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  const testMut = useMutation(
    orpc.tickets.adminTestAiProvider.mutationOptions({
      onSuccess: (res) => {
        if (res.ok) {
          toast.success(`${res.providerName} (${res.model}) terhubung!`);
        } else {
          toast.error(`${res.providerName} gagal: ${res.error}`);
        }
        void queryClient.invalidateQueries({
          queryKey: orpc.tickets.adminGetAiConfig.queryKey(),
        });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  function addFromTemplate(tplId: AiProviderTemplateId) {
    const tpl = cfg?.templates.find((t) => t.id === tplId);
    if (!tpl) return;
    setProviders((prev) => [
      ...prev,
      {
        id: `ai-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        name: tpl.name,
        template: tpl.id,
        baseUrl: tpl.baseUrl,
        apiKey: "",
        apiKeySet: false,
        model: tpl.defaultModel,
        enabled: true,
        priority: prev.length + 1,
      },
    ]);
    toast.info(`Template ${tpl.name} ditambahkan ke Pool — isi API Key lalu klik Simpan.`);
  }

  function updateProvider(id: string, patch: Partial<PoolProviderDraft>) {
    setProviders((prev) =>
      prev.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    );
  }

  function moveProvider(idx: number, dir: -1 | 1) {
    setProviders((prev) => {
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      const tmp = next[idx]!;
      next[idx] = next[target]!;
      next[target] = tmp;
      return next.map((p, i) => ({ ...p, priority: i + 1 }));
    });
  }

  function handleSave() {
    saveMut.mutate({
      enabled,
      autoReplyEnabled,
      systemPrompt,
      maxCompletionTokens: maxTokens,
      maxPromptChars: maxChars,
      dailyRequestLimit: dailyReq,
      dailyTokenLimit: dailyTok,
      providers: providers.map((p, idx) => ({
        id: p.id,
        name: p.name.trim() || `Provider ${idx + 1}`,
        template: p.template,
        baseUrl: p.baseUrl.trim(),
        ...(p.apiKey.trim() ? { apiKey: p.apiKey.trim() } : {}),
        model: p.model.trim(),
        enabled: p.enabled,
        priority: idx + 1,
      })),
    });
  }

  return (
    <div className="flex-1 overflow-auto px-4 py-5 md:px-6">
      <div className="mx-auto max-w-5xl space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-5 w-5 text-primary" />
            <div>
              <h1 className="text-base font-semibold text-foreground">
                AI Support Tiket &amp; Provider Failover Pool
              </h1>
              <p className="text-xs text-muted-foreground">
                Atur banyak provider AI (OpenRouter, Gemini, NVIDIA NIM, Groq, DeepSeek, OpenAI). Jika provider #1 mati/limit, sistem otomatis berpindah ke provider berikutnya.
              </p>
            </div>
          </div>
          <label className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground cursor-pointer">
            <Toggle enabled={enabled} onChange={setEnabled} />
            Aktifkan AI Support
          </label>
        </div>

        {/* Token Efficiency Stats */}
        {usage && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl border border-border bg-card px-4 py-3">
              <p className="text-[11px] text-muted-foreground">Request AI Hari Ini</p>
              <p className="text-lg font-bold text-foreground mt-0.5">{usage.todayRequests}</p>
            </div>
            <div className="rounded-xl border border-border bg-card px-4 py-3">
              <p className="text-[11px] text-muted-foreground">Token Terpakai Hari Ini</p>
              <p className="text-lg font-bold text-foreground mt-0.5">
                {usage.todayTokens.toLocaleString("id-ID")}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card px-4 py-3">
              <p className="text-[11px] text-muted-foreground">Cache Hits (0 Token)</p>
              <p className="text-lg font-bold text-emerald-400 mt-0.5">{usage.todayCacheHits}</p>
            </div>
            <div className="rounded-xl border border-border bg-card px-4 py-3">
              <p className="text-[11px] text-muted-foreground">Entri Cache Tersimpan</p>
              <p className="text-lg font-bold text-foreground mt-0.5">
                {usage.totalCachedEntries}
              </p>
            </div>
          </div>
        )}

        {/* Quick Provider Templates */}
        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-primary" />
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Tambah Provider dari Template
              </h2>
              <p className="text-xs text-muted-foreground">
                Klik template di bawah untuk langsung menambahkan provider ke Pool Failover.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
            {(cfg?.templates ?? []).map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => addFromTemplate(tpl.id)}
                className="flex flex-col items-start gap-1 rounded-lg border border-border bg-background p-2.5 text-left transition-colors hover:border-primary/50 hover:bg-muted/40"
              >
                <div className="flex items-center justify-between w-full">
                  <span className="text-xs font-semibold text-foreground">{tpl.name}</span>
                  <Plus className="h-3.5 w-3.5 text-primary" />
                </div>
                <span className="text-[10px] text-muted-foreground line-clamp-2">
                  {tpl.note}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Provider Pool */}
        <div className="rounded-xl border border-border bg-card">
          <div className="border-b border-border px-4 py-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Provider Pool &amp; Urutan Failover ({providers.length})
              </h2>
              <p className="text-xs text-muted-foreground">
                Prioritas #1 dicoba terlebih dahulu. Jika error/timeout/429, otomatis failover ke #2, #3, dst.
              </p>
            </div>
          </div>

          <div className="p-4 space-y-3">
            {isLoading ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground py-4">
                <Loader2 className="h-4 w-4 animate-spin" /> Memuat provider pool...
              </div>
            ) : providers.length === 0 ? (
              <p className="text-xs text-muted-foreground py-4">
                Belum ada provider di pool. Klik salah satu template di atas (misalnya OpenRouter, Google Gemini, atau NVIDIA NIM) untuk menambahkan.
              </p>
            ) : (
              providers.map((p, idx) => (
                <div
                  key={p.id}
                  className="rounded-lg border border-border bg-background p-3.5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-primary/15 px-2 py-0.5 text-[11px] font-bold text-primary">
                        #{idx + 1}
                      </span>
                      <span className="text-xs font-semibold text-foreground">
                        {p.name}
                      </span>
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                        {p.template}
                      </span>
                      {p.lastStatus === "ok" && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-400">
                          <CheckCircle2 className="h-2.5 w-2.5" /> Sehat
                        </span>
                      )}
                      {p.lastStatus === "error" && (
                        <span
                          title={p.lastError}
                          className="inline-flex items-center gap-1 rounded-full bg-destructive/15 px-2 py-0.5 text-[10px] text-destructive"
                        >
                          <XCircle className="h-2.5 w-2.5" /> Gangguan
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveProvider(idx, -1)}
                        className="rounded p-1 text-muted-foreground hover:bg-muted disabled:opacity-30"
                        title="Naikkan prioritas"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === providers.length - 1}
                        onClick={() => moveProvider(idx, 1)}
                        className="rounded p-1 text-muted-foreground hover:bg-muted disabled:opacity-30"
                        title="Turunkan prioritas"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      {p.apiKeySet && (
                        <button
                          type="button"
                          disabled={testMut.isPending}
                          onClick={() => testMut.mutate({ providerId: p.id })}
                          className="rounded-md border border-border bg-card px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted"
                        >
                          Tes Koneksi
                        </button>
                      )}
                      <Toggle
                        enabled={p.enabled}
                        onChange={(v) => updateProvider(p.id, { enabled: v })}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setProviders((prev) => prev.filter((x) => x.id !== p.id))
                        }
                        className="rounded p-1 text-muted-foreground hover:text-destructive"
                        title="Hapus provider"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <div>
                      <label className="block text-[10px] text-muted-foreground mb-1">
                        Nama Label
                      </label>
                      <input
                        type="text"
                        value={p.name}
                        onChange={(e) => updateProvider(p.id, { name: e.target.value })}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-muted-foreground mb-1">
                        Base URL
                      </label>
                      <input
                        type="url"
                        value={p.baseUrl}
                        onChange={(e) => updateProvider(p.id, { baseUrl: e.target.value })}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-muted-foreground mb-1">
                        Model
                      </label>
                      <input
                        type="text"
                        value={p.model}
                        onChange={(e) => updateProvider(p.id, { model: e.target.value })}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-muted-foreground mb-1">
                        API Key{" "}
                        {p.apiKeySet && (
                          <span className="text-emerald-400">(Tersimpan)</span>
                        )}
                      </label>
                      <input
                        type="password"
                        value={p.apiKey}
                        onChange={(e) => updateProvider(p.id, { apiKey: e.target.value })}
                        placeholder={
                          p.apiKeySet ? "Kosongkan jika tidak mengubah" : "Masukkan API Key..."
                        }
                        className={inputCls}
                      />
                    </div>
                  </div>

                  {p.lastError && (
                    <p className="text-[11px] text-destructive">
                      Error terakhir: {p.lastError}
                    </p>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* System Prompt & Token Limits */}
        <div className="rounded-xl border border-border bg-card">
          <div className="flex items-center gap-2 border-b border-border px-4 py-3">
            <ShieldCheck className="h-4 w-4 text-primary" />
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Batasan Prompt &amp; Sistem Efisiensi Token
              </h2>
              <p className="text-xs text-muted-foreground">
                Kontrol panjang prompt, batas output token, kuota harian per user, dan perilaku auto-reply.
              </p>
            </div>
          </div>
          <div className="p-4 space-y-3">
            <div>
              <label className="block text-xs font-medium text-foreground mb-1">
                System Prompt (Aturan &amp; Kepribadian Asisten AI)
              </label>
              <textarea
                rows={3}
                value={systemPrompt}
                onChange={(e) => setSystemPrompt(e.target.value)}
                className={inputCls}
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">
                  Maks Output Token
                </label>
                <input
                  type="number"
                  value={maxTokens}
                  onChange={(e) => setMaxTokens(Number(e.target.value) || 350)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">
                  Maks Karakter Prompt
                </label>
                <input
                  type="number"
                  value={maxChars}
                  onChange={(e) => setMaxChars(Number(e.target.value) || 1200)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">
                  Limit Request / User / Hari
                </label>
                <input
                  type="number"
                  value={dailyReq}
                  onChange={(e) => setDailyReq(Number(e.target.value) || 20)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">
                  Limit Token / User / Hari
                </label>
                <input
                  type="number"
                  value={dailyTok}
                  onChange={(e) => setDailyTok(Number(e.target.value) || 12000)}
                  className={inputCls}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                <Toggle
                  enabled={autoReplyEnabled}
                  onChange={setAutoReplyEnabled}
                />
                Balas otomatis tiket baru user (berhenti jika user minta eskalasi ke admin)
              </label>
              <button
                type="button"
                disabled={saveMut.isPending}
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 rounded-lg bg-foreground px-4 py-1.5 text-xs font-medium text-background hover:opacity-90 disabled:opacity-50"
              >
                {saveMut.isPending && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                Simpan Semua Pengaturan AI
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
