import { randomUUID } from "crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { ORPCError } from "@orpc/server";
import { z } from "zod";
import {
  aiResponseCache,
  aiUsage,
  db,
  settings,
  supportTicketMessages,
  supportTickets,
  telegramLinks,
  user,
} from "@struxa/db";
import { safeDecrypt } from "../lib/crypto";
import { sendTelegramDirectMessage } from "../services/notification-dispatcher";
import {
  AI_PROVIDER_TEMPLATES,
  generateTicketAiReply,
  getAiSupportConfig,
  saveAiSupportConfig,
  testAiProviderById,
} from "../services/ai-support";
import { sendAdminTelegramAlert } from "./telegram-bot";
import { adminProcedure, protectedProcedure } from "../index";

const ESCALATE_RE = /\b(hubungi admin|bicara dengan admin|minta admin|cs manusia|escalate)\b/i;

async function notifyUserTelegram(userId: string, text: string): Promise<void> {
  try {
    const link = await db.query.telegramLinks.findFirst({
      where: eq(telegramLinks.userId, userId),
    });
    if (!link?.telegramChatId) return;

    const rows = await db.select().from(settings);
    const s = Object.fromEntries(rows.map((r) => [r.key, r.value ?? ""]));
    if (s.notifications_telegram_enabled !== "true") return;
    const token = s.notifications_telegram_bot_token
      ? safeDecrypt(s.notifications_telegram_bot_token)
      : "";
    if (!token) return;
    await sendTelegramDirectMessage(token, link.telegramChatId, text);
  } catch (err) {
    console.error("[tickets] notifyUserTelegram failed:", err);
  }
}

async function tryAutoAiReply(params: {
  ticketId: string;
  userId: string;
  subject: string;
  latestMessage: string;
  escalated: boolean;
}) {
  if (params.escalated) return;
  const aiCfg = await getAiSupportConfig();
  if (!aiCfg.enabled || !aiCfg.autoReplyEnabled) return;

  if (ESCALATE_RE.test(params.latestMessage)) {
    await db
      .update(supportTickets)
      .set({ escalated: true, status: "open", updatedAt: new Date() })
      .where(eq(supportTickets.id, params.ticketId));
    await db.insert(supportTicketMessages).values({
      id: randomUUID(),
      ticketId: params.ticketId,
      senderId: "ai-assistant",
      senderRole: "ai",
      message: "Tiket ini telah diteruskan ke Admin. Mohon tunggu balasan dari staff kami.",
    });
    void sendAdminTelegramAlert(
      "abuse",
      `Tiket Eskalasi ke Admin!\nSubjek: ${params.subject}\nSilakan cek menu Admin -> Tiket.`,
    );
    return;
  }

  const aiRes = await generateTicketAiReply({
    ticketId: params.ticketId,
    userId: params.userId,
    subject: params.subject,
    latestMessage: params.latestMessage,
  });

  if (aiRes.ok && aiRes.answer) {
    await db.insert(supportTicketMessages).values({
      id: randomUUID(),
      ticketId: params.ticketId,
      senderId: "ai-assistant",
      senderRole: "ai",
      message: aiRes.answer,
    });
    await db
      .update(supportTickets)
      .set({
        aiReplies: sql`${supportTickets.aiReplies} + 1`,
        status: "answered",
        updatedAt: new Date(),
      })
      .where(eq(supportTickets.id, params.ticketId));
  } else if (aiRes.quotaExceeded && aiRes.reason) {
    await db.insert(supportTicketMessages).values({
      id: randomUUID(),
      ticketId: params.ticketId,
      senderId: "ai-assistant",
      senderRole: "ai",
      message: aiRes.reason,
    });
  }
}

