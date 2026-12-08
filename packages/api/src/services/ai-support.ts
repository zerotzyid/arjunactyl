import { createHash, randomUUID } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import {
  aiResponseCache,
  aiUsage,
  billingInvoices,
  billingWallet,
  db,
  servers,
  settings,
  supportTicketMessages,
  userDomains,
} from "@struxa/db";
import { encrypt, safeDecrypt } from "../lib/crypto";

export type AiProviderTemplateId =
  | "openrouter"
  | "gemini"
  | "nvidia"
  | "groq"
  | "deepseek"
  | "openai"
  | "custom";

export interface AiProviderTemplate {
  id: AiProviderTemplateId;
  name: string;
  baseUrl: string;
  defaultModel: string;
  note: string;
}

export const AI_PROVIDER_TEMPLATES: AiProviderTemplate[] = [
  {
    id: "openrouter",
    name: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "meta-llama/llama-3.3-70b-instruct:free",
    note: "Banyak model gratis & berbayar dalam 1 API key.",
  },
  {
    id: "gemini",
    name: "Google Gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    defaultModel: "gemini-2.0-flash",
    note: "Endpoint OpenAI-compatible resmi Google AI Studio.",
  },
  {
    id: "nvidia",
    name: "NVIDIA NIM",
    baseUrl: "https://integrate.api.nvidia.com/v1",
    defaultModel: "meta/llama-3.1-70b-instruct",
    note: "API NVIDIA build.nvidia.com dengan kredit gratis.",
  },
  {
    id: "groq",
    name: "Groq Cloud",
    baseUrl: "https://api.groq.com/openai/v1",
    defaultModel: "llama-3.3-70b-versatile",
    note: "Inferensi super cepat (LPU) untuk Llama & Mixtral.",
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    defaultModel: "deepseek-chat",
    note: "Model hemat biaya dengan reasoning kuat.",
  },
  {
    id: "openai",
    name: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o-mini",
    note: "API resmi OpenAI.",
  },
  {
    id: "custom",
    name: "Custom OpenAI-Compatible",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o-mini",
    note: "Ollama, vLLM, LiteLLM, atau endpoint kustom lainnya.",
  },
];

export interface AiPoolProvider {
  id: string;
  name: string;
  template: AiProviderTemplateId;
  baseUrl: string;
  encryptedApiKey: string;
  model: string;
  enabled: boolean;
  priority: number;
  lastStatus?: "ok" | "error";
  lastError?: string;
  lastUsedAt?: string;
}

export interface AiSupportConfig {
  enabled: boolean;
  autoReplyEnabled: boolean;
  systemPrompt: string;
  maxCompletionTokens: number;
  maxPromptChars: number;
  dailyRequestLimit: number;
  dailyTokenLimit: number;
  providers: AiPoolProvider[];
}

const DEFAULT_SYSTEM_PROMPT =
  "Kamu adalah Asisten AI resmi panel hosting Arjunactyl. Jawab pertanyaan pengguna dengan singkat, ramah (gunakan 'kamu'), dan akurat berdasarkan data panel mereka. Jika masalah butuh tindakan manual admin (seperti refund atau error node kritis), sarankan pengguna menekan tombol 'Hubungi Admin'.";

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function normalizeQuestionHash(text: string): string {
  const norm = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return createHash("sha256").update(norm).digest("hex");
}

function formatIdr(cents: number): string {
  return `Rp${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(Math.round(cents / 100))}`;
}

async function upsertSetting(key: string, value: string): Promise<void> {
  await db
    .insert(settings)
    .values({ key, value, updatedAt: new Date() })
    .onDuplicateKeyUpdate({ set: { value, updatedAt: new Date() } });
}

export async function getAiSupportConfig(): Promise<AiSupportConfig> {
  const rows = await db.select().from(settings);
  const s = Object.fromEntries(rows.map((r) => [r.key, r.value ?? ""]));
  const num = (k: string, fallback: number) => {
    const v = Number.parseInt(s[k] ?? "", 10);
    return Number.isFinite(v) && v > 0 ? v : fallback;
  };

  let providers: AiPoolProvider[] = [];
  if (s.ai_support_providers) {
    try {
      const parsed = JSON.parse(s.ai_support_providers) as AiPoolProvider[];
      if (Array.isArray(parsed)) providers = parsed;
    } catch {
      providers = [];
    }
  }

  // Migrasi otomatis dari konfigurasi tunggal lama bila pool masih kosong
  if (providers.length === 0 && s.ai_support_api_key) {
    providers = [
      {
        id: "primary-legacy",
        name: "Provider Utama",
        template: "custom",
        baseUrl: (s.ai_support_base_url || "https://api.openai.com/v1").replace(/\/+$/, ""),
        encryptedApiKey: s.ai_support_api_key,
        model: s.ai_support_model || "gpt-4o-mini",
        enabled: true,
        priority: 1,
      },
    ];
  }

  providers.sort((a, b) => a.priority - b.priority);

  return {
    enabled: s.ai_support_enabled === "true",
    autoReplyEnabled: s.ai_support_auto_reply !== "false",
    systemPrompt: s.ai_support_system_prompt || DEFAULT_SYSTEM_PROMPT,
    maxCompletionTokens: num("ai_support_max_tokens", 350),
    maxPromptChars: num("ai_support_max_prompt_chars", 1200),
    dailyRequestLimit: num("ai_support_daily_requests", 20),
    dailyTokenLimit: num("ai_support_daily_tokens", 12000),
    providers,
  };
}

