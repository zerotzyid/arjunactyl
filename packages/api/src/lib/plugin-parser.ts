import type { InstalledPluginFile, PluginManifest } from "@struxa/db";
import type { ZipEntry } from "./zip";

const TEXT_EXTENSIONS = new Set([
  ".json",
  ".js",
  ".mjs",
  ".ts",
  ".tsx",
  ".jsx",
  ".md",
  ".txt",
  ".yml",
  ".yaml",
  ".css",
  ".html",
  ".php",
  ".blade.php",
  ".sh",
]);

function isTextFile(path: string): boolean {
  const lower = path.toLowerCase();
  for (const ext of TEXT_EXTENSIONS) {
    if (lower.endsWith(ext)) return true;
  }
  return false;
}

function unquote(val: string): string {
  const t = val.trim();
  if (
    (t.startsWith('"') && t.endsWith('"')) ||
    (t.startsWith("'") && t.endsWith("'"))
  ) {
    return t.slice(1, -1);
  }
  return t;
}

/**
 * Lightweight indentation-based YAML parser for Blueprint conf.yml files.
 */
export function parseSimpleYaml(text: string): Record<string, unknown> {
  const root: Record<string, unknown> = {};
  const stack: Array<{ indent: number; obj: Record<string, unknown> }> = [
    { indent: -1, obj: root },
  ];

  const lines = text.split(/\r?\n/);
  for (const rawLine of lines) {
    if (!rawLine.trim() || rawLine.trimStart().startsWith("#")) continue;

    const indent = rawLine.search(/\S/);
    const trimmed = rawLine.trim();
    const colonIdx = trimmed.indexOf(":");
    if (colonIdx === -1) continue;

    const key = unquote(trimmed.slice(0, colonIdx));
    let valPart = trimmed.slice(colonIdx + 1).trim();

    // Strip inline comment when outside quotes
    if (valPart && !valPart.startsWith('"') && !valPart.startsWith("'")) {
      const hashIdx = valPart.indexOf(" #");
      if (hashIdx !== -1) valPart = valPart.slice(0, hashIdx).trim();
    }

    while (stack.length > 1 && stack[stack.length - 1]!.indent >= indent) {
      stack.pop();
    }
    const parent = stack[stack.length - 1]!.obj;

    if (!valPart) {
      const child: Record<string, unknown> = {};
      parent[key] = child;
      stack.push({ indent, obj: child });
    } else {
      parent[key] = unquote(valPart);
    }
  }

  return root;
}

function sanitizeId(raw: string): string {
  const slug = raw
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 62);
  return slug.length >= 2 ? slug : `plugin-${Date.now().toString(36)}`;
}

function collectAssets(paths: string[]) {
  const routes: string[] = [];
  const views: string[] = [];
  const components: string[] = [];
  const migrations: string[] = [];
  const scripts: string[] = [];

  for (const p of paths) {
    const l = p.toLowerCase();
    if (l.includes("route") || l.includes("router")) routes.push(p);
    else if (l.includes("view") || l.endsWith(".blade.php")) views.push(p);
    else if (l.includes("component") || l.endsWith(".tsx") || l.endsWith(".jsx"))
      components.push(p);
    else if (l.includes("migration") || l.endsWith(".sql")) migrations.push(p);
    else if (l.endsWith(".sh") || l.endsWith(".js") || l.endsWith(".ts"))
      scripts.push(p);
  }

  return { routes, views, components, migrations, scripts };
}

export type ParsedPluginPackage = {
  manifest: PluginManifest;
  filesMeta: InstalledPluginFile[];
  sourceFormat: "arjunactyl" | "pelican" | "blueprint";
};

export const MAX_PLUGIN_FILES = 300;

function assertSafeEntryPath(p: string) {
  if (
    !p ||
    p.includes("\0") ||
    p.startsWith("/") ||
    p.startsWith("\\") ||
    p.includes("\\") ||
    p.split("/").some((seg) => seg === "..")
  ) {
    throw new Error(`Path arsip tidak aman ditolak: ${p}`);
  }
}

function assertTextManifest(buf: Buffer, name: string) {
  if (buf.includes(0)) {
    throw new Error(`File manifest ${name} harus berupa teks UTF-8 yang valid.`);
  }
}

