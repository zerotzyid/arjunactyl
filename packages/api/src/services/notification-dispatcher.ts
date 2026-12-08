import { createHash, createHmac, randomUUID } from "crypto";
import { and, desc, eq, gte } from "drizzle-orm";
import {
  db,
  notificationChannels,
  notificationLogs,
  notificationPreferences,
  outgoingWebhooks,
  settings,
  telegramLinks,
  user,
} from "@struxa/db";
import { decrypt, safeDecrypt } from "../lib/crypto";
import { checkRateLimit } from "../lib/rate-limit";

export const NOTIFICATION_EVENT_CATALOG = [
  { key: "order.created", label: "Pesanan dibuat & QRIS siap", critical: false },
  { key: "payment.received", label: "Pembayaran diterima & server aktif", critical: false },
  { key: "billing.reminder", label: "Pengingat jatuh tempo (H-3, H-1)", critical: false },
  { key: "billing.grace_suspend", label: "Masuk masa grace & suspend", critical: true },
  { key: "server.crash", label: "Server crash berulang", critical: true },
  { key: "whatsapp.disconnected", label: "Sesi WhatsApp bot terputus", critical: true },
  { key: "wallet.low_balance", label: "Saldo hampir habis", critical: false },
  { key: "status.incident", label: "Pemeliharaan & insiden layanan", critical: false },
  { key: "security.activity", label: "Aktivitas keamanan (login baru, 2FA)", critical: true },
] as const;

export function isQuietHoursWib(
  startHHMM = "22:00",
  endHHMM = "06:00",
  now: Date = new Date(),
): boolean {
  const wibFormatter = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Jakarta",
  });
  const hhmm = wibFormatter.format(now);
  const [h, m] = hhmm.split(":").map(Number);
  const [sh, sm] = startHHMM.split(":").map(Number);
  const [eh, em] = endHHMM.split(":").map(Number);
  if ([h, m, sh, sm, eh, em].some((v) => !Number.isFinite(v))) return false;

  const currentMin = h! * 60 + m!;
  const startMin = sh! * 60 + sm!;
  const endMin = eh! * 60 + em!;

  if (startMin === endMin) return false;
  if (startMin < endMin) {
    return currentMin >= startMin && currentMin < endMin;
  }
  // Wraps past midnight (e.g. 22:00 -> 06:00)
  return currentMin >= startMin || currentMin < endMin;
}

export function normalizeIndoPhone(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, "");
  if (digits.startsWith("08")) return `62${digits.slice(1)}`;
  if (digits.startsWith("8")) return `62${digits}`;
  return digits;
}

export function hashOtp(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

export async function sendWhatsAppBusinessMessage(
  phoneNumberId: string,
  accessToken: string,
  toPhone: string,
  text: string,
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: normalizeIndoPhone(toPhone),
      type: "text",
      text: { body: text },
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    return { ok: false, error: `WA API ${res.status}: ${errText.slice(0, 180)}` };
  }
  return { ok: true };
}

export async function sendTelegramDirectMessage(
  botToken: string,
  chatId: string,
  text: string,
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      disable_web_page_preview: true,
    }),
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    return { ok: false, error: `Telegram ${res.status}: ${errText.slice(0, 180)}` };
  }
  return { ok: true };
}

export async function dispatchOutgoingWebhooks(
  eventType: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const hooks = await db.query.outgoingWebhooks.findMany({
    where: eq(outgoingWebhooks.isActive, true),
  });

  const body = JSON.stringify({
    event: eventType,
    timestamp: new Date().toISOString(),
    data: payload,
  });

  await Promise.allSettled(
    hooks
      .filter((h) => h.events.length === 0 || h.events.includes(eventType))
      .map(async (hook) => {
        const secret = safeDecrypt(hook.secret);
        const signature = createHmac("sha256", secret).update(body).digest("hex");
        for (let attempt = 1; attempt <= 2; attempt++) {
          try {
            const res = await fetch(hook.url, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "X-Arjunactyl-Event": eventType,
                "X-Arjunactyl-Signature": `sha256=${signature}`,
              },
              body,
              signal: AbortSignal.timeout(8_000),
            });
            if (res.ok) break;
          } catch {
            // retry once
          }
        }
      }),
  );
}

