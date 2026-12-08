import { randomUUID } from "crypto";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { ORPCError } from "@orpc/server";
import {
  db,
  abuseAppeals,
  abuseEvents,
  abuseReports,
  abuseRules,
  servers,
} from "@struxa/db";
import { adminProcedure, protectedProcedure, publicProcedure } from "../index";
import { recordActivity } from "../services/activity";
import { dispatchNotification } from "../services/notification-dispatcher";

const DEFAULT_RULES = [
  { name: "CPU tinggi berkelanjutan (>95%)", metric: "cpu_sustained", threshold: 95, tier: 1, reviewMode: true },
  { name: "Lonjakan koneksi / paket keluar", metric: "network_pps", threshold: 5000, tier: 2, reviewMode: true },
  { name: "Deteksi pola crypto miner", metric: "miner_pattern", threshold: 90, tier: 3, reviewMode: true },
  { name: "Percobaan koneksi SMTP keluar (port 25/465)", metric: "egress_smtp", threshold: 1, tier: 2, reviewMode: true },
];

export const abuseRouter = {
  adminListRules: adminProcedure.handler(async () => {
    let rules = await db.select().from(abuseRules);
    if (rules.length === 0) {
      for (const r of DEFAULT_RULES) {
        await db.insert(abuseRules).values({
          id: randomUUID(),
          ...r,
          isActive: true,
        });
      }
      rules = await db.select().from(abuseRules);
    }
    return rules;
  }),

  adminUpdateRule: adminProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        threshold: z.number().int().min(1).optional(),
        tier: z.number().int().min(0).max(3).optional(),
        reviewMode: z.boolean().optional(),
        isActive: z.boolean().optional(),
      }),
    )
    .handler(async ({ context, input }) => {
      const { id, ...updates } = input;
      await db.update(abuseRules).set(updates).where(eq(abuseRules.id, id));
      recordActivity({
        eventType: "admin:abuse.rule_update",
        userId: context.session.user.id,
        ip: context.ip,
        properties: { id, ...updates },
      });
    }),

  adminListEvents: adminProcedure.handler(async () => {
    const [events, appeals, reports] = await Promise.all([
      db.select().from(abuseEvents).orderBy(desc(abuseEvents.createdAt)).limit(50),
      db.select().from(abuseAppeals).orderBy(desc(abuseAppeals.createdAt)).limit(50),
      db.select().from(abuseReports).orderBy(desc(abuseReports.createdAt)).limit(50),
    ]);
    return { events, appeals, reports };
  }),

  adminRecordAndEnforce: adminProcedure
    .input(
      z.object({
        serverId: z.string().uuid(),
        ruleId: z.string().uuid().optional(),
        tier: z.number().int().min(0).max(3),
        reason: z.string().min(3).max(1000),
        evidence: z.record(z.string(), z.unknown()).default({}),
        reviewModeOnly: z.boolean().default(false),
      }),
    )
    .handler(async ({ context, input }) => {
      const server = await db.query.servers.findFirst({
        where: eq(servers.uuid, input.serverId),
      });
      if (!server) throw new ORPCError("NOT_FOUND");

      let status = "flagged";
      if (!input.reviewModeOnly && input.tier === 3) {
        status = "suspended";
        await db.update(servers).set({ suspended: true }).where(eq(servers.id, server.id));
      } else if (!input.reviewModeOnly && input.tier === 2) {
        status = "throttled";
      }

      const id = randomUUID();
      await db.insert(abuseEvents).values({
        id,
        serverId: server.id,
        userId: server.userId,
        ruleId: input.ruleId ?? null,
        tier: input.tier,
        status,
        reason: input.reason,
        evidence: input.evidence,
        actor: context.session.user.id,
      });

      await dispatchNotification({
        userId: server.userId,
        eventType: "billing.grace_suspend",
        title: `Peringatan Keamanan Server ${server.name}`,
        body: `Status: ${status}. Alasan: ${input.reason}. Kamu dapat mengajukan banding melalui halaman Akun / Panel.`,
        critical: true,
        dedupeKey: `abuse:${id}`,
      });

      recordActivity({
        eventType: "admin:abuse.event_create",
        userId: context.session.user.id,
        serverId: server.id,
        ip: context.ip,
        properties: { id, tier: input.tier, status },
      });

      return { id, status };
    }),

  adminReviewAppeal: adminProcedure
    .input(
      z.object({
        appealId: z.string().uuid(),
        decision: z.enum(["approved", "rejected"]),
        adminNote: z.string().max(1000).optional(),
      }),
    )
    .handler(async ({ context, input }) => {
      const appeal = await db.query.abuseAppeals.findFirst({
        where: eq(abuseAppeals.id, input.appealId),
      });
      if (!appeal) throw new ORPCError("NOT_FOUND");

      await db
        .update(abuseAppeals)
        .set({
          status: input.decision,
          adminNote: input.adminNote,
          reviewedAt: new Date(),
        })
        .where(eq(abuseAppeals.id, appeal.id));

      const ev = await db.query.abuseEvents.findFirst({
        where: eq(abuseEvents.id, appeal.eventId),
      });

      if (ev && input.decision === "approved") {
        await db
          .update(abuseEvents)
          .set({ status: "dismissed", resolvedAt: new Date() })
          .where(eq(abuseEvents.id, ev.id));
        await db.update(servers).set({ suspended: false }).where(eq(servers.id, ev.serverId));
      }

      recordActivity({
        eventType: "admin:abuse.appeal_review",
        userId: context.session.user.id,
        ip: context.ip,
        properties: { appealId: input.appealId, decision: input.decision },
      });
    }),

  listMyEvents: protectedProcedure.handler(async ({ context }) => {
    return db
      .select()
      .from(abuseEvents)
      .where(eq(abuseEvents.userId, context.session.user.id))
      .orderBy(desc(abuseEvents.createdAt));
  }),

  submitAppeal: protectedProcedure
    .input(
      z.object({
        eventId: z.string().uuid(),
        message: z.string().min(10).max(2000),
      }),
    )
    .handler(async ({ context, input }) => {
      const ev = await db.query.abuseEvents.findFirst({
        where: eq(abuseEvents.id, input.eventId),
      });
      if (!ev || ev.userId !== context.session.user.id) {
        throw new ORPCError("NOT_FOUND");
      }
      const id = randomUUID();
      await db.insert(abuseAppeals).values({
        id,
        eventId: ev.id,
        userId: context.session.user.id,
        message: input.message,
        status: "pending",
      });
      await db.update(abuseEvents).set({ status: "appealed" }).where(eq(abuseEvents.id, ev.id));
      return { id };
    }),

  submitPublicReport: publicProcedure
    .input(
      z.object({
        reporterEmail: z.string().email(),
        targetIpOrDomain: z.string().min(3).max(255),
        category: z.enum(["mining", "spam", "ddos", "phishing", "other"]),
        description: z.string().min(10).max(3000),
      }),
    )
    .handler(async ({ input }) => {
      const id = randomUUID();
      await db.insert(abuseReports).values({
        id,
        reporterEmail: input.reporterEmail.trim(),
        targetIpOrDomain: input.targetIpOrDomain.trim(),
        category: input.category,
        description: input.description.trim(),
        status: "open",
      });
      return { id, received: true };
    }),
};
