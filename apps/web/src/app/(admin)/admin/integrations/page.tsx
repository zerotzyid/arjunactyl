"use client";

import { useEffect, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Workflow,
  MessageSquare,
  Webhook,
  ShieldAlert,
  ArrowRightLeft,
  Plus,
  Trash2,
  Loader2,
  CheckCircle2,
} from "lucide-react";
import { orpc, queryClient } from "@/utils/orpc";

const inputCls =
  "w-full rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground outline-none placeholder:text-muted-foreground/50 focus:border-ring transition-colors";

function Toggle({ enabled, onChange }: { enabled: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!enabled);
      }}
      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors ${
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

const DEFAULT_WEBHOOK_EVENTS = [
  "server.created",
  "server.suspended",
  "invoice.paid",
  "ticket.created",
];

export default function AdminIntegrationsPage() {
  // 1. WhatsApp Business API
  const { data: waCfg } = useQuery(orpc.notifications.getWhatsAppBusinessConfig.queryOptions());
  const [waEnabled, setWaEnabled] = useState(false);
  const [waPhoneId, setWaPhoneId] = useState("");
  const [waToken, setWaToken] = useState("");
  useEffect(() => {
    if (!waCfg) return;
    setWaEnabled(waCfg.enabled);
    setWaPhoneId(waCfg.phoneNumberId ?? "");
  }, [waCfg]);

  const saveWaMut = useMutation(
    orpc.notifications.saveWhatsAppBusinessConfig.mutationOptions({
      onSuccess: () => {
        toast.success("Konfigurasi WhatsApp Business API disimpan");
        setWaToken("");
        void queryClient.invalidateQueries({
          queryKey: orpc.notifications.getWhatsAppBusinessConfig.queryKey(),
        });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  // 2. Outgoing Webhooks
  const { data: webhooks = [] } = useQuery(orpc.webhooks.list.queryOptions());
  const [whName, setWhName] = useState("");
  const [whUrl, setWhUrl] = useState("");
  const [whSecret, setWhSecret] = useState("");
  const [whEvents, setWhEvents] = useState<string[]>(DEFAULT_WEBHOOK_EVENTS);

  const createWhMut = useMutation(
    orpc.webhooks.create.mutationOptions({
      onSuccess: () => {
        toast.success("Webhook ditambahkan");
        setWhName("");
        setWhUrl("");
        setWhSecret("");
        void queryClient.invalidateQueries({ queryKey: orpc.webhooks.list.queryKey() });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  const deleteWhMut = useMutation(
    orpc.webhooks.delete.mutationOptions({
      onSuccess: () => {
        toast.success("Webhook dihapus");
        void queryClient.invalidateQueries({ queryKey: orpc.webhooks.list.queryKey() });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  // 3. Anti-Abuse Rules
  const { data: abuseRules = [] } = useQuery(orpc.abuse.adminListRules.queryOptions());
  const updateAbuseMut = useMutation(
    orpc.abuse.adminUpdateRule.mutationOptions({
      onSuccess: () => {
        toast.success("Aturan anti-abuse diperbarui");
        void queryClient.invalidateQueries({ queryKey: orpc.abuse.adminListRules.queryKey() });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  // 4. Pterodactyl Migrator
  const [pteroUrl, setPteroUrl] = useState("");
  const [pteroKey, setPteroKey] = useState("");
  const [pteroPreview, setPteroPreview] = useState<{
    totalUsers: number;
    warnings: string[];
  } | null>(null);

  const previewPteroMut = useMutation(
    orpc.migrator.previewPterodactyl.mutationOptions({
      onSuccess: (res) => {
        setPteroPreview(res);
        toast.success("Koneksi Pterodactyl berhasil diperiksa");
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  const importPteroMut = useMutation(
    orpc.migrator.importPterodactylUsers.mutationOptions({
      onSuccess: (res) => {
        toast.success(`Migrasi selesai: ${res.imported ?? 0} user baru diimpor`);
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  return (
    <div className="flex-1 overflow-auto px-4 py-5 md:px-6">
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="flex items-center gap-2.5">
          <Workflow className="h-5 w-5 text-primary" />
          <div>
            <h1 className="text-base font-semibold text-foreground">
              Integrasi Eksternal &amp; Keamanan
            </h1>
            <p className="text-xs text-muted-foreground">
              Kelola WhatsApp Business API, Outgoing Webhooks (HMAC), Aturan Anti-Abuse, dan Migrator Pterodactyl.
            </p>
          </div>
        </div>

        {/* WhatsApp Business API */}
        <div className="rounded-xl border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-primary" />
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  WhatsApp Business API Resmi (Meta)
                </h2>
                <p className="text-xs text-muted-foreground">
                  Notifikasi tagihan &amp; server via Meta Cloud API.
                </p>
              </div>
            </div>
            <Toggle enabled={waEnabled} onChange={setWaEnabled} />
          </div>
          <div className="p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={waPhoneId}
                onChange={(e) => setWaPhoneId(e.target.value)}
                placeholder="Phone Number ID"
                className={inputCls}
              />
              <input
                type="password"
                value={waToken}
                onChange={(e) => setWaToken(e.target.value)}
                placeholder={waCfg?.accessTokenSet ? "Token tersimpan (kosongkan jika tetap)" : "Permanent Access Token"}
                className={inputCls}
              />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                disabled={saveWaMut.isPending}
                onClick={() =>
                  saveWaMut.mutate({
                    enabled: waEnabled,
                    phoneNumberId: waPhoneId.trim(),
                    ...(waToken.trim() ? { accessToken: waToken.trim() } : {}),
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-foreground px-3 py-1.5 text-xs font-medium text-background hover:opacity-90 disabled:opacity-50"
              >
                {saveWaMut.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Simpan WhatsApp API
              </button>
            </div>
          </div>
        </div>

        {/* Outgoing Webhooks */}
        <div className="rounded-xl border border-border bg-card">
          <div className="flex items-center gap-2 border-b border-border px-4 py-3">
            <Webhook className="h-4 w-4 text-primary" />
            <div>
              <h2 className="text-sm font-semibold text-foreground">Outgoing Webhooks (HMAC-SHA256)</h2>
              <p className="text-xs text-muted-foreground">Kirim event panel ke sistem eksternal.</p>
            </div>
          </div>
          <div className="p-4 space-y-3">
            {webhooks.length > 0 && (
              <div className="divide-y divide-border rounded-lg border border-border bg-background">
                {webhooks.map((wh) => (
                  <div key={wh.id} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-foreground truncate">{wh.name}</p>
                      <p className="text-[11px] text-muted-foreground truncate">{wh.url}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteWhMut.mutate({ id: wh.id })}
                      className="rounded p-1.5 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input type="text" value={whName} onChange={(e) => setWhName(e.target.value)} placeholder="Nama webhook" className={inputCls} />
              <input type="url" value={whUrl} onChange={(e) => setWhUrl(e.target.value)} placeholder="https://endpoint.com/hook" className={inputCls} />
              <input type="text" value={whSecret} onChange={(e) => setWhSecret(e.target.value)} placeholder="Secret HMAC (min 8)" className={inputCls} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {DEFAULT_WEBHOOK_EVENTS.map((ev) => {
                  const selected = whEvents.includes(ev);
                  return (
                    <button
                      key={ev}
                      type="button"
                      onClick={() =>
                        setWhEvents((prev) =>
                          selected ? prev.filter((x) => x !== ev) : [...prev, ev],
                        )
                      }
                      className={`rounded-md border px-2 py-0.5 text-[11px] ${
                        selected
                          ? "border-primary/40 bg-primary/10 text-primary"
                          : "border-border bg-background text-muted-foreground"
                      }`}
                    >
                      {ev}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                disabled={createWhMut.isPending || !whName.trim() || !whUrl.trim() || whSecret.trim().length < 8}
                onClick={() =>
                  createWhMut.mutate({
                    name: whName.trim(),
                    url: whUrl.trim(),
                    secret: whSecret.trim(),
                    events: whEvents,
                  })
                }
                className="inline-flex items-center gap-1 rounded-lg bg-foreground px-3 py-1.5 text-xs font-medium text-background hover:opacity-90 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" /> Tambah Webhook
              </button>
            </div>
          </div>
        </div>

        {/* Anti-Abuse */}
        <div className="rounded-xl border border-border bg-card">
          <div className="flex items-center gap-2 border-b border-border px-4 py-3">
            <ShieldAlert className="h-4 w-4 text-primary" />
            <div>
              <h2 className="text-sm font-semibold text-foreground">Aturan Anti-Abuse &amp; Deteksi Mining</h2>
              <p className="text-xs text-muted-foreground">Aktifkan atau ubah mode tindakan otomatis.</p>
            </div>
          </div>
          <div className="p-4">
            {abuseRules.length === 0 ? (
              <p className="text-xs text-muted-foreground">Belum ada aturan anti-abuse.</p>
            ) : (
              <div className="divide-y divide-border rounded-lg border border-border bg-background">
                {abuseRules.map((rule) => (
                  <div key={rule.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 text-xs">
                    <div>
                      <p className="font-medium text-foreground">{rule.name}</p>
                      <p className="text-[11px] text-muted-foreground">
                        Metrik: {rule.metric} · Ambang: {rule.threshold}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <select
                        value={rule.reviewMode ? "review" : "auto"}
                        onChange={(e) =>
                          updateAbuseMut.mutate({
                            id: rule.id,
                            reviewMode: e.target.value === "review",
                          })
                        }
                        className="rounded-md border border-border bg-card px-2 py-1 text-[11px] text-foreground"
                      >
                        <option value="review">Mode Review</option>
                        <option value="auto">Tindakan Otomatis</option>
                      </select>
                      <Toggle
                        enabled={rule.isActive}
                        onChange={(v) => updateAbuseMut.mutate({ id: rule.id, isActive: v })}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Pterodactyl Migrator */}
        <div className="rounded-xl border border-border bg-card">
          <div className="flex items-center gap-2 border-b border-border px-4 py-3">
            <ArrowRightLeft className="h-4 w-4 text-primary" />
            <div>
              <h2 className="text-sm font-semibold text-foreground">Migrator Pterodactyl</h2>
              <p className="text-xs text-muted-foreground">Impor user dari panel Pterodactyl lama.</p>
            </div>
          </div>
          <div className="p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input type="url" value={pteroUrl} onChange={(e) => setPteroUrl(e.target.value)} placeholder="https://panel-lama.com" className={inputCls} />
              <input type="password" value={pteroKey} onChange={(e) => setPteroKey(e.target.value)} placeholder="Application API Key (ptla_...)" className={inputCls} />
            </div>
            {pteroPreview && (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Terhubung: {pteroPreview.totalUsers} user ditemukan.</span>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={previewPteroMut.isPending || !pteroUrl.trim() || !pteroKey.trim()}
                onClick={() => previewPteroMut.mutate({ panelUrl: pteroUrl.trim(), applicationApiKey: pteroKey.trim() })}
                className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
              >
                Cek Koneksi
              </button>
              <button
                type="button"
                disabled={importPteroMut.isPending || !pteroUrl.trim() || !pteroKey.trim()}
                onClick={() => importPteroMut.mutate({ panelUrl: pteroUrl.trim(), applicationApiKey: pteroKey.trim() })}
                className="rounded-lg bg-foreground px-3 py-1.5 text-xs font-medium text-background hover:opacity-90 disabled:opacity-50"
              >
                Impor User Sekarang
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
