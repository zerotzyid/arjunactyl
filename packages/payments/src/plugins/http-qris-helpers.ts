import { createHmac, timingSafeEqual } from "crypto";
import type { ChargeStatus } from "../plugin";

export function amountCentsToIdr(amountCents: number): number {
  return Math.max(1, Math.round(amountCents / 100));
}

export function idrToAmountCents(idrAmount: number): number {
  return Math.round(idrAmount * 100);
}

export function normalizeBaseUrl(rawUrl: string | undefined, fallback: string): string {
  const value = (rawUrl?.trim() || fallback).replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(value)) {
    throw new Error("Base URL must start with http:// or https://");
  }
  return value;
}

export function joinUrl(base: string, path: string): string {
  const cleanBase = base.replace(/\/+$/, "");
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  return `${cleanBase}${cleanPath}`;
}

export function getHeaderInsensitive(
  headers: Record<string, string>,
  names: string[],
): string | undefined {
  const lower = new Map<string, string>();
  for (const [k, v] of Object.entries(headers)) {
    lower.set(k.toLowerCase(), v);
  }
  for (const name of names) {
    const val = lower.get(name.toLowerCase());
    if (val !== undefined && val !== "") return val;
  }
  return undefined;
}

export function safeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function verifyHmacSha256(
  rawBody: string,
  secret: string,
  providedSignature: string,
): boolean {
  const cleaned = providedSignature.replace(/^sha256=/i, "").trim();
  const expectedHex = createHmac("sha256", secret).update(rawBody).digest("hex");
  if (safeCompareStrings(cleaned.toLowerCase(), expectedHex.toLowerCase())) {
    return true;
  }
  const expectedB64 = createHmac("sha256", secret).update(rawBody).digest("base64");
  return safeCompareStrings(cleaned, expectedB64);
}

export function pickFirstString(
  obj: Record<string, unknown>,
  keys: string[],
): string | undefined {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === "string" && val.trim().length > 0) return val.trim();
    if (typeof val === "number" && Number.isFinite(val)) return String(val);
  }
  return undefined;
}

export function pickFirstNumber(
  obj: Record<string, unknown>,
  keys: string[],
): number | undefined {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === "number" && Number.isFinite(val)) return val;
    if (typeof val === "string" && val.trim() !== "") {
      const parsed = Number(val);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return undefined;
}

export function unwrapDataObject(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object") return {};
  const record = raw as Record<string, unknown>;
  if (record.data && typeof record.data === "object" && !Array.isArray(record.data)) {
    return { ...record, ...(record.data as Record<string, unknown>) };
  }
  if (record.result && typeof record.result === "object" && !Array.isArray(record.result)) {
    return { ...record, ...(record.result as Record<string, unknown>) };
  }
  return record;
}

export function normalizeGenericStatus(rawStatus: string | undefined): ChargeStatus {
  const s = (rawStatus ?? "").toLowerCase().trim();
  if (["paid", "success", "succeeded", "settlement", "capture", "completed", "done"].includes(s)) {
    return "paid";
  }
  if (["expired", "expire", "timeout"].includes(s)) {
    return "expired";
  }
  if (["canceled", "cancelled", "cancel", "void"].includes(s)) {
    return "canceled";
  }
  if (["failed", "fail", "deny", "denied", "rejected", "error"].includes(s)) {
    return "failed";
  }
  return "pending";
}

export async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 15000,
): Promise<{ ok: boolean; status: number; data: Record<string, unknown>; text: string }> {
  const res = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === "object") {
      data = parsed as Record<string, unknown>;
    }
  } catch {
    // non-JSON response handled by caller
  }
  return { ok: res.ok, status: res.status, data, text };
}