export const ticketsRouter = {
  listMine: protectedProcedure.handler(async ({ context }) => {
    return db
      .select()
      .from(supportTickets)
      .where(eq(supportTickets.userId, context.session.user.id))
      .orderBy(desc(supportTickets.updatedAt));
  }),

  get: protectedProcedure
    .input(z.object({ id: z.string() }))
    .handler(async ({ context, input }) => {
      const ticket = await db.query.supportTickets.findFirst({
        where: eq(supportTickets.id, input.id),
      });
      if (!ticket) throw new ORPCError("NOT_FOUND");
      const isAdmin = context.session.user.role === "admin";
      if (!isAdmin && ticket.userId !== context.session.user.id) {
        throw new ORPCError("FORBIDDEN");
      }

      const messages = await db
        .select({
          id: supportTicketMessages.id,
          senderId: supportTicketMessages.senderId,
          senderRole: supportTicketMessages.senderRole,
          senderName: user.name,
          message: supportTicketMessages.message,
          createdAt: supportTicketMessages.createdAt,
        })
        .from(supportTicketMessages)
        .leftJoin(user, eq(supportTicketMessages.senderId, user.id))
        .where(eq(supportTicketMessages.ticketId, ticket.id));

      return { ticket, messages };
    }),

  create: protectedProcedure
    .input(
      z.object({
        subject: z.string().min(4).max(200),
        category: z.enum(["general", "billing", "technical", "abuse"]).default("general"),
        priority: z.enum(["low", "normal", "high"]).default("normal"),
        message: z.string().min(5).max(4000),
      }),
    )
    .handler(async ({ context, input }) => {
      const ticketId = randomUUID();
      await db.insert(supportTickets).values({
        id: ticketId,
        userId: context.session.user.id,
        subject: input.subject.trim(),
        category: input.category,
        priority: input.priority,
        status: "open",
        escalated: false,
        aiReplies: 0,
      });

      await db.insert(supportTicketMessages).values({
        id: randomUUID(),
        ticketId,
        senderId: context.session.user.id,
        senderRole: "user",
        message: input.message.trim(),
      });

      void sendAdminTelegramAlert(
        "abuse",
        `Tiket Support Baru!\nDari: ${context.session.user.name || context.session.user.email}\nSubjek: ${input.subject.trim()}\nKategori: ${input.category} (${input.priority})`,
      );

      await tryAutoAiReply({
        ticketId,
        userId: context.session.user.id,
        subject: input.subject.trim(),
        latestMessage: input.message.trim(),
        escalated: false,
      });

      return { id: ticketId };
    }),

  reply: protectedProcedure
    .input(z.object({ ticketId: z.string(), message: z.string().min(1).max(4000) }))
    .handler(async ({ context, input }) => {
      const ticket = await db.query.supportTickets.findFirst({
        where: and(
          eq(supportTickets.id, input.ticketId),
          eq(supportTickets.userId, context.session.user.id),
        ),
      });
      if (!ticket) throw new ORPCError("NOT_FOUND");
      if (ticket.status === "closed") {
        throw new ORPCError("BAD_REQUEST", { message: "Tiket sudah ditutup." });
      }

      await db.insert(supportTicketMessages).values({
        id: randomUUID(),
        ticketId: ticket.id,
        senderId: context.session.user.id,
        senderRole: "user",
        message: input.message.trim(),
      });
      await db
        .update(supportTickets)
        .set({ status: "open", updatedAt: new Date() })
        .where(eq(supportTickets.id, ticket.id));

      await tryAutoAiReply({
        ticketId: ticket.id,
        userId: context.session.user.id,
        subject: ticket.subject,
        latestMessage: input.message.trim(),
        escalated: Boolean(ticket.escalated),
      });

      return { ok: true };
    }),

  escalate: protectedProcedure
    .input(z.object({ ticketId: z.string() }))
    .handler(async ({ context, input }) => {
      const ticket = await db.query.supportTickets.findFirst({
        where: and(
          eq(supportTickets.id, input.ticketId),
          eq(supportTickets.userId, context.session.user.id),
        ),
      });
      if (!ticket) throw new ORPCError("NOT_FOUND");

      await db
        .update(supportTickets)
        .set({ escalated: true, status: "open", updatedAt: new Date() })
        .where(eq(supportTickets.id, ticket.id));

      await db.insert(supportTicketMessages).values({
        id: randomUUID(),
        ticketId: ticket.id,
        senderId: "ai-assistant",
        senderRole: "ai",
        message: "Permintaan eskalasi diterima. Tiket ini kini ditangani langsung oleh Admin.",
      });

      void sendAdminTelegramAlert(
        "abuse",
        `User Meminta Eskalasi ke Admin!\nDari: ${context.session.user.name || context.session.user.email}\nSubjek: ${ticket.subject}`,
      );

      return { ok: true };
    }),

  close: protectedProcedure
    .input(z.object({ ticketId: z.string() }))
    .handler(async ({ context, input }) => {
      await db
        .update(supportTickets)
        .set({ status: "closed", updatedAt: new Date() })
        .where(
          and(
            eq(supportTickets.id, input.ticketId),
            eq(supportTickets.userId, context.session.user.id),
          ),
        );
      return { ok: true };
    }),

  adminList: adminProcedure.handler(async () => {
    return db
      .select({
        id: supportTickets.id,
        userId: supportTickets.userId,
        userName: user.name,
        userEmail: user.email,
        subject: supportTickets.subject,
        category: supportTickets.category,
        priority: supportTickets.priority,
        status: supportTickets.status,
        escalated: supportTickets.escalated,
        aiReplies: supportTickets.aiReplies,
        createdAt: supportTickets.createdAt,
        updatedAt: supportTickets.updatedAt,
      })
      .from(supportTickets)
      .leftJoin(user, eq(supportTickets.userId, user.id))
      .orderBy(desc(supportTickets.updatedAt));
  }),

  adminReply: adminProcedure
    .input(z.object({ ticketId: z.string(), message: z.string().min(1).max(4000) }))
    .handler(async ({ context, input }) => {
      const ticket = await db.query.supportTickets.findFirst({
        where: eq(supportTickets.id, input.ticketId),
      });
      if (!ticket) throw new ORPCError("NOT_FOUND");

      await db.insert(supportTicketMessages).values({
        id: randomUUID(),
        ticketId: ticket.id,
        senderId: context.session.user.id,
        senderRole: "admin",
        message: input.message.trim(),
      });
      await db
        .update(supportTickets)
        .set({ status: "answered", updatedAt: new Date() })
        .where(eq(supportTickets.id, ticket.id));

      void notifyUserTelegram(
        ticket.userId,
        `Balasan Admin untuk Tiket "${ticket.subject}":\n\n${input.message.trim()}`,
      );

      return { ok: true };
    }),

  adminGenerateDraft: adminProcedure
    .input(z.object({ ticketId: z.string() }))
    .handler(async ({ input }) => {
      const ticket = await db.query.supportTickets.findFirst({
        where: eq(supportTickets.id, input.ticketId),
      });
      if (!ticket) throw new ORPCError("NOT_FOUND");

      const lastUserMsg = await db.query.supportTicketMessages.findFirst({
        where: and(
          eq(supportTicketMessages.ticketId, ticket.id),
          eq(supportTicketMessages.senderRole, "user"),
        ),
        orderBy: desc(supportTicketMessages.createdAt),
      });

      const res = await generateTicketAiReply({
        ticketId: ticket.id,
        userId: ticket.userId,
        subject: ticket.subject,
        latestMessage: lastUserMsg?.message ?? ticket.subject,
        isDraftForAdmin: true,
      });

      if (!res.ok || !res.answer) {
        throw new ORPCError("BAD_REQUEST", {
          message: res.reason ?? "Gagal membuat draft AI",
        });
      }

      return { draft: res.answer, cached: Boolean(res.cached) };
    }),

  adminUpdateStatus: adminProcedure
    .input(
      z.object({
        ticketId: z.string(),
        status: z.enum(["open", "answered", "closed"]),
      }),
    )
    .handler(async ({ input }) => {
      await db
        .update(supportTickets)
        .set({ status: input.status, updatedAt: new Date() })
        .where(eq(supportTickets.id, input.ticketId));
      return { ok: true };
    }),

  adminGetAiConfig: adminProcedure.handler(async () => {
    const cfg = await getAiSupportConfig();
    return {
      enabled: cfg.enabled,
      autoReplyEnabled: cfg.autoReplyEnabled,
      systemPrompt: cfg.systemPrompt,
      maxCompletionTokens: cfg.maxCompletionTokens,
      maxPromptChars: cfg.maxPromptChars,
      dailyRequestLimit: cfg.dailyRequestLimit,
      dailyTokenLimit: cfg.dailyTokenLimit,
      templates: AI_PROVIDER_TEMPLATES,
      providers: cfg.providers.map((p) => ({
        id: p.id,
        name: p.name,
        template: p.template,
        baseUrl: p.baseUrl,
        apiKeySet: Boolean(p.encryptedApiKey),
        model: p.model,
        enabled: p.enabled,
        priority: p.priority,
        lastStatus: p.lastStatus,
        lastError: p.lastError,
        lastUsedAt: p.lastUsedAt,
      })),
    };
  }),

  adminSaveAiConfig: adminProcedure
    .input(
      z.object({
        enabled: z.boolean(),
        autoReplyEnabled: z.boolean(),
        systemPrompt: z.string().min(5).max(4000),
        maxCompletionTokens: z.number().int().min(50).max(2000),
        maxPromptChars: z.number().int().min(200).max(4000),
        dailyRequestLimit: z.number().int().min(1).max(500),
        dailyTokenLimit: z.number().int().min(500).max(500000),
        providers: z.array(
          z.object({
            id: z.string().min(1).max(64),
            name: z.string().min(1).max(100),
            template: z.enum([
              "openrouter",
              "gemini",
              "nvidia",
              "groq",
              "deepseek",
              "openai",
              "custom",
            ]),
            baseUrl: z.string().url(),
            apiKey: z.string().max(300).optional(),
            model: z.string().min(1).max(160),
            enabled: z.boolean(),
            priority: z.number().int().min(1).max(100),
          }),
        ),
      }),
    )
    .handler(async ({ input }) => {
      await saveAiSupportConfig(input);
      return { ok: true };
    }),

  adminTestAiProvider: adminProcedure
    .input(z.object({ providerId: z.string() }))
    .handler(async ({ input }) => {
      return testAiProviderById(input.providerId);
    }),

  adminGetAiUsage: adminProcedure.handler(async () => {
    const today = new Date().toISOString().slice(0, 10);
    const [usageRows, cacheRows] = await Promise.all([
      db.select().from(aiUsage).where(eq(aiUsage.day, today)),
      db.select().from(aiResponseCache),
    ]);
    return {
      todayRequests: usageRows.reduce((a, r) => a + r.requests, 0),
      todayTokens: usageRows.reduce(
        (a, r) => a + r.promptTokens + r.completionTokens,
        0,
      ),
      todayCacheHits: usageRows.reduce((a, r) => a + r.cacheHits, 0),
      totalCachedEntries: cacheRows.length,
    };
  }),
};
