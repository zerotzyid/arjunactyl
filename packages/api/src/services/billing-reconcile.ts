import { randomUUID } from "crypto";
import { and, eq, isNull } from "drizzle-orm";
import {
  db,
  billingReferralRedemptions,
  billingTransactions,
  billingWallet,
  billingWalletTransactions,
  settings,
} from "@struxa/db";
import { decrypt } from "../lib/crypto";
import type { PaymentPluginConfig } from "@struxa/payments";

export interface RawGatewayConfig {
  publishableKey?: string;
  secretKey?: string;
  webhookSecret?: string;
  serviceId?: string;
  baseUrl?: string;
  createPath?: string;
  statusPath?: string;
  sandbox?: string;
}

export function decryptGatewayConfig(raw: RawGatewayConfig | null | undefined): PaymentPluginConfig {
  const cfg = raw ?? {};
  return {
    publishableKey: cfg.publishableKey ?? "",
    secretKey: cfg.secretKey ? decrypt(cfg.secretKey) : "",
    webhookSecret: cfg.webhookSecret ? decrypt(cfg.webhookSecret) : "",
    serviceId: cfg.serviceId,
    baseUrl: cfg.baseUrl,
    createPath: cfg.createPath,
    statusPath: cfg.statusPath,
    sandbox: cfg.sandbox === "true",
  };
}

async function addWalletCredits(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  userId: string,
  amountCents: number,
  currency: string,
  description: string,
) {
  const walletRow = await tx.query.billingWallet.findFirst({
    where: eq(billingWallet.userId, userId),
  });
  let balanceBefore = 0;
  if (walletRow) {
    balanceBefore = walletRow.balanceCents;
    await tx
      .update(billingWallet)
      .set({ balanceCents: walletRow.balanceCents + amountCents })
      .where(eq(billingWallet.userId, userId));
  } else {
    await tx.insert(billingWallet).values({
      id: randomUUID(),
      userId,
      balanceCents: amountCents,
      currency,
    });
  }
  await tx.insert(billingWalletTransactions).values({
    id: randomUUID(),
    userId,
    amountCents,
    balanceAfterCents: balanceBefore + amountCents,
    currency,
    type: "adjustment",
    description,
  });
}

export async function creditWalletIdempotent(params: {
  userId: string;
  gatewayId: string;
  provider: string;
  providerTransactionId: string;
  amountCents: number;
  currency: string;
  pendingTransactionId?: string;
}): Promise<boolean> {
  const currency = params.currency.toUpperCase();

  try {
    let credited = false;
    await db.transaction(async (tx) => {
      if (params.pendingTransactionId) {
        const claimed = await tx
          .update(billingTransactions)
          .set({
            status: "succeeded",
            providerTransactionId: params.providerTransactionId,
          })
          .where(
            and(
              eq(billingTransactions.id, params.pendingTransactionId),
              eq(billingTransactions.status, "pending"),
            ),
          );
        const affected = (claimed as unknown as [{ affectedRows: number }])[0]?.affectedRows ?? 0;
        if (affected !== 1) return;
      } else {
        await tx.insert(billingTransactions).values({
          id: randomUUID(),
          userId: params.userId,
          gatewayId: params.gatewayId,
          type: "payment",
          status: "succeeded",
          amountCents: params.amountCents,
          currency,
          providerTransactionId: params.providerTransactionId,
        });
      }

      const walletRow = await tx.query.billingWallet.findFirst({
        where: eq(billingWallet.userId, params.userId),
      });
      let balanceBefore = 0;
      if (walletRow) {
        balanceBefore = walletRow.balanceCents;
        await tx
          .update(billingWallet)
          .set({ balanceCents: walletRow.balanceCents + params.amountCents })
          .where(eq(billingWallet.userId, params.userId));
      } else {
        await tx.insert(billingWallet).values({
          id: randomUUID(),
          userId: params.userId,
          balanceCents: params.amountCents,
          currency,
        });
      }

      const balanceAfter = balanceBefore + params.amountCents;
      await tx.insert(billingWalletTransactions).values({
        id: randomUUID(),
        userId: params.userId,
        amountCents: params.amountCents,
        balanceAfterCents: balanceAfter,
        currency,
        type: "topup",
        description: `wallet_topup:${params.provider}`,
      });

      credited = true;

      const redemption = await tx.query.billingReferralRedemptions.findFirst({
        where: and(
          eq(billingReferralRedemptions.refereeId, params.userId),
          isNull(billingReferralRedemptions.firstTopupAt),
        ),
      });

      if (redemption) {
        const settingsRows = await tx.select().from(settings);
        const s = Object.fromEntries(settingsRows.map((r) => [r.key, r.value ?? ""]));
        if (s.billing_referral_enabled !== "true") return;

        const refereeDiscountPercent = Number(s.billing_referral_referee_discount_percent) || 0;
        const referrerRewardPercent = Number(s.billing_referral_referrer_reward_percent) || 0;

        const claimedRef = await tx
          .update(billingReferralRedemptions)
          .set({ firstTopupAt: new Date() })
          .where(
            and(
              eq(billingReferralRedemptions.id, redemption.id),
              isNull(billingReferralRedemptions.firstTopupAt),
            ),
          );
        if ((claimedRef as unknown as [{ affectedRows: number }])[0]?.affectedRows !== 1) return;

        if (refereeDiscountPercent > 0) {
          const bonusCents = Math.round((params.amountCents * refereeDiscountPercent) / 100);
          await addWalletCredits(tx, params.userId, bonusCents, currency, "referral_bonus");
        }

        if (referrerRewardPercent > 0) {
          const rewardCents = Math.round((params.amountCents * referrerRewardPercent) / 100);
          await addWalletCredits(tx, redemption.referrerId, rewardCents, currency, "referral_commission");
        }
      }
    });

    return credited;
  } catch (err) {
    const sqlErr = err as { code?: string };
    if (sqlErr?.code === "ER_DUP_ENTRY") return false;
    throw err;
  }
}
