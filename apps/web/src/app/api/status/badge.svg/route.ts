import { getPublicStatusSnapshot } from "@struxa/api/routers/status-page";

export const dynamic = "force-dynamic";

const BADGE_META: Record<string, { label: string; color: string }> = {
  operational: { label: "Operasional", color: "#3B82F6" },
  degraded: { label: "Terdegradasi", color: "#A3A3A3" },
  partial_outage: { label: "Gangguan Sebagian", color: "#EF4444" },
  major_outage: { label: "Gangguan Besar", color: "#EF4444" },
  maintenance: { label: "Pemeliharaan", color: "#737373" },
};

export async function GET() {
  const snap = await getPublicStatusSnapshot();
  const meta = BADGE_META[snap.overall] ?? BADGE_META.operational!;
  const leftText = "arjunactyl status";
  const rightText = meta.label;
  const leftW = 112;
  const rightW = Math.max(88, rightText.length * 7.2 + 24);
  const totalW = leftW + rightW;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="24" role="img" aria-label="${leftText}: ${rightText}">
  <rect width="${totalW}" height="24" rx="6" fill="#0F0F0F" stroke="#262626"/>
  <rect x="${leftW}" width="${rightW}" height="24" rx="6" fill="${meta.color}" fill-opacity="0.18"/>
  <circle cx="${leftW + 12}" cy="12" r="3.5" fill="${meta.color}"/>
  <g font-family="system-ui,-apple-system,sans-serif" font-size="11" font-weight="600">
    <text x="10" y="16" fill="#A3A3A3">${leftText}</text>
    <text x="${leftW + 21}" y="16" fill="#FAFAFA">${rightText}</text>
  </g>
</svg>`;

  return new Response(svg, {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=30",
    },
  });
}
