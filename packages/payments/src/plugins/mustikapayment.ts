import type {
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
  getHeaderInsensitive,
  idrToAmountCents,
  joinUrl,
  normalizeBaseUrl,
  normalizeGenericStatus,
  pickFirstNumber,
  pickFirstString,
  safeCompareStrings,
  unwrapDataObject,
  verifyHmacSha256,
} from "./http-qris-helpers";

interface GenericQrisPluginOptions {
  id: string;
  name: string;
  description: string;
  defaultBaseUrl: string;
  defaultCreatePath: string;
  defaultStatusPath: string;
  docsUrl: string;
}

export function createConfigurableQrisPlugin(opts: GenericQrisPluginOptions): PaymentPlugin {
  return {
    id: opts.id,
    name: opts.name,
    description: opts.description,
    kind: "qris",
    currencies: ["IDR"],
    docsUrl: opts.docsUrl,
    configFields: [
      {
        key: "serviceId",
        label: "Merchant ID / Code (opsional)",
        placeholder: "Kode merchant dari dashboard",
        type: "text",
        required: false,
      },
      {
        key: "secretKey",
        label: "API Key",
        placeholder: "API Key merchant",
        type: "password",
        required: true,
        encrypted: true,
      },
      {
        key: "webhookSecret",
        label: "Webhook / Callback Secret",
        placeholder: "Secret verifikasi callback HMAC/token",
        type: "password",
        required: false,
        encrypted: true,
      },
      {
        key: "baseUrl",
        label: "Base URL API",
        placeholder: opts.defaultBaseUrl,
        type: "url",
        required: false,
        helpText: `Default: ${opts.defaultBaseUrl}. Ubah sesuai URL API merchant Anda.`,
      },
      {
        key: "createPath",
        label: "Path Create QRIS",
        placeholder: opts.defaultCreatePath,
        type: "text",
        required: false,
        helpText: "Endpoint POST untuk membuat transaksi QRIS.",
      },
      {
        key: "statusPath",
        label: "Path Cek Status ({id})",
        placeholder: opts.defaultStatusPath,
        type: "text",
        required: false,
        helpText: "Endpoint GET untuk cek status transaksi. Gunakan {id} untuk ID transaksi.",
      },
    ],

    async createCharge(
      config: PaymentPluginConfig,
      input: CreateChargeInput,
    ): Promise<CreateChargeResult> {
      const apiKey = config.secretKey?.trim();
      if (!apiKey) throw new Error(`${opts.name}: API Key belum dikonfigurasi`);

      const baseUrl = normalizeBaseUrl(config.baseUrl, opts.defaultBaseUrl);
      const createPath = config.createPath?.trim() || opts.defaultCreatePath;
      const amountIdr = amountCentsToIdr(input.amountCents);

      const headers: Record<string, string> = {
        Authorization: `Bearer ${apiKey}`,
        "X-API-Key": apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
        "User-Agent": "arjunactyl/1.0",
      };
      if (config.serviceId?.trim()) {
        headers["X-Merchant-Id"] = config.serviceId.trim();
      }

      const res = await fetchJsonWithTimeout(joinUrl(baseUrl, createPath), {
        method: "POST",
        headers,
        body: JSON.stringify({
          api_key: apiKey,
          merchant_id: config.serviceId?.trim() || undefined,
          order_id: input.orderId,
          reference_id: input.orderId,
          merchant_ref: input.orderId,
          method: "QRIS",
          payment_method: "qris",
          amount: amountIdr,
          nominal: amountIdr,
          customer_email: input.customerEmail,
          customer_name: input.customerName ?? "Pelanggan",
          callback_url: input.webhookUrl,
          return_url: input.successUrl,
        }),
      });

      const data = unwrapDataObject(res.data);
      if (!res.ok || data.success === false || data.status === false) {
        throw new Error(
          `${opts.name} gagal membuat QRIS (${res.status}): ${String(data.message ?? data.error ?? res.text).slice(0, 200)}`,
        );
      }

      const txId =
        pickFirstString(data, [
          "reference",
          "invoice_id",
          "transaction_id",
          "trx_id",
          "id",
          "order_id",
        ]) ?? input.orderId;

      return {
        providerTransactionId: txId,
        qrisString: pickFirstString(data, [
          "qris_string",
          "qr_string",
          "qr_content",
          "qris",
          "qr_code",
          "pay_code",
        ]),
        qrisImageUrl: pickFirstString(data, [
          "qris_image",
          "qris_url",
          "qr_url",
          "qr_image",
          "qr_image_url",
        ]),
        paymentUrl: pickFirstString(data, [
          "payment_url",
          "payment_link",
          "checkout_url",
          "url",
        ]),
        expiresAt: pickFirstString(data, ["expired_at", "expires_at", "expiry_time"]),
        raw: data,
      };
    },

    async getStatus(
      config: PaymentPluginConfig,
      providerTransactionId: string,
    ): Promise<ChargeStatusResult> {
      const apiKey = config.secretKey?.trim();
      if (!apiKey) throw new Error(`${opts.name}: API Key belum dikonfigurasi`);

      const baseUrl = normalizeBaseUrl(config.baseUrl, opts.defaultBaseUrl);
      const statusPath = (config.statusPath?.trim() || opts.defaultStatusPath).replace(
        "{id}",
        encodeURIComponent(providerTransactionId),
      );

      const res = await fetchJsonWithTimeout(joinUrl(baseUrl, statusPath), {
        method: "GET",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "X-API-Key": apiKey,
          Accept: "application/json",
          "User-Agent": "arjunactyl/1.0",
        },
      });

      const data = unwrapDataObject(res.data);
      if (!res.ok) {
        throw new Error(`${opts.name} cek status gagal (${res.status})`);
      }

      const amountIdr = pickFirstNumber(data, ["amount", "nominal", "total_amount", "total"]);
      return {
        status: normalizeGenericStatus(
          pickFirstString(data, ["status", "transaction_status", "payment_status"]),
        ),
        providerTransactionId:
          pickFirstString(data, ["reference", "invoice_id", "transaction_id", "trx_id", "id"]) ??
          providerTransactionId,
        amountCents: amountIdr !== undefined ? idrToAmountCents(amountIdr) : undefined,
        currency: "IDR",
        raw: data,
      };
    },

    async verifyWebhook(ctx: PluginWebhookContext): Promise<VerifyWebhookResult> {
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(ctx.rawBody) as Record<string, unknown>;
      } catch {
        return { valid: false };
      }

      const secret = ctx.config.webhookSecret?.trim();
      if (secret) {
        const sigHeader = getHeaderInsensitive(ctx.headers, [
          "x-callback-signature",
          "x-webhook-signature",
          "x-signature",
        ]);
        const tokenHeader = getHeaderInsensitive(ctx.headers, [
          "x-callback-token",
          "x-webhook-secret",
          "x-webhook-token",
          "authorization",
        ]);
        const bodySig = pickFirstString(parsed, ["signature", "token"]);

        const hmacOk = sigHeader ? verifyHmacSha256(ctx.rawBody, secret, sigHeader) : false;
        const tokenOk = tokenHeader
          ? safeCompareStrings(tokenHeader.replace(/^Bearer\s+/i, "").trim(), secret)
          : false;
        const bodyOk = bodySig
          ? safeCompareStrings(bodySig, secret) || verifyHmacSha256(ctx.rawBody, secret, bodySig)
          : false;

        if (!hmacOk && !tokenOk && !bodyOk) {
          return { valid: false };
        }
      }

      const data = unwrapDataObject(parsed);
      const txId = pickFirstString(data, [
        "reference",
        "invoice_id",
        "transaction_id",
        "trx_id",
        "id",
        "order_id",
      ]);
      if (!txId) return { valid: false };

      const status = normalizeGenericStatus(
        pickFirstString(data, ["status", "transaction_status", "payment_status", "event"]),
      );
      const amountIdr = pickFirstNumber(data, ["amount", "nominal", "total_amount", "total"]);

      return {
        valid: true,
        event: status === "canceled" ? "failed" : status,
        providerTransactionId: txId,
        orderId: pickFirstString(data, ["order_id", "merchant_ref", "reference_id"]),
        amountCents: amountIdr !== undefined ? idrToAmountCents(amountIdr) : undefined,
        currency: "IDR",
        requiresStatusCheck: Boolean(ctx.config.statusPath?.trim()),
      };
    },
  };
}

export const mustikaPaymentPlugin: PaymentPlugin = createConfigurableQrisPlugin({
  id: "mustikapayment",
  name: "MustikaPayment QRIS",
  description:
    "Plugin QRIS untuk MustikaPayment dengan Base URL, path endpoint, dan secret callback yang dapat disesuaikan di Admin.",
  defaultBaseUrl: "https://mustikapayment.com",
  defaultCreatePath: "/api/qris/create",
  defaultStatusPath: "/api/qris/status/{id}",
  docsUrl: "https://mustikapayment.com",
});
