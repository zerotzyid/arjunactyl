import { getPublicStatusSnapshot } from "@struxa/api/routers/status-page";

export const dynamic = "force-dynamic";

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function GET() {
  const snapshot = await getPublicStatusSnapshot();
  const items = snapshot.incidents
    .map(
      (inc) => `<item>
  <title>${esc(inc.title)} [${esc(inc.status)}]</title>
  <guid>${esc(inc.id)}</guid>
  <pubDate>${new Date(inc.createdAt).toUTCString()}</pubDate>
  <description>${esc(inc.updates?.[0]?.message ?? inc.status)}</description>
</item>`,
    )
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
<channel>
  <title>arjunactyl Status Layanan</title>
  <description>Pembaruan status komponen dan insiden arjunactyl</description>
  <lastBuildDate>${new Date(snapshot.generatedAt).toUTCString()}</lastBuildDate>
  ${items}
</channel>
</rss>`;

  return new Response(xml, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=30",
    },
  });
}
