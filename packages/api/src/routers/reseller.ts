import { randomUUID } from "crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { ORPCError } from "@orpc/server";
import {
  db,
  billingPlanPrices,
  billingPlans,
  billingSubscriptions,
  billingWallet,
  billingWalletTransactions,
  servers,
  settings,
  user,
} from "@struxa/db";
import { adminProcedure, protectedProcedure } from "../index";
import { calculateProrataChange } from "../lib/prorata";
import { recordActivity } from "../services/activity";

export const resellerRouter = {
  getResellerConfig: protectedProcedure.handler(async ({ context }) => {
    const rows = await db.select().from(settings);
    const s = Object.fromEntries(rows.map((r) => [r.key, r.value ?? ""]));
    const isReseller = context.session.user.role === "reseller" || context.session.user.role === "admin";
    return {
      isReseller,
      discountPercent: Number(s.reseller_discount_percent ?? 15) || 0,
    };
  }),

  adminSetResellerConfig: adminProcedure
    .input(
      z.object({
        discountPercent: z.number().min(0).max(80),
        userId: z.string().optional(),
        grantResellerRole: z.boolean().optional(),
      }),
    )
    .handler(async ({ context, input }) => {
      await db
        .insert(settings)
        .values({ key: "reseller_discount_percent", value: String(input.discountPercent), updatedAt: new Date() })
        .onDuplicateKeyUpdate({ set: { value: String(input.discountPercent), updatedAt: new Date() } });

      if (input.userId && input.grantResellerRole !== undefined) {
        await db
          .update(user)
          .set({ role: input.grantResellerRole ? "reseller" : "user" })
          .where(eq(user.id, input.userId));
      }

      recordActivity({
        eventType: "admin:reseller.config",
        userId: context.session.user.id,
        ip: context.ip,
        properties: { discountPercent: input.discountPercent, targetUser: input.userId },
      });
    }),

  previewProrataUpgrade: protectedProcedure
    .input(
      z.object({
        subscriptionId: z.string().uuid(),
        targetPriceId: z.string().uuid(),
      }),
    )
    .handler(async ({ context, input }) => {
      const sub = await db.query.billingSubscriptions.findFirst({
        where: eq(billingSubscriptions.id, input.subscriptionId),
        with: { price: true },
      });
      if (!sub || sub.userId !== context.session.user.id) {
        throw new ORPCError("NOT_FOUND");
      }
      const targetPrice = await db.query.billingPlanPrices.findFirst({
        where: eq(billingPlanPrices.id, input.targetPriceId),
        with: { plan: true },
      });
      if (!targetPrice || !targetPrice.plan) {
        throw new ORPCError("NOT_FOUND");
      }

      const calc = calculateProrataChange({
        currentPriceCents: sub.price?.priceCents ?? 0,
        targetPriceCents: targetPrice.priceCents,
        periodStart: sub.currentPeriodStart,
        periodEnd: sub.currentPeriodEnd,
      });

      return {
        ...calc,
        targetPlanName: targetPrice.plan.name,
        currency: sub.currency,
      };
    }),

  applyProrataUpgrade: protectedProcedure
    .input(
      z.object({
        subscriptionId: z.string().uuid(),
        targetPriceId: z.string().uuid(),
      }),
    )
    .handler(async ({ context, input }) => {
      const userId = context.session.user.id;
      const sub = await db.query.billingSubscriptions.findFirst({
        where: eq(billingSubscriptions.id, input.subscriptionId),
        with: { price: true },
      });
      if (!sub || sub.userId !== userId) throw new ORPCError("NOT_FOUND");

      const targetPrice = await db.query.billingPlanPrices.findFirst({
        where: eq(billingPlanPrices.id, input.targetPriceId),
        with: { plan: true },
      });
      if (!targetPrice || !targetPrice.plan) throw new ORPCError("NOT_FOUND");

      const calc = calculateProrataChange({
        currentPriceCents: sub.price?.priceCents ?? 0,
        targetPriceCents: targetPrice.priceCents,
        periodStart: sub.currentPeriodStart,
        periodEnd: sub.currentPeriodEnd,
      });

      await db.transaction(async (tx) => {
        const wallet = await tx.query.billingWallet.findFirst({
          where: eq(billingWallet.userId, userId),
        });
        const currentBalance = wallet?.balanceCents ?? 0;

        if (calc.netPayableCents > 0 && currentBalance < calc.netPayableCents) {
          throw new ORPCError("BAD_REQUEST", { message: "Saldo tidak mencukupi untuk upgrade prorata." });
        }

        if (calc.netPayableCents !== 0) {
          const nextBalance = currentBalance - calc.netPayableCents;
          if (wallet) {
            await tx
              .update(billingWallet)
              .set({ balanceCents: nextBalance })
              .where(eq(billingWallet.userId, userId));
          } else {
            await tx.insert(billingWallet).values({
              id: randomUUID(),
              userId,
              balanceCents: nextBalance,
              currency: sub.currency,
            });
          }

          await tx.insert(billingWalletTransactions).values({
            id: randomUUID(),
            userId,
            amountCents: -calc.netPayableCents,
            balanceAfterCents: nextBalance,
            currency: sub.currency,
            type: calc.netPayableCents > 0 ? "charge" : "refund",
            description: `Prorata ${calc.isUpgrade ? "upgrade" : "downgrade"} → ${targetPrice.plan.name}`,
          });
        }

        await tx
          .update(billingSubscriptions)
          .set({
            planId: targetPrice.planId,
            priceId: targetPrice.id,
          })
          .where(eq(billingSubscriptions.id, sub.id));

        const limits = targetPrice.plan.resourceLimits as {
          cpu?: number;
          ram?: number;
          disk?: number;
          backups?: number;
          allocations?: number;
          databases?: number;
        } | null;

        if (limits) {
          await tx
            .update(servers)
            .set({
              ...(limits.cpu !== undefined ? { cpu: limits.cpu } : {}),
              ...(limits.ram !== undefined ? { memory: limits.ram * 1024 } : {}),
              ...(limits.disk !== undefined ? { disk: limits.disk * 1024 } : {}),
              ...(limits.backups !== undefined ? { backupLimit: limits.backups } : {}),
              ...(limits.allocations !== undefined ? { allocationLimit: limits.allocations } : {}),
              ...(limits.databases !== undefined ? { databaseLimit: limits.databases } : {}),
            })
            .where(and(eq(servers.userId, userId)));
        }
      });

      recordActivity({
        eventType: "billing:subscription.prorata",
        userId,
        ip: context.ip,
        properties: { subscriptionId: sub.id, targetPlanId: targetPrice.planId, netPayableCents: calc.netPayableCents },
      });

      return { ok: true, ...calc };
    }),
};
