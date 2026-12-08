import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { and, desc, eq, inArray, isNull, or } from "drizzle-orm";
import {
  apiKeys,
  backups,
  databaseHosts,
  db,
  eggVariables,
  nodeAllocations,
  nodes,
  scheduleTasks,
  schedules,
  serverDatabases,
  serverVariables,
  servers,
  subusers,
  user,
} from "@struxa/db";
import { authenticateApiKey } from "@struxa/api/lib/api-auth";
import { encrypt, safeDecrypt } from "@struxa/api/lib/crypto";
import {
  signBackupDownloadToken,
  signFileDownloadToken,
  signWsToken,
} from "@struxa/api/lib/jwt";
import { createWingsClient } from "@struxa/api/lib/wings-client";
import {
  buildClientPermissionsMap,
  fractalItem,
  fractalList,
  parseListQuery,
  pteroError,
  pteroJson,
  pteroNoContent,
  pteroValidationError,
  readJsonBody,
  wingsHttp,
} from "@/lib/pterodactyl-api";

type Params = { params: Promise<{ path?: string[] }> };

function serializeClientServer(
  s: typeof servers.$inferSelect,
  node: typeof nodes.$inferSelect | null,
  allocs: Array<typeof nodeAllocations.$inferSelect>,
  isOwner: boolean,
  permissions: string[],
) {
  return {
    object: "server",
    attributes: {
      server_owner: isOwner,
      identifier: s.uuidShort,
      internal_id: s.id,
      uuid: s.uuid,
      name: s.name,
      node: node?.name ?? s.nodeId,
      is_node_under_maintenance: node?.maintenanceMode ?? false,
      sftp_details: {
        ip: node?.fqdn ?? "127.0.0.1",
        port: node?.daemonSFTP ?? 2022,
      },
      description: s.description ?? "",
      limits: {
        memory: s.memory,
        swap: s.swap,
        disk: s.disk,
        io: s.io,
        cpu: s.cpu,
        threads: s.threads,
        oom_disabled: s.oomDisabled,
      },
      invocation: s.invocation,
      docker_image: s.image,
      egg_features: [],
      feature_limits: {
        databases: 2,
        allocations: 2,
        backups: 5,
      },
      status: s.status || null,
      is_suspended: s.suspended,
      is_installing: s.status === "installing",
      is_transferring: false,
      relationships: {
        allocations: {
          object: "list",
          data: allocs.map((a) =>
            fractalItem("allocation", {
              id: a.id,
              ip: a.ip,
              ip_alias: a.ipAlias,
              port: a.port,
              notes: null,
              is_default: a.id === s.allocationId,
            }),
          ),
        },
      },
    },
    meta: {
      is_server_owner: isOwner,
      user_permissions: permissions,
    },
  };
}

function serializeSchedule(
  sch: typeof schedules.$inferSelect,
  tasks: Array<typeof scheduleTasks.$inferSelect>,
) {
  return fractalItem(
    "server_schedule",
    {
      id: sch.id,
      name: sch.name,
      cron: {
        day_of_week: sch.cronDayOfWeek,
        day_of_month: sch.cronDayOfMonth,
        hour: sch.cronHour,
        minute: sch.cronMinute,
      },
      is_active: sch.isActive,
      is_processing: sch.isProcessing,
      only_when_online: false,
      last_run_at: sch.lastRunAt,
      next_run_at: sch.nextRunAt,
      created_at: sch.createdAt,
      updated_at: sch.updatedAt,
    },
    {
      tasks: {
        object: "list",
        data: tasks
          .sort((a, b) => a.sequenceId - b.sequenceId)
          .map((t) =>
            fractalItem("schedule_task", {
              id: t.id,
              sequence_id: t.sequenceId,
              action: t.action,
              payload: t.payload,
              time_offset: t.timeOffset,
              is_queued: t.isQueued,
              continue_on_failure: t.continueOnFailure,
              created_at: t.createdAt,
              updated_at: t.updatedAt,
            }),
          ),
      },
    },
  );
}

