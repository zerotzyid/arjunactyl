import { createHash } from "crypto";
import type {
  ChargeStatus,
  ChargeStatusResult,
  CreateChargeInput,
  CreateChargeResult,
  PaymentPlugin,
  PaymentPluginConfig,
  PluginWebhookContext,
  VerifyWebhookResult,
} from "../plugin";
import {
  amountCentsToIdr,
  fetchJsonWithTimeout,
  idrToAmountCents,
  safeCompareStrings,
} from "./http-qris-helpers";

function getMidtransBaseUrl(config: PaymentPluginConfig): string {
  if (config.baseUrl?.trim()) return config.baseUrl.trim().replace(/\/+$/, "");
  return config.sandbox
    ? "https://api.sandbox.midtrans.com"
    : "https://api.midtrans.com";
}

function getMidtransAuthHeader(serverKey: string): string {
  return `Basic ${Buffer.from(`${serverKey}:`).toString("base64")}`;
}

function mapMidtransStatus(txStatus: string | undefined, fraudStatus?: string): ChargeStatus {
  const s = (txStatus ?? "").toLowerCase();
  if (s === "settlement") return "paid";
  if (s === "capture") return fraudStatus === "challenge" ? "pending" : "paid";
  if (s === "expire") return "expired";
  if (s === "cancel") return "canceled";
  if (s === "deny" || s === "failure") return "failed";
  return "pending";
}

