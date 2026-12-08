import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { billingPlans, db, locations, nodes, settings } from "@struxa/db";
import { adminProcedure, publicProcedure } from "../index";

export interface LandingConfig {
  enabled: boolean;
  useAsHomeForGuests: boolean;
  heroBadge: string;
  heroTitle: string;
  heroSubtitle: string;
  primaryCtaText: string;
  primaryCtaHref: string;
  secondaryCtaText: string;
  secondaryCtaHref: string;
  features: Array<{ title: string; description: string }>;
  faqs: Array<{ question: string; answer: string }>;
}

const DEFAULT_LANDING: LandingConfig = {
  enabled: true,
  useAsHomeForGuests: false,
  heroBadge: "v2.0 · Pterodactyl Compatible Infrastructure",
  heroTitle: "Build and deploy game & app servers at scale.",
  heroSubtitle:
    "Full Pterodactyl Application & Client API compatibility, Pelican & Blueprint plugin bridge, multi-node Wings orchestration, and automated QRIS billing.",
  primaryCtaText: "Deploy Server",
  primaryCtaHref: "/billing",
  secondaryCtaText: "Sign in",
  secondaryCtaHref: "/login",
  features: [
    {
      title: "100% Pterodactyl REST API",
      description:
        "Compatible with Application API (/api/application) and Client API (/api/client) including WebSocket console, backups, schedules, and subusers.",
    },
    {
      title: "Universal Plugin Bridge",
      description:
        "Install .zip and .blueprint packages from Arjunactyl, Pelican, and Pterodactyl Marketplace with dynamic sidebar & page injection.",
    },
    {
      title: "Instant QRIS & Balance Billing",
      description:
        "Automated provisioning via Midtrans, Pixpayz, Tako, MustikaPayment, and Payinaja with instant fallback to wallet balance.",
    },
  ],
  faqs: [
    {
      question: "Apakah server langsung aktif setelah pembayaran?",
      answer:
        "Ya, webhook dan polling otomatis memverifikasi transaksi lalu men-deploy container di node Wings dalam hitungan detik.",
    },
    {
      question: "Apakah kompatibel dengan client/bot Pterodactyl?",
      answer:
        "Ya, endpoint /api/application dan /api/client mengikuti spesifikasi Pterodactyl v1 lengkap dengan token ptlc_ / ptla_.",
    },
  ],
};

async function upsertSetting(key: string, value: string) {
  await db
    .insert(settings)
    .values({ key, value, updatedAt: new Date() })
    .onDuplicateKeyUpdate({ set: { value, updatedAt: new Date() } });
}

export const landingRouter = {
  getConfig: publicProcedure.handler(async () => {
    const row = await db.query.settings.findFirst({
      where: eq(settings.key, "landing_config"),
    });
    if (!row?.value) return DEFAULT_LANDING;
    try {
      const parsed = JSON.parse(row.value) as Partial<LandingConfig>;
      const fixedPrimaryHref =
        parsed.primaryCtaHref === "/catalog" ? "/billing" : parsed.primaryCtaHref;
      return {
        ...DEFAULT_LANDING,
        ...parsed,
        ...(fixedPrimaryHref ? { primaryCtaHref: fixedPrimaryHref } : {}),
      };
    } catch {
      return DEFAULT_LANDING;
    }
  }),

  saveConfig: adminProcedure
    .input(
      z.object({
        enabled: z.boolean(),
        useAsHomeForGuests: z.boolean(),
        heroBadge: z.string().max(120),
        heroTitle: z.string().min(2).max(200),
        heroSubtitle: z.string().max(600),
        primaryCtaText: z.string().max(60),
        primaryCtaHref: z.string().max(200),
        secondaryCtaText: z.string().max(60),
        secondaryCtaHref: z.string().max(200),
        features: z.array(z.object({ title: z.string(), description: z.string() })).max(8),
        faqs: z.array(z.object({ question: z.string(), answer: z.string() })).max(12),
      }),
    )
    .handler(async ({ input, context }) => {
      await upsertSetting("landing_config", JSON.stringify(input));
      context.revalidate?.();
      return { ok: true };
    }),

  listPublicPlans: publicProcedure.handler(async () => {
    return db.query.billingPlans.findMany({
      where: and(eq(billingPlans.isActive, true), eq(billingPlans.isPublic, true)),
      with: { prices: true },
      limit: 6,
    });
  }),

  listPublicNodes: publicProcedure.handler(async () => {
    const rows = await db
      .select({
        id: nodes.id,
        name: nodes.name,
        maintenanceMode: nodes.maintenanceMode,
        locationName: locations.name,
        locationShort: locations.short,
      })
      .from(nodes)
      .leftJoin(locations, eq(nodes.locationId, locations.id));
    return rows;
  }),
};