export async function saveAiSupportConfig(input: {
  enabled: boolean;
  autoReplyEnabled: boolean;
  systemPrompt: string;
  maxCompletionTokens: number;
  maxPromptChars: number;
  dailyRequestLimit: number;
  dailyTokenLimit: number;
  providers: Array<{
    id: string;
    name: string;
    template: AiProviderTemplateId;
    baseUrl: string;
    apiKey?: string;
    model: string;
    enabled: boolean;
    priority: number;
  }>;
}): Promise<void> {
  const existing = await getAiSupportConfig();
  const existingMap = new Map(existing.providers.map((p) => [p.id, p]));

  const nextProviders: AiPoolProvider[] = input.providers.map((p, idx) => {
    const prev = existingMap.get(p.id);
    const encryptedApiKey = p.apiKey?.trim()
      ? encrypt(p.apiKey.trim())
      : prev?.encryptedApiKey ?? "";
    return {
      id: p.id || randomUUID(),
      name: p.name.trim(),
      template: p.template,
      baseUrl: p.baseUrl.trim().replace(/\/+$/, ""),
      encryptedApiKey,
      model: p.model.trim(),
      enabled: p.enabled,
      priority: Number.isFinite(p.priority) ? p.priority : idx + 1,
      lastStatus: prev?.lastStatus,
      lastError: prev?.lastError,
      lastUsedAt: prev?.lastUsedAt,
    };
  });

  const pairs: Array<[string, string]> = [
    ["ai_support_enabled", String(input.enabled)],
    ["ai_support_auto_reply", String(input.autoReplyEnabled)],
    ["ai_support_system_prompt", input.systemPrompt.trim()],
    ["ai_support_max_tokens", String(input.maxCompletionTokens)],
    ["ai_support_max_prompt_chars", String(input.maxPromptChars)],
    ["ai_support_daily_requests", String(input.dailyRequestLimit)],
    ["ai_support_daily_tokens", String(input.dailyTokenLimit)],
    ["ai_support_providers", JSON.stringify(nextProviders)],
  ];
  for (const [key, value] of pairs) {
    await upsertSetting(key, value);
  }
}