export const midtransPlugin: PaymentPlugin = {
  id: "midtrans",
  name: "Midtrans QRIS",
  description: "QRIS resmi melalui Midtrans Core API (GoPay/QRIS, verifikasi SHA-512, sandbox & produksi).",
  kind: "qris",
  currencies: ["IDR"],
  docsUrl: "https://docs.midtrans.com/reference/qris",
  configFields: [
    {
      key: "secretKey",
      label: "Server Key",
      placeholder: "Mid-server-… / SB-Mid-server-…",
      type: "password",
      required: true,
      encrypted: true,
      helpText: "Server Key dari dashboard Midtrans (Settings → Access Keys).",
    },
    {
      key: "publishableKey",
      label: "Client Key (opsional)",
      placeholder: "Mid-client-… / SB-Mid-client-…",
      type: "text",
      required: false,
    },
    {
      key: "sandbox",
      label: "Mode Sandbox",
      type: "boolean",
      helpText: "Aktifkan untuk menggunakan api.sandbox.midtrans.com.",
    },
  ],

  async createCharge(
    config: PaymentPluginConfig,
    input: CreateChargeInput,
  ): Promise<CreateChargeResult> {
    const serverKey = config.secretKey?.trim();
    if (!serverKey) throw new Error("Midtrans Server Key belum dikonfigurasi");

    const baseUrl = getMidtransBaseUrl(config);
    const grossAmount = amountCentsToIdr(input.amountCents);
    const body = {
      payment_type: "qris",
      transaction_details: {
        order_id: input.orderId,
        gross_amount: grossAmount,
      },
      qris: {
        acquirer: "gopay",
      },
      customer_details: {
        email: input.customerEmail,
        first_name: input.customerName ?? "Pelanggan",
      },
      custom_expiry: {
        expiry_duration: 15,
        unit: "minute",
      },
    };

    const res = await fetchJsonWithTimeout(`${baseUrl}/v2/charge`, {
      method: "POST",
      headers: {
        Authorization: getMidtransAuthHeader(serverKey),
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
    });

    const statusCode = String(res.data.status_code ?? "");
    if (!res.ok || (statusCode && !statusCode.startsWith("2"))) {
      throw new Error(
        `Midtrans charge gagal (${res.status}): ${String(res.data.status_message ?? res.text).slice(0, 200)}`,
      );
    }

    const actions = Array.isArray(res.data.actions)
      ? (res.data.actions as Array<{ name?: string; url?: string }>)
      : [];
    const qrAction = actions.find((a) => a.name === "generate-qr-code");

    return {
      providerTransactionId: String(res.data.order_id ?? input.orderId),
      qrisString: typeof res.data.qr_string === "string" ? res.data.qr_string : undefined,
      qrisImageUrl: qrAction?.url,
      expiresAt: typeof res.data.expiry_time === "string" ? res.data.expiry_time : undefined,
      raw: res.data,
    };
  },

  async getStatus(
    config: PaymentPluginConfig,
    providerTransactionId: string,
  ): Promise<ChargeStatusResult> {
    const serverKey = config.secretKey?.trim();
    if (!serverKey) throw new Error("Midtrans Server Key belum dikonfigurasi");

    const baseUrl = getMidtransBaseUrl(config);
    const res = await fetchJsonWithTimeout(
      `${baseUrl}/v2/${encodeURIComponent(providerTransactionId)}/status`,
      {
        method: "GET",
        headers: {
          Authorization: getMidtransAuthHeader(serverKey),
          Accept: "application/json",
        },
      },
    );

    if (!res.ok) {
      throw new Error(`Midtrans status gagal (${res.status})`);
    }

    const gross = Number(res.data.gross_amount ?? 0);
    return {
      status: mapMidtransStatus(
        typeof res.data.transaction_status === "string" ? res.data.transaction_status : undefined,
        typeof res.data.fraud_status === "string" ? res.data.fraud_status : undefined,
      ),
      providerTransactionId: String(res.data.order_id ?? providerTransactionId),
      amountCents: Number.isFinite(gross) && gross > 0 ? idrToAmountCents(gross) : undefined,
      currency: typeof res.data.currency === "string" ? res.data.currency.toUpperCase() : "IDR",
      raw: res.data,
    };
  },

  async verifyWebhook(ctx: PluginWebhookContext): Promise<VerifyWebhookResult> {
    const serverKey = ctx.config.secretKey?.trim();
    if (!serverKey) return { valid: false };

    let body: Record<string, unknown>;
    try {
      body = JSON.parse(ctx.rawBody) as Record<string, unknown>;
    } catch {
      return { valid: false };
    }

    const orderId = String(body.order_id ?? "");
    const statusCode = String(body.status_code ?? "");
    const grossAmount = String(body.gross_amount ?? "");
    const signatureKey = String(body.signature_key ?? "");
    if (!orderId || !statusCode || !grossAmount || !signatureKey) {
      return { valid: false };
    }

    const expected = createHash("sha512")
      .update(`${orderId}${statusCode}${grossAmount}${serverKey}`)
      .digest("hex");

    if (!safeCompareStrings(signatureKey.toLowerCase(), expected.toLowerCase())) {
      return { valid: false };
    }

    const status = mapMidtransStatus(
      typeof body.transaction_status === "string" ? body.transaction_status : undefined,
      typeof body.fraud_status === "string" ? body.fraud_status : undefined,
    );
    const parsedAmount = Number(grossAmount);

    return {
      valid: true,
      event: status === "canceled" ? "failed" : status,
      providerTransactionId: orderId,
      orderId,
      amountCents: Number.isFinite(parsedAmount) ? idrToAmountCents(parsedAmount) : undefined,
      currency: typeof body.currency === "string" ? body.currency.toUpperCase() : "IDR",
      requiresStatusCheck: true,
    };
  },

  async cancel(
    config: PaymentPluginConfig,
    providerTransactionId: string,
  ): Promise<{ canceled: boolean }> {
    const serverKey = config.secretKey?.trim();
    if (!serverKey) return { canceled: false };

    const baseUrl = getMidtransBaseUrl(config);
    const res = await fetchJsonWithTimeout(
      `${baseUrl}/v2/${encodeURIComponent(providerTransactionId)}/cancel`,
      {
        method: "POST",
        headers: {
          Authorization: getMidtransAuthHeader(serverKey),
          Accept: "application/json",
        },
      },
    );
    return { canceled: res.ok };
  },
};
