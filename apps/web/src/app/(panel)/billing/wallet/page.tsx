"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import {
  ArrowUpRight, ArrowDownLeft, RotateCcw,
  SlidersHorizontal, Clock, CreditCard, Banknote,
  Wallet, ChevronLeft, ChevronRight, Pencil, QrCode, RefreshCw, ExternalLink,
} from "lucide-react";
import QRCode from "qrcode";
import { toast } from "sonner";
import { orpc } from "@/utils/orpc";
import { formatCurrency, formatDateWib } from "@/lib/format";
import { cn } from "@struxa/ui/lib/utils";
import { Button } from "@struxa/ui/components/button";
import { useMediaQuery } from "@struxa/ui/hooks/use-media-query";
import { Input } from "@struxa/ui/components/input";
import {
  Dialog,
  DialogPopup,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@struxa/ui/components/dialog";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@struxa/ui/components/sheet";

type TxType = "topup" | "refund" | "charge" | "adjustment" | "expired";

function formatBalance(cents: number, currency: string) {
  return formatCurrency(cents, currency);
}

function formatAmount(cents: number, currency: string) {
  return formatCurrency(Math.abs(cents), currency);
}

function formatDate(date: Date | string) {
  return formatDateWib(date, true);
}

const TYPE_ICON: Record<TxType, React.ElementType> = {
  topup: ArrowUpRight,
  refund: RotateCcw,
  charge: ArrowDownLeft,
  adjustment: SlidersHorizontal,
  expired: Clock,
};

const TYPE_POSITIVE: Record<TxType, boolean> = {
  topup: true,
  refund: true,
  charge: false,
  adjustment: false,
  expired: false,
};

const PROVIDER_ICON: Record<string, React.ElementType> = {
  stripe: CreditCard,
  simpay: Banknote,
  paypal: CreditCard,
  przelewy24: Banknote,
  midtrans: QrCode,
  pixpayz: QrCode,
  tako: QrCode,
  mustikapayment: QrCode,
  payinaja: QrCode,
};

const PRESET_AMOUNTS_USD = [5, 10, 25, 50];
const PRESET_AMOUNTS_IDR = [10000, 25000, 50000, 100000];

interface QrisSession {
  transactionId: string;
  orderId: string;
  providerTransactionId: string;
  paymentUrl?: string;
  qrisString?: string;
  qrisImageUrl?: string;
  expiresAt?: string;
  amountCents: number;
  currency: string;
}

function TopUpForm({
  currency,
  isPending,
  onSubmit,
}: {
  currency: string;
  isPending: boolean;
  onSubmit: (amountCents: number) => void;
}) {
  const t = useTranslations("panel.billing.wallet");
  const isIdr = currency.toUpperCase() === "IDR";
  const presets = isIdr ? PRESET_AMOUNTS_IDR : PRESET_AMOUNTS_USD;
  const minAmount = isIdr ? 1000 : 1;
  const [selectedPreset, setSelectedPreset] = useState<number | null>(null);
  const [customAmount, setCustomAmount] = useState("");

  const resolvedAmount = selectedPreset ?? (customAmount ? parseFloat(customAmount) : null);

  function handleSubmit() {
    if (!resolvedAmount || !Number.isFinite(resolvedAmount) || resolvedAmount < minAmount) return;
    onSubmit(Math.round(resolvedAmount * 100));
  }

  return (
    <div className="flex flex-col gap-3 p-5">
      <div className="grid grid-cols-2 gap-2">
        {presets.map((amount) => (
          <button
            key={amount}
            type="button"
            onClick={() => { setSelectedPreset(amount); setCustomAmount(""); }}
            className={cn(
              "rounded-xl border py-2.5 text-sm font-medium transition-all",
              selectedPreset === amount
                ? "border-foreground bg-foreground text-background"
                : "border-border bg-transparent text-muted-foreground hover:border-foreground/40 hover:text-foreground",
            )}
          >
            {formatBalance(amount * 100, currency)}
          </button>
        ))}
      </div>

      <Input
        type="number"
        min={minAmount}
        step={isIdr ? "1000" : "0.01"}
        placeholder={t("topUpSheet.customAmountPlaceholder")}
        value={customAmount}
        onChange={(e) => { setCustomAmount(e.target.value); setSelectedPreset(null); }}
      />

      <Button
        className="w-full"
        disabled={!resolvedAmount || !Number.isFinite(resolvedAmount) || resolvedAmount < minAmount || isPending}
        onClick={handleSubmit}
      >
        {isPending ? t("topUpSheet.processing") : t("topUpSheet.confirm")}
      </Button>
    </div>
  );
}

const DURATION_KEYS = new Set(["7day", "1month", "3months", "6months", "1year"]);
const DURATION_LEGACY: Record<string, string> = {
  "7 Days": "7day", "7 days": "7day",
  "1 Month": "1month", "1 month": "1month", "Monthly": "1month", "monthly": "1month",
  "3 Months": "3months", "3 months": "3months",
  "6 Months": "6months", "6 months": "6months",
  "1 Year": "1year", "1 year": "1year", "Yearly": "1year", "yearly": "1year",
};
const TX_DESC_KEYS = new Set(["referral_bonus", "referral_commission", "wallet_topup"]);
const TX_DESC_LEGACY: Record<string, string> = {
  "Wallet top-up via payment provider": "wallet_topup",
};
const PROVIDER_DISPLAY: Record<string, string> = {
  stripe: "Stripe",
  simpay: "SimPay",
  paypal: "PayPal",
  przelewy24: "Przelewy24",
};

export default function WalletPage() {
  const t = useTranslations("panel.billing.wallet");
  const tBilling = useTranslations("panel.billing");
  const tr = useTranslations("panel.billing.wallet.referral");
  const tc = useTranslations("common");
  const router = useRouter();
  const searchParams = useSearchParams();
  const isMobile = useMediaQuery("max-sm");
  const [open, setOpen] = useState(false);
  const [topupStep, setTopupStep] = useState<"provider" | "amount" | "qris">("provider");
  const [selectedGatewayId, setSelectedGatewayId] = useState<string | null>(null);
  const [qrisSession, setQrisSession] = useState<QrisSession | null>(null);
  const [qrisDataUrl, setQrisDataUrl] = useState<string | null>(null);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const successHandled = useRef(false);

  const [inputCode, setInputCode] = useState("");
  const [newCode, setNewCode] = useState("");
  const [editingCode, setEditingCode] = useState(false);
  const [editCode, setEditCode] = useState("");
  const [txPage, setTxPage] = useState(0);
  const queryClient = useQueryClient();

  const TX_PAGE_SIZE = 10;

  const { data: wallet, refetch: refetchWallet } = useQuery(orpc.billing.getWallet.queryOptions());
  const { data: txRaw = [], isLoading: txLoading, refetch: refetchTransactions } = useQuery(
    orpc.billing.listWalletTransactions.queryOptions({ input: { limit: TX_PAGE_SIZE + 1, offset: txPage * TX_PAGE_SIZE } }),
  );
  const hasNextPage = txRaw.length > TX_PAGE_SIZE;
  const transactions = txRaw.slice(0, TX_PAGE_SIZE);
  const { data: gateways = [] } = useQuery(orpc.billing.listActiveGateways.queryOptions());
  const { data: billingConfig } = useQuery(orpc.billing.getConfig.queryOptions());
  const { data: referralCode } = useQuery({
    ...orpc.billing.getReferralCode.queryOptions(),
    enabled: !!billingConfig?.referralEnabled,
  });

  const generateCodeMutation = useMutation({
    ...orpc.billing.generateReferralCode.mutationOptions(),
    meta: { customError: true },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: orpc.billing.getReferralCode.key() });
      setNewCode("");
      toast.success(tr("generateSuccess"));
    },
    onError: (err: Error) => {
      const code = (err as { data?: { code?: string } })?.data?.code;
      if (code === "CODE_TAKEN") toast.error(tr("errorCodeTaken"));
      else toast.error(tr("errorGeneric"));
    },
  });

  const updateCodeMutation = useMutation({
    ...orpc.billing.updateReferralCode.mutationOptions(),
    meta: { customError: true },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: orpc.billing.getReferralCode.key() });
      setEditingCode(false);
      setEditCode("");
      toast.success(tr("updateSuccess"));
    },
    onError: (err: Error) => {
      const code = (err as { data?: { code?: string } })?.data?.code;
      if (code === "CODE_TAKEN") toast.error(tr("errorCodeTaken"));
      else toast.error(tr("errorGeneric"));
    },
  });

  const applyCodeMutation = useMutation({
    ...orpc.billing.applyReferralCode.mutationOptions(),
    meta: { customError: true },
    onSuccess: () => {
      toast.success(tr("applySuccess"));
      setInputCode("");
    },
    onError: (err: Error) => {
      const code = (err as { data?: { code?: string } })?.data?.code;
      if (code === "SELF_REFERRAL") toast.error(tr("errorSelfReferral"));
      else if (code === "ALREADY_APPLIED") toast.error(tr("errorAlreadyApplied"));
      else if (code === "CODE_NOT_FOUND") toast.error(tr("errorCodeNotFound"));
      else toast.error(tr("errorGeneric"));
    },
  });

  const topupMutation = useMutation({
    ...orpc.billing.createTopupSession.mutationOptions(),
    meta: { customError: true },
    onSuccess: async (res) => {
      if (res.mode === "redirect") {
        router.push(res.url as never);
        return;
      }
      setQrisSession({
        transactionId: res.transactionId,
        orderId: res.orderId,
        providerTransactionId: res.providerTransactionId,
        paymentUrl: res.paymentUrl,
        qrisString: res.qrisString,
        qrisImageUrl: res.qrisImageUrl,
        expiresAt: res.expiresAt,
        amountCents: res.amountCents,
        currency: res.currency,
      });
      if (res.qrisString) {
        try {
          const dataUrl = await QRCode.toDataURL(res.qrisString, { width: 256, margin: 2 });
          setQrisDataUrl(dataUrl);
        } catch {
          setQrisDataUrl(null);
        }
      } else {
        setQrisDataUrl(null);
      }
      setTopupStep("qris");
    },
    onError: (err: Error) => {
      toast.error(err.message || t("topUpError"));
    },
  });

  async function checkQrisNow() {
    if (!qrisSession || checkingStatus) return;
    setCheckingStatus(true);
    try {
      const res = await queryClient.fetchQuery({
        ...orpc.billing.checkTopupStatus.queryOptions({
          input: { transactionId: qrisSession.transactionId },
        }),
        staleTime: 0,
      });
      if (res.status === "succeeded") {
        toast.success(t("topUpSuccess"));
        setOpen(false);
        setQrisSession(null);
        setQrisDataUrl(null);
        setTopupStep("provider");
        void refetchWallet();
        void refetchTransactions();
      } else if (res.status === "expired" || res.status === "failed" || res.status === "canceled") {
        toast.error("Pembayaran QRIS kedaluwarsa atau gagal.");
        setOpen(false);
        setQrisSession(null);
        setQrisDataUrl(null);
        setTopupStep("provider");
      }
    } catch {
      // ignore transient poll errors
    } finally {
      setCheckingStatus(false);
    }
  }

  useEffect(() => {
    if (!open || topupStep !== "qris" || !qrisSession) return;
    const timer = setInterval(() => {
      void checkQrisNow();
    }, 4000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, topupStep, qrisSession?.transactionId]);

  useEffect(() => {
    if (searchParams.get("topup") === "success" && !successHandled.current) {
      successHandled.current = true;
      toast.success(t("topUpSuccess"));
      void refetchWallet();
      void refetchTransactions();
      const url = new URL(window.location.href);
      url.searchParams.delete("topup");
      router.replace((url.pathname + (url.search || "")) as never);
    }
  }, [searchParams, t, refetchWallet, refetchTransactions, router]);

  const currency = wallet?.currency ?? "IDR";

  function openTopup() {
    if (gateways.length === 0) {
      toast.error(t("noGateway"));
      return;
    }
    if (gateways.length === 1) {
      setSelectedGatewayId(gateways[0]!.id);
      setTopupStep("amount");
    } else {
      setSelectedGatewayId(null);
      setTopupStep("provider");
    }
    setOpen(true);
  }

  function handleClose(v: boolean) {
    setOpen(v);
    if (!v) {
      setSelectedGatewayId(null);
      setQrisSession(null);
      setQrisDataUrl(null);
      setTopupStep("provider");
    }
  }

  function handleTopup(amountCents: number) {
    const base = typeof window !== "undefined" ? window.location.origin : "";
    topupMutation.mutate({
      gatewayId: selectedGatewayId!,
      amountCents,
      successUrl: `${base}/billing/wallet?topup=success`,
      cancelUrl: `${base}/billing/wallet`,
    });
  }

  function applyCode() {
    if (!inputCode.trim()) return;
    applyCodeMutation.mutate({ code: inputCode.trim() });
  }

  const isProviderStep = topupStep === "provider";
  const isQrisStep = topupStep === "qris";
  const modalTitle = isQrisStep
    ? "Bayar dengan QRIS"
    : isProviderStep
      ? t("chooseProvider")
      : t("topUpSheet.title");
  const modalDesc = isQrisStep
    ? "Scan QRIS di bawah dengan e-wallet atau mobile banking kamu. Saldo masuk otomatis."
    : isProviderStep
      ? t("chooseProviderDesc")
      : t("topUpSheet.description");

  const BANNER_PROVIDERS = ["stripe", "simpay", "paypal", "przelewy24"];

  const modalContent = isQrisStep && qrisSession ? (
    <div className="flex flex-col items-center gap-4 p-5 text-center">
      <div className="w-full rounded-xl border border-border bg-background px-4 py-3">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Nominal
        </div>
        <div className="mt-1 text-2xl font-bold tabular-nums text-foreground">
          {formatBalance(qrisSession.amountCents, qrisSession.currency)}
        </div>
        <div className="mt-0.5 font-mono text-xs text-muted-foreground">
          {qrisSession.orderId}
        </div>
      </div>

      {qrisDataUrl || qrisSession.qrisImageUrl ? (
        <div className="rounded-xl border border-border bg-white p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={qrisDataUrl ?? qrisSession.qrisImageUrl}
            alt="QRIS"
            className="h-52 w-52 object-contain"
          />
        </div>
      ) : null}

      {qrisSession.paymentUrl && (
        <a
          href={qrisSession.paymentUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-[10px] border border-border bg-card text-sm font-medium text-foreground transition-colors hover:bg-muted"
        >
          <ExternalLink className="h-4 w-4" />
          Buka Halaman Pembayaran
        </a>
      )}

      {qrisSession.expiresAt && (
        <p className="text-xs text-muted-foreground">
          Batas waktu: <span className="font-mono">{qrisSession.expiresAt}</span>
        </p>
      )}

      <div className="flex w-full items-center gap-2">
        <Button
          type="button"
          variant="outline"
          className="flex-1"
          disabled={checkingStatus}
          onClick={() => void checkQrisNow()}
        >
          <RefreshCw className={cn("h-3.5 w-3.5", checkingStatus && "animate-spin")} />
          {checkingStatus ? "Memeriksa…" : "Cek Status Pembayaran"}
        </Button>
      </div>
    </div>
  ) : isProviderStep ? (
    <div className="flex flex-col gap-2 p-5">
      {gateways.map((gw) => {
        const hasBanner = BANNER_PROVIDERS.includes(gw.provider);
        const Icon = PROVIDER_ICON[gw.provider] ?? Wallet;
        return (
          <button
            key={gw.id}
            type="button"
            onClick={() => { setSelectedGatewayId(gw.id); setTopupStep("amount"); }}
            className="overflow-hidden rounded-xl border border-border transition-all hover:border-foreground/40 hover:bg-muted/30"
          >
            {hasBanner ? (
              <div className="flex items-center justify-center px-4 py-3">
                <img
                  src={`/providers/${gw.provider}-long.png`}
                  alt={gw.name}
                  className="h-7 w-auto object-contain"
                />
              </div>
            ) : (
              <div className="flex items-center gap-3 px-4 py-3 text-left">
                <Icon className="size-4 shrink-0 text-muted-foreground" />
                <span className="text-sm font-medium text-foreground">{gw.name}</span>
              </div>
            )}
          </button>
        );
      })}
    </div>
  ) : (
    <>
      {gateways.length > 1 && (
        <button
          type="button"
          onClick={() => setTopupStep("provider")}
          className="flex items-center gap-1 px-5 pt-3 text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          <ChevronLeft className="size-3" />
          {t("back")}
        </button>
      )}
      <TopUpForm currency={currency} isPending={topupMutation.isPending} onSubmit={handleTopup} />
    </>
  );

  return (
    <div className="flex-1 overflow-auto px-4 py-5 sm:px-6">
      <div className="mx-auto max-w-3xl flex flex-col gap-6">

        {/* Balance card */}
        <div className="rounded-2xl border border-border bg-card px-6 py-6 flex items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <p className="text-xs text-muted-foreground">{t("balance")}</p>
            <p className="text-4xl font-bold tabular-nums text-foreground leading-none">
              {wallet ? formatBalance(wallet.balanceCents, currency) : "-"}
            </p>
          </div>
          <Button onClick={openTopup} size="sm">
            {t("topUp")}
          </Button>
        </div>

        {/* Transaction history */}
        <div className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-foreground">{t("transactions")}</h2>

          {txLoading ? (
            <div className="flex flex-col gap-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-14 animate-pulse rounded-xl border border-border bg-muted/30" />
              ))}
            </div>
          ) : transactions.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-14 text-center">
              <Wallet className="size-8 text-muted-foreground/20" />
              <p className="text-sm text-muted-foreground">{t("noTransactions")}</p>
              <p className="text-xs text-muted-foreground/60">{t("noTransactionsHint")}</p>
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-border bg-card divide-y divide-border/60">
              {transactions.map((tx) => {
                const Icon = TYPE_ICON[tx.type as TxType] ?? ArrowUpRight;
                const isPositive = tx.type === "adjustment" ? tx.amountCents > 0 : (TYPE_POSITIVE[tx.type as TxType] ?? false);
                return (
                  <div key={tx.id} className="flex items-center gap-3 px-4 py-3.5">
                    <div className={cn(
                      "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                      isPositive ? "bg-emerald-500/10 text-emerald-500" : "bg-red-500/10 text-red-500",
                    )}>
                      <Icon className="size-3.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground">
                        {t(`types.${tx.type as TxType}`)}
                        {tx.description && (() => {
                          const desc = TX_DESC_LEGACY[tx.description] ?? tx.description;
                          if (desc.startsWith("wallet_topup:")) {
                            const providerKey = desc.slice("wallet_topup:".length);
                            const providerName = PROVIDER_DISPLAY[providerKey] ?? providerKey;
                            return <span className="ml-1.5 font-normal text-muted-foreground">- {t("txDescriptions.wallet_topup_via", { provider: providerName })}</span>;
                          }
                          if (TX_DESC_KEYS.has(desc)) {
                            return <span className="ml-1.5 font-normal text-muted-foreground">- {t(`txDescriptions.${desc}`)}</span>;
                          }
                          const sep = desc.lastIndexOf(" - ");
                          if (sep !== -1) {
                            const rawSuffix = desc.slice(sep + 3);
                            if (rawSuffix.startsWith("extension:")) {
                              const durKey = rawSuffix.slice("extension:".length);
                              const dur = DURATION_KEYS.has(durKey) ? durKey : null;
                              if (dur) {
                                return <span className="ml-1.5 font-normal text-muted-foreground">- {desc.slice(0, sep)} - {t("txDescriptions.extension")} ({tBilling(`durations.${dur}`)})</span>;
                              }
                            }
                            const suffix = DURATION_KEYS.has(rawSuffix) ? rawSuffix : (DURATION_LEGACY[rawSuffix] ?? null);
                            if (suffix) {
                              return <span className="ml-1.5 font-normal text-muted-foreground">- {desc.slice(0, sep)} - {tBilling(`durations.${suffix}`)}</span>;
                            }
                          }
                          return <span className="ml-1.5 font-normal text-muted-foreground">- {desc}</span>;
                        })()}
                      </p>
                      <p className="text-xs text-muted-foreground">{formatDate(tx.createdAt)}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className={cn("text-sm font-semibold tabular-nums", isPositive ? "text-emerald-500" : "text-red-500")}>
                        {isPositive ? "+" : "−"}{formatAmount(tx.amountCents, tx.currency)}
                      </p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {formatBalance(tx.balanceAfterCents, tx.currency)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {(txPage > 0 || hasNextPage) && !txLoading && (
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setTxPage((p) => p - 1)}
                disabled={txPage === 0}
                className="flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
              >
                <ChevronLeft className="size-3.5" />
                {tc("prev")}
              </button>
              <span className="text-xs text-muted-foreground">{tc("page", { page: txPage + 1 })}</span>
              <button
                type="button"
                onClick={() => setTxPage((p) => p + 1)}
                disabled={!hasNextPage}
                className="flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
              >
                {tc("next")}
                <ChevronRight className="size-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Referral program */}
        {billingConfig?.referralEnabled && <div className="flex flex-col gap-3">
          <div>
            <h2 className="text-sm font-semibold text-foreground">{tr("title")}</h2>
            <p className="text-xs text-muted-foreground mt-0.5">{tr("subtitle")}</p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {/* Your referral code */}
            <div className="rounded-xl border border-border bg-card p-4 flex flex-col gap-3">
              <div>
                <p className="text-xs font-semibold text-foreground">{tr("yourCode")}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">{tr("yourCodeDesc")}</p>
              </div>
              {referralCode ? (
                <div className="flex flex-col gap-2">
                  {editingCode ? (
                    <div className="flex gap-2">
                      <Input
                        value={editCode}
                        onChange={(e) => setEditCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ""))}
                        placeholder={referralCode.code}
                        className="font-mono text-xs h-8"
                        maxLength={30}
                        autoFocus
                      />
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => updateCodeMutation.mutate({ code: editCode })}
                        disabled={editCode.length < 3 || updateCodeMutation.isPending}
                        className="shrink-0 h-8"
                      >
                        {tr("save")}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => { setEditingCode(false); setEditCode(""); }}
                        className="shrink-0 h-8"
                      >
                        {tr("cancel")}
                      </Button>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <Input
                        readOnly
                        value={referralCode.code}
                        className="font-mono text-xs h-8 bg-muted/40"
                      />
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        aria-label={tr("editCode")}
                        onClick={() => { setEditCode(referralCode.code); setEditingCode(true); }}
                        className="shrink-0 h-8 w-8"
                      >
                        <Pencil className="size-3.5" />
                      </Button>
                    </div>
                  )}
                  <p className="text-[10px] text-muted-foreground">{tr("usageCount", { count: referralCode.usageCount })}</p>
                </div>
              ) : (
                <div className="flex gap-2">
                  <Input
                    value={newCode}
                    onChange={(e) => setNewCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ""))}
                    placeholder={tr("codePlaceholderCreate")}
                    className="font-mono text-xs h-8"
                    maxLength={30}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => generateCodeMutation.mutate({ code: newCode })}
                    disabled={newCode.length < 3 || generateCodeMutation.isPending}
                    className="shrink-0 h-8"
                  >
                    {tr("create")}
                  </Button>
                </div>
              )}
            </div>

            {/* Apply a code */}
            <div className="rounded-xl border border-border bg-card p-4 flex flex-col gap-3">
              <div>
                <p className="text-xs font-semibold text-foreground">{tr("enterCode")}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">{tr("enterCodeDesc")}</p>
              </div>
              <div className="flex gap-2">
                <Input
                  value={inputCode}
                  onChange={(e) => setInputCode(e.target.value)}
                  placeholder={tr("codePlaceholder")}
                  className="text-xs h-8 font-mono"
                  disabled={applyCodeMutation.isPending}
                />
                <Button
                  type="button"
                  size="sm"
                  onClick={applyCode}
                  disabled={!inputCode.trim() || applyCodeMutation.isPending}
                  className="shrink-0 h-8"
                >
                  {tr("apply")}
                </Button>
              </div>
            </div>
          </div>
        </div>}

      </div>

      {isMobile ? (
        <Sheet open={open} onOpenChange={handleClose}>
          <SheetContent side="bottom">
            <SheetHeader>
              <SheetTitle>{modalTitle}</SheetTitle>
              <SheetDescription>{modalDesc}</SheetDescription>
            </SheetHeader>
            {modalContent}
          </SheetContent>
        </Sheet>
      ) : (
        <Dialog open={open} onOpenChange={handleClose}>
          <DialogPopup className="max-w-sm">
            <DialogHeader>
              <DialogTitle>{modalTitle}</DialogTitle>
              <DialogDescription>{modalDesc}</DialogDescription>
            </DialogHeader>
            {modalContent}
          </DialogPopup>
        </Dialog>
      )}
    </div>
  );
}
