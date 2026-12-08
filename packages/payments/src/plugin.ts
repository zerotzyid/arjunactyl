export interface PluginConfigField {
  key:
    | "publishableKey"
    | "secretKey"
    | "webhookSecret"
    | "serviceId"
    | "baseUrl"
    | "createPath"
    | "statusPath"
    | "sandbox";
  label: string;
  placeholder?: string;
  type: "text" | "password" | "url" | "boolean";
  required?: boolean;
  encrypted?: boolean;
  helpText?: string;
}

export interface PaymentPluginConfig {
  publishableKey?: string;
  secretKey?: string;
  webhookSecret?: string;
  serviceId?: string;
  baseUrl?: string;
  createPath?: string;
  statusPath?: string;
  sandbox?: boolean;
}

export interface CreateChargeInput {
  orderId: string;
  userId: string;
  amountCents: number;
  currency: string;
  gatewayId: string;
  successUrl: string;
  cancelUrl: string;
  webhookUrl?: string;
  customerEmail?: string;
  customerName?: string;
  description?: string;
}

export interface CreateChargeResult {
  providerTransactionId: string;
  paymentUrl?: string;
  qrisString?: string;
  qrisImageUrl?: string;
  expiresAt?: string;
  feeCents?: number;
  raw?: Record<string, unknown>;
}

export type ChargeStatus = "pending" | "paid" | "expired" | "failed" | "canceled";

export interface ChargeStatusResult {
  status: ChargeStatus;
  providerTransactionId: string;
  amountCents?: number;
  currency?: string;
  raw?: Record<string, unknown>;
}

export interface PluginWebhookContext {
  rawBody: string;
  headers: Record<string, string>;
  query?: Record<string, string>;
  config: PaymentPluginConfig;
  gatewayId: string;
  sourceIp?: string;
}

export interface VerifyWebhookResult {
  valid: boolean;
  event?: "paid" | "expired" | "failed" | "pending";
  providerTransactionId?: string;
  orderId?: string;
  userId?: string;
  amountCents?: number;
  currency?: string;
  requiresStatusCheck?: boolean;
}

export interface PaymentPluginMetadata {
  id: string;
  name: string;
  description: string;
  kind: "qris" | "redirect";
  currencies: string[];
  docsUrl?: string;
  configFields: PluginConfigField[];
}

export interface PaymentPlugin extends PaymentPluginMetadata {
  createCharge(
    config: PaymentPluginConfig,
    input: CreateChargeInput,
  ): Promise<CreateChargeResult>;
  getStatus(
    config: PaymentPluginConfig,
    providerTransactionId: string,
  ): Promise<ChargeStatusResult>;
  verifyWebhook(ctx: PluginWebhookContext): Promise<VerifyWebhookResult>;
  cancel?(
    config: PaymentPluginConfig,
    providerTransactionId: string,
  ): Promise<{ canceled: boolean }>;
}
