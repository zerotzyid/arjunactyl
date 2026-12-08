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

const DEFAULT_BASE_URL = "https://pixpayz.com";

export const pixpayzPlugin: PaymentPlugin = {
  id: "pixpayz",
  name: "Pixpayz QRIS",
  description: "QRIS otomatis melalui API Pixpayz (/api/createinvoice & /api/checkinvoice + webhook deposit.paid).",
  kind: "qris",
  currencies: ["IDR"],
  docsUrl: "https://pixpayz.com/docs",
  configFields: [
    {
      key: "secretKey",
      label: "API Key",
      placeholder: "pix_…",
      type: "password",
      required: true,
      encrypted: true,
      helpText: "API Key dari menu Profil di dashboard Pixpayz.",
    },
    {
      key: "webhookSecret",
      label: "Webhook Secret / Token (opsional)",
      placeholder: "Opsional — cek di header/query webhook",
      type: "password",
      required: false,
      encrypted: true,
      helpText: "Jika diisi, webhook wajib menyertakan secret ini (header X-Webhook-Secret/Signature atau query ?token=). Status selalu diverifikasi ulang via /api/checkinvoice.",
    },
    {
      key: "baseUrl",
      label: "Base URL (opsional)",
      placeholder: DEFAULT_BASE_URL,
      type: "url",
      required: false,
    },
  ],

  async createCharge(
    config: PaymentPluginConfig,
    input: CreateChargeInput,
  ): Promise<CreateChargeResult> {
    const apiKey = config.secretKey?.trim();
    if (!apiKey) throw new Error("Pixpayz API Key belum dikonfigurasi");

    const baseUrl = normalizeBaseUrl(config.baseUrl, DEFAULT_BASE_URL);
    const amountIdr = amountCentsToIdr(input.amountCents);
    const url = new URL(joinUrl(baseUrl, "/api/createinvoice"));
    url.searchParams.set("apikey", apiKey);
    url.searchParams.set("amount", String(amountIdr));

    const res = await fetchJsonWithTimeout(url.toString(), {
      method: "GET",
      headers: { Accept: "application/json", "User-Agent": "arjunactyl/1.0" },
    });

    const data = unwrapDataObject(res.data);
    if (!res.ok || data.success === false) {
      throw new Error(
        `Pixpayz createinvoice gagal (${res.status}): ${String(data.message ?? data.error ?? res.text).slice(0, 200)}`,
      );
    }

    const invoiceId = pickFirstString(data, ["invoice_id", "id"]);
    if (!invoiceId) {
      throw new Error("Pixpayz tidak mengembalikan invoice_id");
    }

    const feeIdr = pickFirstNumber(data, ["fee"]);

    return {
      providerTransactionId: invoiceId,
      qrisImageUrl: pickFirstString(data, ["qris_image", "qr_image", "qr_url"]),
      qrisString: pickFirstString(data, ["qris_string", "qr_string", "qris"]),
      paymentUrl: pickFirstString(data, ["payment_link", "payment_url", "url"]),
      expiresAt: pickFirstString(data, ["expired_at", "expires_at"]),
      feeCents: feeIdr !== undefined ? idrToAmountCents(feeIdr) : undefined,
      raw: data,
    };
  },

  async getStatus(
    config: PaymentPluginConfig,
    providerTransactionId: string,
  ): Promise<ChargeStatusResult> {
    const apiKey = config.secretKey?.trim();
    if (!apiKey) throw new Error("Pixpayz API Key belum dikonfigurasi");

    const baseUrl = normalizeBaseUrl(config.baseUrl, DEFAULT_BASE_URL);
    const url = new URL(joinUrl(baseUrl, "/api/checkinvoice"));
    url.searchParams.set("apikey", apiKey);
    url.searchParams.set("id", providerTransactionId);

    const res = await fetchJsonWithTimeout(url.toString(), {
      method: "GET",
      headers: { Accept: "application/json", "User-Agent": "arjunactyl/1.0" },
    });

    const data = unwrapDataObject(res.data);
    if (!res.ok || data.success === false) {
      throw new Error(`Pixpayz checkinvoice gagal (${res.status})`);
    }

    const amountIdr = pickFirstNumber(data, ["amount", "nominal", "total"]);
    return {
      status: normalizeGenericStatus(pickFirstString(data, ["status"])),
      providerTransactionId: pickFirstString(data, ["invoice_id", "id"]) ?? providerTransactionId,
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
        "x-webhook-signature",
        "x-pixpayz-signature",
        "x-signature",
      ]);
      const tokenHeader = getHeaderInsensitive(ctx.headers, [
        "x-webhook-secret",
        "x-webhook-token",
        "authorization",
      ]);
      const queryToken = ctx.query?.token ?? ctx.query?.secret;

      const hmacOk = sigHeader ? verifyHmacSha256(ctx.rawBody, secret, sigHeader) : false;
      const tokenOk = tokenHeader
        ? safeCompareStrings(tokenHeader.replace(/^Bearer\s+/i, "").trim(), secret)
        : false;
      const queryOk = queryToken ? safeCompareStrings(queryToken.trim(), secret) : false;

      if (!hmacOk && !tokenOk && !queryOk) {
        return { valid: false };
      }
    }

    const data = unwrapDataObject(parsed);
    const headerEvent = getHeaderInsensitive(ctx.headers, ["x-webhook-event"])?.toLowerCase();
    const bodyEvent = pickFirstString(parsed, ["event"])?.toLowerCase();
    const rawStatus = pickFirstString(data, ["status"])?.toLowerCase();

    const invoiceId = pickFirstString(data, ["invoice_id", "id"]);
    if (!invoiceId) return { valid: false };

    let event: VerifyWebhookResult["event"] = "pending";
    if (headerEvent === "deposit.paid" || bodyEvent === "deposit.paid" || rawStatus === "paid") {
      event = "paid";
    } else if (
      headerEvent === "deposit.expired" ||
      bodyEvent === "deposit.expired" ||
      rawStatus === "expired"
    ) {
      event = "expired";
    } else if (rawStatus) {
      const normalized = normalizeGenericStatus(rawStatus);
      event = normalized === "canceled" ? "failed" : normalized;
    }

    const amountIdr = pickFirstNumber(data, ["amount", "nominal"]);
    return {
      valid: true,
      event,
      providerTransactionId: invoiceId,
      amountCents: amountIdr !== undefined ? idrToAmountCents(amountIdr) : undefined,
      currency: "IDR",
      // Always cross-check via /api/checkinvoice per PRD 10.5
      requiresStatusCheck: true,
    };
  },
};
