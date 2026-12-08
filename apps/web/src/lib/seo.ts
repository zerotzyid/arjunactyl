import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { db, settings } from "@struxa/db";
import { getInstanceSettings } from "./instance-settings";

export function resolveSiteUrl(appUrl?: string): URL {
  const raw =
    appUrl?.trim() ||
    process.env.APP_URL?.trim() ||
    process.env.BETTER_AUTH_URL?.trim() ||
    "http://localhost:3001";
  try {
    return new URL(raw);
  } catch {
    return new URL("http://localhost:3001");
  }
}

export async function buildSiteMetadata(): Promise<Metadata> {
  const s = await getInstanceSettings();
  const baseUrl = resolveSiteUrl(s.appUrl);

  const resolvedTitle = s.ogTitle || s.appName;
  const resolvedDesc =
    s.ogDescription || s.metaDescription || `${s.appName} — Panel Server & Hosting`;
  const keywords = s.metaKeywords
    ? s.metaKeywords
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean)
    : undefined;

  const ogImages = s.ogBannerUrl
    ? [{ url: s.ogBannerUrl, alt: resolvedTitle }]
    : s.logoUrl
      ? [{ url: s.logoUrl, alt: resolvedTitle }]
      : undefined;

  return {
    metadataBase: baseUrl,
    title: {
      default: s.appName,
      template: `%s · ${s.appName}`,
    },
    description: s.metaDescription || resolvedDesc,
    ...(keywords && keywords.length > 0 ? { keywords } : {}),
    icons: { icon: s.logoUrl ?? "/favicon.ico" },
    openGraph: {
      title: resolvedTitle,
      description: resolvedDesc,
      siteName: s.ogSiteName || s.appName,
      url: baseUrl.toString(),
      type: (s.ogType as "website" | "article" | "profile") || "website",
      ...(ogImages ? { images: ogImages } : {}),
    },
    twitter: {
      card: (s.twitterCard as "summary" | "summary_large_image") || "summary_large_image",
      ...(s.twitterSite ? { site: s.twitterSite } : {}),
      ...(s.twitterCreator ? { creator: s.twitterCreator } : {}),
      title: resolvedTitle,
      description: resolvedDesc,
      ...(ogImages ? { images: ogImages.map((i) => i.url) } : {}),
    },
    robots: {
      index: true,
      follow: true,
    },
  };
}

export async function getLandingSeoData() {
  const s = await getInstanceSettings();
  const baseUrl = resolveSiteUrl(s.appUrl);
  let landingCfg: {
    heroTitle?: string;
    heroSubtitle?: string;
    faqs?: Array<{ question: string; answer: string }>;
  } = {};

  try {
    const row = await db.query.settings.findFirst({
      where: eq(settings.key, "landing_config"),
    });
    if (row?.value) {
      landingCfg = JSON.parse(row.value) as typeof landingCfg;
    }
  } catch {}

  return { settings: s, baseUrl, landingCfg };
}
