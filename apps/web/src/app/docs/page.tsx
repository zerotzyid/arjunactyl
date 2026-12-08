import type { Metadata } from "next";
import { ApiDocsView } from "@/components/docs/api-docs-view";
import { getInstanceSettings } from "@/lib/instance-settings";
import { buildSiteMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const base = await buildSiteMetadata();
  const s = await getInstanceSettings();
  return {
    ...base,
    title: `Dokumentasi API · ${s.appName}`,
    description: `Referensi lengkap Pterodactyl Application API, Client API, Reseller API, Plugin Bridge, dan OpenAPI v1 untuk ${s.appName}.`,
  };
}

export default async function DocsPage() {
  const s = await getInstanceSettings();
  return <ApiDocsView panelName={s.appName} />;
}
