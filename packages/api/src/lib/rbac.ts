import { randomUUID } from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { customRoles, db } from "@struxa/db";

export const PERMISSION_CATALOG = [
  { key: "server.view", label: "Lihat Server Milik Sendiri", group: "Server" },
  { key: "server.create", label: "Buat Server (Reseller / Auto-Create)", group: "Server" },
  { key: "server.manage", label: "Kelola Semua Server (Admin)", group: "Server" },
  { key: "reseller.panel", label: "Akses Halaman Reseller (/reseller)", group: "Reseller" },
  { key: "reseller.api", label: "Buat & Gunakan Reseller API Key", group: "Reseller" },
  { key: "users.create_below", label: "Tambah User dengan Role di Bawahnya", group: "Hierarki User" },
  { key: "users.manage_below", label: "Edit/Hapus User dengan Role di Bawahnya", group: "Hierarki User" },
  { key: "landing.manage", label: "Kelola Landing Page", group: "Konten" },
  { key: "billing.manage", label: "Kelola Billing & QRIS", group: "Bisnis" },
  { key: "domains.manage", label: "Kelola Subdomain & Cloudflare", group: "Bisnis" },
  { key: "tickets.reply", label: "Jawab Tiket Support", group: "Support" },
  { key: "ai.manage", label: "Kelola AI Support & Pool", group: "Support" },
  { key: "plugins.manage", label: "Kelola Plugin .ZIP", group: "Sistem" },
  { key: "roles.manage", label: "Kelola Role & Hierarki", group: "Sistem" },
  { key: "apikeys.application", label: "Kelola Application API Keys (ptla_)", group: "Sistem" },
] as const;

export type PermissionKey = (typeof PERMISSION_CATALOG)[number]["key"];

const DEFAULT_ROLES = [
  {
    slug: "admin",
    name: "Administrator",
    description: "Akses penuh ke seluruh panel, API Application, role, dan sistem.",
    hierarchyLevel: 100,
    permissions: PERMISSION_CATALOG.map((p) => p.key),
    isSystem: true,
  },
  {
    slug: "reseller_admin",
    name: "Reseller Admin",
    description: "Dapat membuat server, mengakses Reseller API, serta menambah user dengan role di bawahnya.",
    hierarchyLevel: 50,
    permissions: [
      "server.view",
      "server.create",
      "reseller.panel",
      "reseller.api",
      "users.create_below",
      "users.manage_below",
    ],
    isSystem: true,
  },
  {
    slug: "reseller",
    name: "Reseller",
    description: "Hanya dapat mengakses pembuatan server, halaman reseller, dan Reseller API.",
    hierarchyLevel: 20,
    permissions: ["server.view", "server.create", "reseller.panel", "reseller.api"],
    isSystem: true,
  },
  {
    slug: "user",
    name: "Member / User",
    description: "Pengguna reguler panel.",
    hierarchyLevel: 1,
    permissions: ["server.view"],
    isSystem: true,
  },
];

let seeded = false;

export async function ensureDefaultRoles(): Promise<void> {
  if (seeded) return;
  const existing = await db.select({ id: customRoles.id }).from(customRoles).limit(1);
  if (existing.length === 0) {
    for (const r of DEFAULT_ROLES) {
      await db
        .insert(customRoles)
        .values({
          id: randomUUID(),
          slug: r.slug,
          name: r.name,
          description: r.description,
          hierarchyLevel: r.hierarchyLevel,
          permissions: r.permissions,
          isSystem: r.isSystem,
        })
        .onDuplicateKeyUpdate({ set: { name: r.name } });
    }
  }
  seeded = true;
}

export async function listAllRoles() {
  await ensureDefaultRoles();
  return db
    .select()
    .from(customRoles)
    .orderBy(desc(customRoles.hierarchyLevel));
}

export async function getRoleProfile(roleSlug?: string | null) {
  await ensureDefaultRoles();
  const slug = (roleSlug || "user").trim().toLowerCase();
  const found = await db.query.customRoles.findFirst({
    where: eq(customRoles.slug, slug),
  });
  if (found) return found;
  return {
    id: "fallback",
    slug,
    name: slug === "admin" ? "Administrator" : "Member / User",
    description: null,
    hierarchyLevel: slug === "admin" ? 100 : 1,
    permissions: slug === "admin" ? PERMISSION_CATALOG.map((p) => p.key) : ["server.view"],
    isSystem: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

export async function hasPermission(roleSlug: string | null | undefined, perm: string): Promise<boolean> {
  if (roleSlug === "admin") return true;
  const profile = await getRoleProfile(roleSlug);
  return profile.permissions.includes(perm);
}
