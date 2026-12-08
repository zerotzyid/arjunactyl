import { randomBytes, randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { and, desc, eq, inArray, isNull, or } from "drizzle-orm";
import {
  customRoles,
  databaseHosts,
  db,
  eggVariables,
  eggs,
  locations,
  nests,
  nodeAllocations,
  nodes,
  serverDatabases,
  serverVariables,
  servers,
  user,
} from "@struxa/db";
import { getAuth } from "@struxa/auth";
import { authenticateApiKey } from "@struxa/api/lib/api-auth";
import { encrypt, safeDecrypt } from "@struxa/api/lib/crypto";
import { createWingsClient } from "@struxa/api/lib/wings-client";
import {
  fractalItem,
  fractalList,
  parseListQuery,
  pteroError,
  pteroJson,
  pteroNoContent,
  pteroValidationError,
  readJsonBody,
} from "@/lib/pterodactyl-api";

type Params = { params: Promise<{ path?: string[] }> };

function serializeUser(u: typeof user.$inferSelect, rels?: Record<string, unknown>) {
  return fractalItem(
    "user",
    {
      id: u.id,
      external_id: null,
      uuid: u.id,
      username: u.name,
      email: u.email,
      first_name: u.name.split(" ")[0] || u.name,
      last_name: u.name.split(" ").slice(1).join(" ") || "",
      language: "en",
      root_admin: u.role === "admin",
      role: u.role,
      "2fa": false,
      created_at: u.createdAt,
      updated_at: u.updatedAt,
    },
    rels,
  );
}

function serializeLocation(l: typeof locations.$inferSelect, rels?: Record<string, unknown>) {
  return fractalItem(
    "location",
    {
      id: l.id,
      short: l.short,
      long: l.long ?? l.name,
      created_at: l.createdAt,
      updated_at: l.updatedAt,
    },
    rels,
  );
}

function serializeAllocation(a: typeof nodeAllocations.$inferSelect) {
  return fractalItem("allocation", {
    id: a.id,
    ip: a.ip,
    alias: a.ipAlias,
    port: a.port,
    notes: null,
    assigned: Boolean(a.serverId),
  });
}

function serializeNode(n: typeof nodes.$inferSelect, rels?: Record<string, unknown>) {
  return fractalItem(
    "node",
    {
      id: n.id,
      uuid: n.uuid,
      public: true,
      name: n.name,
      description: n.description,
      location_id: n.locationId,
      fqdn: n.fqdn,
      scheme: n.scheme,
      behind_proxy: false,
      maintenance_mode: n.maintenanceMode,
      memory: n.memory,
      memory_overallocate: n.memoryOverallocate,
      disk: n.disk,
      disk_overallocate: n.diskOverallocate,
      upload_size: n.uploadSize,
      daemon_listen: n.daemonListen,
      daemon_sftp: n.daemonSFTP,
      daemon_base: n.daemonBase,
      created_at: n.createdAt,
      updated_at: n.updatedAt,
    },
    rels,
  );
}

function serializeNest(n: typeof nests.$inferSelect, rels?: Record<string, unknown>) {
  return fractalItem(
    "nest",
    {
      id: n.id,
      uuid: n.uuid,
      author: n.author,
      name: n.name,
      description: n.description,
      created_at: n.createdAt,
      updated_at: n.updatedAt,
    },
    rels,
  );
}

function serializeEgg(e: typeof eggs.$inferSelect, rels?: Record<string, unknown>) {
  let dockerImages: Record<string, string> = {};
  try {
    dockerImages = JSON.parse(String(e.dockerImages)) as Record<string, string>;
  } catch {}
  return fractalItem(
    "egg",
    {
      id: e.id,
      uuid: e.uuid,
      name: e.name,
      nest: e.nestId,
      author: "arjunactyl@local",
      description: e.description,
      docker_image: Object.values(dockerImages)[0] ?? "",
      docker_images: dockerImages,
      startup: e.startup,
      script: {
        privileged: true,
        install: e.scriptInstall,
        entry: e.scriptEntry ?? "bash",
        container: e.scriptContainer,
        extends: null,
      },
      created_at: e.createdAt,
      updated_at: e.updatedAt,
    },
    rels,
  );
}

function serializeServer(
  s: typeof servers.$inferSelect,
  allocs?: Array<typeof nodeAllocations.$inferSelect>,
  extra?: {
    owner?: typeof user.$inferSelect | null;
    node?: typeof nodes.$inferSelect | null;
    egg?: typeof eggs.$inferSelect | null;
    vars?: Array<{ env: string; value: string; name: string; id: string }>;
    dbs?: Array<typeof serverDatabases.$inferSelect>;
  },
  include?: Set<string>,
) {
  const rels: Record<string, unknown> = {};
  if (include?.has("allocations") && allocs) {
    rels.allocations = { object: "list", data: allocs.map(serializeAllocation) };
  }
  if (include?.has("user") && extra?.owner) {
    rels.user = serializeUser(extra.owner);
  }
  if (include?.has("node") && extra?.node) {
    rels.node = serializeNode(extra.node);
  }
  if (include?.has("egg") && extra?.egg) {
    rels.egg = serializeEgg(extra.egg);
  }
  if (include?.has("variables") && extra?.vars) {
    rels.variables = {
      object: "list",
      data: extra.vars.map((v) =>
        fractalItem("server_variable", {
          name: v.name,
          env_variable: v.env,
          server_value: v.value,
        }),
      ),
    };
  }
  if (include?.has("databases") && extra?.dbs) {
    rels.databases = {
      object: "list",
      data: extra.dbs.map((d) =>
        fractalItem("server_database", {
          id: d.id,
          server: d.serverId,
          host: d.hostId,
          database: d.database,
          username: d.username,
          remote: d.remote ?? "%",
          max_connections: d.maxConnections,
          created_at: d.createdAt,
          updated_at: d.updatedAt,
        }),
      ),
    };
  }

  return fractalItem(
    "server",
    {
      id: s.id,
      external_id: null,
      uuid: s.uuid,
      identifier: s.uuidShort,
      name: s.name,
      description: s.description ?? "",
      status: s.status || null,
      suspended: s.suspended,
      limits: {
        memory: s.memory,
        swap: s.swap,
        disk: s.disk,
        io: s.io,
        cpu: s.cpu,
        threads: s.threads,
        oom_disabled: s.oomDisabled,
      },
      feature_limits: {
        databases: 2,
        allocations: 2,
        backups: 5,
      },
      user: s.userId,
      node: s.nodeId,
      allocation: s.allocationId,
      nest: extra?.egg?.nestId ?? null,
      egg: s.eggId,
      container: {
        startup_command: s.startup,
        image: s.image,
        installed: s.status !== "installing",
        environment: Object.fromEntries((extra?.vars ?? []).map((v) => [v.env, v.value])),
      },
      created_at: s.createdAt,
      updated_at: s.updatedAt,
    },
    rels,
  );
}

function parsePortTokens(ports: string[]): number[] {
  const result = new Set<number>();
  for (const token of ports) {
    const trimmed = String(token).trim();
    if (!trimmed) continue;
    const rangeMatch = /^(\d+)-(\d+)$/.exec(trimmed);
    if (rangeMatch?.[1] && rangeMatch[2]) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      if (start >= 1024 && end <= 65535 && start <= end && end - start <= 1000) {
        for (let p = start; p <= end; p++) result.add(p);
      }
      continue;
    }
    const single = Number(trimmed);
    if (Number.isInteger(single) && single >= 1024 && single <= 65535) {
      result.add(single);
    }
  }
  return Array.from(result);
}

