import { NextResponse } from "next/server";
import { getPublicStatusSnapshot } from "@struxa/api/routers/status-page";

export const dynamic = "force-dynamic";

export async function GET() {
  const snapshot = await getPublicStatusSnapshot();
  return NextResponse.json(snapshot, {
    headers: {
      "Cache-Control": "public, max-age=30",
    },
  });
}
