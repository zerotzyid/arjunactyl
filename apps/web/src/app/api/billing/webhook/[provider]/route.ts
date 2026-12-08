import type { NextRequest } from "next/server";
import { and, eq, or } from "drizzle-orm";
import {
  db,
  billingPaymentGateways,
  billingTransactions,
} from "@struxa/db";
import { notifyAdmins } from "@struxa/api/services/notifications";
import {
  creditWalletIdempotent,
  decryptGatewayConfig,
  type RawGatewayConfig,
} from "@struxa/api/services/billing-reconcile";
import { getPaymentPlugin, handleWebhook } from "@struxa/payments";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ provider: string }> },
) {
  const { provider } = await params;
  const rawBody = await req.text();
  const headers = Object.fromEntries(req.headers.entries());
  const query = Object.fromEntries(req.nextUrl.searchParams.entries());

  const gateway = await db.query.billingPaymentGateways.findFirst({
    where: and(
      eq(billingPaymentGateways.provider, provider),
      eq(billingPaymentGateways.isActive, true),
    ),
  });

  if (!gateway) return new Response("Not found", { status: 404 });

  const sourceIp =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    req.headers.get("x-real-ip") ??
    undefined;

  const pluginConfig = decryptGatewayConfig(gateway.config as RawGatewayConfig);
  const plugin = getPaymentPlugin(provider);

  if (plugin) {
    const verified = await plugin.verifyWebhook({
      rawBody,
      headers,
      query,
      config: pluginConfig,
      gatewayId: gateway.id,
      sourceIp,
    });

    if (!verified.valid) {
      return new Response("Invalid signature", { status: 401 });
    }

    const txMatchConditions = [];
    if (verified.providerTransactionId) {
      txMatchConditions.push(eq(billingTransactions.providerTransactionId, verified.providerTransactionId));
    }
    if (verified.orderId) {
      txMatchConditions.push(eq(billingTransactions.providerChargeId, verified.orderId));
    }

    const pendingTx =
      txMatchConditions.length > 0
        ? await db.query.billingTransactions.findFirst({
            where: and(
              eq(billingTransactions.gatewayId, gateway.id),
              or(...txMatchConditions),
            ),
          })
        : undefined;

    if (!pendingTx) {
      return new Response("OK", { status: 200 });
    }

    if (pendingTx.status !== "pending") {
      // Idempotent ignore for duplicate webhooks
      return new Response("OK", { status: 200 });
    }

    let finalStatus: "pending" | "paid" | "expired" | "failed" | "canceled" =
      verified.event ?? "pending";
    let confirmedAmountCents = verified.amountCents;

    if (verified.requiresStatusCheck && pendingTx.providerTransactionId) {
      try {
        const statusRes = await plugin.getStatus(pluginConfig, pendingTx.providerTransactionId);
        finalStatus = statusRes.status;
        if (statusRes.amountCents !== undefined) {
          confirmedAmountCents = statusRes.amountCents;
        }
      } catch {
        return new Response("Status verification failed", { status: 502 });
      }
    }

    if (finalStatus === "paid") {
      if (
        confirmedAmountCents !== undefined &&
        Math.abs(confirmedAmountCents - pendingTx.amountCents) > 100
      ) {
        return new Response("Amount mismatch", { status: 400 });
      }
      const credited = await creditWalletIdempotent({
        userId: pendingTx.userId,
        gatewayId: gateway.id,
        provider: gateway.provider,
        providerTransactionId:
          verified.providerTransactionId ?? pendingTx.providerTransactionId ?? pendingTx.id,
        amountCents: pendingTx.amountCents,
        currency: pendingTx.currency,
        pendingTransactionId: pendingTx.id,
      });
      if (credited) {
        notifyAdmins("payment", {
          result: "received",
          amount: (pendingTx.amountCents / 100).toFixed(2),
          currency: pendingTx.currency.toUpperCase(),
          provider: gateway.provider,
        });
      }
    } else if (finalStatus === "expired" || finalStatus === "failed" || finalStatus === "canceled") {
      await db
        .update(billingTransactions)
        .set({
          status: finalStatus === "canceled" ? "canceled" : "failed",
          failureMessage: finalStatus,
        })
        .where(and(eq(billingTransactions.id, pendingTx.id), eq(billingTransactions.status, "pending")));
      notifyAdmins("payment", { result: "failed", provider: gateway.provider });
    }

    return new Response("OK", { status: 200 });
  }

  // Legacy redirect providers (stripe, simpay, paypal, przelewy24)
  const payload = await handleWebhook(provider, {
    rawBody,
    headers,
    query,
    config: {
      publishableKey: pluginConfig.publishableKey ?? "",
      secretKey: pluginConfig.secretKey ?? "",
      webhookSecret: pluginConfig.webhookSecret ?? "",
      serviceId: pluginConfig.serviceId,
      sandbox: pluginConfig.sandbox,
    },
    gatewayId: gateway.id,
    sourceIp,
  });

  if (payload?.type === "topup.succeeded") {
    const inserted = await creditWalletIdempotent({
      userId: payload.userId,
      gatewayId: payload.gatewayId,
      provider: gateway.provider,
      providerTransactionId: payload.providerTransactionId,
      amountCents: payload.amountCents,
      currency: payload.currency,
    });
    if (inserted) {
      notifyAdmins("payment", {
        result: "received",
        amount: (payload.amountCents / 100).toFixed(2),
        currency: payload.currency.toUpperCase(),
        provider: gateway.provider,
      });
    }
  } else if (payload?.type === "topup.failed") {
    notifyAdmins("payment", { result: "failed", provider: gateway.provider });
  }

  return new Response("OK", { status: 200 });
}
