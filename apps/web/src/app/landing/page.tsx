import type { Metadata } from "next";
import { LandingView } from "@/components/landing/landing-view";
import { buildSiteMetadata, getLandingSeoData } from "@/lib/seo";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const base = await buildSiteMetadata();
  const { settings, baseUrl, landingCfg } = await getLandingSeoData();

  const title = settings.ogTitle || landingCfg.heroTitle || settings.appName;
  const desc =
    settings.ogDescription ||
    settings.metaDescription ||
    landingCfg.heroSubtitle ||
    `${settings.appName} — Panel server untuk bot dan game.`;
  const canonical = new URL("/landing", baseUrl).toString();

  return {
    ...base,
    title: { absolute: `${settings.appName}: ${title}` },
    description: desc,
    alternates: { canonical },
    openGraph: {
      ...base.openGraph,
      title,
      description: desc,
      url: canonical,
    },
    twitter: {
      ...base.twitter,
      title,
      description: desc,
    },
  };
}

export default async function LandingPage() {
  const { settings, baseUrl, landingCfg } = await getLandingSeoData();
  const canonical = new URL("/landing", baseUrl).toString();

  const jsonLd: Record<string, unknown>[] = [
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: settings.appName,
      applicationCategory: "DeveloperApplication",
      operatingSystem: "Linux",
      url: canonical,
      description:
        settings.metaDescription ||
        landingCfg.heroSubtitle ||
        `${settings.appName} — Panel server untuk bot dan game.`,
    },
  ];

  if (landingCfg.faqs && landingCfg.faqs.length > 0) {
    jsonLd.push({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: landingCfg.faqs.map((f) => ({
        "@type": "Question",
        name: f.question,
        acceptedAnswer: {
          "@type": "Answer",
          text: f.answer,
        },
      })),
    });
  }

  return (
    <>
      <script
        type="application/ld+json"
        // eslint-disable-next-line react/no-danger
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <LandingView />
    </>
  );
}
