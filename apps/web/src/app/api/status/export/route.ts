import { getPublicStatusSnapshot } from "@struxa/api/routers/status-page";

export const dynamic = "force-dynamic";

const STATUS_LABEL: Record<string, string> = {
  operational: "Operasional",
  degraded: "Terdegradasi",
  partial_outage: "Gangguan sebagian",
  major_outage: "Gangguan besar",
  maintenance: "Pemeliharaan",
};

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export async function GET() {
  const snap = await getPublicStatusSnapshot();
  const compHtml = snap.components
    .map(
      (c) =>
        `<div class="card"><div><strong>${esc(c.name)}</strong><div class="muted">${esc(c.description)}</div></div><span class="pill ${c.status === "operational" ? "ok" : "warn"}">${esc(STATUS_LABEL[c.status] ?? c.status)}</span></div>`,
    )
    .join("");

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Status Layanan — arjunactyl</title>
<style>
  body{margin:0;background:#0A0A0A;color:#FAFAFA;font-family:system-ui,-apple-system,sans-serif;padding:24px}
  .wrap{max-width:760px;margin:0 auto}
  .card{background:#0F0F0F;border:1px solid #262626;border-radius:12px;padding:16px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;gap:12px}
  .muted{color:#A3A3A3;font-size:13px;margin-top:4px}
  .pill{border-radius:999px;padding:5px 12px;font-size:12px;font-weight:600;white-space:nowrap}
  .ok{background:rgba(59,130,246,.16);color:#60A5FA}
  .warn{background:#2A0A0A;border:1px solid #5B1A1A;color:#F5A3A3}
</style>
</head>
<body>
<div class="wrap">
  <h1>arjunactyl · Status Layanan</h1>
  <p class="muted">Ekspor statis · Diperbarui ${esc(snap.generatedAt)}</p>
  <div class="card"><strong>Status keseluruhan</strong><span class="pill ${snap.overall === "operational" ? "ok" : "warn"}">${esc(STATUS_LABEL[snap.overall] ?? snap.overall)}</span></div>
  ${compHtml}
  <p class="muted" style="text-align:center;margin-top:24px">Tema Nusantara · berbasis Struxa (MIT)</p>
</div>
</body>
</html>`;

  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": "inline; filename=status-arjunactyl.html",
      "Cache-Control": "public, max-age=30",
    },
  });
}