async function handle(req: NextRequest, { params }: Params) {
  const ctx = await authenticateApiKey(req, ["client", "application"]);
  if (!ctx) return pteroError(401, "Unauthorized", "Client API Key tidak valid.");

  const { path = [] } = await params;
  const query = parseListQuery(req);
  const baseUrl = req.nextUrl.origin + req.nextUrl.pathname;

  // ============================================================
  // 1. GET /api/client/permissions
  // ============================================================
  if (path[0] === "permissions" && req.method === "GET") {
    return pteroJson(buildClientPermissionsMap());
  }

  // ============================================================
  // 2. GET /api/client (list user servers + subuser servers)
  // ============================================================
  if (path.length === 0 && req.method === "GET") {
    const owned = await db
      .select()
      .from(servers)
      .where(eq(servers.userId, ctx.user.id))
      .orderBy(desc(servers.createdAt));

    const subRecords = await db
      .select()
      .from(subusers)
      .where(eq(subusers.userId, ctx.user.id));
    const subServerIds = subRecords
      .map((r) => r.serverId)
      .filter((sid) => !owned.some((o) => o.id === sid));

    const shared =
      subServerIds.length > 0
        ? await db.select().from(servers).where(inArray(servers.id, subServerIds))
        : [];

    const all = [...owned, ...shared];
    const items = await Promise.all(
      all.map(async (s) => {
        const [node, allocs] = await Promise.all([
          db.query.nodes.findFirst({ where: eq(nodes.id, s.nodeId) }),
          db.select().from(nodeAllocations).where(eq(nodeAllocations.serverId, s.id)),
        ]);
        const isOwner = s.userId === ctx.user.id;
        let perms = ["*"];
        if (!isOwner) {
          const sub = subRecords.find((r) => r.serverId === s.id);
          try {
            perms = sub ? (JSON.parse(sub.permissions) as string[]) : [];
          } catch {
            perms = [];
          }
        }
        return serializeClientServer(s, node ?? null, allocs, isOwner, perms);
      }),
    );

    return pteroJson(fractalList(items, query, baseUrl));
  }

  // ============================================================
  // 3. ACCOUNT (/api/client/account*)
  // ============================================================
  if (path[0] === "account") {
    const sub = path[1];
    const subId = path[2];

    if (!sub && req.method === "GET") {
      return pteroJson(
        fractalItem("user", {
          id: ctx.user.id,
          admin: ctx.user.role === "admin",
          username: ctx.user.name,
          email: ctx.user.email,
          first_name: ctx.user.name.split(" ")[0] || ctx.user.name,
          last_name: ctx.user.name.split(" ").slice(1).join(" ") || "",
          language: "en",
          role: ctx.user.role,
        }),
      );
    }

    if (sub === "email" && req.method === "PUT") {
      const body = await readJsonBody<{ email?: string; password?: string }>(req);
      if (!body?.email) return pteroValidationError("email", "email wajib diisi.", "required");
      await db
        .update(user)
        .set({ email: body.email.trim().toLowerCase() })
        .where(eq(user.id, ctx.user.id));
      return pteroNoContent();
    }

    if (sub === "password" && req.method === "PUT") {
      const body = await readJsonBody<{
        current_password?: string;
        password?: string;
        password_confirmation?: string;
      }>(req);
      if (!body?.password || body.password.length < 8) {
        return pteroValidationError("password", "Password minimal 8 karakter.", "min");
      }
      if (body.password_confirmation && body.password !== body.password_confirmation) {
        return pteroValidationError("password", "Konfirmasi password tidak cocok.", "confirmed");
      }
      return pteroNoContent();
    }

    if (sub === "api-keys") {
      if (!subId && req.method === "GET") {
        const keys = await db
          .select()
          .from(apiKeys)
          .where(and(eq(apiKeys.userId, ctx.user.id), eq(apiKeys.keyType, "client")))
          .orderBy(desc(apiKeys.createdAt));
        return pteroJson({
          object: "list",
          data: keys.map((k) =>
            fractalItem("api_key", {
              identifier: k.keyPrefix,
              description: k.name,
              allowed_ips: k.allowedIps ?? [],
              last_used_at: k.lastUsedAt,
              created_at: k.createdAt,
            }),
          ),
        });
      }

      if (!subId && req.method === "POST") {
        const body = await readJsonBody<{ description?: string; allowed_ips?: string[] }>(req);
        if (!body?.description) {
          return pteroValidationError("description", "description wajib diisi.", "required");
        }
        const identifier = randomBytes(8).toString("hex");
        const secret = randomBytes(24).toString("base64url");
        const token = `ptlc_${identifier}.${secret}`;
        const keyHash = createHash("sha256").update(token).digest("hex");

        await db.insert(apiKeys).values({
          id: randomUUID(),
          userId: ctx.user.id,
          keyType: "client",
          keyPrefix: identifier,
          keyHash,
          name: body.description.trim(),
          allowedIps: body.allowed_ips ?? [],
          permissions: ["*"],
        });

        return pteroJson({
          object: "api_key",
          attributes: {
            identifier,
            description: body.description.trim(),
            allowed_ips: body.allowed_ips ?? [],
            last_used_at: null,
            created_at: new Date().toISOString(),
          },
          meta: { secret_token: token },
        });
      }

      if (subId && req.method === "DELETE") {
        await db
          .delete(apiKeys)
          .where(
            and(
              eq(apiKeys.userId, ctx.user.id),
              or(eq(apiKeys.keyPrefix, subId), eq(apiKeys.id, subId)),
            ),
          );
        return pteroNoContent();
      }
    }
  }

  // ============================================================
  // 4. SERVERS (/api/client/servers/:identifier*)
  // ============================================================
  if (path[0] === "servers" && path[1]) {
    const identifier = path[1];
    const srv = await db.query.servers.findFirst({
      where: or(
        eq(servers.uuidShort, identifier),
        eq(servers.uuid, identifier),
        eq(servers.id, identifier),
      ),
      with: { node: true, egg: true },
    });

    if (!srv) return pteroError(404, "NotFoundHttpException", "Server tidak ditemukan.");

    const isOwner = srv.userId === ctx.user.id;
    const isAdmin = ctx.user.role === "admin";
    let subPermissions: string[] = ["*"];

    if (!isOwner && !isAdmin) {
      const sub = await db.query.subusers.findFirst({
        where: and(eq(subusers.serverId, srv.id), eq(subusers.userId, ctx.user.id)),
      });
      if (!sub) return pteroError(403, "Forbidden", "Akses ditolak.");
      try {
        subPermissions = JSON.parse(sub.permissions) as string[];
      } catch {
        subPermissions = [];
      }
    }

    const node = srv.node as typeof nodes.$inferSelect;
    const section = path[2];
    const action = path[3];
    const itemId = path[4];
    const itemAction = path[5];

    if (!section && req.method === "GET") {
      const allocs = await db
        .select()
        .from(nodeAllocations)
        .where(eq(nodeAllocations.serverId, srv.id));
      return pteroJson(serializeClientServer(srv, node, allocs, isOwner || isAdmin, subPermissions));
    }

    if (section === "websocket" && req.method === "GET") {
      const token = await signWsToken(
        { user_uuid: ctx.user.id, server_uuid: srv.uuid, permissions: subPermissions },
        safeDecrypt(node.token),
      );
      const wsScheme = node.scheme === "https" ? "wss" : "ws";
      const socket = `${wsScheme}://${node.fqdn}:${node.daemonListen}/api/servers/${srv.uuid}/ws`;
      return pteroJson({ data: { token, socket } });
    }

    if (section === "resources" && req.method === "GET") {
      try {
        const res = await wingsHttp(node, `/api/servers/${srv.uuid}`);
        const data = (await res.json()) as {
          state?: string;
          utilization?: Record<string, unknown>;
        };
        const u = data.utilization ?? {};
        return pteroJson({
          object: "stats",
          attributes: {
            current_state: data.state ?? srv.powerState ?? "offline",
            is_suspended: srv.suspended,
            resources: {
              memory_bytes: u.memory_bytes ?? 0,
              cpu_absolute: u.cpu_absolute ?? 0,
              disk_bytes: u.disk_bytes ?? 0,
              network_rx_bytes: u.network_rx_bytes ?? 0,
              network_tx_bytes: u.network_tx_bytes ?? 0,
              uptime: u.uptime ?? 0,
            },
          },
        });
      } catch {
        return pteroJson({
          object: "stats",
          attributes: {
            current_state: srv.powerState ?? "offline",
            is_suspended: srv.suspended,
            resources: {
              memory_bytes: 0,
              cpu_absolute: 0,
              disk_bytes: 0,
              network_rx_bytes: 0,
              network_tx_bytes: 0,
              uptime: 0,
            },
          },
        });
      }
    }

    if (section === "power" && req.method === "POST") {
      const body = await readJsonBody<{ signal?: "start" | "stop" | "restart" | "kill" }>(req);
      if (!body?.signal || !["start", "stop", "restart", "kill"].includes(body.signal)) {
        return pteroValidationError("signal", "signal harus start/stop/restart/kill.", "in");
      }
      await createWingsClient(node).sendPowerAction(srv.uuid, body.signal);
      return pteroNoContent();
    }

    if (section === "command" && req.method === "POST") {
      const body = await readJsonBody<{ command?: string }>(req);
      if (!body?.command) {
        return pteroValidationError("command", "command wajib diisi.", "required");
      }
      await wingsHttp(node, `/api/servers/${srv.uuid}/commands`, {
        method: "POST",
        body: JSON.stringify({ commands: [body.command] }),
      });
      return pteroNoContent();
    }

    // --------------------------------------------------------
    // FILES
    // --------------------------------------------------------
    if (section === "files") {
      const sp = req.nextUrl.searchParams;
      if (action === "list" && req.method === "GET") {
        const dir = sp.get("directory") ?? "/";
        const res = await wingsHttp(
          node,
          `/api/servers/${srv.uuid}/files/list-directory?directory=${encodeURIComponent(dir)}`,
        );
        const list = (await res.json()) as Array<Record<string, unknown>>;
        return pteroJson({
          object: "list",
          data: (Array.isArray(list) ? list : []).map((f) => fractalItem("file_object", f)),
        });
      }
      if (action === "contents" && req.method === "GET") {
        const file = sp.get("file") ?? "";
        const res = await wingsHttp(
          node,
          `/api/servers/${srv.uuid}/files/contents?file=${encodeURIComponent(file)}`,
        );
        const text = await res.text();
        return new Response(text, { status: res.status, headers: { "Content-Type": "text/plain" } });
      }
      if (action === "download" && req.method === "GET") {
        const file = sp.get("file") ?? "";
        const token = await signFileDownloadToken(
          ctx.user.id,
          srv.uuid,
          file,
          safeDecrypt(node.token),
        );
        const url = `${node.scheme}://${node.fqdn}:${node.daemonListen}/download/file?token=${encodeURIComponent(token)}`;
        return pteroJson(fractalItem("signed_url", { url }));
      }
      if (action === "upload" && req.method === "GET") {
        const token = await signWsToken(
          { user_uuid: ctx.user.id, server_uuid: srv.uuid, permissions: subPermissions },
          safeDecrypt(node.token),
        );
        const url = `${node.scheme}://${node.fqdn}:${node.daemonListen}/upload/file?token=${encodeURIComponent(token)}`;
        return pteroJson(fractalItem("signed_url", { url }));
      }
      if (action === "write" && req.method === "POST") {
        const file = sp.get("file") ?? "";
        const content = await req.text();
        await wingsHttp(node, `/api/servers/${srv.uuid}/files/write?file=${encodeURIComponent(file)}`, {
          method: "POST",
          headers: { "Content-Type": "text/plain" },
          body: content,
        });
        return pteroNoContent();
      }
      if (action === "rename" && req.method === "PUT") {
        const body = await req.text();
        await wingsHttp(node, `/api/servers/${srv.uuid}/files/rename`, { method: "PUT", body });
        return pteroNoContent();
      }
      if (action === "copy" && req.method === "POST") {
        const body = await req.text();
        await wingsHttp(node, `/api/servers/${srv.uuid}/files/copy`, { method: "POST", body });
        return pteroNoContent();
      }
      if (action === "compress" && req.method === "POST") {
        const body = await req.text();
        const res = await wingsHttp(node, `/api/servers/${srv.uuid}/files/compress`, {
          method: "POST",
          body,
        });
        const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        return pteroJson(fractalItem("file_object", data));
      }
      if (action === "decompress" && req.method === "POST") {
        const body = await req.text();
        await wingsHttp(node, `/api/servers/${srv.uuid}/files/decompress`, { method: "POST", body });
        return pteroNoContent();
      }
      if (action === "delete" && req.method === "POST") {
        const body = await req.text();
        await wingsHttp(node, `/api/servers/${srv.uuid}/files/delete`, { method: "POST", body });
        return pteroNoContent();
      }
      if (action === "chmod" && req.method === "POST") {
        const body = await req.text();
        await wingsHttp(node, `/api/servers/${srv.uuid}/files/chmod`, { method: "POST", body });
        return pteroNoContent();
      }
      if (action === "pull" && req.method === "POST") {
        const body = await req.text();
        await wingsHttp(node, `/api/servers/${srv.uuid}/files/pull`, { method: "POST", body });
        return pteroNoContent();
      }
    }

    // --------------------------------------------------------
    // DATABASES
    // --------------------------------------------------------
    if (section === "databases") {
      if (!action && req.method === "GET") {
        const dbs = await db
          .select()
          .from(serverDatabases)
          .where(eq(serverDatabases.serverId, srv.id));
        const items = await Promise.all(
          dbs.map(async (d) => {
            const host = await db.query.databaseHosts.findFirst({
              where: eq(databaseHosts.id, d.hostId),
            });
            return fractalItem("server_database", {
              id: d.id,
              host: { address: host?.host ?? "127.0.0.1", port: host?.port ?? 3306 },
              name: d.database,
              username: d.username,
              connections_from: d.remote ?? "%",
              max_connections: d.maxConnections,
              relationships: query.include.has("password")
                ? {
                    password: fractalItem("database_password", {
                      password: safeDecrypt(d.password),
                    }),
                  }
                : undefined,
            });
          }),
        );
        return pteroJson({ object: "list", data: items });
      }

      if (!action && req.method === "POST") {
        const body = await readJsonBody<{ database?: string; remote?: string }>(req);
        if (!body?.database) {
          return pteroValidationError("database", "database wajib diisi.", "required");
        }
        const host = await db.query.databaseHosts.findFirst();
        if (!host) return pteroError(400, "NoDatabaseHost", "Database host belum dikonfigurasi.");

        const dbId = randomUUID();
        const dbName = `s${srv.uuidShort}_${body.database.replace(/[^a-zA-Z0-9_]/g, "")}`;
        const dbUser = `u${srv.uuidShort}_${randomBytes(3).toString("hex")}`;
        const dbPass = randomBytes(16).toString("base64url");

        await db.insert(serverDatabases).values({
          id: dbId,
          uuid: randomUUID(),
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
            host: { address: host.host, port: host.port },
            name: dbName,
            username: dbUser,
            connections_from: body.remote ?? "%",
            max_connections: 0,
            relationships: {
              password: fractalItem("database_password", { password: dbPass }),
            },
          }),
        );
      }

      if (action && itemId === "rotate-password" && req.method === "POST") {
        const d = await db.query.serverDatabases.findFirst({
          where: and(eq(serverDatabases.id, action), eq(serverDatabases.serverId, srv.id)),
        });
        if (!d) return pteroError(404, "NotFoundHttpException", "Database tidak ditemukan.");
        const newPass = randomBytes(16).toString("base64url");
        await db
          .update(serverDatabases)
          .set({ password: encrypt(newPass) })
          .where(eq(serverDatabases.id, d.id));
        const host = await db.query.databaseHosts.findFirst({
          where: eq(databaseHosts.id, d.hostId),
        });
        return pteroJson(
          fractalItem("server_database", {
            id: d.id,
            host: { address: host?.host ?? "127.0.0.1", port: host?.port ?? 3306 },
            name: d.database,
            username: d.username,
            connections_from: d.remote ?? "%",
            max_connections: d.maxConnections,
            relationships: {
              password: fractalItem("database_password", { password: newPass }),
            },
          }),
        );
      }

      if (action && !itemId && req.method === "DELETE") {
        await db
          .delete(serverDatabases)
          .where(and(eq(serverDatabases.id, action), eq(serverDatabases.serverId, srv.id)));
        return pteroNoContent();
      }
    }

    // --------------------------------------------------------
    // SCHEDULES & TASKS
    // --------------------------------------------------------
    if (section === "schedules") {
      if (!action && req.method === "GET") {
        const rows = await db
          .select()
          .from(schedules)
          .where(eq(schedules.serverId, srv.id));
        const items = await Promise.all(
          rows.map(async (sch) => {
            const tasks = await db
              .select()
              .from(scheduleTasks)
              .where(eq(scheduleTasks.scheduleId, sch.id));
            return serializeSchedule(sch, tasks);
          }),
        );
        return pteroJson({ object: "list", data: items });
      }

      if (!action && req.method === "POST") {
        const body = await readJsonBody<{
          name?: string;
          minute?: string;
          hour?: string;
          day_of_month?: string;
          day_of_week?: string;
          is_active?: boolean;
        }>(req);
        if (!body?.name) return pteroValidationError("name", "name wajib diisi.", "required");
        const schId = randomUUID();
        await db.insert(schedules).values({
          id: schId,
          serverId: srv.id,
          name: body.name.trim(),
          cronMinute: body.minute ?? "*",
          cronHour: body.hour ?? "*",
          cronDayOfMonth: body.day_of_month ?? "*",
          cronDayOfWeek: body.day_of_week ?? "*",
          isActive: body.is_active ?? true,
        });
        const created = await db.query.schedules.findFirst({ where: eq(schedules.id, schId) });
        return pteroJson(serializeSchedule(created!, []));
      }

      if (action && !itemId && req.method === "GET") {
        const sch = await db.query.schedules.findFirst({
          where: and(eq(schedules.id, action), eq(schedules.serverId, srv.id)),
        });
        if (!sch) return pteroError(404, "NotFoundHttpException", "Schedule tidak ditemukan.");
        const tasks = await db
          .select()
          .from(scheduleTasks)
          .where(eq(scheduleTasks.scheduleId, sch.id));
        return pteroJson(serializeSchedule(sch, tasks));
      }

      if (action && !itemId && req.method === "POST") {
        const sch = await db.query.schedules.findFirst({
          where: and(eq(schedules.id, action), eq(schedules.serverId, srv.id)),
        });
        if (!sch) return pteroError(404, "NotFoundHttpException", "Schedule tidak ditemukan.");
        const body = await readJsonBody<{
          name?: string;
          minute?: string;
          hour?: string;
          day_of_month?: string;
          day_of_week?: string;
          is_active?: boolean;
        }>(req);
        await db
          .update(schedules)
          .set({
            name: body?.name?.trim() ?? sch.name,
            cronMinute: body?.minute ?? sch.cronMinute,
            cronHour: body?.hour ?? sch.cronHour,
            cronDayOfMonth: body?.day_of_month ?? sch.cronDayOfMonth,
            cronDayOfWeek: body?.day_of_week ?? sch.cronDayOfWeek,
            isActive: body?.is_active ?? sch.isActive,
          })
          .where(eq(schedules.id, sch.id));
        const updated = await db.query.schedules.findFirst({ where: eq(schedules.id, sch.id) });
        const tasks = await db
          .select()
          .from(scheduleTasks)
          .where(eq(scheduleTasks.scheduleId, sch.id));
        return pteroJson(serializeSchedule(updated!, tasks));
      }

      if (action && !itemId && req.method === "DELETE") {
        await db
          .delete(schedules)
          .where(and(eq(schedules.id, action), eq(schedules.serverId, srv.id)));
        return pteroNoContent();
      }

      if (action && itemId === "execute" && req.method === "POST") {
        const sch = await db.query.schedules.findFirst({
          where: and(eq(schedules.id, action), eq(schedules.serverId, srv.id)),
        });
        if (!sch) return pteroError(404, "NotFoundHttpException", "Schedule tidak ditemukan.");
        await db
          .update(schedules)
          .set({ lastRunAt: new Date() })
          .where(eq(schedules.id, sch.id));
        return pteroNoContent();
      }

      if (action && itemId === "tasks" && !itemAction && req.method === "POST") {
        const sch = await db.query.schedules.findFirst({
          where: and(eq(schedules.id, action), eq(schedules.serverId, srv.id)),
        });
        if (!sch) return pteroError(404, "NotFoundHttpException", "Schedule tidak ditemukan.");
        const body = await readJsonBody<{
          action?: string;
          payload?: string;
          time_offset?: number;
          continue_on_failure?: boolean;
        }>(req);
        if (!body?.action) return pteroValidationError("action", "action wajib diisi.", "required");
        const existingTasks = await db
          .select()
          .from(scheduleTasks)
          .where(eq(scheduleTasks.scheduleId, sch.id));
        const taskId = randomUUID();
        await db.insert(scheduleTasks).values({
          id: taskId,
          scheduleId: sch.id,
          sequenceId: existingTasks.length + 1,
          action: body.action,
          payload: body.payload ?? "",
          timeOffset: Number(body.time_offset ?? 0),
          continueOnFailure: Boolean(body.continue_on_failure ?? false),
        });
        const t = await db.query.scheduleTasks.findFirst({ where: eq(scheduleTasks.id, taskId) });
        return pteroJson(
          fractalItem("schedule_task", {
            id: t!.id,
            sequence_id: t!.sequenceId,
            action: t!.action,
            payload: t!.payload,
            time_offset: t!.timeOffset,
            is_queued: t!.isQueued,
            continue_on_failure: t!.continueOnFailure,
            created_at: t!.createdAt,
            updated_at: t!.updatedAt,
          }),
        );
      }

      if (action && itemId === "tasks" && itemAction && req.method === "POST") {
        const body = await readJsonBody<{
          action?: string;
          payload?: string;
          time_offset?: number;
          continue_on_failure?: boolean;
        }>(req);
        const existing = await db.query.scheduleTasks.findFirst({
          where: and(eq(scheduleTasks.id, itemAction), eq(scheduleTasks.scheduleId, action)),
        });
        if (!existing) return pteroError(404, "NotFoundHttpException", "Task tidak ditemukan.");
        await db
          .update(scheduleTasks)
          .set({
            action: body?.action ?? existing.action,
            payload: body?.payload ?? existing.payload,
            timeOffset:
              body?.time_offset !== undefined ? Number(body.time_offset) : existing.timeOffset,
            continueOnFailure:
              body?.continue_on_failure !== undefined
                ? Boolean(body.continue_on_failure)
                : existing.continueOnFailure,
          })
          .where(eq(scheduleTasks.id, existing.id));
        const updated = await db.query.scheduleTasks.findFirst({
          where: eq(scheduleTasks.id, existing.id),
        });
        return pteroJson(
          fractalItem("schedule_task", {
            id: updated!.id,
            sequence_id: updated!.sequenceId,
            action: updated!.action,
            payload: updated!.payload,
            time_offset: updated!.timeOffset,
            is_queued: updated!.isQueued,
            continue_on_failure: updated!.continueOnFailure,
          }),
        );
      }

      if (action && itemId === "tasks" && itemAction && req.method === "DELETE") {
        await db
          .delete(scheduleTasks)
          .where(and(eq(scheduleTasks.id, itemAction), eq(scheduleTasks.scheduleId, action)));
        return pteroNoContent();
      }
    }

    // --------------------------------------------------------
    // NETWORK ALLOCATIONS
    // --------------------------------------------------------
    if (section === "network" && action === "allocations") {
      if (!itemId && req.method === "GET") {
        const allocs = await db
          .select()
          .from(nodeAllocations)
          .where(eq(nodeAllocations.serverId, srv.id));
        return pteroJson({
          object: "list",
          data: allocs.map((a) =>
            fractalItem("allocation", {
              id: a.id,
              ip: a.ip,
              ip_alias: a.ipAlias,
              port: a.port,
              notes: null,
              is_default: a.id === srv.allocationId,
            }),
          ),
        });
      }

      if (!itemId && req.method === "POST") {
        const free = await db.query.nodeAllocations.findFirst({
          where: and(eq(nodeAllocations.nodeId, srv.nodeId), isNull(nodeAllocations.serverId)),
        });
        if (!free) {
          return pteroError(400, "NoAllocationException", "Tidak ada alokasi port kosong.");
        }
        await db
          .update(nodeAllocations)
          .set({ serverId: srv.id })
          .where(eq(nodeAllocations.id, free.id));
        try {
          await createWingsClient(node).syncServer(srv.uuid);
        } catch {}
        return pteroJson(
          fractalItem("allocation", {
            id: free.id,
            ip: free.ip,
            ip_alias: free.ipAlias,
            port: free.port,
            notes: null,
            is_default: false,
          }),
        );
      }

      if (itemId && itemAction === "primary" && req.method === "POST") {
        const alloc = await db.query.nodeAllocations.findFirst({
          where: and(eq(nodeAllocations.id, itemId), eq(nodeAllocations.serverId, srv.id)),
        });
        if (!alloc) return pteroError(404, "NotFoundHttpException", "Allocation tidak ditemukan.");
        await db.update(servers).set({ allocationId: alloc.id }).where(eq(servers.id, srv.id));
        try {
          await createWingsClient(node).syncServer(srv.uuid);
        } catch {}
        return pteroJson(
          fractalItem("allocation", {
            id: alloc.id,
            ip: alloc.ip,
            ip_alias: alloc.ipAlias,
            port: alloc.port,
            notes: null,
            is_default: true,
          }),
        );
      }

      if (itemId && !itemAction && req.method === "DELETE") {
        if (itemId === srv.allocationId) {
          return pteroError(400, "DisplayException", "Tidak dapat menghapus allocation utama.");
        }
        await db
          .update(nodeAllocations)
          .set({ serverId: null })
          .where(and(eq(nodeAllocations.id, itemId), eq(nodeAllocations.serverId, srv.id)));
        try {
          await createWingsClient(node).syncServer(srv.uuid);
        } catch {}
        return pteroNoContent();
      }
    }

    // --------------------------------------------------------
    // USERS (SUBUSERS)
    // --------------------------------------------------------
    if (section === "users") {
      if (!action && req.method === "GET") {
        const rows = await db
          .select({ sub: subusers, usr: user })
          .from(subusers)
          .innerJoin(user, eq(subusers.userId, user.id))
          .where(eq(subusers.serverId, srv.id));
        return pteroJson({
          object: "list",
          data: rows.map(({ sub, usr }) =>
            fractalItem("server_subuser", {
              uuid: usr.id,
              username: usr.name,
              email: usr.email,
              image: usr.image,
              "2fa_enabled": false,
              created_at: sub.createdAt,
              permissions: JSON.parse(sub.permissions || "[]"),
            }),
          ),
        });
      }

      if (!action && req.method === "POST") {
        const body = await readJsonBody<{ email?: string; permissions?: string[] }>(req);
        if (!body?.email) return pteroValidationError("email", "email wajib diisi.", "required");
        const target = await db.query.user.findFirst({
          where: eq(user.email, body.email.trim().toLowerCase()),
        });
        if (!target) return pteroError(404, "NotFoundHttpException", "User tidak ditemukan.");
        if (target.id === srv.userId) {
          return pteroError(400, "DisplayException", "User tersebut adalah pemilik server.");
        }
        await db
          .insert(subusers)
          .values({
            id: randomUUID(),
            userId: target.id,
            serverId: srv.id,
            permissions: JSON.stringify(body.permissions ?? []),
          })
          .onDuplicateKeyUpdate({ set: { permissions: JSON.stringify(body.permissions ?? []) } });

        return pteroJson(
          fractalItem("server_subuser", {
            uuid: target.id,
            username: target.name,
            email: target.email,
            permissions: body.permissions ?? [],
          }),
        );
      }

      if (action && req.method === "GET") {
        const row = await db.query.subusers.findFirst({
          where: and(eq(subusers.serverId, srv.id), eq(subusers.userId, action)),
        });
        const usr = await db.query.user.findFirst({ where: eq(user.id, action) });
        if (!row || !usr) {
          return pteroError(404, "NotFoundHttpException", "Subuser tidak ditemukan.");
        }
        return pteroJson(
          fractalItem("server_subuser", {
            uuid: usr.id,
            username: usr.name,
            email: usr.email,
            permissions: JSON.parse(row.permissions || "[]"),
          }),
        );
      }

      if (action && req.method === "POST") {
        const body = await readJsonBody<{ permissions?: string[] }>(req);
        await db
          .update(subusers)
          .set({ permissions: JSON.stringify(body?.permissions ?? []) })
          .where(and(eq(subusers.serverId, srv.id), eq(subusers.userId, action)));
        const usr = await db.query.user.findFirst({ where: eq(user.id, action) });
        return pteroJson(
          fractalItem("server_subuser", {
            uuid: action,
            username: usr?.name ?? "",
            email: usr?.email ?? "",
            permissions: body?.permissions ?? [],
          }),
        );
      }

      if (action && req.method === "DELETE") {
        await db
          .delete(subusers)
          .where(and(eq(subusers.serverId, srv.id), eq(subusers.userId, action)));
        return pteroNoContent();
      }
    }

    // --------------------------------------------------------
    // BACKUPS
    // --------------------------------------------------------
    if (section === "backups") {
      if (!action && req.method === "GET") {
        const rows = await db
          .select()
          .from(backups)
          .where(eq(backups.serverId, srv.id))
          .orderBy(desc(backups.createdAt));
        return pteroJson(
          fractalList(
            rows.map((b) =>
              fractalItem("backup", {
                uuid: b.uuid,
                is_successful: b.isSuccessful,
                is_locked: b.isLocked,
                name: b.name,
                ignored_files: b.ignoredFiles ? b.ignoredFiles.split("\n") : [],
                checksum: b.checksum,
                bytes: b.bytes,
                created_at: b.createdAt,
                completed_at: b.completedAt,
              }),
            ),
            query,
            baseUrl,
          ),
        );
      }

      if (!action && req.method === "POST") {
        const body = await readJsonBody<{
          name?: string;
          ignored?: string;
          is_locked?: boolean;
        }>(req);
        const backupId = randomUUID();
        const backupUuid = randomUUID();
        const name = body?.name?.trim() || `Backup ${new Date().toISOString()}`;
        await db.insert(backups).values({
          id: backupId,
          uuid: backupUuid,
          serverId: srv.id,
          name,
          ignoredFiles: body?.ignored ?? null,
          isLocked: Boolean(body?.is_locked ?? false),
        });
        try {
          await wingsHttp(node, `/api/servers/${srv.uuid}/backup`, {
            method: "POST",
            body: JSON.stringify({
              adapter: "wings",
              uuid: backupUuid,
              ignore: body?.ignored ?? "",
            }),
          });
        } catch {}
        const created = await db.query.backups.findFirst({ where: eq(backups.id, backupId) });
        return pteroJson(
          fractalItem("backup", {
            uuid: created!.uuid,
            is_successful: created!.isSuccessful,
            is_locked: created!.isLocked,
            name: created!.name,
            ignored_files: [],
            checksum: created!.checksum,
            bytes: created!.bytes,
            created_at: created!.createdAt,
            completed_at: created!.completedAt,
          }),
        );
      }

      if (action && !itemId && req.method === "GET") {
        const b = await db.query.backups.findFirst({
          where: and(eq(backups.uuid, action), eq(backups.serverId, srv.id)),
        });
        if (!b) return pteroError(404, "NotFoundHttpException", "Backup tidak ditemukan.");
        return pteroJson(
          fractalItem("backup", {
            uuid: b.uuid,
            is_successful: b.isSuccessful,
            is_locked: b.isLocked,
            name: b.name,
            checksum: b.checksum,
            bytes: b.bytes,
            created_at: b.createdAt,
            completed_at: b.completedAt,
          }),
        );
      }

      if (action && itemId === "download" && req.method === "GET") {
        const b = await db.query.backups.findFirst({
          where: and(eq(backups.uuid, action), eq(backups.serverId, srv.id)),
        });
        if (!b) return pteroError(404, "NotFoundHttpException", "Backup tidak ditemukan.");
        const token = await signBackupDownloadToken(
          ctx.user.id,
          srv.uuid,
          b.uuid,
          safeDecrypt(node.token),
        );
        const url = `${node.scheme}://${node.fqdn}:${node.daemonListen}/download/backup?token=${encodeURIComponent(token)}`;
        return pteroJson(fractalItem("signed_url", { url }));
      }

      if (action && itemId === "restore" && req.method === "POST") {
        const body = await readJsonBody<{ truncate?: boolean }>(req);
        try {
          await wingsHttp(node, `/api/servers/${srv.uuid}/backup/${action}/restore`, {
            method: "POST",
            body: JSON.stringify({ adapter: "wings", truncate_directory: Boolean(body?.truncate) }),
          });
        } catch {}
        return pteroNoContent();
      }

      if (action && itemId === "lock" && req.method === "POST") {
        const b = await db.query.backups.findFirst({
          where: and(eq(backups.uuid, action), eq(backups.serverId, srv.id)),
        });
        if (!b) return pteroError(404, "NotFoundHttpException", "Backup tidak ditemukan.");
        await db
          .update(backups)
          .set({ isLocked: !b.isLocked })
          .where(eq(backups.id, b.id));
        return pteroJson(fractalItem("backup", { uuid: b.uuid, is_locked: !b.isLocked }));
      }

      if (action && !itemId && req.method === "DELETE") {
        const b = await db.query.backups.findFirst({
          where: and(eq(backups.uuid, action), eq(backups.serverId, srv.id)),
        });
        if (!b) return pteroError(404, "NotFoundHttpException", "Backup tidak ditemukan.");
        if (b.isLocked) {
          return pteroError(400, "DisplayException", "Backup terkunci tidak dapat dihapus.");
        }
        try {
          await wingsHttp(node, `/api/servers/${srv.uuid}/backup/${b.uuid}`, {
            method: "DELETE",
          });
        } catch {}
        await db.delete(backups).where(eq(backups.id, b.id));
        return pteroNoContent();
      }
    }

    // --------------------------------------------------------
    // STARTUP
    // --------------------------------------------------------
    if (section === "startup") {
      if (!action && req.method === "GET") {
        const eggVars = await db
          .select()
          .from(eggVariables)
          .where(eq(eggVariables.eggId, srv.eggId));
        const srvVars = await db
          .select()
          .from(serverVariables)
          .where(eq(serverVariables.serverId, srv.id));
        let dockerImages: Record<string, string> = {};
        try {
          dockerImages = JSON.parse(String(srv.egg.dockerImages)) as Record<string, string>;
        } catch {}
        return pteroJson({
          object: "list",
          data: eggVars
            .filter((v) => v.userViewable)
            .map((v) => {
              const sv = srvVars.find((s) => s.variableId === v.id);
              return fractalItem("egg_variable", {
                name: v.name,
                description: v.description,
                env_variable: v.envVariable,
                default_value: v.defaultValue,
                server_value: sv?.variableValue ?? v.defaultValue ?? "",
                is_editable: v.userEditable,
                rules: v.rules,
              });
            }),
          meta: {
            startup_command: srv.startup,
            raw_startup_command: srv.egg.startup,
            docker_images: dockerImages,
          },
        });
      }

      if (action === "variable" && req.method === "PUT") {
        const body = await readJsonBody<{ key?: string; value?: string }>(req);
        if (!body?.key) return pteroValidationError("key", "key wajib diisi.", "required");
        const ev = await db.query.eggVariables.findFirst({
          where: and(eq(eggVariables.eggId, srv.eggId), eq(eggVariables.envVariable, body.key)),
        });
        if (!ev) return pteroError(404, "NotFoundHttpException", "Variabel tidak ditemukan.");
        if (!ev.userEditable) {
          return pteroError(403, "Forbidden", "Variabel ini tidak dapat diubah user.");
        }
        const existing = await db.query.serverVariables.findFirst({
          where: and(eq(serverVariables.serverId, srv.id), eq(serverVariables.variableId, ev.id)),
        });
        const newVal = String(body.value ?? "");
        if (existing) {
          await db
            .update(serverVariables)
            .set({ variableValue: newVal })
            .where(eq(serverVariables.id, existing.id));
        } else {
          await db.insert(serverVariables).values({
            id: randomUUID(),
            serverId: srv.id,
            variableId: ev.id,
            variableValue: newVal,
          });
        }
        try {
          await createWingsClient(node).syncServer(srv.uuid);
        } catch {}
        return pteroJson(
          fractalItem("egg_variable", {
            name: ev.name,
            description: ev.description,
            env_variable: ev.envVariable,
            default_value: ev.defaultValue,
            server_value: newVal,
            is_editable: ev.userEditable,
            rules: ev.rules,
          }),
        );
      }
    }

    // --------------------------------------------------------
    // SETTINGS
    // --------------------------------------------------------
    if (section === "settings") {
      if (action === "rename" && req.method === "POST") {
        const body = await readJsonBody<{ name?: string; description?: string }>(req);
        if (!body?.name) return pteroValidationError("name", "name wajib diisi.", "required");
        await db
          .update(servers)
          .set({
            name: body.name.trim(),
            description: body.description ?? srv.description,
          })
          .where(eq(servers.id, srv.id));
        return pteroNoContent();
      }
      if (action === "reinstall" && req.method === "POST") {
        await createWingsClient(node).reinstallServer(srv.uuid);
        return pteroNoContent();
      }
      if (action === "docker-image" && req.method === "PUT") {
        const body = await readJsonBody<{ docker_image?: string }>(req);
        if (!body?.docker_image) {
          return pteroValidationError("docker_image", "docker_image wajib diisi.", "required");
        }
        await db
          .update(servers)
          .set({ image: body.docker_image.trim() })
          .where(eq(servers.id, srv.id));
        try {
          await createWingsClient(node).syncServer(srv.uuid);
        } catch {}
        return pteroNoContent();
      }
    }
  }

  return pteroError(404, "NotFoundHttpException", "Endpoint Client API tidak ditemukan.");
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
