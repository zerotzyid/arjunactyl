import { count, eq } from "drizzle-orm";
import { db, billingWallet, nodes, servers, settings, telegramLinks, user } from "@struxa/db";
import { sendTelegramDirectMessage } from "./notification-dispatcher";
import { getPublicStatusSnapshot } from "../routers/status-page";

export interface TelegramUpdate {
  update_id?: number;
  message?: {
    chat?: { id: number; type?: string };
    from?: { username?: string };
    text?: string;
  };
  edited_message?: {
    chat?: { id: number; type?: string };
    from?: { username?: string };
    text?: string;
  };
}

function formatIdr(cents: number): string {
  return `Rp${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(Math.round(cents / 100))}`;
}

async function linkUserWithCode(
  botToken: string,
  chatId: string,
  username: string | undefined,
  rawCode: string,
): Promise<void> {
  const code = rawCode.trim().toUpperCase();
  if (!code) {
    await sendTelegramDirectMessage(botToken, chatId, "Gunakan format: /link KODE_DARI_PANEL");
    return;
  }

  const linkRow = await db.query.telegramLinks.findFirst({
    where: eq(telegramLinks.linkCode, code),
  });
  if (!linkRow || !linkRow.linkCodeExpiresAt || linkRow.linkCodeExpiresAt.getTime() < Date.now()) {
    await sendTelegramDirectMessage(
      botToken,
      chatId,
      "Kode tautan tidak ditemukan atau sudah kedaluwarsa. Buat kode baru di menu Akun panel.",
    );
    return;
  }

  await db
    .update(telegramLinks)
    .set({
      telegramChatId: chatId,
      telegramUsername: username ?? null,
      linkCode: null,
      linkCodeExpiresAt: null,
      linkedAt: new Date(),
    })
    .where(eq(telegramLinks.id, linkRow.id));

  await sendTelegramDirectMessage(botToken, chatId, "Akun panel arjunactyl berhasil ditautkan!");
}

export async function processTelegramUpdate(
  botToken: string,
  update: TelegramUpdate,
): Promise<void> {
  const msg = update.message ?? update.edited_message;
  const chatId = msg?.chat?.id ? String(msg.chat.id) : null;
  const text = msg?.text?.trim() ?? "";
  if (!chatId || !text) return;

  // Only respond to private chats for commands unless explicitly @mentioned or private
  const [rawCmd, ...args] = text.split(/\s+/);
  const command = (rawCmd ?? "").split("@")[0]!.toLowerCase();

  if (command === "/start") {
    const startParam = (args[0] ?? "").trim();
    if (startParam.toUpperCase().startsWith("ARJ-")) {
      await linkUserWithCode(botToken, chatId, msg?.from?.username, startParam);
      return;
    }
    await sendTelegramDirectMessage(
      botToken,
      chatId,
      "Selamat datang di Bot Resmi arjunactyl!\n\nPerintah tersedia:\n/link <KODE> — Tautkan akun panel\n/servers — Daftar server kamu\n/saldo — Cek saldo akun\n/status — Status layanan",
    );
    return;
  }

  if (command === "/link") {
    await linkUserWithCode(botToken, chatId, msg?.from?.username, args[0] ?? "");
    return;
  }

  if (command === "/status") {
    const snap = await getPublicStatusSnapshot();
    const lines = snap.components.map((c) => `• ${c.name}: ${c.status}`).join("\n");
    await sendTelegramDirectMessage(botToken, chatId, `Status Layanan (${snap.overall}):\n${lines}`);
    return;
  }

  if (command === "/stats") {
    const rows = await db.select().from(settings);
    const s = Object.fromEntries(rows.map((r) => [r.key, r.value ?? ""]));
    const adminChatId = s.notifications_telegram_chat_id?.trim() ?? "";
    if (!adminChatId || chatId !== adminChatId) {
      await sendTelegramDirectMessage(botToken, chatId, "Perintah /stats hanya tersedia untuk Admin Chat ID.");
      return;
    }
    const [[uCount], [sCount], [nCount]] = await Promise.all([
      db.select({ total: count() }).from(user),
      db.select({ total: count() }).from(servers),
      db.select({ total: count() }).from(nodes),
    ]);
    await sendTelegramDirectMessage(
      botToken,
      chatId,
      `Statistik Panel Arjunactyl:\n• Total Pengguna: ${uCount?.total ?? 0}\n• Total Server: ${sCount?.total ?? 0}\n• Total Node: ${nCount?.total ?? 0}`,
    );
    return;
  }

  // Ignore non-command chatter in groups/channels
  if (!command.startsWith("/")) return;

  const linked = await db.query.telegramLinks.findFirst({
    where: eq(telegramLinks.telegramChatId, chatId),
  });
  if (!linked) {
    await sendTelegramDirectMessage(
      botToken,
      chatId,
      "Akun belum tertaut. Buat kode tautan di menu Akun panel, lalu kirim /link <KODE>.",
    );
    return;
  }

  if (command === "/saldo") {
    const wallet = await db.query.billingWallet.findFirst({
      where: eq(billingWallet.userId, linked.userId),
    });
    const amt = wallet ? formatIdr(wallet.balanceCents) : "Rp0";
    await sendTelegramDirectMessage(botToken, chatId, `Saldo kamu saat ini: ${amt}`);
    return;
  }

  if (command === "/servers") {
    const list = await db.query.servers.findMany({
      where: eq(servers.userId, linked.userId),
      columns: { name: true, status: true, suspended: true, memory: true },
    });
    if (list.length === 0) {
      await sendTelegramDirectMessage(botToken, chatId, "Kamu belum memiliki server.");
    } else {
      const reply = list
        .map((srv) => `• ${srv.name} — ${srv.suspended ? "suspended" : srv.status || "siap"} (${srv.memory} MB)`)
        .join("\n");
      await sendTelegramDirectMessage(botToken, chatId, `Server kamu:\n${reply}`);
    }
    return;
  }

  await sendTelegramDirectMessage(botToken, chatId, "Perintah tidak dikenali. Kirim /start untuk bantuan.");
}
