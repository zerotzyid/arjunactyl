import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { apiKeys, db, user } from "@struxa/db";
import { getRoleProfile } from "./rbac";

export function hashApiKey(rawKey: string): string {
  return createHash("sha256").update(rawKey.trim()).digest("hex");
}

export async function authenticateApiKey(
  req: Request,
  allowedTypes?: Array<"application" | "client" | "reseller">,
) {
  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) return null;

  const keyHash = hashApiKey(token);
  const keyRow = await db.query.apiKeys.findFirst({
    where: eq(apiKeys.keyHash, keyHash),
  });
  if (!keyRow) return null;

  if (allowedTypes && !allowedTypes.includes(keyRow.keyType as "application" | "client" | "reseller")) {
    return null;
  }

  const userRow = await db.query.user.findFirst({
    where: eq(user.id, keyRow.userId),
  });
  if (!userRow || userRow.banned) return null;

  if (keyRow.allowedIps && keyRow.allowedIps.length > 0) {
    const reqIp =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      req.headers.get("x-real-ip") ??
      "";
    if (reqIp && !keyRow.allowedIps.includes(reqIp)) {
      return null;
    }
  }

  void db
    .update(apiKeys)
    .set({ lastUsedAt: new Date() })
    .where(eq(apiKeys.id, keyRow.id));

  const roleProfile = await getRoleProfile(userRow.role);
  return { user: userRow, key: keyRow, roleProfile };
}

export function pteroError(status: number, code: string, detail: string) {
  return new Response(
    JSON.stringify({
      errors: [{ code, status: String(status), detail }],
    }),
    { status, headers: { "Content-Type": "application/json" } },
  );
}

export function pteroJson(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