export function parseUniversalPluginArchive(entries: ZipEntry[]): ParsedPluginPackage {
  if (entries.length > MAX_PLUGIN_FILES) {
    throw new Error(`Jumlah file melebihi batas maksimal (${MAX_PLUGIN_FILES} file).`);
  }
  for (const e of entries) {
    assertSafeEntryPath(e.path);
  }

  const pluginJsonEntry =
    entries.find((e) => e.path === "plugin.json") ??
    entries.find((e) => /^[^/]+\/plugin\.json$/.test(e.path));

  const confYmlEntry =
    entries.find((e) => e.path === "conf.yml" || e.path === "conf.yaml") ??
    entries.find((e) => /^[^/]+\/conf\.ya?ml$/.test(e.path));

  if (!pluginJsonEntry && !confYmlEntry) {
    throw new Error(
      "Manifest plugin tidak ditemukan. Pastikan arsip berisi plugin.json (Arjunactyl/Pelican) atau conf.yml (Pterodactyl Blueprint).",
    );
  }

  if (pluginJsonEntry) assertTextManifest(pluginJsonEntry.data, "plugin.json");
  if (confYmlEntry) assertTextManifest(confYmlEntry.data, "conf.yml");

  const entryPath = (pluginJsonEntry ?? confYmlEntry)!.path;
  const prefix = entryPath.includes("/") ? `${entryPath.split("/")[0]}/` : "";

  const filesMeta: InstalledPluginFile[] = entries.map((e) => {
    const relPath =
      prefix && e.path.startsWith(prefix) ? e.path.slice(prefix.length) : e.path;
    return {
      path: relPath,
      size: e.data.length,
      ...(isTextFile(relPath) && e.data.length <= 32768
        ? { preview: e.data.toString("utf8") }
        : {}),
    };
  });

  const detectedAssets = collectAssets(filesMeta.map((f) => f.path));
  const htmlFiles = filesMeta.filter((f) => f.path.toLowerCase().endsWith(".html")).map((f) => f.path);
  const firstHtml = htmlFiles[0];
  const firstView = detectedAssets.views[0];
  const firstRoute = detectedAssets.routes[0];

  // Case 1: Blueprint conf.yml
  if (confYmlEntry && !pluginJsonEntry) {
    const yml = parseSimpleYaml(confYmlEntry.data.toString("utf8"));
    const info = (yml.info ?? {}) as Record<string, unknown>;
    const admin = (yml.admin ?? {}) as Record<string, unknown>;
    const dashboard = (yml.dashboard ?? {}) as Record<string, unknown>;
    const requests = (yml.requests ?? {}) as Record<string, unknown>;
    const routers = (requests.routers ?? {}) as Record<string, string>;
    const database = (yml.database ?? {}) as Record<string, unknown>;
    const data = (yml.data ?? {}) as Record<string, unknown>;

    const rawId = String(info.identifier ?? info.name ?? "blueprint-addon");
    const name = String(info.name ?? rawId).slice(0, 128);
    const version = String(info.version ?? "1.0.0").slice(0, 32);

    const manifest: PluginManifest = {
      id: sanitizeId(rawId),
      name,
      version,
      description: info.description ? String(info.description).slice(0, 1000) : undefined,
      author: info.author ? String(info.author).slice(0, 128) : undefined,
      homepage:
        info.website && /^https?:\/\//.test(String(info.website))
          ? String(info.website)
          : undefined,
      category: "general",
      sourceFormat: "blueprint",
      ecosystem: "Pterodactyl Blueprint",
      runtimeCompatibility: "metadata-bridge",
      configSchema: [
        {
          key: "webhookBridgeUrl",
          label: "Webhook Bridge URL (Opsional)",
          type: "url",
          placeholder: "https://bridge.example.com/hook",
        },
        {
          key: "webhookSecret",
          label: "HMAC Secret",
          type: "password",
        },
      ],
      blueprint: {
        target: info.target ? String(info.target) : undefined,
        flags: info.flags ? String(info.flags) : undefined,
        adminView: admin.view ? String(admin.view) : undefined,
        adminWrapper: admin.wrapper ? String(admin.wrapper) : undefined,
        dashboardWrapper: dashboard.wrapper ? String(dashboard.wrapper) : undefined,
        routers: Object.keys(routers).length > 0 ? routers : undefined,
        migrations: database.migrations ? String(database.migrations) : undefined,
        console: data.console ? String(data.console) : undefined,
      },
      detectedAssets,
      bridge: {
        adminSidebar: Boolean(admin.view || admin.wrapper || routers.application || (!dashboard.wrapper && !dashboard.components && !routers.client)),
        userSidebar: Boolean(dashboard.wrapper || dashboard.components || routers.client || routers.web),
        sidebarLabel: name,
        adminEntry: (admin.view ? String(admin.view) : undefined) ?? firstHtml ?? firstView,
        clientEntry: (dashboard.wrapper ? String(dashboard.wrapper) : undefined) ?? firstHtml ?? firstView,
        endpoints: Object.entries(routers).map(([scope, path]) => ({ scope, path: String(path) })),
        bridgeMode: firstHtml ? "iframe-html" : "adaptive-view",
      },
    };

    return { manifest, filesMeta, sourceFormat: "blueprint" };
  }

  // Case 2: plugin.json (Pelican or Arjunactyl)
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(pluginJsonEntry!.data.toString("utf8")) as Record<string, unknown>;
  } catch {
    throw new Error("plugin.json bukan JSON yang valid.");
  }

  const isPelican =
    Boolean(raw.namespace) ||
    Boolean(raw.class) ||
    Array.isArray(raw.panels) ||
    Boolean(raw.panel_version);

  if (isPelican) {
    const rawId = String(raw.id ?? raw.name ?? "pelican-plugin");
    const manifest: PluginManifest = {
      id: sanitizeId(rawId),
      name: String(raw.name ?? rawId).slice(0, 128),
      version: String(raw.version ?? "1.0.0").slice(0, 32),
      description: raw.description ? String(raw.description).slice(0, 1000) : undefined,
      author: raw.author ? String(raw.author).slice(0, 128) : undefined,
      category: "general",
      sourceFormat: "pelican",
      ecosystem: "Pelican",
      runtimeCompatibility: "metadata-bridge",
      configSchema: [
        {
          key: "webhookBridgeUrl",
          label: "Webhook Bridge URL (Opsional)",
          type: "url",
          placeholder: "https://bridge.example.com/pelican-hook",
        },
        {
          key: "webhookSecret",
          label: "HMAC Secret",
          type: "password",
        },
      ],
      pelican: {
        namespace: raw.namespace ? String(raw.namespace) : undefined,
        class: raw.class ? String(raw.class) : undefined,
        panels: Array.isArray(raw.panels) ? raw.panels.map(String) : undefined,
        panelVersion: raw.panel_version ? String(raw.panel_version) : undefined,
        originalCategory: raw.category ? String(raw.category) : undefined,
      },
      detectedAssets,
      bridge: {
        adminSidebar:
          !Array.isArray(raw.panels) ||
          raw.panels.length === 0 ||
          raw.panels.some((p) => String(p).toLowerCase() === "admin"),
        userSidebar:
          Array.isArray(raw.panels) &&
          raw.panels.some((p) => ["server", "user", "client", "app"].includes(String(p).toLowerCase())),
        sidebarLabel: String(raw.name ?? rawId).slice(0, 40),
        adminEntry: firstHtml ?? firstView,
        clientEntry: firstHtml ?? firstView,
        endpoints: firstRoute ? [{ scope: "pelican", path: firstRoute }] : [],
        bridgeMode: firstHtml ? "iframe-html" : "adaptive-view",
      },
    };

    return { manifest, filesMeta, sourceFormat: "pelican" };
  }

  // Case 3: Native Arjunactyl plugin.json
  const idStr = String(raw.id ?? "");
  if (!/^[a-z0-9][a-z0-9-_]{1,62}$/.test(idStr)) {
    throw new Error(
      "ID plugin harus huruf kecil/angka/tanda hubung (2-63 karakter).",
    );
  }
  if (!raw.name || !raw.version) {
    throw new Error("Manifest plugin.json harus memiliki field name dan version.");
  }

  const allowedCats = new Set([
    "payment",
    "notification",
    "automation",
    "security",
    "general",
  ]);
  const cat = allowedCats.has(String(raw.category))
    ? (String(raw.category) as PluginManifest["category"])
    : "general";

  const uiCfg = (raw.ui ?? {}) as { sidebar?: string; label?: string };
  const sidebarMode = String(uiCfg.sidebar ?? "admin").toLowerCase();

  const manifest: PluginManifest = {
    id: idStr,
    name: String(raw.name).slice(0, 128),
    version: String(raw.version).slice(0, 32),
    description: raw.description ? String(raw.description).slice(0, 1000) : undefined,
    author: raw.author ? String(raw.author).slice(0, 128) : undefined,
    category: cat,
    homepage: raw.homepage ? String(raw.homepage) : undefined,
    webhookUrl: raw.webhookUrl ? String(raw.webhookUrl) : undefined,
    configSchema: Array.isArray(raw.configSchema)
      ? (raw.configSchema as PluginManifest["configSchema"])
      : [],
    sourceFormat: "arjunactyl",
    ecosystem: "Arjunactyl",
    runtimeCompatibility: "native-webhook",
    detectedAssets,
    bridge: {
      adminSidebar: sidebarMode === "admin" || sidebarMode === "both",
      userSidebar: sidebarMode === "user" || sidebarMode === "both",
      sidebarLabel: uiCfg.label ? String(uiCfg.label).slice(0, 40) : String(raw.name).slice(0, 40),
      adminEntry: firstHtml ?? firstView,
      clientEntry: firstHtml ?? firstView,
      endpoints: firstRoute ? [{ scope: "arjunactyl", path: firstRoute }] : [],
      bridgeMode: firstHtml ? "iframe-html" : firstView ? "adaptive-view" : "webhook-console",
    },
  };

  return { manifest, filesMeta, sourceFormat: "arjunactyl" };
}