export async function dispatchNotification(params: {
  userId: string;
  eventType: string;
  title: string;
  body: string;
  critical?: boolean;
  dedupeKey?: string;
}): Promise<{ sentChannels: string[]; skipped: string[] }> {
  const sentChannels: string[] = [];
  const skipped: string[] = [];

  // Rate limit per user to prevent notification spam (FR-W7)
  const rl = checkRateLimit(`notif:${params.userId}`, 30, 60_000);
  if (!rl.allowed) {
    return { sentChannels, skipped: ["rate_limited"] };
  }

  // Deduplication check within last 5 minutes (FR-W6)
  if (params.dedupeKey) {
    const recent = await db.query.notificationLogs.findFirst({
      where: and(
        eq(notificationLogs.dedupeKey, params.dedupeKey),
        gte(notificationLogs.createdAt, new Date(Date.now() - 5 * 60_000)),
      ),
    });
    if (recent) {
      return { sentChannels, skipped: ["deduplicated"] };
    }
  }

  const [userRow, prefRow, channels, settingsRows, tgLink] = await Promise.all([
    db.query.user.findFirst({
      where: eq(user.id, params.userId),
      columns: { id: true, email: true, name: true },
    }),
    db.query.notificationPreferences.findFirst({
      where: and(
        eq(notificationPreferences.userId, params.userId),
        eq(notificationPreferences.eventType, params.eventType),
      ),
    }),
    db.query.notificationChannels.findMany({
      where: eq(notificationChannels.userId, params.userId),
    }),
    db.select().from(settings),
    db.query.telegramLinks.findFirst({
      where: eq(telegramLinks.userId, params.userId),
    }),
  ]);

  if (!userRow) return { sentChannels, skipped: ["user_not_found"] };

  const s = Object.fromEntries(settingsRows.map((r) => [r.key, r.value ?? ""]));
  const quietStart = prefRow?.quietHoursStart ?? "22:00";
  const quietEnd = prefRow?.quietHoursEnd ?? "06:00";
  const isCritical =
    params.critical ??
    NOTIFICATION_EVENT_CATALOG.find((e) => e.key === params.eventType)?.critical ??
    false;

  if (!isCritical && isQuietHoursWib(quietStart, quietEnd)) {
    await db.insert(notificationLogs).values({
      id: randomUUID(),
      userId: params.userId,
      eventType: params.eventType,
      channel: "all",
      recipient: userRow.email,
      status: "skipped_quiet",
      attempts: 0,
      dedupeKey: params.dedupeKey,
    });
    return { sentChannels, skipped: ["quiet_hours"] };
  }

  const fullText = `${params.title}\n\n${params.body}`;

  // 1. WhatsApp Business Platform (official)
  const waChannel = channels.find((c) => c.channel === "whatsapp");
  const waEnabledForEvent = prefRow ? prefRow.whatsappEnabled : true;
  if (
    waEnabledForEvent &&
    waChannel &&
    waChannel.verified &&
    !waChannel.optedOut &&
    s.whatsapp_business_enabled === "true" &&
    s.whatsapp_phone_number_id &&
    s.whatsapp_access_token
  ) {
    const token = decrypt(s.whatsapp_access_token);
    const waText = `${fullText}\n\nBalas STOP atau nonaktifkan notifikasi WhatsApp di menu Akun panel.`;
    const res = await sendWhatsAppBusinessMessage(
      s.whatsapp_phone_number_id,
      token,
      waChannel.target,
      waText,
    );
    await db.insert(notificationLogs).values({
      id: randomUUID(),
      userId: params.userId,
      eventType: params.eventType,
      channel: "whatsapp",
      recipient: waChannel.target,
      status: res.ok ? "sent" : "failed",
      attempts: 1,
      errorMessage: res.error,
      dedupeKey: params.dedupeKey ? `${params.dedupeKey}:wa` : undefined,
    });
    if (res.ok) sentChannels.push("whatsapp");
    else skipped.push("whatsapp_failed");
  }

  // 2. Telegram
  const tgEnabledForEvent = prefRow ? prefRow.telegramEnabled : true;
  const tgChatId =
    tgLink?.telegramChatId ??
    channels.find((c) => c.channel === "telegram" && c.verified && !c.optedOut)?.target;
  if (tgEnabledForEvent && tgChatId && s.notifications_telegram_bot_token) {
    const botToken = safeDecrypt(s.notifications_telegram_bot_token);
    if (botToken) {
      const res = await sendTelegramDirectMessage(botToken, tgChatId, fullText);
      await db.insert(notificationLogs).values({
        id: randomUUID(),
        userId: params.userId,
        eventType: params.eventType,
        channel: "telegram",
        recipient: tgChatId,
        status: res.ok ? "sent" : "failed",
        attempts: 1,
        errorMessage: res.error,
        dedupeKey: params.dedupeKey ? `${params.dedupeKey}:tg` : undefined,
      });
      if (res.ok) sentChannels.push("telegram");
      else skipped.push("telegram_failed");
    }
  }

  return { sentChannels, skipped };
}

export async function getRecentNotificationLogs(userId?: string) {
  return db.query.notificationLogs.findMany({
    where: userId ? eq(notificationLogs.userId, userId) : undefined,
    orderBy: [desc(notificationLogs.createdAt)],
    limit: 50,
  });
}
