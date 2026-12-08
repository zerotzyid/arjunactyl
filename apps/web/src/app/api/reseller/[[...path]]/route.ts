import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { and, desc, eq, isNull } from "drizzle-orm";
import {
  billingWallet,
  customRoles,
  db,
  eggs,
  nodeAllocations,
  nodes,
  servers,
  user,
} from "@struxa/db";
import { getAuth } from "@struxa/auth";
import { authenticateApiKey, pteroError, pteroJson } from "@struxa/api/lib/api-auth";
import { createWingsClient } from "@struxa/api/lib/wings-client";

type Params = { params: Promise<{ path?: string[] }> };

async function handle(req: NextRequest, { params }: Params) {
  const ctx = await authenticateApiKey(req, ["reseller", "application"]);
  if (!ctx) return pteroError(401, "Unauthorized", "Reseller API Key tidak valid.");

  const perms = ctx.roleProfile.permissions;
  const isAdmin = ctx.user.role === "admin";
  if (!isAdmin && !perms.includes("reseller.api") && !perms.includes("server.create")) {
    return pteroError(403, "Forbidden", "Role ini tidak memiliki izin Reseller API.");
  }

  const { path = [] } = await params;
  const resource = path[0] ?? "";

  if (resource === "balance" && req.method === "GET") {
    const wallet = await db.query.billingWallet.findFirst({ where: eq(billingWallet.userId, ctx.user.id) });
    return pteroJson({
      balance_cents: wallet?.balanceCents ?? 0,
      currency: wallet?.currency ?? "IDR",
      role: ctx.roleProfile.slug,
      hierarchy_level: ctx.roleProfile.hierarchyLevel,
    });
  }

  if (resource === "servers") {
    if (req.method === "GET") {
      const list = await db.select().from(servers).where(eq(servers.userId, ctx.user.id)).orderBy(desc(servers.createdAt));
      return pteroJson({
        data: list.map((s) => ({ uuid: s.uuid, identifier: s.uuidShort, name: s.name, memory: s.memory, disk: s.disk, cpu: s.cpu })),
      });
    }

    if (req.method === "POST") {
      const body = (await req.json().catch(() => ({}))) as {
        name?: string;
        egg_id?: string;
        target_user_id?: string;
        memory_mb?: number;
        disk_mb?: number;
        cpu_percent?: number;
      };
      if (!body.name || !body.egg_id) {
        return pteroError(422, "ValidationError", "name dan egg_id wajib diisi.");
      }

      let ownerId = ctx.user.id;
      if (body.target_user_id && body.target_user_id !== ctx.user.id) {
        const target = await db.query.user.findFirst({ where: eq(user.id, body.target_user_id) });
        if (!target || (!isAdmin && target.createdBy !== ctx.user.id)) {
          return pteroError(403, "Forbidden", "Hanya bisa membuat server untuk diri sendiri atau sub-user kamu.");
        }
        ownerId = target.id;
      }

      const eggRow = await db.query.eggs.findFirst({ where: eq(eggs.id, body.egg_id) });
      if (!eggRow) return pteroError(404, "NotFound", "Egg tidak ditemukan.");

      const alloc = await db.query.nodeAllocations.findFirst({
        where: isNull(nodeAllocations.serverId),
        with: { node: true },
      });
      if (!alloc?.node) return pteroError(400, "NoAllocation", "Tidak ada alokasi port kosong.");

      const serverId = randomUUID();
      const serverUuid = randomUUID();
      const memory = body.memory_mb ?? 1024;
      const disk = body.disk_mb ?? 5120;
      const cpu = body.cpu_percent ?? 100;
      let image = "";
      try {
        const imgs = JSON.parse(String(eggRow.dockerImages)) as Record<string, string>;
        image = Object.values(imgs)[0] ?? "";
      } catch {}

      await db.transaction(async (tx) => {
        await tx.update(nodeAllocations).set({ serverId }).where(eq(nodeAllocations.id, alloc.id));
        await tx.insert(servers).values({
          id: serverId,
          uuid: serverUuid,
          uuidShort: serverUuid.slice(0, 8),
          name: body.name!.trim(),
          userId: ownerId,
          nodeId: alloc.nodeId,
          eggId: eggRow.id,
          allocationId: alloc.id,
          memory,
          disk,
          cpu,
          io: 500,
          swap: 0,
          image,
          startup: eggRow.startup,
          invocation: eggRow.startup,
          status: "installing",
        });
      });

      try {
        await createWingsClient(alloc.node as typeof nodes.$inferSelect).createServer({
          uuid: serverUuid,
          start_on_completion: true,
          environment: {},
          limits: { cpu, memory, disk, swap: 0, io: 500, threads: null, oom_disabled: false },
          container: { image, oom_killer: true },
        });
      } catch {}

      return pteroJson(
        { ok: true, uuid: serverUuid, identifier: serverUuid.slice(0, 8), name: body.name, owner_id: ownerId },
        201,
      );
    }
  }

  if (resource === "users" && req.method === "POST") {
    if (!isAdmin && !perms.includes("users.create_below")) {
      return pteroError(403, "Forbidden", "Role ini tidak memiliki izin membuat sub-user.");
    }
    const body = (await req.json().catch(() => ({}))) as {
      name?: string;
      email?: string;
      password?: string;
      role?: string;
    };
    if (!body.name || !body.email || !body.password) {
      return pteroError(422, "ValidationError", "name, email, dan password wajib diisi.");
    }
    const roleSlug = (body.role || "user").toLowerCase();
    const targetRole = await db.query.customRoles.findFirst({ where: eq(customRoles.slug, roleSlug) });
    if (!targetRole) return pteroError(404, "NotFound", "Role tidak ditemukan.");
    if (!isAdmin && targetRole.hierarchyLevel >= ctx.roleProfile.hierarchyLevel) {
      return pteroError(403, "Forbidden", "Hanya bisa membuat user dengan level role di bawah kamu.");
    }

    const authInst = await getAuth();
    const created = await authInst.api.createUser({
      body: {
        email: body.email.trim().toLowerCase(),
        password: body.password,
        name: body.name.trim(),
        role: roleSlug as "user" | "admin",
      },
    });
    if (created?.user?.id) {
      await db.update(user).set({ role: roleSlug, createdBy: ctx.user.id }).where(eq(user.id, created.user.id));
    }
    return pteroJson({ ok: true, id: created?.user?.id, role: roleSlug }, 201);
  }

  return pteroError(404, "NotFound", "Endpoint Reseller API tidak ditemukan.");
}

export const GET = handle;
export const POST = handle;
