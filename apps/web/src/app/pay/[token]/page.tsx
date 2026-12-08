"use client";

import { use, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import QRCode from "qrcode";
import { toast } from "sonner";
import { orpc } from "@/utils/orpc";
import { formatCurrency } from "@/lib/format";
import { QrCode, ExternalLink } from "lucide-react";

export default function PublicPayLinkPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = use(params);
  const { data, isLoading, error } = useQuery(
    orpc.payLinks.getInfo.queryOptions({ input: { token } }),
  );

  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [charge, setCharge] = useState<{
    orderId: string;
    qrisImageUrl?: string;
    paymentUrl?: string;
  } | null>(null);

  const payMutation = useMutation({
    ...orpc.payLinks.createQrisCharge.mutationOptions(),
    onSuccess: async (res) => {
      setCharge({
        orderId: res.orderId,
        qrisImageUrl: res.qrisImageUrl,
        paymentUrl: res.paymentUrl,
      });
      if (res.qrisString) {
        try {
          setQrDataUrl(await QRCode.toDataURL(res.qrisString, { width: 256, margin: 2 }));
        } catch {
          setQrDataUrl(null);
        }
      }
    },
    onError: (err: Error) => {
      toast.error(err.message || "Gagal membuat QRIS.");
    },
  });

  return (
    <main className="flex min-h-svh items-center justify-center bg-background px-5 py-10 text-foreground">
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-6">
        <div className="text-lg font-bold tracking-tight">arjunactyl</div>
        <h1 className="mt-4 text-2xl font-bold">Perpanjangan Layanan</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Tautan pembayaran bertanda tangan tanpa perlu login.
        </p>

        {isLoading ? (
          <p className="mt-6 text-sm text-muted-foreground">Memuat detail tagihan…</p>
        ) : error || !data ? (
          <div className="mt-6 rounded-xl border border-danger-border bg-danger-bg p-4 text-sm text-danger-foreground">
            Tautan pembayaran tidak valid atau sudah kedaluwarsa.
          </div>
        ) : charge ? (
          <div className="mt-6 flex flex-col items-center gap-4 text-center">
            <p className="font-mono text-xs text-muted-foreground">{charge.orderId}</p>
            {(qrDataUrl || charge.qrisImageUrl) && (
              <div className="rounded-xl border border-border bg-white p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={qrDataUrl ?? charge.qrisImageUrl}
                  alt="QRIS"
                  className="h-52 w-52 object-contain"
                />
              </div>
            )}
            {charge.paymentUrl && (
              <a
                href={charge.paymentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-[10px] border border-border bg-background text-sm font-semibold"
              >
                <ExternalLink className="h-4 w-4" />
                Buka Halaman Pembayaran
              </a>
            )}
          </div>
        ) : (
          <div className="mt-6 flex flex-col gap-4">
            <div className="rounded-xl border border-border bg-background p-4">
              <div className="text-xs text-muted-foreground">{data.planName}</div>
              <div className="mt-1 text-2xl font-bold tabular-nums">
                {formatCurrency(data.amountCents, data.currency)}
              </div>
            </div>

            {data.gateways.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Belum ada penyedia QRIS aktif. Hubungi operator.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {data.gateways.map((gw) => (
                  <button
                    key={gw.id}
                    type="button"
                    disabled={payMutation.isPending}
                    onClick={() => payMutation.mutate({ token, gatewayId: gw.id })}
                    className="flex h-12 items-center justify-center gap-2 rounded-[10px] bg-primary text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-40"
                  >
                    <QrCode className="h-4 w-4" />
                    Bayar QRIS via {gw.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
