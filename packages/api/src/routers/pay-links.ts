import { createHmac, randomUUID, timingSafeEqual } from "crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { ORPCError } from "@orpc/server";
import {
  db,
  billingPaymentGateways,
  billingSubscriptions,
  billingTransactions,
} from "@struxa/db";
import { env } from "@struxa/env/server";
import { getPaymentPlugin } from "@struxa/payments";
import { protectedProcedure, publicProcedure } from "../index";
import { decryptGatewayConfig, type RawGatewayConfig } from "../services/billing-reconcile";
import { getEffectiveAppUrl } from "../services/instance";

interface PayTokenPayload {
  subId: string;
  userId: string;
  exp: number;
}

function signPayToken(payload: PayTokenPayload): string {
  const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = createHmac("sha256", env.BETTER_AUTH_SECRET).update(data).digest("base64url");
  return `${data}.${sig}`;
}

export function verifyPayToken(token: string): PayTokenPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  if (!data || !sig) return null;
  const expected = createHmac("sha256", env.BETTER_AUTH_SECRET).update(data).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, "base64url").toString("utf-8")) as PayTokenPayload;
    if (!parsed.subId || !parsed.userId || !parsed.exp || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export const payLinksRouter = {
  createForSubscription: protectedProcedure
    .input(z.object({ subscriptionId: z.string().uuid() }))
    .handler(async ({ context, input }) => {
      const sub = await db.query.billingSubscriptions.findFirst({
        where: eq(billingSubscriptions.id, input.subscriptionId),
      });
      if (!sub) throw new ORPCError("NOT_FOUND");
      if (sub.userId !== context.session.user.id && context.session.user.role !== "admin") {
        throw new ORPCError("FORBIDDEN");
      }

      const token = signPayToken({
        subId: sub.id,
        userId: sub.userId,
        exp: Date.now() + 7 * 24 * 60 * 60_000,
      });
      const appUrl = await getEffectiveAppUrl();
      const path = `/pay/${token}`;
      return {
        token,
        path,
        url: appUrl ? `${appUrl.replace(/\/+$/, "")}${path}` : path,
      };
    }),

  getInfo: publicProcedure
    .input(z.object({ token: z.string().min(10) }))
    .handler(async ({ input }) => {
      const payload = verifyPayToken(input.token);
      if (!payload) {
        throw new ORPCError("BAD_REQUEST", { message: "Tautan pembayaran tidak valid atau sudah kedaluwarsa." });
      }
      const sub = await db.query.billingSubscriptions.findFirst({
        where: eq(billingSubscriptions.id, payload.subId),
        with: {
          plan: { columns: { name: true, currency: true } },
          price: { columns: { priceCents: true, duration: true } },
        },
      });
      if (!sub) throw new ORPCError("NOT_FOUND");

      const gateways = await db.query.billingPaymentGateways.findMany({
        where: eq(billingPaymentGateways.isActive, true),
        columns: { id: true, name: true, provider: true },
      });

      return {
        subscriptionId: sub.id,
        planName: sub.plan?.name ?? "Layanan Server",
        duration: sub.price?.duration ?? "1month",
        amountCents: sub.price?.priceCents ?? 0,
        currency: sub.currency,
        expiresAt: new Date(payload.exp).toISOString(),
        gateways: gateways.filter((g) => Boolean(getPaymentPlugin(g.provider))),
      };
    }),

  createQrisCharge: publicProcedure
    .input(z.object({ token: z.string().min(10), gatewayId: z.string().uuid() }))
    .handler(async ({ input }) => {
      const payload = verifyPayToken(input.token);
      if (!payload) {
        throw new ORPCError("BAD_REQUEST", { message: "Tautan pembayaran kedaluwarsa." });
      }
      const sub = await db.query.billingSubscriptions.findFirst({
        where: eq(billingSubscriptions.id, payload.subId),
        with: { price: true },
      });
      if (!sub || !sub.price) throw new ORPCError("NOT_FOUND");

      const gateway = await db.query.billingPaymentGateways.findFirst({
        where: eq(billingPaymentGateways.id, input.gatewayId),
      });
      if (!gateway || !gateway.isActive) throw new ORPCError("NOT_FOUND");

      const plugin = getPaymentPlugin(gateway.provider);
      if (!plugin) throw new ORPCError("BAD_REQUEST", { message: "Plugin QRIS tidak ditemukan." });

      const orderId = `PAY-${randomUUID().slice(0, 8).toUpperCase()}`;
      const charge = await plugin.createCharge(
        decryptGatewayConfig(gateway.config as RawGatewayConfig),
        {
          orderId,
          userId: payload.userId,
          amountCents: sub.price.priceCents,
          currency: sub.currency,
          gatewayId: gateway.id,
          successUrl: `/pay/${input.token}?status=paid`,
          cancelUrl: `/pay/${input.token}`,
          description: `Perpanjangan layanan ${orderId}`,
        },
      );

      const txId = randomUUID();
      await db.insert(billingTransactions).values({
        id: txId,
        userId: payload.userId,
        gatewayId: gateway.id,
        type: "payment",
        status: "pending",
        amountCents: sub.price.priceCents,
        currency: sub.currency.toUpperCase(),
        description: `Tautan bayar publik ${orderId}`,
        providerTransactionId: charge.providerTransactionId,
        providerChargeId: orderId,
      });

      return {
        transactionId: txId,
        orderId,
        qrisString: charge.qrisString,
        qrisImageUrl: charge.qrisImageUrl,
        paymentUrl: charge.paymentUrl,
        amountCents: sub.price.priceCents,
        currency: sub.currency,
      };
    }),
};
