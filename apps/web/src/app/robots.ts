import type { MetadataRoute } from "next";
import { getInstanceSettings } from "@/lib/instance-settings";
import { resolveSiteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const s = await getInstanceSettings();
  const base = resolveSiteUrl(s.appUrl).toString().replace(/\/+$/, "");

  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/landing", "/docs", "/status", "/login", "/register"],
        disallow: [
          "/admin",
          "/api",
          "/servers",
          "/account",
          "/billing",
          "/domains",
          "/plugins",
          "/reseller",
          "/tickets",
        ],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
  };
}
