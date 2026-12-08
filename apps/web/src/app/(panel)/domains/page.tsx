"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery, useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Globe,
  Plus,
  Trash2,
  Copy,
  Loader2,
  CheckCircle2,
  XCircle,
  Server as ServerIcon,
  Wallet,
  QrCode,
  Search,
  AlertTriangle,
  X,
} from "lucide-react";
import { orpc, queryClient } from "@/utils/orpc";
import type { AllowedRecordType } from "@struxa/api/routers/domains";

const inputCls =
  "w-full rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground outline-none placeholder:text-muted-foreground/50 focus:border-ring transition-colors";

interface ClaimRow {
  key: string;
  subdomain: string;
  domainZoneId: string;
  recordType: AllowedRecordType;
  mode: "server" | "custom";
  serverId: string;
  target: string;
  port: string;
  srvService: string;
  proxied: boolean;
}

function emptyRow(defaultType: AllowedRecordType = "A", defaultZoneId = ""): ClaimRow {
  return {
    key: Math.random().toString(36).slice(2),
    subdomain: "",
    domainZoneId: defaultZoneId,
    recordType: defaultType,
    mode: "server",
    serverId: "",
    target: "",
    port: "25565",
    srvService: "_minecraft._tcp",
    proxied: false,
  };
}

function formatIdr(cents: number): string {
  return `Rp${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(Math.round(cents / 100))}`;
}

