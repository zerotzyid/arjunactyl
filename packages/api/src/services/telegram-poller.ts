import { db, settings } from "@struxa/db";
import { safeDecrypt } from "../lib/crypto";
import { processTelegramUpdate, type TelegramUpdate } from "./telegram-handler";

let pollerStarted = false;
let lastOffset = 0;
let lastWebhookCheckAt = 0;
let hasActiveWebhook = false;

export async function syncPendingTelegramUpdates(): Promise<{
  processed: number;
  skippedBecauseWebhook?: boolean;
}> {
  const rows = await db.select().from(settings);
  const s = Object.fromEntries(rows.map((r) => [r.key, r.value ?? ""]));
  if (s.notifications_telegram_enabled !== "true") return { processed: 0 };

  const token = s.notifications_telegram_bot_token
    ? safeDecrypt(s.notifications_telegram_bot_token)
    : "";
  if (!token) return { processed: 0 };

  // Re-check getWebhookInfo every 60s so we never conflict when webhook is active
  if (Date.now() - lastWebhookCheckAt > 60_000) {
    try {
      const whRes = await fetch(`https://api.telegram.org/bot${token}/getWebhookInfo`, {
        signal: AbortSignal.timeout(5000),
      });
      const whJson = (await whRes.json()) as { ok: boolean; result?: { url?: string } };
      hasActiveWebhook = Boolean(whJson.ok && whJson.result?.url);
      lastWebhookCheckAt = Date.now();
    } catch {
      return { processed: 0 };
    }
  }

  if (hasActiveWebhook) {
    return { processed: 0, skippedBecauseWebhook: true };
  }

  const res = await fetch(
    `https://api.telegram.org/bot${token}/getUpdates?offset=${lastOffset}&limit=50&timeout=0`,
    { signal: AbortSignal.timeout(8000) },
  );
  const data = (await res.json()) as { ok: boolean; result?: TelegramUpdate[] };
  if (!data.ok || !Array.isArray(data.result)) {
    return { processed: 0 };
  }

  let processed = 0;
  for (const upd of data.result) {
    if (typeof upd.update_id === "number" && upd.update_id >= lastOffset) {
      lastOffset = upd.update_id + 1;
    }
    try {
      await processTelegramUpdate(token, upd);
      processed += 1;
    } catch (err) {
      console.error("[telegram-poller] failed processing update:", err);
    }
  }

  return { processed };
}

export function startTelegramPoller(): void {
  if (pollerStarted) return;
  pollerStarted = true;

  let running = false;
  setInterval(() => {
    if (running) return;
    running = true;
    void syncPendingTelegramUpdates()
      .catch(() => {
        // Ignore transient network errors
      })
      .finally(() => {
        running = false;
      });
  }, 4000);
}
