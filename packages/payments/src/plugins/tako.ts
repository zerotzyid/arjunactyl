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
  unwrapDataObject,
  verifyHmacSha256,
} from "./http-qris-helpers";
import { extractTakoQris, findQrisInAny } from "./tako-qris";

const DEFAULT_BASE_URL = "https://tako.id";
const DEFAULT_STATUS_PATH = "/api/v1/transactions/{id}";

function unwrapTakoResult(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === "object" && "result" in raw) {
    const res = (raw as { result?: unknown }).result;
    if (res && typeof res === "object" && !Array.isArray(res)) {
      return res as Record<string, unknown>;
    }
  }
  return unwrapDataObject(raw);
}

export const takoPlugin: PaymentPlugin = {
  id: "tako",
  name: "Tako QRIS",
  description:
    "QRIS melalui Tako REST API (gift/topup + ekstraksi QRIS via Chromium ringan). Callback URL: /api/tako/webhook atau /api/billing/webhook/tako.",
  kind: "qris",
  currencies: ["IDR"],
  docsUrl: "https://tako.id/api-docs",
  configFields: [
    {
      key: "secretKey",
      label: "Tako API Key (Bearer)",
      placeholder: "tako_live_…",
      type: "password",
      required: true,
      encrypted: true,
      helpText: "API Key dari https://tako.id/me/api-keys (dikirim sebagai Authorization: Bearer).",
    },
    {
      key: "serviceId",
      label: "Username Tako",
      placeholder: "username_tako",
      type: "text",
      required: true,
      helpText: "Username akun Tako tujuan (/api/v1/gift/{username} atau /api/v1/topup/{username}).",
    },
    {
      key: "webhookSecret",
      label: "Callback Secret (HMAC)",
      placeholder: "Callback Secret dari pengaturan API Key Tako",
      type: "password",
      required: false,
      encrypted: true,
      helpText:
        "Dipakai untuk verifikasi X-Tako-Signature (HMAC-SHA256). Isi Callback URL di Tako dengan https://DOMAIN/api/tako/webhook.",
    },
    {
      key: "baseUrl",
      label: "Base URL (opsional)",
      placeholder: DEFAULT_BASE_URL,
      type: "url",
      required: false,
    },
    {
      key: "createPath",
      label: "Path Create Payment",
      placeholder: "/api/v1/gift/{username}",
      type: "text",
      required: false,
      helpText: "Default /api/v1/gift/{username}. Ganti ke /api/v1/topup/{username} untuk mode topup.",
    },
    {
      key: "statusPath",
      label: "Path Cek Status ({id})",
      placeholder: DEFAULT_STATUS_PATH,
      type: "text",
      required: false,
    },
  ],

  async createCharge(
    config: PaymentPluginConfig,
    input: CreateChargeInput,
  ): Promise<CreateChargeResult> {
    const apiKey = config.secretKey?.trim();
    if (!apiKey) throw new Error("Tako API Key belum dikonfigurasi");

    const username = config.serviceId?.trim();
    const customPath = config.createPath?.trim();
    if (!username && !customPath) {
      throw new Error("Username Tako belum dikonfigurasi");
    }

    const baseUrl = normalizeBaseUrl(config.baseUrl, DEFAULT_BASE_URL);
    const createPath = (customPath || "/api/v1/gift/{username}").replace(
      "{username}",
      encodeURIComponent(username ?? ""),
    );
    const isTopup = createPath.includes("/topup/");

    const amountIdr = amountCentsToIdr(input.amountCents);
    const customerEmail = input.customerEmail?.trim() || "pelanggan@arjunactyl.local";
    const customerName = input.customerName?.trim() || "Pelanggan";

    const payload = isTopup
      ? {
          paymentMethod: "qris",
          amount: amountIdr,
        }
      : {
          name: customerName,
          email: customerEmail,
          amount: amountIdr,
          paymentMethod: "qris",
          message: input.description ?? `Top up ${input.orderId}`,
        };

    const res = await fetchJsonWithTimeout(joinUrl(baseUrl, createPath), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
        "User-Agent": "arjunactyl/1.0",
      },
      body: JSON.stringify(payload),
    });

    const data = unwrapTakoResult(res.data);
    if (!res.ok) {
      throw new Error(
        `Tako create payment gagal (${res.status}): ${String(data.message ?? data.error ?? res.text).slice(0, 200)}`,
      );
    }

    const txId =
      pickFirstString(data, ["transactionId", "id", "transaction_id", "giftId", "referenceId"]) ??
      input.orderId;
    const giftId = pickFirstString(data, ["giftId"]);
    const paymentUrl = pickFirstString(data, ["paymentUrl", "payment_url", "url", "checkoutUrl"]);

    let qrisString =
      pickFirstString(data, ["qrString", "qrisString", "qris_string", "qr_string", "qrCode"]) ??
      findQrisInAny(JSON.stringify(data)) ??
      undefined;
    let qrisImageUrl = pickFirstString(data, ["qrImageUrl", "qrisImage", "qris_image", "qr_url"]);

    if (!qrisString && paymentUrl) {
      const extracted = await extractTakoQris(paymentUrl);
      if (extracted.qrisString) qrisString = extracted.qrisString;
      if (!qrisImageUrl && extracted.qrisImageUrl) qrisImageUrl = extracted.qrisImageUrl;
    }

    // Fallback: cek GET /api/v1/transactions/{id} & /api/v1/gift/{giftId} (sering memuat paymentUrl Midtrans QR)
    if (!qrisString) {
      const extraPaths = [
        (config.statusPath?.trim() || DEFAULT_STATUS_PATH).replace("{id}", encodeURIComponent(txId)),
        ...(giftId ? [`/api/v1/gift/${encodeURIComponent(giftId)}`] : []),
      ];
      for (const p of extraPaths) {
        try {
          const stRes = await fetchJsonWithTimeout(joinUrl(baseUrl, p), {
            method: "GET",
            headers: {
              Authorization: `Bearer ${apiKey}`,
              Accept: "application/json",
              "User-Agent": "arjunactyl/1.0",
            },
          });
          if (!stRes.ok) continue;
          const stData = unwrapTakoResult(stRes.data);
          qrisString = findQrisInAny(JSON.stringify(stData)) ?? undefined;
          if (qrisString) break;

          const altUrl = pickFirstString(stData, ["paymentUrl", "payment_url", "qrImageUrl", "qr_url"]);
          if (altUrl && altUrl !== paymentUrl) {
            const extractedAlt = await extractTakoQris(altUrl);
            if (extractedAlt.qrisString) {
              qrisString = extractedAlt.qrisString;
              if (!qrisImageUrl && extractedAlt.qrisImageUrl) {
                qrisImageUrl = extractedAlt.qrisImageUrl;
              }
              break;
            }
          }
        } catch {
          // abaikan fallback error
        }
      }
    }

    return {
      providerTransactionId: txId,
      paymentUrl,
      qrisString,
      qrisImageUrl,
      expiresAt: pickFirstString(data, ["expiresAt", "expiredAt", "expired_at"]),
      raw: data,
    };
  },

  async getStatus(
    config: PaymentPluginConfig,
    providerTransactionId: string,
  ): Promise<ChargeStatusResult> {
    const apiKey = config.secretKey?.trim();
    if (!apiKey) throw new Error("Tako API Key belum dikonfigurasi");

    const baseUrl = normalizeBaseUrl(config.baseUrl, DEFAULT_BASE_URL);
    const statusPath = (config.statusPath?.trim() || DEFAULT_STATUS_PATH).replace(
      "{id}",
      encodeURIComponent(providerTransactionId),
    );

    const res = await fetchJsonWithTimeout(joinUrl(baseUrl, statusPath), {
      method: "GET",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
        "User-Agent": "arjunactyl/1.0",
      },
    });

    const data = unwrapTakoResult(res.data);
    if (!res.ok) {
      throw new Error(`Tako status gagal (${res.status})`);
    }

    const amountIdr = pickFirstNumber(data, ["amount", "price", "total"]);
    return {
      status: normalizeGenericStatus(pickFirstString(data, ["status", "state"])),
      providerTransactionId: pickFirstString(data, ["id", "transactionId"]) ?? providerTransactionId,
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
      const sig = getHeaderInsensitive(ctx.headers, [
        "x-tako-signature",
        "x-callback-signature",
        "x-webhook-signature",
        "x-signature",
      ]);
      const rawValid = Boolean(sig && verifyHmacSha256(ctx.rawBody, secret, sig));
      const canonicalValid = Boolean(sig && verifyHmacSha256(JSON.stringify(parsed), secret, sig));
      if (!rawValid && !canonicalValid) {
        return { valid: false };
      }
    }

    const data = unwrapDataObject(parsed);
    const eventName = pickFirstString(parsed, ["event"])?.toLowerCase() ?? "";
    const statusRaw = pickFirstString(data, ["status"])?.toLowerCase();
    const txId = pickFirstString(data, ["id", "transactionId", "transaction_id"]);
    if (!txId) return { valid: false };

    let event: VerifyWebhookResult["event"] = "pending";
    if (eventName === "payment.success" || statusRaw === "success" || statusRaw === "paid") {
      event = "paid";
    } else if (eventName === "payment.expired" || statusRaw === "expired") {
      event = "expired";
    } else if (eventName === "payment.failed" || statusRaw === "failed") {
      event = "failed";
    }

    const amountIdr = pickFirstNumber(data, ["amount", "price", "total"]);
    return {
      valid: true,
      event,
      providerTransactionId: txId,
      amountCents: amountIdr !== undefined ? idrToAmountCents(amountIdr) : undefined,
      requiresStatusCheck: event === "paid",
    };
  },
};
