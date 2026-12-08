import { randomUUID } from "crypto";
import { desc, eq } from "drizzle-orm";
import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { announcements, db, settings, telegramLinks } from "@struxa/db";
import { safeDecrypt } from "../lib/crypto";
import { sendTelegramDirectMessage } from "../services/notification-dispatcher";
import { adminProcedure, publicProcedure } from "../index";

export const announcementsRouter = {
  getActive: publicProcedure.handler(async () => {
    return db
      .select()
      .from(announcements)
      .where(eq(announcements.isActive, true))
      .orderBy(desc(announcements.createdAt))
      .limit(3);
  }),

  adminList: adminProcedure.handler(async () => {
    return db
      .select()
      .from(announcements)
      .orderBy(desc(announcements.createdAt));
  }),

  adminCreate: adminProcedure
    .input(
      z.object({
        title: z.string().min(2).max(160),
        message: z.string().min(2).max(2000),
        tone: z.enum(["info", "warning", "success", "danger"]).default("info"),
      }),
    )
    .handler(async ({ context, input }) => {
      const id = randomUUID();
      await db.insert(announcements).values({
        id,
        title: input.title.trim(),
        message: input.message.trim(),
        tone: input.tone,
        isActive: true,
        createdBy: context.session.user.id,
      });
      return { id };
    }),

  adminToggle: adminProcedure
    .input(z.object({ id: z.string(), isActive: z.boolean() }))
    .handler(async ({ input }) => {
      await db
        .update(announcements)
        .set({ isActive: input.isActive })
        .where(eq(announcements.id, input.id));
      return { ok: true };
    }),

  adminDelete: adminProcedure
    .input(z.object({ id: z.string() }))
    .handler(async ({ input }) => {
      await db.delete(announcements).where(eq(announcements.id, input.id));
      return { ok: true };
    }),

  adminBroadcastTelegram: adminProcedure
    .input(z.object({ message: z.string().min(2).max(2000) }))
    .handler(async ({ input }) => {
      const rows = await db.select().from(settings);
      const s = Object.fromEntries(rows.map((r) => [r.key, r.value ?? ""]));
      const token = s.notifications_telegram_bot_token
        ? safeDecrypt(s.notifications_telegram_bot_token)
        : "";
      if (!token) {
        throw new ORPCError("BAD_REQUEST", {
          message: "Token Bot Telegram belum dikonfigurasi.",
        });
      }

      const links = await db.select().from(telegramLinks);
      const targets = links
        .map((l) => l.telegramChatId)
        .filter((id): id is string => Boolean(id));

      if (targets.length === 0) {
        return { sent: 0, total: 0 };
      }

      const results = await Promise.allSettled(
        targets.map((chatId) =>
          sendTelegramDirectMessage(token, chatId, input.message.trim()),
        ),
      );
      const sent = results.filter((r) => r.status === "fulfilled").length;
      return { sent, total: targets.length };
    }),
};
