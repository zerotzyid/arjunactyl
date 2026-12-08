import type { NextRequest } from "next/server";
import { POST as handleProviderWebhook } from "@/app/api/billing/webhook/[provider]/route";

export async function POST(req: NextRequest) {
  return handleProviderWebhook(req, {
    params: Promise.resolve({ provider: "tako" }),
  });
}