async function handle(req: NextRequest, { params }: Params) {
  const ctx = await authenticateApiKey(req, ["application"]);
  if (!ctx) return pteroError(401, "Unauthorized", "Application API Key tidak valid.");

  const { path = [] } = await params;
  const resource = path[0] ?? "";
  const id = path[1];
  const sub = path[2];
  const subId = path[3];
  const subAction = path[4];

  const query = parseListQuery(req);
  const baseUrl = req.nextUrl.origin + req.nextUrl.pathname;
  const isSuperAdmin = ctx.user.role === "admin";
  const perms = ctx.roleProfile.permissions;

  // ============================================================
  // 1. USERS (/api/application/users*)
  // ============================================================
  if (resource === "users") {
    const canManage =
      isSuperAdmin ||
      perms.includes("users.create_below") ||
      perms.includes("users.manage_below");
    if (!canManage) {
      return pteroError(403, "Forbidden", "Tidak memiliki izin akses Users API.");
    }

    if (req.method === "GET" && !id) {
      let rows = isSuperAdmin
        ? await db.select().from(user).orderBy(desc(user.createdAt))
        : await db
            .select()
            .from(user)
            .where(eq(user.createdBy, ctx.user.id))
            .orderBy(desc(user.createdAt));

      if (query.filter.email) {
        const needle = query.filter.email.toLowerCase();
        rows = rows.filter((u) => u.email.toLowerCase().includes(needle));
      }
      if (query.filter.username) {
        const needle = query.filter.username.toLowerCase();
        rows = rows.filter((u) => u.name.toLowerCase().includes(needle));
      }
      if (query.filter.uuid) {
        rows = rows.filter((u) => u.id === query.filter.uuid);
      }

      const items = await Promise.all(
        rows.map(async (u) => {
          let rels: Record<string, unknown> | undefined;
          if (query.include.has("servers")) {
            const srvs = await db.select().from(servers).where(eq(servers.userId, u.id));
            rels = {
              servers: { object: "list", data: srvs.map((s) => serializeServer(s)) },
            };
          }
          return serializeUser(u, rels);
        }),
      );
      return pteroJson(fractalList(items, query, baseUrl));
    }

    if (id === "external" && sub && req.method === "GET") {
      const u = await db.query.user.findFirst({ where: eq(user.id, sub) });
      if (!u) return pteroError(404, "NotFoundHttpException", "User tidak ditemukan.");
      return pteroJson(serializeUser(u));
    }

    if (req.method === "POST" && !id) {
      const body = await readJsonBody<{
        email?: string;
        username?: string;
        first_name?: string;
        last_name?: string;
        password?: string;
        root_admin?: boolean;
        role?: string;
      }>(req);

      if (!body?.email) return pteroValidationError("email", "email wajib diisi.", "required");
      if (!body?.password) {
        return pteroValidationError("password", "password wajib diisi.", "required");
      }

      const targetSlug = body.root_admin
        ? "admin"
        : (body.role || "user").toLowerCase();
      const targetRole = await db.query.customRoles.findFirst({
        where: eq(customRoles.slug, targetSlug),
      });
      const targetLevel = targetRole?.hierarchyLevel ?? (targetSlug === "admin" ? 100 : 1);
      if (!isSuperAdmin && targetLevel >= ctx.roleProfile.hierarchyLevel) {
        return pteroError(
          403,
          "Forbidden",
          "Tidak dapat membuat user dengan role setara atau lebih tinggi.",
        );
      }

      const displayName =
        body.username ||
        [body.first_name, body.last_name].filter(Boolean).join(" ").trim() ||
        body.email.split("@")[0] ||
        "User";

      const authInst = await getAuth();
      const created = await authInst.api.createUser({
        body: {
          email: body.email.trim().toLowerCase(),
          password: body.password,
          name: displayName.trim(),
          role: targetSlug as "user" | "admin",
        },
      });
      if (!created?.user?.id) {
        return pteroError(422, "ValidationException", "Gagal membuat user.");
      }

      await db
        .update(user)
        .set({ role: targetSlug, createdBy: ctx.user.id })
        .where(eq(user.id, created.user.id));

      const fresh = await db.query.user.findFirst({ where: eq(user.id, created.user.id) });
      return pteroJson(
        fresh ? serializeUser(fresh) : fractalItem("user", { id: created.user.id, email: body.email }),
        201,
      );
    }

    if (id && req.method === "GET") {
      const u = await db.query.user.findFirst({ where: eq(user.id, id) });
      if (!u) return pteroError(404, "NotFoundHttpException", "User tidak ditemukan.");
      if (!isSuperAdmin && u.createdBy !== ctx.user.id) {
        return pteroError(403, "Forbidden", "Bukan sub-user kamu.");
      }
      let rels: Record<string, unknown> | undefined;
      if (query.include.has("servers")) {
        const srvs = await db.select().from(servers).where(eq(servers.userId, u.id));
        rels = {
          servers: { object: "list", data: srvs.map((s) => serializeServer(s)) },
        };
      }
      return pteroJson(serializeUser(u, rels));
    }

    if (id && req.method === "PATCH") {
      const u = await db.query.user.findFirst({ where: eq(user.id, id) });
      if (!u) return pteroError(404, "NotFoundHttpException", "User tidak ditemukan.");
      if (!isSuperAdmin && u.createdBy !== ctx.user.id) {
        return pteroError(403, "Forbidden", "Bukan sub-user kamu.");
      }
      const body = await readJsonBody<{
        email?: string;
        username?: string;
        first_name?: string;
        last_name?: string;
        root_admin?: boolean;
        role?: string;
      }>(req);

      const updates: Partial<typeof user.$inferInsert> = {};
      if (body?.email) updates.email = body.email.trim().toLowerCase();
      if (body?.username) updates.name = body.username.trim();
      else if (body?.first_name || body?.last_name) {
        updates.name = [body.first_name, body.last_name].filter(Boolean).join(" ").trim();
      }
      if (body?.root_admin !== undefined && isSuperAdmin) {
        updates.role = body.root_admin ? "admin" : "user";
      }
      if (body?.role) {
        const targetRole = await db.query.customRoles.findFirst({
          where: eq(customRoles.slug, body.role),
        });
        if (!targetRole) return pteroError(404, "NotFoundHttpException", "Role tidak ditemukan.");
        if (!isSuperAdmin && targetRole.hierarchyLevel >= ctx.roleProfile.hierarchyLevel) {
          return pteroError(403, "Forbidden", "Level role melebihi role kamu.");
        }
        updates.role = targetRole.slug;
      }

      if (Object.keys(updates).length > 0) {
        await db.update(user).set(updates).where(eq(user.id, u.id));
      }
      const updated = await db.query.user.findFirst({ where: eq(user.id, u.id) });
      return pteroJson(serializeUser(updated ?? u));
    }

    if (id && req.method === "DELETE") {
      const u = await db.query.user.findFirst({ where: eq(user.id, id) });
      if (!u) return pteroError(404, "NotFoundHttpException", "User tidak ditemukan.");
      if (!isSuperAdmin && u.createdBy !== ctx.user.id) {
        return pteroError(403, "Forbidden", "Bukan sub-user kamu.");
      }
      await db.delete(user).where(eq(user.id, u.id));
      return pteroNoContent();
    }
  }

  // Require admin or server.manage for infrastructure endpoints
  if (!isSuperAdmin && !perms.includes("server.manage")) {
    return pteroError(403, "Forbidden", "Role ini tidak memiliki akses Application API.");
  }

  // ============================================================
  // 2. NODES (/api/application/nodes*)
  // ============================================================
  if (resource === "nodes") {
    if (!id && req.method === "GET") {
      let rows = await db.select().from(nodes).orderBy(desc(nodes.createdAt));
      if (query.filter.name) {
        const needle = query.filter.name.toLowerCase();
        rows = rows.filter((n) => n.name.toLowerCase().includes(needle));
      }
      if (query.filter.uuid) rows = rows.filter((n) => n.uuid === query.filter.uuid);
      if (query.filter.fqdn) rows = rows.filter((n) => n.fqdn === query.filter.fqdn);

      const items = await Promise.all(
        rows.map(async (n) => {
          const rels: Record<string, unknown> = {};
          if (query.include.has("location")) {
            const loc = await db.query.locations.findFirst({ where: eq(locations.id, n.locationId) });
            if (loc) rels.location = serializeLocation(loc);
          }
          if (query.include.has("allocations")) {
            const allocs = await db
              .select()
              .from(nodeAllocations)
              .where(eq(nodeAllocations.nodeId, n.id));
            rels.allocations = { object: "list", data: allocs.map(serializeAllocation) };
          }
          if (query.include.has("servers")) {
            const srvs = await db.select().from(servers).where(eq(servers.nodeId, n.id));
            rels.servers = { object: "list", data: srvs.map((s) => serializeServer(s)) };
          }
          return serializeNode(n, rels);
        }),
      );
      return pteroJson(fractalList(items, query, baseUrl));
    }

    if (!id && req.method === "POST") {
      const body = await readJsonBody<{
        name?: string;
        description?: string;
        location_id?: string;
        fqdn?: string;
        scheme?: string;
        memory?: number;
        memory_overallocate?: number;
        disk?: number;
        disk_overallocate?: number;
        upload_size?: number;
        daemon_listen?: number;
        daemon_sftp?: number;
        daemon_base?: string;
        maintenance_mode?: boolean;
      }>(req);

      if (!body?.name) return pteroValidationError("name", "name wajib diisi.", "required");
      if (!body?.location_id) {
        return pteroValidationError("location_id", "location_id wajib diisi.", "required");
      }
      if (!body?.fqdn) return pteroValidationError("fqdn", "fqdn wajib diisi.", "required");

      const loc = await db.query.locations.findFirst({ where: eq(locations.id, body.location_id) });
      if (!loc) return pteroValidationError("location_id", "Location tidak ditemukan.", "exists");

      const nodeId = randomUUID();
      const nodeUuid = randomUUID();
      const tokenId = randomBytes(8).toString("hex");
      const rawToken = randomBytes(32).toString("hex");

      await db.insert(nodes).values({
        id: nodeId,
        uuid: nodeUuid,
        name: body.name.trim(),
        description: body.description ?? null,
        locationId: loc.id,
        fqdn: body.fqdn.trim(),
        scheme: body.scheme === "http" ? "http" : "https",
        memory: Number(body.memory ?? 4096),
        memoryOverallocate: Number(body.memory_overallocate ?? 0),
        disk: Number(body.disk ?? 51200),
        diskOverallocate: Number(body.disk_overallocate ?? 0),
        uploadSize: Number(body.upload_size ?? 100),
        daemonListen: Number(body.daemon_listen ?? 8080),
        daemonSFTP: Number(body.daemon_sftp ?? 2022),
        daemonBase: body.daemon_base ?? "/var/lib/pterodactyl/volumes",
        maintenanceMode: Boolean(body.maintenance_mode ?? false),
        tokenId,
        token: encrypt(rawToken),
      });

      const created = await db.query.nodes.findFirst({ where: eq(nodes.id, nodeId) });
      return pteroJson(serializeNode(created!), 201);
    }

    if (id && sub === "configuration" && req.method === "GET") {
      const n = await db.query.nodes.findFirst({ where: eq(nodes.id, id) });
      if (!n) return pteroError(404, "NotFoundHttpException", "Node tidak ditemukan.");
      return pteroJson({
        debug: false,
        uuid: n.uuid,
        token_id: n.tokenId,
        token: safeDecrypt(n.token),
        api: {
          host: "0.0.0.0",
          port: n.daemonListen,
          ssl: { enabled: n.scheme === "https", cert: "", key: "" },
          upload_limit: n.uploadSize,
        },
        system: {
          data: n.daemonBase,
          sftp: { bind_port: n.daemonSFTP },
        },
        allowed_mounts: [],
        remote: req.nextUrl.origin,
      });
    }

    if (id && sub === "allocations") {
      const n = await db.query.nodes.findFirst({ where: eq(nodes.id, id) });
      if (!n) return pteroError(404, "NotFoundHttpException", "Node tidak ditemukan.");

      if (!subId && req.method === "GET") {
        const allocs = await db
          .select()
          .from(nodeAllocations)
          .where(eq(nodeAllocations.nodeId, n.id));
        return pteroJson(fractalList(allocs.map(serializeAllocation), query, baseUrl));
      }

      if (!subId && req.method === "POST") {
        const body = await readJsonBody<{
          ip?: string;
          alias?: string;
          ports?: string[];
        }>(req);
        if (!body?.ip) return pteroValidationError("ip", "ip wajib diisi.", "required");
        const ports = parsePortTokens(body.ports ?? []);
        if (ports.length === 0) {
          return pteroValidationError("ports", "ports tidak valid (1024-65535).", "required");
        }
        for (const port of ports) {
          await db.insert(nodeAllocations).values({
            id: randomUUID(),
            nodeId: n.id,
            ip: body.ip.trim(),
            ipAlias: body.alias ?? null,
            port,
          });
        }
        return pteroNoContent();
      }

      if (subId && req.method === "DELETE") {
        const alloc = await db.query.nodeAllocations.findFirst({
          where: and(eq(nodeAllocations.id, subId), eq(nodeAllocations.nodeId, n.id)),
        });
        if (!alloc) return pteroError(404, "NotFoundHttpException", "Allocation tidak ditemukan.");
        if (alloc.serverId) {
          return pteroError(400, "DisplayException", "Allocation sedang dipakai server.");
        }
        await db.delete(nodeAllocations).where(eq(nodeAllocations.id, alloc.id));
        return pteroNoContent();
      }
    }

    if (id && !sub && req.method === "GET") {
      const n = await db.query.nodes.findFirst({ where: eq(nodes.id, id) });
      if (!n) return pteroError(404, "NotFoundHttpException", "Node tidak ditemukan.");
      const rels: Record<string, unknown> = {};
      if (query.include.has("location")) {
        const loc = await db.query.locations.findFirst({ where: eq(locations.id, n.locationId) });
        if (loc) rels.location = serializeLocation(loc);
      }
      if (query.include.has("allocations")) {
        const allocs = await db
          .select()
          .from(nodeAllocations)
          .where(eq(nodeAllocations.nodeId, n.id));
        rels.allocations = { object: "list", data: allocs.map(serializeAllocation) };
      }
      return pteroJson(serializeNode(n, rels));
    }

    if (id && !sub && req.method === "PATCH") {
      const n = await db.query.nodes.findFirst({ where: eq(nodes.id, id) });
      if (!n) return pteroError(404, "NotFoundHttpException", "Node tidak ditemukan.");
      const body = await readJsonBody<{
        name?: string;
        description?: string;
        location_id?: string;
        fqdn?: string;
        scheme?: string;
        memory?: number;
        memory_overallocate?: number;
        disk?: number;
        disk_overallocate?: number;
        upload_size?: number;
        daemon_listen?: number;
        daemon_sftp?: number;
        daemon_base?: string;
        maintenance_mode?: boolean;
      }>(req);

      const updates: Partial<typeof nodes.$inferInsert> = {};
      if (body?.name !== undefined) updates.name = body.name.trim();
      if (body?.description !== undefined) updates.description = body.description;
      if (body?.location_id !== undefined) updates.locationId = body.location_id;
      if (body?.fqdn !== undefined) updates.fqdn = body.fqdn.trim();
      if (body?.scheme !== undefined) updates.scheme = body.scheme === "http" ? "http" : "https";
      if (body?.memory !== undefined) updates.memory = Number(body.memory);
      if (body?.memory_overallocate !== undefined) {
        updates.memoryOverallocate = Number(body.memory_overallocate);
      }
      if (body?.disk !== undefined) updates.disk = Number(body.disk);
      if (body?.disk_overallocate !== undefined) {
        updates.diskOverallocate = Number(body.disk_overallocate);
      }
      if (body?.upload_size !== undefined) updates.uploadSize = Number(body.upload_size);
      if (body?.daemon_listen !== undefined) updates.daemonListen = Number(body.daemon_listen);
      if (body?.daemon_sftp !== undefined) updates.daemonSFTP = Number(body.daemon_sftp);
      if (body?.daemon_base !== undefined) updates.daemonBase = body.daemon_base;
      if (body?.maintenance_mode !== undefined) updates.maintenanceMode = body.maintenance_mode;

      if (Object.keys(updates).length > 0) {
        await db.update(nodes).set(updates).where(eq(nodes.id, n.id));
      }
      const updated = await db.query.nodes.findFirst({ where: eq(nodes.id, n.id) });
      return pteroJson(serializeNode(updated ?? n));
    }

    if (id && !sub && req.method === "DELETE") {
      const n = await db.query.nodes.findFirst({ where: eq(nodes.id, id) });
      if (!n) return pteroError(404, "NotFoundHttpException", "Node tidak ditemukan.");
      const attached = await db.query.servers.findFirst({ where: eq(servers.nodeId, n.id) });
      if (attached) {
        return pteroError(400, "HasActiveServersException", "Node masih memiliki server aktif.");
      }
      await db.delete(nodes).where(eq(nodes.id, n.id));
      return pteroNoContent();
    }
  }

  // ============================================================
  // 3. LOCATIONS (/api/application/locations*)
  // ============================================================
  if (resource === "locations") {
    if (!id && req.method === "GET") {
      let rows = await db.select().from(locations);
      if (query.filter.short) {
        const needle = query.filter.short.toLowerCase();
        rows = rows.filter((l) => l.short.toLowerCase().includes(needle));
      }
      if (query.filter.long) {
        const needle = query.filter.long.toLowerCase();
        rows = rows.filter((l) => (l.long ?? "").toLowerCase().includes(needle));
      }
      const items = await Promise.all(
        rows.map(async (l) => {
          const rels: Record<string, unknown> = {};
          if (query.include.has("nodes")) {
            const nRows = await db.select().from(nodes).where(eq(nodes.locationId, l.id));
            rels.nodes = { object: "list", data: nRows.map((n) => serializeNode(n)) };
          }
          return serializeLocation(l, rels);
        }),
      );
      return pteroJson(fractalList(items, query, baseUrl));
    }

    if (!id && req.method === "POST") {
      const body = await readJsonBody<{ short?: string; long?: string; name?: string }>(req);
      if (!body?.short) return pteroValidationError("short", "short wajib diisi.", "required");
      const locId = randomUUID();
      await db.insert(locations).values({
        id: locId,
        short: body.short.trim(),
        long: body.long ?? null,
        name: body.name?.trim() || body.long?.trim() || body.short.trim(),
      });
      const created = await db.query.locations.findFirst({ where: eq(locations.id, locId) });
      return pteroJson(serializeLocation(created!), 201);
    }

    if (id && req.method === "GET") {
      const loc = await db.query.locations.findFirst({ where: eq(locations.id, id) });
      if (!loc) return pteroError(404, "NotFoundHttpException", "Location tidak ditemukan.");
      const rels: Record<string, unknown> = {};
      if (query.include.has("nodes")) {
        const nRows = await db.select().from(nodes).where(eq(nodes.locationId, loc.id));
        rels.nodes = { object: "list", data: nRows.map((n) => serializeNode(n)) };
      }
      return pteroJson(serializeLocation(loc, rels));
    }

    if (id && req.method === "PATCH") {
      const loc = await db.query.locations.findFirst({ where: eq(locations.id, id) });
      if (!loc) return pteroError(404, "NotFoundHttpException", "Location tidak ditemukan.");
      const body = await readJsonBody<{ short?: string; long?: string; name?: string }>(req);
      const updates: Partial<typeof locations.$inferInsert> = {};
      if (body?.short !== undefined) updates.short = body.short.trim();
      if (body?.long !== undefined) updates.long = body.long;
      if (body?.name !== undefined) updates.name = body.name.trim();
      if (Object.keys(updates).length > 0) {
        await db.update(locations).set(updates).where(eq(locations.id, loc.id));
      }
      const updated = await db.query.locations.findFirst({ where: eq(locations.id, loc.id) });
      return pteroJson(serializeLocation(updated ?? loc));
    }

    if (id && req.method === "DELETE") {
      const loc = await db.query.locations.findFirst({ where: eq(locations.id, id) });
      if (!loc) return pteroError(404, "NotFoundHttpException", "Location tidak ditemukan.");
      const attached = await db.query.nodes.findFirst({ where: eq(nodes.locationId, loc.id) });
      if (attached) {
        return pteroError(400, "DisplayException", "Location masih dipakai node.");
      }
      await db.delete(locations).where(eq(locations.id, loc.id));
      return pteroNoContent();
    }
  }

  // ============================================================
  // 4. NESTS & EGGS (/api/application/nests*)
  // ============================================================
  if (resource === "nests") {
    if (!id && req.method === "GET") {
      const nestRows = await db.select().from(nests);
      const items = await Promise.all(
        nestRows.map(async (n) => {
          const rels: Record<string, unknown> = {};
          if (query.include.has("eggs")) {
            const eggRows = await db.select().from(eggs).where(eq(eggs.nestId, n.id));
            rels.eggs = { object: "list", data: eggRows.map((e) => serializeEgg(e)) };
          }
          return serializeNest(n, rels);
        }),
      );
      return pteroJson(fractalList(items, query, baseUrl));
    }

    if (id && !sub && req.method === "GET") {
      const n = await db.query.nests.findFirst({ where: eq(nests.id, id) });
      if (!n) return pteroError(404, "NotFoundHttpException", "Nest tidak ditemukan.");
      const rels: Record<string, unknown> = {};
      if (query.include.has("eggs")) {
        const eggRows = await db.select().from(eggs).where(eq(eggs.nestId, n.id));
        rels.eggs = { object: "list", data: eggRows.map((e) => serializeEgg(e)) };
      }
      return pteroJson(serializeNest(n, rels));
    }

    if (id && sub === "eggs" && !subId && req.method === "GET") {
      const eggRows = await db.select().from(eggs).where(eq(eggs.nestId, id));
      const items = await Promise.all(
        eggRows.map(async (e) => {
          const rels: Record<string, unknown> = {};
          if (query.include.has("variables")) {
            const vars = await db
              .select()
              .from(eggVariables)
              .where(eq(eggVariables.eggId, e.id));
            rels.variables = {
              object: "list",
              data: vars.map((v) =>
                fractalItem("egg_variable", {
                  id: v.id,
                  egg_id: v.eggId,
                  name: v.name,
                  description: v.description,
                  env_variable: v.envVariable,
                  default_value: v.defaultValue,
                  user_viewable: v.userViewable,
                  user_editable: v.userEditable,
                  rules: v.rules,
                }),
              ),
            };
          }
          return serializeEgg(e, rels);
        }),
      );
      return pteroJson(fractalList(items, query, baseUrl));
    }

    if (id && sub === "eggs" && subId && req.method === "GET") {
      const e = await db.query.eggs.findFirst({
        where: and(eq(eggs.nestId, id), eq(eggs.id, subId)),
      });
      if (!e) return pteroError(404, "NotFoundHttpException", "Egg tidak ditemukan.");
      const rels: Record<string, unknown> = {};
      if (query.include.has("variables")) {
        const vars = await db.select().from(eggVariables).where(eq(eggVariables.eggId, e.id));
        rels.variables = {
          object: "list",
          data: vars.map((v) =>
            fractalItem("egg_variable", {
              id: v.id,
              egg_id: v.eggId,
              name: v.name,
              description: v.description,
              env_variable: v.envVariable,
              default_value: v.defaultValue,
              user_viewable: v.userViewable,
              user_editable: v.userEditable,
              rules: v.rules,
            }),
          ),
        };
      }
      return pteroJson(serializeEgg(e, rels));
    }
  }

  // ============================================================
  // 5. SERVERS (/api/application/servers*)
  // ============================================================
  if (resource === "servers") {
    const findServer = async (key: string) =>
      db.query.servers.findFirst({
        where: or(eq(servers.id, key), eq(servers.uuid, key), eq(servers.uuidShort, key)),
        with: { node: true, egg: true },
      });

    const loadServerItem = async (s: typeof servers.$inferSelect) => {
      const needAllocs = query.include.has("allocations");
      const needUser = query.include.has("user");
      const needNode = query.include.has("node");
      const needEgg = query.include.has("egg");
      const needVars = query.include.has("variables");
      const needDbs = query.include.has("databases");

      const [allocs, owner, nodeRow, eggRow, vars, dbs] = await Promise.all([
        needAllocs
          ? db.select().from(nodeAllocations).where(eq(nodeAllocations.serverId, s.id))
          : Promise.resolve(undefined),
        needUser
          ? db.query.user.findFirst({ where: eq(user.id, s.userId) })
          : Promise.resolve(undefined),
        needNode
          ? db.query.nodes.findFirst({ where: eq(nodes.id, s.nodeId) })
          : Promise.resolve(undefined),
        db.query.eggs.findFirst({ where: eq(eggs.id, s.eggId) }),
        needVars
          ? db
              .select({
                id: serverVariables.id,
                value: serverVariables.variableValue,
                env: eggVariables.envVariable,
                name: eggVariables.name,
              })
              .from(serverVariables)
              .innerJoin(eggVariables, eq(serverVariables.variableId, eggVariables.id))
              .where(eq(serverVariables.serverId, s.id))
          : Promise.resolve(undefined),
        needDbs
          ? db.select().from(serverDatabases).where(eq(serverDatabases.serverId, s.id))
          : Promise.resolve(undefined),
      ]);

      return serializeServer(
        s,
        allocs,
        {
          owner: owner ?? null,
          node: needNode ? (nodeRow ?? null) : null,
          egg: needEgg || eggRow ? (eggRow ?? null) : null,
          vars,
          dbs,
        },
        query.include,
      );
    };

    if (!id && req.method === "GET") {
      let rows = await db.select().from(servers).orderBy(desc(servers.createdAt));
      if (query.filter.name) {
        const needle = query.filter.name.toLowerCase();
        rows = rows.filter((s) => s.name.toLowerCase().includes(needle));
      }
      if (query.filter.uuid) {
        rows = rows.filter((s) => s.uuid === query.filter.uuid || s.uuidShort === query.filter.uuid);
      }
      const items = await Promise.all(rows.map(loadServerItem));
      return pteroJson(fractalList(items, query, baseUrl));
    }

    if (id === "external" && sub && req.method === "GET") {
      const srv = await findServer(sub);
      if (!srv) return pteroError(404, "NotFoundHttpException", "Server tidak ditemukan.");
      return pteroJson(await loadServerItem(srv));
    }

    if (!id && req.method === "POST") {
      const body = await readJsonBody<{
        name?: string;
        description?: string;
        user?: string;
        egg?: string;
        node?: string;
        docker_image?: string;
        startup?: string;
        environment?: Record<string, string>;
        limits?: {
          memory?: number;
          disk?: number;
          cpu?: number;
          io?: number;
          swap?: number;
          threads?: string | null;
          oom_disabled?: boolean;
        };
        allocation?: { default?: string; additional?: string[] };
        deploy?: { locations?: string[]; dedicated_ip?: boolean; port_range?: string[] };
        skip_scripts?: boolean;
        start_on_completion?: boolean;
      }>(req);

      if (!body?.name) return pteroValidationError("name", "name wajib diisi.", "required");
      if (!body?.user) return pteroValidationError("user", "user wajib diisi.", "required");
      if (!body?.egg) return pteroValidationError("egg", "egg wajib diisi.", "required");

      const eggRow = await db.query.eggs.findFirst({ where: eq(eggs.id, body.egg) });
      if (!eggRow) return pteroValidationError("egg", "Egg tidak ditemukan.", "exists");

      let alloc = body.allocation?.default
        ? await db.query.nodeAllocations.findFirst({
            where: and(
              eq(nodeAllocations.id, body.allocation.default),
              isNull(nodeAllocations.serverId),
            ),
            with: { node: true },
          })
        : undefined;

      if (!alloc) {
        let candidateNodeIds: string[] | null = null;
        if (body.node) {
          candidateNodeIds = [body.node];
        } else if (body.deploy?.locations?.length) {
          const locNodes = await db
            .select()
            .from(nodes)
            .where(inArray(nodes.locationId, body.deploy.locations));
          candidateNodeIds = locNodes.map((n) => n.id);
        }
        alloc = await db.query.nodeAllocations.findFirst({
          where:
            candidateNodeIds && candidateNodeIds.length > 0
              ? and(
                  isNull(nodeAllocations.serverId),
                  inArray(nodeAllocations.nodeId, candidateNodeIds),
                )
              : isNull(nodeAllocations.serverId),
          with: { node: true },
        });
      }

      if (!alloc?.node) {
        return pteroError(400, "NoAllocationException", "Tidak ada alokasi port kosong di node.");
      }

      const serverId = randomUUID();
      const serverUuid = randomUUID();
      const memory = Number(body.limits?.memory ?? 1024);
      const disk = Number(body.limits?.disk ?? 5120);
      const cpu = Number(body.limits?.cpu ?? 100);
      const swap = Number(body.limits?.swap ?? 0);
      const io = Number(body.limits?.io ?? 500);

      let image = body.docker_image || "";
      if (!image) {
        try {
          const imgs = JSON.parse(String(eggRow.dockerImages)) as Record<string, string>;
          image = Object.values(imgs)[0] ?? "";
        } catch {}
      }

      const envVars = await db
        .select()
        .from(eggVariables)
        .where(eq(eggVariables.eggId, eggRow.id));
      const resolvedEnv: Record<string, string> = {};
      for (const v of envVars) {
        resolvedEnv[v.envVariable] =
          body.environment?.[v.envVariable] ?? v.defaultValue ?? "";
      }

      await db.transaction(async (tx) => {
        await tx.update(nodeAllocations).set({ serverId }).where(eq(nodeAllocations.id, alloc!.id));
        if (body.allocation?.additional?.length) {
          await tx
            .update(nodeAllocations)
            .set({ serverId })
            .where(
              and(
                inArray(nodeAllocations.id, body.allocation.additional),
                isNull(nodeAllocations.serverId),
              ),
            );
        }
        await tx.insert(servers).values({
          id: serverId,
          uuid: serverUuid,
          uuidShort: serverUuid.slice(0, 8),
          name: body.name!.trim(),
          description: body.description ?? null,
          userId: body.user!,
          nodeId: alloc!.nodeId,
          eggId: eggRow.id,
          allocationId: alloc!.id,
          memory,
          disk,
          cpu,
          io,
          swap,
          threads: body.limits?.threads ?? null,
          oomDisabled: Boolean(body.limits?.oom_disabled ?? false),
          image,
          startup: body.startup || eggRow.startup,
          invocation: body.startup || eggRow.startup,
          skipScripts: Boolean(body.skip_scripts ?? false),
          status: "installing",
        });
        for (const v of envVars) {
          await tx.insert(serverVariables).values({
            id: randomUUID(),
            serverId,
            variableId: v.id,
            variableValue: resolvedEnv[v.envVariable] ?? "",
          });
        }
      });

      try {
        await createWingsClient(alloc.node as typeof nodes.$inferSelect).createServer({
          uuid: serverUuid,
          start_on_completion: body.start_on_completion ?? true,
          environment: resolvedEnv,
          limits: {
            cpu,
            memory,
            disk,
            swap,
            io,
            threads: body.limits?.threads ?? null,
            oom_disabled: Boolean(body.limits?.oom_disabled ?? false),
          },
          container: { image, oom_killer: !(body.limits?.oom_disabled ?? false) },
        });
      } catch {}

      const created = await db.query.servers.findFirst({ where: eq(servers.id, serverId) });
      return pteroJson(await loadServerItem(created!), 201);
    }

    if (id) {
      const srv = await findServer(id);
      if (!srv) return pteroError(404, "NotFoundHttpException", "Server tidak ditemukan.");

      // Server databases sub-resource
      if (sub === "databases") {
        if (!subId && req.method === "GET") {
          const dbs = await db
            .select()
            .from(serverDatabases)
            .where(eq(serverDatabases.serverId, srv.id));
          return pteroJson(
            fractalList(
              dbs.map((d) =>
                fractalItem("server_database", {
                  id: d.id,
                  server: d.serverId,
                  host: d.hostId,
                  database: d.database,
                  username: d.username,
                  remote: d.remote ?? "%",
                  max_connections: d.maxConnections,
                  created_at: d.createdAt,
                  updated_at: d.updatedAt,
                }),
              ),
              query,
              baseUrl,
            ),
          );
        }
        if (!subId && req.method === "POST") {
          const body = await readJsonBody<{
            database?: string;
            remote?: string;
            host?: string;
          }>(req);
          if (!body?.database) {
            return pteroValidationError("database", "database wajib diisi.", "required");
          }
          const host = body.host
            ? await db.query.databaseHosts.findFirst({ where: eq(databaseHosts.id, body.host) })
            : await db.query.databaseHosts.findFirst();
          if (!host) return pteroError(400, "NoDatabaseHost", "Database host belum tersedia.");

          const dbId = randomUUID();
          const dbUuid = randomUUID();
          const dbName = `s${srv.uuidShort}_${body.database.replace(/[^a-zA-Z0-9_]/g, "")}`;
          const dbUser = `u${srv.uuidShort}_${randomBytes(3).toString("hex")}`;
          const dbPass = randomBytes(16).toString("base64url");

          await db.insert(serverDatabases).values({
            id: dbId,
            uuid: dbUuid,
            serverId: srv.id,
            hostId: host.id,
            database: dbName,
            username: dbUser,
            remote: body.remote ?? "%",
            password: encrypt(dbPass),
          });

          return pteroJson(
            fractalItem("server_database", {
              id: dbId,
              server: srv.id,
              host: host.id,
              database: dbName,
              username: dbUser,
              remote: body.remote ?? "%",
              max_connections: 0,
            }),
            201,
          );
        }
        if (subId && subAction === "reset-password" && req.method === "POST") {
          const newPass = randomBytes(16).toString("base64url");
          await db
            .update(serverDatabases)
            .set({ password: encrypt(newPass) })
            .where(and(eq(serverDatabases.id, subId), eq(serverDatabases.serverId, srv.id)));
          return pteroNoContent();
        }
        if (subId && !subAction && req.method === "GET") {
          const d = await db.query.serverDatabases.findFirst({
            where: and(eq(serverDatabases.id, subId), eq(serverDatabases.serverId, srv.id)),
          });
          if (!d) return pteroError(404, "NotFoundHttpException", "Database tidak ditemukan.");
          return pteroJson(
            fractalItem("server_database", {
              id: d.id,
              server: d.serverId,
              host: d.hostId,
              database: d.database,
              username: d.username,
              remote: d.remote ?? "%",
              max_connections: d.maxConnections,
            }),
          );
        }
        if (subId && !subAction && req.method === "DELETE") {
          await db
            .delete(serverDatabases)
            .where(and(eq(serverDatabases.id, subId), eq(serverDatabases.serverId, srv.id)));
          return pteroNoContent();
        }
      }

      if (sub === "details" && req.method === "PATCH") {
        const body = await readJsonBody<{
          name?: string;
          user?: string;
          description?: string;
        }>(req);
        const updates: Partial<typeof servers.$inferInsert> = {};
        if (body?.name !== undefined) updates.name = body.name.trim();
        if (body?.user !== undefined) updates.userId = body.user;
        if (body?.description !== undefined) updates.description = body.description;
        if (Object.keys(updates).length > 0) {
          await db.update(servers).set(updates).where(eq(servers.id, srv.id));
        }
        const updated = await db.query.servers.findFirst({ where: eq(servers.id, srv.id) });
        return pteroJson(await loadServerItem(updated!));
      }

      if (sub === "build" && req.method === "PATCH") {
        const body = await readJsonBody<{
          allocation?: string;
          memory?: number;
          swap?: number;
          disk?: number;
          io?: number;
          cpu?: number;
          threads?: string | null;
          oom_disabled?: boolean;
          add_allocations?: string[];
          remove_allocations?: string[];
        }>(req);

        const updates: Partial<typeof servers.$inferInsert> = {};
        if (body?.allocation !== undefined) updates.allocationId = body.allocation;
        if (body?.memory !== undefined) updates.memory = Number(body.memory);
        if (body?.swap !== undefined) updates.swap = Number(body.swap);
        if (body?.disk !== undefined) updates.disk = Number(body.disk);
        if (body?.io !== undefined) updates.io = Number(body.io);
        if (body?.cpu !== undefined) updates.cpu = Number(body.cpu);
        if (body?.threads !== undefined) updates.threads = body.threads;
        if (body?.oom_disabled !== undefined) updates.oomDisabled = body.oom_disabled;

        if (Object.keys(updates).length > 0) {
          await db.update(servers).set(updates).where(eq(servers.id, srv.id));
        }
        if (body?.add_allocations?.length) {
          await db
            .update(nodeAllocations)
            .set({ serverId: srv.id })
            .where(
              and(
                inArray(nodeAllocations.id, body.add_allocations),
                isNull(nodeAllocations.serverId),
              ),
            );
        }
        if (body?.remove_allocations?.length) {
          await db
            .update(nodeAllocations)
            .set({ serverId: null })
            .where(
              and(
                inArray(nodeAllocations.id, body.remove_allocations),
                eq(nodeAllocations.serverId, srv.id),
              ),
            );
        }
        try {
          await createWingsClient(srv.node as typeof nodes.$inferSelect).syncServer(srv.uuid);
        } catch {}
        const updated = await db.query.servers.findFirst({ where: eq(servers.id, srv.id) });
        return pteroJson(await loadServerItem(updated!));
      }

      if (sub === "startup" && req.method === "PATCH") {
        const body = await readJsonBody<{
          startup?: string;
          environment?: Record<string, string>;
          egg?: string;
          image?: string;
          skip_scripts?: boolean;
        }>(req);

        const updates: Partial<typeof servers.$inferInsert> = {};
        if (body?.startup !== undefined) {
          updates.startup = body.startup;
          updates.invocation = body.startup;
        }
        if (body?.egg !== undefined) updates.eggId = body.egg;
        if (body?.image !== undefined) updates.image = body.image;
        if (body?.skip_scripts !== undefined) updates.skipScripts = body.skip_scripts;
        if (Object.keys(updates).length > 0) {
          await db.update(servers).set(updates).where(eq(servers.id, srv.id));
        }

        if (body?.environment) {
          const eggVars = await db
            .select()
            .from(eggVariables)
            .where(eq(eggVariables.eggId, body.egg ?? srv.eggId));
          for (const [envKey, envVal] of Object.entries(body.environment)) {
            const match = eggVars.find((v) => v.envVariable === envKey);
            if (!match) continue;
            const existing = await db.query.serverVariables.findFirst({
              where: and(
                eq(serverVariables.serverId, srv.id),
                eq(serverVariables.variableId, match.id),
              ),
            });
            if (existing) {
              await db
                .update(serverVariables)
                .set({ variableValue: String(envVal) })
                .where(eq(serverVariables.id, existing.id));
            } else {
              await db.insert(serverVariables).values({
                id: randomUUID(),
                serverId: srv.id,
                variableId: match.id,
                variableValue: String(envVal),
              });
            }
          }
        }

        try {
          await createWingsClient(srv.node as typeof nodes.$inferSelect).syncServer(srv.uuid);
        } catch {}
        const updated = await db.query.servers.findFirst({ where: eq(servers.id, srv.id) });
        return pteroJson(await loadServerItem(updated!));
      }

      if (sub === "suspend" && req.method === "POST") {
        await db.update(servers).set({ suspended: true }).where(eq(servers.id, srv.id));
        try {
          await createWingsClient(srv.node as typeof nodes.$inferSelect).syncServer(srv.uuid);
        } catch {}
        return pteroNoContent();
      }
      if (sub === "unsuspend" && req.method === "POST") {
        await db.update(servers).set({ suspended: false }).where(eq(servers.id, srv.id));
        try {
          await createWingsClient(srv.node as typeof nodes.$inferSelect).syncServer(srv.uuid);
        } catch {}
        return pteroNoContent();
      }
      if (sub === "reinstall" && req.method === "POST") {
        await createWingsClient(srv.node as typeof nodes.$inferSelect).reinstallServer(srv.uuid);
        return pteroNoContent();
      }

      if (!sub && req.method === "GET") {
        return pteroJson(await loadServerItem(srv));
      }

      if ((!sub || sub === "force") && req.method === "DELETE") {
        try {
          await createWingsClient(srv.node as typeof nodes.$inferSelect).deleteServer(srv.uuid, {
            purge: true,
          });
        } catch (err) {
          if (sub !== "force") {
            return pteroError(502, "DaemonConnectionException", String(err));
          }
        }
        await db
          .update(nodeAllocations)
          .set({ serverId: null })
          .where(eq(nodeAllocations.serverId, srv.id));
        await db.delete(servers).where(eq(servers.id, srv.id));
        return pteroNoContent();
      }
    }
  }

  return pteroError(404, "NotFoundHttpException", "Endpoint Application API tidak ditemukan.");
}

export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const PUT = handle;
export const DELETE = handle;
