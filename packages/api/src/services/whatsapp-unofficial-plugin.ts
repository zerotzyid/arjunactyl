/**
 * Plugin Komunitas: Adapter WhatsApp Tidak Resmi (Opt-In, FR-W8).
 *
 * PERINGATAN RISIKO:
 * Menggunakan pustaka/gateway WhatsApp tidak resmi (Baileys HTTP / WAHA / sejenisnya)
 * berisiko menyebabkan pemblokiran nomor oleh WhatsApp dan tidak dijamin stabil.
 * Adapter ini TIDAK aktif secara bawaan dan hanya berjalan jika operator secara eksplisit
 * mengaktifkan opt-in (`whatsapp_unofficial_opt_in = "true"`).
 */

import { normalizeIndoPhone } from "./notification-dispatcher";

export interface UnofficialWhatsAppConfig {
  optInAccepted: boolean;
  endpointUrl: string;
  apiKey?: string;
  sessionName?: string;
}

export async function sendUnofficialWhatsAppMessage(
  config: UnofficialWhatsAppConfig,
  toPhone: string,
  text: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!config.optInAccepted) {
    return {
      ok: false,
      error: "Adapter WhatsApp tidak resmi belum di-opt-in oleh operator.",
    };
  }
  if (!config.endpointUrl) {
    return { ok: false, error: "Endpoint gateway WhatsApp tidak resmi belum diisi." };
  }

  const phone = normalizeIndoPhone(toPhone);
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (config.apiKey) {
    headers.Authorization = `Bearer ${config.apiKey}`;
    headers["X-Api-Key"] = config.apiKey;
  }

  const res = await fetch(config.endpointUrl, {
    method: "POST",
    headers,
    body: JSON.stringify({
      session: config.sessionName || "default",
      chatId: `${phone}@c.us`,
      phone,
      target: phone,
      text,
      message: text,
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    return { ok: false, error: `Gateway WA (${res.status}): ${errText.slice(0, 150)}` };
  }
  return { ok: true };
}
