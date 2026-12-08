"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { QrCode, ExternalLink, Globe, Workflow, Bot, Sparkles } from "lucide-react";
import { orpc } from "@/utils/orpc";

export function AdminPluginsTab() {
  const { data: paymentPlugins = [] } = useQuery(
    orpc.billing.listPaymentPlugins.queryOptions(),
  );
  const { data: activeGateways = [] } = useQuery(
    orpc.billing.adminListGateways.queryOptions(),
  );

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border bg-card">
        <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
          <div className="flex items-start gap-2.5">
            <QrCode className="h-4 w-4 text-primary shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Plugin Pembayaran QRIS
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Plugin gateway pembayaran yang tersedia untuk topup saldo, plan, dan pembelian subdomain.
              </p>
            </div>
          </div>
          <Link
            href="/admin/billing"
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted transition-colors"
          >
            Atur di Billing
            <ExternalLink className="h-3 w-3" />
          </Link>
        </div>
        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {paymentPlugins.map((plugin) => {
            const configured = activeGateways.find((g) => g.provider === plugin.id);
            return (
              <div
                key={plugin.id}
                className="rounded-lg border border-border bg-background p-3 flex items-start justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-foreground truncate">
                    {plugin.name}
                  </p>
                  <p className="text-[11px] text-muted-foreground mt-0.5 line-clamp-2">
                    {plugin.description}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                    configured?.isActive
                      ? "bg-emerald-500/15 text-emerald-400"
                      : configured
                        ? "bg-amber-500/15 text-amber-400"
                        : "bg-muted text-muted-foreground"
                  }`}
                >
                  {configured?.isActive ? "Aktif" : configured ? "Nonaktif" : "Belum disetup"}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        <Link
          href={"/admin/domains" as never}
          className="flex items-center gap-2.5 rounded-xl border border-border bg-card p-3 text-xs hover:border-primary/40"
        >
          <Globe className="h-4 w-4 text-primary shrink-0" />
          <div>
            <p className="font-semibold text-foreground">Subdomain &amp; DNS</p>
            <p className="text-[11px] text-muted-foreground">Cloudflare &amp; harga jual</p>
          </div>
        </Link>
        <Link
          href={"/admin/integrations" as never}
          className="flex items-center gap-2.5 rounded-xl border border-border bg-card p-3 text-xs hover:border-primary/40"
        >
          <Workflow className="h-4 w-4 text-primary shrink-0" />
          <div>
            <p className="font-semibold text-foreground">Integrasi &amp; Keamanan</p>
            <p className="text-[11px] text-muted-foreground">WA, Webhook, Anti-Abuse</p>
          </div>
        </Link>
        <Link
          href={"/admin/telegram" as never}
          className="flex items-center gap-2.5 rounded-xl border border-border bg-card p-3 text-xs hover:border-primary/40"
        >
          <Bot className="h-4 w-4 text-primary shrink-0" />
          <div>
            <p className="font-semibold text-foreground">Bot Telegram Resmi</p>
            <p className="text-[11px] text-muted-foreground">Webhook &amp; Broadcast</p>
          </div>
        </Link>
        <Link
          href={"/admin/ai" as never}
          className="flex items-center gap-2.5 rounded-xl border border-border bg-card p-3 text-xs hover:border-primary/40"
        >
          <Sparkles className="h-4 w-4 text-primary shrink-0" />
          <div>
            <p className="font-semibold text-foreground">AI Support Pool</p>
            <p className="text-[11px] text-muted-foreground">OpenRouter, Gemini, NVIDIA</p>
          </div>
        </Link>
      </div>
    </div>
  );
}
