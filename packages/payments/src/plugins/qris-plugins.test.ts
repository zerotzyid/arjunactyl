import { describe, expect, it } from "bun:test";
import { createHash, createHmac } from "crypto";
import {
  getPaymentPlugin,
  listPaymentPluginMetadata,
} from "../registry";
import { midtransPlugin } from "./midtrans";
import { pixpayzPlugin } from "./pixpayz";
import { takoPlugin } from "./tako";
import { findQrisInAny, isValidQris } from "./tako-qris";
import { mustikaPaymentPlugin } from "./mustikapayment";
import { payinajaPlugin } from "./payinaja";

describe("Payment Plugin Registry", () => {
  it("registers all 5 Indonesian QRIS plugins", () => {
    const ids = listPaymentPluginMetadata().map((p) => p.id);
    expect(ids).toContain("midtrans");
    expect(ids).toContain("pixpayz");
    expect(ids).toContain("tako");
    expect(ids).toContain("mustikapayment");
    expect(ids).toContain("payinaja");
    expect(getPaymentPlugin("midtrans")?.kind).toBe("qris");
  });
});

describe("Midtrans QRIS Plugin", () => {
  it("verifies valid SHA-512 webhook signature and rejects forged ones", async () => {
    const serverKey = "SB-Mid-server-test123";
    const orderId = "ARJ-1001";
    const statusCode = "200";
    const grossAmount = "50000.00";
    const sig = createHash("sha512")
      .update(`${orderId}${statusCode}${grossAmount}${serverKey}`)
      .digest("hex");

    const rawBody = JSON.stringify({
      order_id: orderId,
      status_code: statusCode,
      gross_amount: grossAmount,
      transaction_status: "settlement",
      currency: "IDR",
      signature_key: sig,
    });

    const ok = await midtransPlugin.verifyWebhook({
      rawBody,
      headers: {},
      config: { secretKey: serverKey },
      gatewayId: "gw-1",
    });
    expect(ok.valid).toBe(true);
    expect(ok.event).toBe("paid");
    expect(ok.amountCents).toBe(5000000);
    expect(ok.requiresStatusCheck).toBe(true);

    const forged = await midtransPlugin.verifyWebhook({
      rawBody: rawBody.replace(sig, "0".repeat(128)),
      headers: {},
      config: { secretKey: serverKey },
      gatewayId: "gw-1",
    });
    expect(forged.valid).toBe(false);
  });
});

describe("Pixpayz QRIS Plugin", () => {
  it("verifies deposit.paid webhook with secret token and enforces status cross-check", async () => {
    const rawBody = JSON.stringify({
      invoice_id: "inv_pix_123",
      amount: 25000,
      status: "paid",
    });

    const valid = await pixpayzPlugin.verifyWebhook({
      rawBody,
      headers: {
        "x-webhook-event": "deposit.paid",
        "x-webhook-secret": "my-secret-token",
      },
      config: { secretKey: "pix_key", webhookSecret: "my-secret-token" },
      gatewayId: "gw-pix",
    });
    expect(valid.valid).toBe(true);
    expect(valid.event).toBe("paid");
    expect(valid.providerTransactionId).toBe("inv_pix_123");
    expect(valid.amountCents).toBe(2500000);
    expect(valid.requiresStatusCheck).toBe(true);

    const wrongSecret = await pixpayzPlugin.verifyWebhook({
      rawBody,
      headers: {
        "x-webhook-event": "deposit.paid",
        "x-webhook-secret": "wrong",
      },
      config: { secretKey: "pix_key", webhookSecret: "my-secret-token" },
      gatewayId: "gw-pix",
    });
    expect(wrongSecret.valid).toBe(false);
  });
});

describe("Tako QRIS Plugin", () => {
  it("verifies HMAC-SHA256 payment.success webhook", async () => {
    const secret = "tako_cb_secret";
    const rawBody = JSON.stringify({
      event: "payment.success",
      data: {
        id: "tako-tx-999",
        status: "success",
        amount: 75000,
        paymentMethod: "qris",
      },
    });
    const sig = createHmac("sha256", secret).update(rawBody).digest("hex");

    const ok = await takoPlugin.verifyWebhook({
      rawBody,
      headers: { "x-tako-signature": sig },
      config: { secretKey: "tako_key", webhookSecret: secret },
      gatewayId: "gw-tako",
    });
    expect(ok.valid).toBe(true);
    expect(ok.event).toBe("paid");
    expect(ok.requiresStatusCheck).toBe(true);
    expect(ok.providerTransactionId).toBe("tako-tx-999");
    expect(ok.amountCents).toBe(7500000);

    const bad = await takoPlugin.verifyWebhook({
      rawBody,
      headers: { "x-tako-signature": "invalid" },
      config: { secretKey: "tako_key", webhookSecret: secret },
      gatewayId: "gw-tako",
    });
    expect(bad.valid).toBe(false);
  });

  it("validates and extracts CRC16 QRIS TLV strings", () => {
    const demoQris =
      "00020101021226610014COM.GO-JEK.WWW01189360091436659905560210G6659905560303UBE51440014ID.CO.QRIS.WWW0215ID20232840410920303UBE520458175303360540410005802ID5904Tako6009TANGERANG61051515462395028A120261027001108KksUsmDoVIID0703A016304E0A9";
    expect(isValidQris(demoQris)).toBe(true);
    expect(isValidQris(demoQris.slice(0, -4) + "FFFF")).toBe(false);
    expect(findQrisInAny(`{"qr":"${demoQris}"}`)).toBe(demoQris);
  });
});

describe("MustikaPayment & Payinaja Configurable QRIS Plugins", () => {
  it("verifies webhook HMAC for MustikaPayment and token for Payinaja", async () => {
    const rawBody = JSON.stringify({
      reference: "MP-888",
      status: "paid",
      amount: 100000,
    });
    const secret = "mp-secret";
    const sig = createHmac("sha256", secret).update(rawBody).digest("hex");

    const mp = await mustikaPaymentPlugin.verifyWebhook({
      rawBody,
      headers: { "x-callback-signature": sig },
      config: { secretKey: "mp-key", webhookSecret: secret },
      gatewayId: "gw-mp",
    });
    expect(mp.valid).toBe(true);
    expect(mp.event).toBe("paid");
    expect(mp.providerTransactionId).toBe("MP-888");

    const pa = await payinajaPlugin.verifyWebhook({
      rawBody: JSON.stringify({ trx_id: "PA-777", status: "expired", nominal: 50000 }),
      headers: { "x-callback-token": "pa-token" },
      config: { secretKey: "pa-key", webhookSecret: "pa-token" },
      gatewayId: "gw-pa",
    });
    expect(pa.valid).toBe(true);
    expect(pa.event).toBe("expired");
    expect(pa.providerTransactionId).toBe("PA-777");
  });
});
