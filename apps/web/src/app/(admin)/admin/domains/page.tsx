"use client";

import { useEffect, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Globe,
  Loader2,
  Trash2,
  ShieldCheck,
  Coins,
  Plus,
} from "lucide-react";
import { orpc, queryClient } from "@/utils/orpc";
import type { AllowedRecordType } from "@struxa/api/routers/domains";

const ALL_TYPES: AllowedRecordType[] = ["A", "AAAA", "CNAME", "TXT", "SRV"];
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

export default function AdminDomainsPage() {
  const { data: cfZones = [], isLoading: zonesLoading } = useQuery(
    orpc.domains.adminListZones.queryOptions(),
  );
  const { data: domSettings } = useQuery(orpc.domains.adminGetSettings.queryOptions());
  const { data: allDomains = [], isLoading: listLoading } = useQuery(
    orpc.domains.adminList.queryOptions(),
  );

  const [newZoneId, setNewZoneId] = useState("");
  const [newBaseDomain, setNewBaseDomain] = useState("");
  const [newToken, setNewToken] = useState("");

  const [maxPerUser, setMaxPerUser] = useState(5);
  const [freeQuota, setFreeQuota] = useState(1);
  const [paidEnabled, setPaidEnabled] = useState(false);
  const [priceIdr, setPriceIdr] = useState(5000);
  const [allowCustomTarget, setAllowCustomTarget] = useState(true);
  const [allowedTypes, setAllowedTypes] = useState<AllowedRecordType[]>([
    "A",
    "AAAA",
    "CNAME",
    "TXT",
    "SRV",
  ]);

  const saveZoneMut = useMutation(
    orpc.domains.adminSaveZone.mutationOptions({
      onSuccess: () => {
        toast.success("API Domain Cloudflare disimpan");
        setNewZoneId("");
        setNewBaseDomain("");
        setNewToken("");
        void queryClient.invalidateQueries({
          queryKey: orpc.domains.adminListZones.queryKey(),
        });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  const deleteZoneMut = useMutation(
    orpc.domains.adminDeleteZone.mutationOptions({
      onSuccess: () => {
        toast.success("API Domain dihapus");
        void queryClient.invalidateQueries({
          queryKey: orpc.domains.adminListZones.queryKey(),
        });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  useEffect(() => {
    if (!domSettings) return;
    setMaxPerUser(domSettings.maxPerUser);
    setFreeQuota(domSettings.freeQuota);
    setPaidEnabled(domSettings.paidEnabled);
    setPriceIdr(Math.round(domSettings.pricePerSubdomainCents / 100));
    setAllowCustomTarget(domSettings.allowCustomTarget);
    setAllowedTypes(domSettings.allowedRecordTypes);
  }, [domSettings]);

  const saveSettingsMut = useMutation(
    orpc.domains.adminSaveSettings.mutationOptions({
      onSuccess: () => {
        toast.success("Aturan & harga subdomain disimpan");
        void queryClient.invalidateQueries({
          queryKey: orpc.domains.adminGetSettings.queryKey(),
        });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  const removeMut = useMutation(
    orpc.domains.remove.mutationOptions({
      onSuccess: () => {
        toast.success("Subdomain dihapus");
        void queryClient.invalidateQueries({
          queryKey: orpc.domains.adminList.queryKey(),
        });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  function toggleType(t: AllowedRecordType) {
    setAllowedTypes((prev) => {
      if (prev.includes(t)) {
        return prev.length > 1 ? prev.filter((x) => x !== t) : prev;
      }
      return [...prev, t];
    });
  }

  return (
    <div className="flex-1 overflow-auto px-4 py-5 md:px-6">
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex items-center gap-2.5">
          <Globe className="h-5 w-5 text-primary" />
          <div>
            <h1 className="text-base font-semibold text-foreground">
              Manajemen Subdomain &amp; Cloudflare DNS
            </h1>
            <p className="text-xs text-muted-foreground">
              Atur API Cloudflare, batasan tipe record (A, AAAA, CNAME, TXT, SRV), kuota gratis, serta harga jual per subdomain.
            </p>
          </div>
        </div>

        {/* Cloudflare Multi-Domain API Pool */}
        <div className="rounded-xl border border-border bg-card">
          <div className="border-b border-border px-4 py-3">
            <h2 className="text-sm font-semibold text-foreground">
              Daftar API Domain Cloudflare ({cfZones.length})
            </h2>
            <p className="text-xs text-muted-foreground">
              Tambahkan lebih dari satu domain induk (Zone ID + API Token Cloudflare) agar user bisa memilih domain tujuan.
            </p>
          </div>
          <div className="p-4 space-y-4">
            {zonesLoading ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Memuat daftar domain...
              </div>
            ) : cfZones.length > 0 ? (
              <div className="divide-y divide-border rounded-lg border border-border bg-background">
                {cfZones.map((z) => (
                  <div
                    key={z.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-mono font-semibold text-foreground truncate">
                        {z.baseDomain}
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        Zone ID: {z.zoneId} · Token: {z.tokenSet ? "Tersimpan" : "Kosong"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <Toggle
                        enabled={z.enabled}
                        onChange={(v) =>
                          saveZoneMut.mutate({
                            id: z.id,
                            baseDomain: z.baseDomain,
                            zoneId: z.zoneId,
                            enabled: v,
                          })
                        }
                      />
                      <button
                        type="button"
                        disabled={deleteZoneMut.isPending}
                        onClick={() => deleteZoneMut.mutate({ id: z.id })}
                        className="rounded p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        title="Hapus domain ini"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Belum ada API Domain Cloudflare ditambahkan.
              </p>
            )}

            <div className="rounded-lg border border-dashed border-border bg-background/60 p-3 space-y-3">
              <p className="text-xs font-semibold text-foreground">
                Tambah API Domain Baru
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  value={newBaseDomain}
                  onChange={(e) => setNewBaseDomain(e.target.value)}
                  placeholder="Base Domain (mis. play.domain2.id)"
                  className={inputCls}
                />
                <input
                  type="text"
                  value={newZoneId}
                  onChange={(e) => setNewZoneId(e.target.value)}
                  placeholder="Cloudflare Zone ID"
                  className={inputCls}
                />
                <input
                  type="password"
                  value={newToken}
                  onChange={(e) => setNewToken(e.target.value)}
                  placeholder="CF API Token (Zone:DNS:Edit)"
                  className={inputCls}
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={
                    saveZoneMut.isPending ||
                    !newBaseDomain.trim() ||
                    !newZoneId.trim() ||
                    !newToken.trim()
                  }
                  onClick={() =>
                    saveZoneMut.mutate({
                      baseDomain: newBaseDomain.trim(),
                      zoneId: newZoneId.trim(),
                      apiToken: newToken.trim(),
                      enabled: true,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-foreground px-3.5 py-1.5 text-xs font-medium text-background hover:opacity-90 disabled:opacity-50"
                >
                  {saveZoneMut.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  Tambah Domain Cloudflare
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Record Type Restrictions & Monetization */}
        <div className="rounded-xl border border-border bg-card">
          <div className="flex items-center gap-2 border-b border-border px-4 py-3">
            <ShieldCheck className="h-4 w-4 text-primary" />
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Batasan Tipe Record &amp; Penjualan Subdomain
              </h2>
              <p className="text-xs text-muted-foreground">
                Pilih record DNS yang boleh diklaim user serta atur kuota gratis &amp; harga per subdomain tambahan.
              </p>
            </div>
          </div>
          <div className="p-4 space-y-4">
            <div>
              <label className="block text-xs font-medium text-foreground mb-2">
                Tipe Record DNS yang Diizinkan
              </label>
              <div className="flex flex-wrap gap-2">
                {ALL_TYPES.map((t) => {
                  const active = allowedTypes.includes(t);
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => toggleType(t)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        active
                          ? "border-primary bg-primary/15 text-primary"
                          : "border-border bg-background text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {t}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-foreground mb-1">
                  Maks Total Subdomain / User
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={maxPerUser}
                  onChange={(e) => setMaxPerUser(Number(e.target.value) || 5)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-foreground mb-1">
                  Kuota Gratis / User
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={freeQuota}
                  onChange={(e) => setFreeQuota(Math.max(0, Number(e.target.value) || 0))}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-foreground mb-1">
                  Harga / Subdomain Tambahan (IDR)
                </label>
                <input
                  type="number"
                  min={0}
                  value={priceIdr}
                  onChange={(e) => setPriceIdr(Math.max(0, Number(e.target.value) || 0))}
                  className={inputCls}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="flex items-center gap-2 cursor-pointer">
                  <Toggle enabled={paidEnabled} onChange={setPaidEnabled} />
                  <span className="inline-flex items-center gap-1 font-medium text-foreground">
                    <Coins className="h-3.5 w-3.5 text-amber-400" />
                    Jual Subdomain di atas Kuota Gratis (QRIS / Saldo)
                  </span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={allowCustomTarget}
                    onChange={(e) => setAllowCustomTarget(e.target.checked)}
                  />
                  Izinkan target IP/hostname custom
                </label>
              </div>
              <button
                type="button"
                disabled={saveSettingsMut.isPending}
                onClick={() =>
                  saveSettingsMut.mutate({
                    maxPerUser,
                    freeQuota,
                    paidEnabled,
                    pricePerSubdomainCents: priceIdr * 100,
                    allowCustomTarget,
                    allowedRecordTypes: allowedTypes,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-foreground px-3.5 py-1.5 text-xs font-medium text-background hover:opacity-90 disabled:opacity-50"
              >
                {saveSettingsMut.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Simpan Aturan Subdomain
              </button>
            </div>
          </div>
        </div>

        {/* All Claimed Subdomains */}
        <div className="rounded-xl border border-border bg-card">
          <div className="border-b border-border px-4 py-3">
            <h2 className="text-sm font-semibold text-foreground">
              Daftar Semua Subdomain User ({allDomains.length})
            </h2>
          </div>
          <div className="p-4">
            {listLoading ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground py-4">
                <Loader2 className="h-4 w-4 animate-spin" /> Memuat...
              </div>
            ) : allDomains.length === 0 ? (
              <p className="text-xs text-muted-foreground py-4">Belum ada subdomain terdaftar.</p>
            ) : (
              <div className="divide-y divide-border rounded-lg border border-border bg-background">
                {allDomains.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-mono font-semibold text-foreground truncate">
                        {d.fullDomain}{" "}
                        <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-sans text-muted-foreground">
                          {d.recordType}
                        </span>
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        Target: {d.target}
                        {d.port ? `:${d.port}` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={removeMut.isPending}
                      onClick={() => removeMut.mutate({ id: d.id })}
                      className="rounded p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