async function callSingleProvider(
  provider: AiPoolProvider,
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>,
  maxTokens: number,
): Promise<{
  ok: boolean;
  answer?: string;
  promptTokens?: number;
  completionTokens?: number;
  error?: string;
}> {
  const apiKey = provider.encryptedApiKey ? safeDecrypt(provider.encryptedApiKey) : "";
  if (!apiKey) return { ok: false, error: "API Key kosong" };

  try {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    };
    if (provider.template === "openrouter" || provider.baseUrl.includes("openrouter.ai")) {
      headers["HTTP-Referer"] = process.env.APP_URL || "https://arjunactyl.local";
      headers["X-Title"] = "Arjunactyl Support AI";
    }

    const res = await fetch(`${provider.baseUrl}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: provider.model,
        messages,
        max_tokens: maxTokens,
        temperature: 0.3,
      }),
      signal: AbortSignal.timeout(18_000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return {
        ok: false,
        error: `HTTP ${res.status}${errText ? `: ${errText.slice(0, 120)}` : ""}`,
      };
    }

    const data = (await res.json()) as {
      error?: { message?: string };
      choices?: Array<{
        finish_reason?: string;
        text?: string;
        message?: {
          content?: string | Array<{ type?: string; text?: string }> | null;
          reasoning?: string | null;
          reasoning_content?: string | null;
        };
      }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };

    if (data.error?.message) {
      return { ok: false, error: data.error.message.slice(0, 180) };
    }

    const choice = data.choices?.[0];
    const rawContent = choice?.message?.content;
    let answer = "";
    if (typeof rawContent === "string") {
      answer = rawContent.trim();
    } else if (Array.isArray(rawContent)) {
      answer = rawContent
        .map((part) => (typeof part?.text === "string" ? part.text : ""))
        .join("")
        .trim();
    }
    if (!answer) {
      answer = (
        choice?.message?.reasoning_content ??
        choice?.message?.reasoning ??
        choice?.text ??
        ""
      ).trim();
    }
    if (!answer) {
      const reason = choice?.finish_reason ? ` (finish_reason: ${choice.finish_reason})` : "";
      return { ok: false, error: `Respons kosong dari provider${reason}` };
    }

    return {
      ok: true,
      answer,
      promptTokens: data.usage?.prompt_tokens,
      completionTokens: data.usage?.completion_tokens,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Koneksi provider gagal",
    };
  }
}

export async function testAiProviderById(providerId: string): Promise<{
  ok: boolean;
  providerName: string;
  model: string;
  reply?: string;
  error?: string;
}> {
  const cfg = await getAiSupportConfig();
  const provider = cfg.providers.find((p) => p.id === providerId);
  if (!provider) {
    return { ok: false, providerName: "-", model: "-", error: "Provider tidak ditemukan" };
  }

  const res = await callSingleProvider(
    provider,
    [{ role: "user", content: "Jawab singkat dengan 1 kata: OK" }],
    120,
  );

  const updated = cfg.providers.map((p) =>
    p.id === provider.id
      ? {
          ...p,
          lastStatus: (res.ok ? "ok" : "error") as "ok" | "error",
          lastError: res.ok ? undefined : res.error,
          lastUsedAt: new Date().toISOString(),
        }
      : p,
  );
  await upsertSetting("ai_support_providers", JSON.stringify(updated));

  return {
    ok: res.ok,
    providerName: provider.name,
    model: provider.model,
    reply: res.answer,
    error: res.error,
  };
}

async function buildCompactPanelContext(userId: string): Promise<string> {
  const [userServers, wallet, invoices, domains] = await Promise.all([
    db.query.servers.findMany({
      where: eq(servers.userId, userId),
      with: { allocation: true },
      limit: 8,
    }),
    db.query.billingWallet.findFirst({ where: eq(billingWallet.userId, userId) }),
    db
      .select({
        status: billingInvoices.status,
        totalCents: billingInvoices.totalCents,
      })
      .from(billingInvoices)
      .where(eq(billingInvoices.userId, userId))
      .orderBy(desc(billingInvoices.createdAt))
      .limit(3),
    db
      .select({ fullDomain: userDomains.fullDomain, recordType: userDomains.recordType })
      .from(userDomains)
      .where(eq(userDomains.userId, userId))
      .limit(6),
  ]);

  const srvText =
    userServers.length === 0
      ? "Belum punya server."
      : userServers
          .map(
            (s) =>
              `${s.name}(${s.suspended ? "suspended" : s.status || "ready"},RAM:${s.memory}MB${s.allocation ? `,${s.allocation.ipAlias ?? s.allocation.ip}:${s.allocation.port}` : ""})`,
          )
          .join("; ");

  const invText =
    invoices.length === 0
      ? "Belum ada invoice."
      : invoices.map((i) => `${i.status}:${formatIdr(i.totalCents)}`).join(", ");

  const domText =
    domains.length === 0
      ? "Tidak ada subdomain."
      : domains.map((d) => `${d.fullDomain}[${d.recordType}]`).join(", ");

  return `[Data Panel User] Saldo: ${wallet ? formatIdr(wallet.balanceCents) : "Rp0"} | Server(${userServers.length}): ${srvText} | Invoice terakhir: ${invText} | Subdomain: ${domText}`;
}

async function getOrCreateUsage(userId: string) {
  const day = todayKey();
  const existing = await db.query.aiUsage.findFirst({
    where: and(eq(aiUsage.userId, userId), eq(aiUsage.day, day)),
  });
  if (existing) return existing;
  const id = randomUUID();
  await db.insert(aiUsage).values({
    id,
    userId,
    day,
    requests: 0,
    promptTokens: 0,
    completionTokens: 0,
    cacheHits: 0,
  });
  return {
    id,
    userId,
    day,
    requests: 0,
    promptTokens: 0,
    completionTokens: 0,
    cacheHits: 0,
  };
}

export async function generateTicketAiReply(params: {
  ticketId: string;
  userId: string;
  subject: string;
  latestMessage: string;
  isDraftForAdmin?: boolean;
}): Promise<{
  ok: boolean;
  answer?: string;
  cached?: boolean;
  providerUsed?: string;
  quotaExceeded?: boolean;
  reason?: string;
}> {
  const cfg = await getAiSupportConfig();
  const activeProviders = cfg.providers.filter((p) => p.enabled && p.encryptedApiKey);
  if (!cfg.enabled || activeProviders.length === 0) {
    return {
      ok: false,
      reason: "AI Support belum diaktifkan atau belum ada provider aktif di pool.",
    };
  }

  const trimmedQuestion = params.latestMessage.trim().slice(0, cfg.maxPromptChars);
  const usage = await getOrCreateUsage(params.userId);

  if (!params.isDraftForAdmin) {
    const usedTokens = usage.promptTokens + usage.completionTokens;
    if (usage.requests >= cfg.dailyRequestLimit || usedTokens >= cfg.dailyTokenLimit) {
      return {
        ok: false,
        quotaExceeded: true,
        reason:
          "Batas penggunaan AI harian kamu telah tercapai. Klik 'Hubungi Admin' agar ditangani langsung oleh staff.",
      };
    }
  }

  const history = await db
    .select({
      senderRole: supportTicketMessages.senderRole,
      message: supportTicketMessages.message,
    })
    .from(supportTicketMessages)
    .where(eq(supportTicketMessages.ticketId, params.ticketId))
    .orderBy(desc(supportTicketMessages.createdAt))
    .limit(4);

  const qHash = normalizeQuestionHash(`${params.subject} ${trimmedQuestion}`);
  if (history.length <= 1 && trimmedQuestion.length <= 300) {
    const cached = await db.query.aiResponseCache.findFirst({
      where: eq(aiResponseCache.id, qHash),
    });
    if (cached) {
      await Promise.all([
        db
          .update(aiResponseCache)
          .set({ hits: sql`${aiResponseCache.hits} + 1` })
          .where(eq(aiResponseCache.id, qHash)),
        db
          .update(aiUsage)
          .set({ cacheHits: sql`${aiUsage.cacheHits} + 1` })
          .where(eq(aiUsage.id, usage.id)),
      ]);
      return { ok: true, answer: cached.answer, cached: true };
    }
  }

  const panelContext = await buildCompactPanelContext(params.userId);
  const messages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
    {
      role: "system",
      content: `${cfg.systemPrompt}\n\n${panelContext}`,
    },
  ];

  const ordered = [...history].reverse();
  for (const h of ordered) {
    messages.push({
      role: h.senderRole === "user" ? "user" : "assistant",
      content: h.message.slice(0, 450),
    });
  }
  if (
    ordered.length === 0 ||
    ordered[ordered.length - 1]?.message.trim() !== params.latestMessage.trim()
  ) {
    messages.push({
      role: "user",
      content: `Subjek: ${params.subject}\nPesan: ${trimmedQuestion}`,
    });
  }

  // Failover Pool: coba provider aktif berurutan berdasarkan priority
  const statusUpdates = new Map<string, { status: "ok" | "error"; error?: string }>();
  let winner: { provider: AiPoolProvider; answer: string; pTok: number; cTok: number } | null =
    null;

  for (const provider of activeProviders) {
    const res = await callSingleProvider(provider, messages, cfg.maxCompletionTokens);
    if (res.ok && res.answer) {
      statusUpdates.set(provider.id, { status: "ok" });
      winner = {
        provider,
        answer: res.answer,
        pTok: res.promptTokens ?? Math.ceil(trimmedQuestion.length / 4),
        cTok: res.completionTokens ?? Math.ceil(res.answer.length / 4),
      };
      break;
    }
    statusUpdates.set(provider.id, { status: "error", error: res.error });
    console.warn(`[ai-pool] Provider "${provider.name}" gagal (${res.error}), mencoba failover...`);
  }

  // Simpan status terbaru provider di pool
  if (statusUpdates.size > 0) {
    const nowIso = new Date().toISOString();
    const updatedPool = cfg.providers.map((p) => {
      const upd = statusUpdates.get(p.id);
      return upd
        ? { ...p, lastStatus: upd.status, lastError: upd.error, lastUsedAt: nowIso }
        : p;
    });
    await upsertSetting("ai_support_providers", JSON.stringify(updatedPool));
  }

  if (!winner) {
    return {
      ok: false,
      reason: "Semua provider AI di pool sedang bermasalah. Silakan klik 'Hubungi Admin'.",
    };
  }

  await db
    .update(aiUsage)
    .set({
      requests: sql`${aiUsage.requests} + 1`,
      promptTokens: sql`${aiUsage.promptTokens} + ${winner.pTok}`,
      completionTokens: sql`${aiUsage.completionTokens} + ${winner.cTok}`,
    })
    .where(eq(aiUsage.id, usage.id));

  if (history.length <= 1 && trimmedQuestion.length <= 300) {
    await db
      .insert(aiResponseCache)
      .values({
        id: qHash,
        question: trimmedQuestion.slice(0, 300),
        answer: winner.answer,
        hits: 0,
      })
      .onDuplicateKeyUpdate({ set: { answer: winner.answer } });
  }

  return {
    ok: true,
    answer: winner.answer,
    cached: false,
    providerUsed: winner.provider.name,
  };
}
