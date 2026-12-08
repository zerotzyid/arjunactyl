export interface ProviderConfig {
  publishableKey: string;
  secretKey: string;
  webhookSecret: string;
  serviceId?: string;
  baseUrl?: string;
  createPath?: string;
  statusPath?: string;
  sandbox?: boolean;
}

export interface WebhookContext {
  rawBody: string;
  headers: Record<string, string>;
  query?: Record<string, string>;
  config: ProviderConfig;
  gatewayId: string;
  sourceIp?: string;
}

export type WebhookPayload =
  | {
      type: "topup.succeeded";
      userId: string;
      amountCents: number;
      currency: string;
      providerTransactionId: string;
      gatewayId: string;
    }
  | {
      type: "topup.failed";
      userId: string;
      providerTransactionId: string;
      gatewayId: string;
    };