export default function UserDomainsPage() {
  const { data: cfg, isLoading: cfgLoading } = useQuery(
    orpc.domains.getConfig.queryOptions(),
  );
  const { data: domains = [], isLoading: listLoading } = useQuery(
    orpc.domains.listMine.queryOptions(),
  );
  const { data: myServers = [] } = useQuery(orpc.servers.list.queryOptions());

  const [rows, setRows] = useState<ClaimRow[]>([emptyRow()]);
  const [availability, setAvailability] = useState<
    Record<string, { checking?: boolean; available?: boolean; text?: string }>
  >({});
  const [paymentMethod, setPaymentMethod] = useState<"wallet" | "qris">("wallet");
  const [gatewayId, setGatewayId] = useState("");
  const [fallbackNotice, setFallbackNotice] = useState<{
    reason: string;
    totalCostCents: number;
    walletBalanceCents: number;
  } | null>(null);
  const [qrisModal, setQrisModal] = useState<{
    transactionId: string;
    orderId: string;
    totalCostCents: number;
    qrisString?: string;
    qrisImageUrl?: string;
    paymentUrl?: string;
  } | null>(null);

  useEffect(() => {
    if (!cfg) return;
    if (cfg.qrisGateways.length > 0 && !gatewayId) {
      setGatewayId(cfg.qrisGateways[0]!.id);
    }
    const allowed = cfg.allowedRecordTypes;
    const defaultZone = cfg.availableDomains[0]?.id ?? "";
    setRows((prev) =>
      prev.map((r) => ({
        ...r,
        recordType: allowed.includes(r.recordType) ? r.recordType : allowed[0] ?? "A",
        domainZoneId: r.domainZoneId || defaultZone,
      })),
    );
  }, [cfg, gatewayId]);

  const claimMut = useMutation(
    orpc.domains.claim.mutationOptions({
      onSuccess: (res) => {
        setFallbackNotice(null);

        if (res.mode === "qris") {
          setQrisModal({
            transactionId: res.transactionId,
            orderId: res.orderId,
            totalCostCents: res.totalCostCents,
            qrisString: res.qrisString,
            qrisImageUrl: res.qrisImageUrl,
            paymentUrl: res.paymentUrl,
          });
          toast.info("Silakan selesaikan pembayaran QRIS untuk mengaktifkan subdomain.");
          return;
        }

        if (res.mode === "fallback_wallet_needed") {
          setPaymentMethod("wallet");
          setFallbackNotice({
            reason: res.qrisErrorReason,
            totalCostCents: res.totalCostCents,
            walletBalanceCents: res.walletBalanceCents,
          });
          toast.error("QRIS sedang gangguan, dialihkan ke Saldo Wallet (saldo belum mencukupi).");
          return;
        }

        if (res.mode === "fallback_wallet_paid") {
          toast.warning(
            `QRIS gangguan (${res.qrisErrorReason}), otomatis dibayar menggunakan Saldo Wallet!`,
          );
        }

        const results = res.results ?? [];
        const okCount = results.filter((r) => r.ok).length;
        const failCount = results.length - okCount;
        if (okCount > 0) toast.success(`${okCount} subdomain berhasil diklaim!`);
        if (failCount > 0) {
          const firstErr = results.find((r) => !r.ok)?.error;
          toast.error(`${failCount} subdomain gagal: ${firstErr ?? "periksa input"}`);
        }
        if (okCount > 0) {
          setRows([emptyRow(cfg?.allowedRecordTypes[0] ?? "A", cfg?.availableDomains[0]?.id ?? "")]);
          setAvailability({});
        }
        void queryClient.invalidateQueries({ queryKey: orpc.domains.listMine.queryKey() });
        void queryClient.invalidateQueries({ queryKey: orpc.domains.getConfig.queryKey() });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  // Poll QRIS status automatically while modal is open
  useEffect(() => {
    if (!qrisModal) return;
    const timer = setInterval(() => {
      void queryClient
        .fetchQuery({
          ...orpc.domains.checkQrisOrder.queryOptions({
            input: { transactionId: qrisModal.transactionId },
          }),
          staleTime: 0,
        })
        .then((res) => {
          if (res.status === "succeeded") {
            toast.success("Pembayaran QRIS berhasil! Subdomain kamu sudah aktif.");
            setQrisModal(null);
            setRows([emptyRow(cfg?.allowedRecordTypes[0] ?? "A")]);
            setAvailability({});
            void queryClient.invalidateQueries({ queryKey: orpc.domains.listMine.queryKey() });
            void queryClient.invalidateQueries({ queryKey: orpc.domains.getConfig.queryKey() });
          } else if (res.status === "failed" || res.status === "expired") {
            toast.error("Pembayaran QRIS kedaluwarsa/gagal. Gunakan Saldo Wallet.");
            setQrisModal(null);
            setPaymentMethod("wallet");
          }
        })
        .catch(() => {});
    }, 4000);
    return () => clearInterval(timer);
  }, [qrisModal, cfg]);

  const removeMut = useMutation(
    orpc.domains.remove.mutationOptions({
      onSuccess: () => {
        toast.success("Subdomain dihapus");
        void queryClient.invalidateQueries({ queryKey: orpc.domains.listMine.queryKey() });
        void queryClient.invalidateQueries({ queryKey: orpc.domains.getConfig.queryKey() });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  function updateRow(key: string, patch: Partial<ClaimRow>) {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  async function checkRow(row: ClaimRow) {
    if (!row.subdomain.trim()) return;
    setAvailability((prev) => ({ ...prev, [row.key]: { checking: true } }));
    try {
      const res = await queryClient.fetchQuery({
        ...orpc.domains.checkAvailability.queryOptions({
          input: {
            subdomain: row.subdomain.trim(),
            ...(row.domainZoneId ? { domainZoneId: row.domainZoneId } : {}),
          },
        }),
        staleTime: 0,
      });
      setAvailability((prev) => ({
        ...prev,
        [row.key]: {
          checking: false,
          available: res.available,
          text: res.available ? `Tersedia: ${res.fullDomain}` : res.reason ?? "Tidak tersedia",
        },
      }));
    } catch {
      setAvailability((prev) => ({
        ...prev,
        [row.key]: { checking: false, available: false, text: "Gagal memeriksa" },
      }));
    }
  }

  const validItems = rows.filter((r) => r.subdomain.trim().length >= 3);
  const billableCount =
    cfg?.paidEnabled && validItems.length > 0
      ? Math.max(0, cfg.used + validItems.length - Math.max(cfg.used, cfg.freeQuota))
      : 0;
  const totalCostCents = cfg ? billableCount * cfg.pricePerSubdomainCents : 0;

  function handleSubmit() {
    if (validItems.length === 0) {
      toast.error("Isi minimal 1 subdomain (3+ karakter).");
      return;
    }
    const items = validItems.map((r) => ({
      subdomain: r.subdomain.trim().toLowerCase(),
      ...(r.domainZoneId ? { domainZoneId: r.domainZoneId } : {}),
      recordType: r.recordType,
      ...(r.mode === "server" && r.serverId && r.recordType !== "TXT"
        ? { serverId: r.serverId }
        : {}),
      ...(r.mode === "custom" || r.recordType === "CNAME" || r.recordType === "TXT" || r.recordType === "AAAA"
        ? { target: r.target.trim() }
        : {}),
      ...(r.recordType === "SRV" && r.port
        ? { port: Number(r.port), srvService: r.srvService.trim() }
        : {}),
      proxied: r.recordType === "SRV" || r.recordType === "TXT" ? false : r.proxied,
    }));
    claimMut.mutate({
      items,
      paymentMethod,
      ...(paymentMethod === "qris" && gatewayId ? { gatewayId } : {}),
    });
  }

  return (
    <div className="flex-1 overflow-auto px-4 py-5 md:px-6">
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Globe className="h-5 w-5 text-primary" />
            <div>
              <h1 className="text-base font-semibold text-foreground">
                Klaim Subdomain &amp; DNS (Cloudflare)
              </h1>
              <p className="text-xs text-muted-foreground">
                Cek ketersediaan dan klaim satu atau banyak subdomain sekaligus.
              </p>
            </div>
          </div>
          {cfg && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full border border-border bg-card px-3 py-1 font-medium text-foreground">
                Kuota: {cfg.used} / {cfg.maxPerUser}
              </span>
              {cfg.paidEnabled && (
                <span className="rounded-full border border-primary/30 bg-primary/10 px-3 py-1 font-medium text-primary">
                  Gratis {cfg.freeQuota} · Tambahan {formatIdr(cfg.pricePerSubdomainCents)}/subdomain
                </span>
              )}
            </div>
          )}
        </div>

        {fallbackNotice && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-amber-300">
                  QRIS sedang bermasalah — pembayaran dialihkan ke Saldo Wallet
                </p>
                <p className="text-muted-foreground mt-0.5">
                  Alasan: {fallbackNotice.reason}. Dibutuhkan{" "}
                  <strong className="text-foreground">{formatIdr(fallbackNotice.totalCostCents)}</strong>, saldo kamu{" "}
                  <strong className="text-foreground">{formatIdr(fallbackNotice.walletBalanceCents)}</strong>.
                </p>
              </div>
            </div>
            <Link
              href="/billing/wallet"
              className="rounded-lg bg-foreground px-3 py-1.5 text-xs font-medium text-background hover:opacity-90"
            >
              Isi Saldo Wallet
            </Link>
          </div>
        )}

        {cfgLoading ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground py-6">
            <Loader2 className="h-4 w-4 animate-spin" /> Memuat konfigurasi...
          </div>
        ) : !cfg?.enabled ? (
          <div className="rounded-xl border border-border bg-card p-5 text-xs text-muted-foreground">
            Fitur subdomain Cloudflare belum diaktifkan oleh admin (<code>/admin/domains</code>).
          </div>
        ) : (
          <div className="rounded-xl border border-border bg-card p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  Klaim Multiple Subdomain (.{cfg.baseDomain})
                </h2>
                <p className="text-xs text-muted-foreground">
                  Tipe record diizinkan:{" "}
                  <span className="text-foreground font-medium">
                    {cfg.allowedRecordTypes.join(", ")}
                  </span>
                </p>
              </div>
              <button
                type="button"
                disabled={rows.length >= 10}
                onClick={() =>
                  setRows((prev) => [
                    ...prev,
                    emptyRow(cfg.allowedRecordTypes[0] ?? "A", cfg.availableDomains[0]?.id ?? ""),
                  ])
                }
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" /> Tambah Baris
              </button>
            </div>

            <div className="space-y-3">
              {rows.map((row, idx) => {
                const av = availability[row.key];
                const needsCustomTarget =
                  row.mode === "custom" ||
                  row.recordType === "TXT" ||
                  row.recordType === "CNAME" ||
                  row.recordType === "AAAA";
                return (
                  <div
                    key={row.key}
                    className="rounded-lg border border-border bg-background p-3 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-muted-foreground">
                        Subdomain #{idx + 1}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void checkRow(row)}
                          className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-0.5 text-[11px] text-foreground hover:bg-muted"
                        >
                          <Search className="h-3 w-3" /> Cek Ketersediaan
                        </button>
                        {rows.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setRows((prev) => prev.filter((r) => r.key !== row.key))
                            }
                            className="text-muted-foreground hover:text-destructive"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <div className="sm:col-span-4 flex items-center gap-1.5">
                        <input
                          type="text"
                          value={row.subdomain}
                          onChange={(e) =>
                            updateRow(row.key, {
                              subdomain: e.target.value.toLowerCase(),
                            })
                          }
                          onBlur={() => void checkRow(row)}
                          placeholder="nama-subdomain"
                          className={inputCls}
                        />
                        {cfg.availableDomains.length > 1 ? (
                          <select
                            value={row.domainZoneId}
                            onChange={(e) =>
                              updateRow(row.key, { domainZoneId: e.target.value })
                            }
                            className="shrink-0 max-w-[130px] rounded-lg border border-border bg-card px-2 py-1.5 text-[11px] text-foreground outline-none"
                          >
                            {cfg.availableDomains.map((d) => (
                              <option key={d.id} value={d.id}>
                                .{d.baseDomain}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="shrink-0 text-[11px] text-muted-foreground">
                            .{cfg.baseDomain}
                          </span>
                        )}
                      </div>

                      <div className="sm:col-span-2">
                        <select
                          value={row.recordType}
                          onChange={(e) =>
                            updateRow(row.key, {
                              recordType: e.target.value as AllowedRecordType,
                            })
                          }
                          className={inputCls}
                        >
                          {cfg.allowedRecordTypes.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </div>

                      {row.recordType !== "TXT" && (
                        <div className="sm:col-span-3">
                          <select
                            value={row.mode}
                            onChange={(e) =>
                              updateRow(row.key, {
                                mode: e.target.value as "server" | "custom",
                              })
                            }
                            className={inputCls}
                          >
                            <option value="server">Pilih Server Saya</option>
                            {cfg.allowCustomTarget && (
                              <option value="custom">Isi Target Sendiri</option>
                            )}
                          </select>
                        </div>
                      )}

                      <div className={row.recordType === "TXT" ? "sm:col-span-6" : "sm:col-span-3"}>
                        {!needsCustomTarget ? (
                          <select
                            value={row.serverId}
                            onChange={(e) =>
                              updateRow(row.key, { serverId: e.target.value })
                            }
                            className={inputCls}
                          >
                            <option value="">-- Pilih Server --</option>
                            {myServers.map((s) => (
                              <option key={s.uuid} value={s.uuid}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="text"
                            value={row.target}
                            onChange={(e) =>
                              updateRow(row.key, { target: e.target.value })
                            }
                            placeholder={
                              row.recordType === "TXT"
                                ? "Teks TXT (mis. v=spf1 ...)"
                                : row.recordType === "CNAME"
                                  ? "target.domain.com"
                                  : row.recordType === "AAAA"
                                    ? "2001:db8::1"
                                    : "1.2.3.4"
                            }
                            className={inputCls}
                          />
                        )}
                      </div>
                    </div>

                    {row.recordType === "SRV" && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={row.srvService}
                          onChange={(e) =>
                            updateRow(row.key, { srvService: e.target.value })
                          }
                          placeholder="_minecraft._tcp"
                          className={inputCls}
                        />
                        <input
                          type="number"
                          value={row.port}
                          onChange={(e) =>
                            updateRow(row.key, { port: e.target.value })
                          }
                          placeholder="Port (mis. 25565)"
                          className={inputCls}
                        />
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-1.5">
                        {av?.checking && (
                          <span className="text-muted-foreground">Memeriksa...</span>
                        )}
                        {!av?.checking && av?.text && (
                          <span
                            className={`inline-flex items-center gap-1 ${
                              av.available ? "text-emerald-400" : "text-destructive"
                            }`}
                          >
                            {av.available ? (
                              <CheckCircle2 className="h-3 w-3" />
                            ) : (
                              <XCircle className="h-3 w-3" />
                            )}
                            {av.text}
                          </span>
                        )}
                      </div>
                      {row.recordType !== "SRV" && row.recordType !== "TXT" && (
                        <label className="flex items-center gap-1.5 text-muted-foreground cursor-pointer">
                          <input
                            type="checkbox"
                            checked={row.proxied}
                            onChange={(e) =>
                              updateRow(row.key, { proxied: e.target.checked })
                            }
                          />
                          Cloudflare Proxy (HTTP/HTTPS)
                        </label>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Checkout Section */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
              {totalCostCents > 0 ? (
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="font-semibold text-foreground">
                    Total ({billableCount} berbayar):{" "}
                    <span className="text-primary">{formatIdr(totalCostCents)}</span>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPaymentMethod("wallet")}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                        paymentMethod === "wallet"
                          ? "border-primary bg-primary/15 text-primary"
                          : "border-border bg-background text-muted-foreground"
                      }`}
                    >
                      <Wallet className="h-3.5 w-3.5" />
                      Saldo ({formatIdr(cfg.walletBalanceCents)})
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMethod("qris")}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                        paymentMethod === "qris"
                          ? "border-primary bg-primary/15 text-primary"
                          : "border-border bg-background text-muted-foreground"
                      }`}
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      QRIS
                    </button>
                  </div>
                  {paymentMethod === "qris" && cfg.qrisGateways.length > 0 && (
                    <select
                      value={gatewayId}
                      onChange={(e) => setGatewayId(e.target.value)}
                      className="rounded-lg border border-border bg-background px-2.5 py-1 text-xs text-foreground"
                    >
                      {cfg.qrisGateways.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              ) : (
                <span className="text-xs text-emerald-400 font-medium">
                  Gratis (menggunakan kuota gratis kamu)
                </span>
              )}

              <button
                type="button"
                disabled={claimMut.isPending}
                onClick={handleSubmit}
                className="inline-flex items-center gap-1.5 rounded-lg bg-foreground px-4 py-2 text-xs font-medium text-background hover:opacity-90 disabled:opacity-50"
              >
                {claimMut.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {totalCostCents > 0
                  ? `Checkout & Klaim (${formatIdr(totalCostCents)})`
                  : `Klaim ${rows.length > 1 ? `${rows.length} Subdomain` : "Subdomain"}`}
              </button>
            </div>
          </div>
        )}

        {/* List of Claimed Domains */}
        <div className="rounded-xl border border-border bg-card">
          <div className="border-b border-border px-4 py-3">
            <h2 className="text-sm font-semibold text-foreground">
              Subdomain Kamu ({domains.length})
            </h2>
          </div>
          <div className="p-4">
            {listLoading ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground py-4">
                <Loader2 className="h-4 w-4 animate-spin" /> Memuat...
              </div>
            ) : domains.length === 0 ? (
              <p className="text-xs text-muted-foreground py-4">
                Kamu belum mengklaim subdomain apa pun.
              </p>
            ) : (
              <div className="divide-y divide-border rounded-lg border border-border bg-background">
                {domains.map((dom) => (
                  <div
                    key={dom.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-foreground truncate">
                          {dom.fullDomain}
                        </span>
                        <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                          {dom.recordType}
                        </span>
                        {dom.proxied && (
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-400">
                            Proxied
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-0.5 flex items-center gap-1.5">
                        {dom.serverName && (
                          <span className="inline-flex items-center gap-1 text-primary">
                            <ServerIcon className="h-3 w-3" /> {dom.serverName} ·
                          </span>
                        )}
                        Target: {dom.target}
                        {dom.port ? `:${dom.port}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(dom.fullDomain);
                          toast.success("Domain disalin");
                        }}
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                        title="Salin domain"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={removeMut.isPending}
                        onClick={() => removeMut.mutate({ id: dom.id })}
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        title="Hapus subdomain"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* QRIS Payment Modal */}
      {qrisModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setQrisModal(null)}
        >
          <div
            className="w-full max-w-sm rounded-xl border border-border bg-card p-5 shadow-xl space-y-3 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-foreground">
                Pembayaran QRIS Subdomain
              </h3>
              <button
                type="button"
                onClick={() => setQrisModal(null)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              Order: <code>{qrisModal.orderId}</code> · Total:{" "}
              <strong className="text-foreground">
                {formatIdr(qrisModal.totalCostCents)}
              </strong>
            </p>
            {qrisModal.qrisImageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={qrisModal.qrisImageUrl}
                alt="QRIS"
                className="mx-auto h-52 w-52 rounded-lg border border-border bg-white p-2 object-contain"
              />
            ) : qrisModal.paymentUrl ? (
              <a
                href={qrisModal.paymentUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-block rounded-lg bg-foreground px-4 py-2 text-xs font-medium text-background"
              >
                Buka Halaman Pembayaran
              </a>
            ) : (
              <p className="break-all rounded-lg border border-border bg-background p-2 text-[10px] font-mono text-muted-foreground">
                {qrisModal.qrisString || "Menunggu QRIS..."}
              </p>
            )}
            <p className="text-[11px] text-muted-foreground flex items-center justify-center gap-1.5">
              <Loader2 className="h-3 w-3 animate-spin" /> Menunggu konfirmasi pembayaran...
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
