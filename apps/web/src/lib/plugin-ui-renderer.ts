import type { PluginManifest } from "@struxa/db";

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function sanitizeHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/href\s*=\s*(["'])javascript:[\s\S]*?\1/gi, 'href="#"');
}

function transformBladeToBody(
  src: string,
  config: Record<string, string | number | boolean>,
  opts: { name: string; description?: string | null },
): string {
  let out = src;

  out = out
    .replace(/<\/?x-filament[^>]*>/gi, "")
    .replace(/@extends\([^)]*\)/g, "")
    .replace(/@section\([^)]*\)/g, "")
    .replace(/@endsection/g, "")
    .replace(/@push\([^)]*\)/g, "")
    .replace(/@endpush/g, "")
    .replace(/@csrf/g, "");

  // Resolve {{ $var ?? 'fallback' }} and {{ $var }}
  out = out.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_m, expr: string) => {
    const nullCoalesce = /^\$([a-zA-Z0-9_]+)\s*\?\?\s*(['"])([\s\S]*?)\2$/.exec(expr.trim());
    if (nullCoalesce?.[1]) {
      const cfgVal = config[nullCoalesce[1]];
      return escapeHtml(cfgVal !== undefined && cfgVal !== "" ? String(cfgVal) : nullCoalesce[3] ?? "");
    }
    const simpleVar = /^\$([a-zA-Z0-9_]+)$/.exec(expr.trim());
    if (simpleVar?.[1]) {
      const cfgVal = config[simpleVar[1]];
      if (cfgVal !== undefined) return escapeHtml(String(cfgVal));
    }
    if (expr.includes("config(") || expr.includes("trans(") || expr.includes("__(")) {
      const quoted = /(['"])([^'"]+)\1/.exec(expr);
      if (quoted?.[2]) return escapeHtml(quoted[2]);
    }
    return "";
  });

  // Handle @foreach ... @endforeach blocks cleanly
  out = out.replace(/@foreach\s*\([^)]*\)([\s\S]*?)@endforeach/g, () => {
    const label =
      typeof config.buttonLabel === "string" && config.buttonLabel
        ? config.buttonLabel
        : `Dukung ${opts.name}`;
    const rawUrl = typeof config.donateUrl === "string" ? config.donateUrl.trim() : "";
    if (/^https?:\/\//i.test(rawUrl)) {
      return `<a href="${escapeHtml(rawUrl)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center justify-center rounded-lg bg-foreground px-5 py-2.5 text-sm font-semibold text-background hover:opacity-90 transition-opacity">${escapeHtml(label)}</a>`;
    }
    return `<button type="button" data-arj-action="trigger" class="inline-flex items-center justify-center rounded-lg bg-foreground px-5 py-2.5 text-sm font-semibold text-background hover:opacity-90 transition-opacity">${escapeHtml(label)}</button>`;
  });

  // Strip @else ... @endif fallback blocks when @foreach was already rendered
  out = out.replace(/@else[\s\S]*?@endif/g, "");

  out = out
    .replace(/@if\s*\([^)]*\)/g, "")
    .replace(/@elseif\s*\([^)]*\)/g, "")
    .replace(/@else/g, "")
    .replace(/@endif/g, "")
    .replace(/@empty/g, "")
    .replace(/@endempty/g, "");

  return sanitizeHtml(out);
}

/**
 * Renders a Blade/adaptive plugin view as safe inner HTML for direct React rendering (no iframe).
 */
export function renderPluginNativeBody(opts: {
  name: string;
  description?: string | null;
  entryPath?: string;
  rawSource?: string;
  config?: Record<string, string | number | boolean>;
  manifest?: PluginManifest;
}): string {
  const cfg = opts.config ?? {};
  const raw = opts.rawSource ?? "";

  if (!raw.trim()) {
    const endpoints = opts.manifest?.bridge?.endpoints ?? [];
    return `
      <div class="mx-auto max-w-2xl rounded-xl border border-border bg-card p-6 space-y-4">
        <div>
          <h1 class="text-lg font-semibold text-foreground">${escapeHtml(opts.name)}</h1>
          <p class="mt-1 text-sm text-muted-foreground">${escapeHtml(opts.description || "Ekstensi aktif dan siap digunakan.")}</p>
        </div>
        ${
          endpoints.length > 0
            ? `<div class="space-y-2">${endpoints
                .map(
                  (e) =>
                    `<div class="flex items-center justify-between rounded-lg border border-border bg-background px-3 py-2 text-xs"><span class="text-muted-foreground">${escapeHtml(e.scope)}</span><code class="font-mono text-foreground">${escapeHtml(e.path)}</code></div>`,
                )
                .join("")}</div>`
            : `<button type="button" data-arj-action="trigger" class="inline-flex items-center justify-center rounded-lg bg-foreground px-4 py-2 text-xs font-semibold text-background hover:opacity-90">Jalankan ${escapeHtml(opts.name)}</button>`
        }
      </div>
    `;
  }

  return transformBladeToBody(raw, cfg, opts);
}

/**
 * Renders standalone .html plugin entries inside an isolated iframe document.
 */
export function renderPluginUiHtml(opts: {
  name: string;
  description?: string | null;
  entryPath?: string;
  rawSource?: string;
  css?: string;
  config?: Record<string, string | number | boolean>;
  manifest?: PluginManifest;
}): string {
  const body = opts.rawSource ?? "";
  return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>${opts.css ?? ""}</style>
</head>
<body>${body}</body>
</html>`;
}
