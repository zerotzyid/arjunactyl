import type { NextRequest } from "next/server";
import { db, settings } from "@struxa/db";
import { safeDecrypt } from "@struxa/api/lib/crypto";
import {
  processTelegramUpdate,
  type TelegramUpdate,
} from "@struxa/api/services/telegram-handler";

export async function POST(req: NextRequest) {
  const rows = await db.select().from(settings);
  const s = Object.fromEntries(rows.map((r) => [r.key, r.value ?? ""]));
  const botToken = s.notifications_telegram_bot_token
    ? safeDecrypt(s.notifications_telegram_bot_token)
    : "";

  if (!botToken) {
    return new Response("Bot not configured", { status: 200 });
  }

  const configuredSecret = s.telegram_bot_webhook_secret
    ? safeDecrypt(s.telegram_bot_webhook_secret)
    : "";
  if (configuredSecret) {
    const reqSecret = req.headers.get("x-telegram-bot-api-secret-token") ?? "";
    if (reqSecret !== configuredSecret) {
      return new Response("Forbidden", { status: 403 });
    }
  }

  let update: TelegramUpdate;
  try {
    update = (await req.json()) as TelegramUpdate;
  } catch {
    return new Response("Bad Request", { status: 400 });
  }

  await processTelegramUpdate(botToken, update);
  return new Response("OK", { status: 200 });
}
