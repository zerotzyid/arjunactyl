import { randomBytes, randomUUID } from "node:crypto";
import { and, desc, eq, lt } from "drizzle-orm";
import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { apiKeys, customRoles, db, user } from "@struxa/db";
import { getAuth } from "@struxa/auth";
import { adminProcedure, protectedProcedure } from "../index";
import { hashApiKey } from "../lib/api-auth";
import {
  getRoleProfile,
  hasPermission,
  listAllRoles,
  PERMISSION_CATALOG,
} from "../lib/rbac";

export const rolesRouter = {
  permissionCatalog: adminProcedure.handler(() => PERMISSION_CATALOG),

  list: adminProcedure.handler(async () => listAllRoles()),

  getMyProfile: protectedProcedure.handler(async ({ context }) => {
    const profile = await getRoleProfile(context.session.user.role);
    const allRoles = await listAllRoles();
    const assignableRoles = allRoles.filter(
      (r) =>
        context.session.user.role === "admin" ||
        r.hierarchyLevel < profile.hierarchyLevel,
    );
    return {
      role: profile.slug,
      roleName: profile.name,
      hierarchyLevel: profile.hierarchyLevel,
      permissions: profile.permissions,
      assignableRoles,
    };
  }),

  create: adminProcedure
    .input(
      z.object({
        slug: z
          .string()
          .regex(/^[a-z0-9_]{2,48}$/, "Slug hanya huruf kecil, angka, dan underscore"),
        name: z.string().min(2).max(120),
        description: z.string().max(500).optional(),
        hierarchyLevel: z.number().int().min(1).max(99),
        permissions: z.array(z.string()).default([]),
      }),
    )
    .handler(async ({ input }) => {
      const dup = await db.query.customRoles.findFirst({
        where: eq(customRoles.slug, input.slug),
      });
      if (dup) {
        throw new ORPCError("CONFLICT", { message: "Slug role sudah digunakan." });
      }
      const id = randomUUID();
      await db.insert(customRoles).values({
        id,
        slug: input.slug,
        name: input.name.trim(),
        description: input.description?.trim() ?? null,
        hierarchyLevel: input.hierarchyLevel,
        permissions: input.permissions,
        isSystem: false,
      });
      return { id };
    }),

  update: adminProcedure
    .input(
      z.object({
        id: z.string(),
        name: z.string().min(2).max(120),
        description: z.string().max(500).optional(),
        hierarchyLevel: z.number().int().min(1).max(100),
        permissions: z.array(z.string()),
      }),
    )
    .handler(async ({ input }) => {
      await db
        .update(customRoles)
        .set({
          name: input.name.trim(),
          description: input.description?.trim() ?? null,
          hierarchyLevel: input.hierarchyLevel,
          permissions: input.permissions,
        })
        .where(eq(customRoles.id, input.id));
      return { ok: true };
    }),

  delete: adminProcedure
    .input(z.object({ id: z.string() }))
    .handler(async ({ input }) => {
      const role = await db.query.customRoles.findFirst({
        where: eq(customRoles.id, input.id),
      });
      if (!role) throw new ORPCError("NOT_FOUND");
      if (role.isSystem) {
        throw new ORPCError("BAD_REQUEST", { message: "Role bawaan sistem tidak dapat dihapus." });
      }
      await db.update(user).set({ role: "user" }).where(eq(user.role, role.slug));
      await db.delete(customRoles).where(eq(customRoles.id, role.id));
      return { ok: true };
    }),

  adminAssignUserRole: adminProcedure
    .input(z.object({ userId: z.string(), roleSlug: z.string() }))
    .handler(async ({ input }) => {
      const role = await db.query.customRoles.findFirst({
        where: eq(customRoles.slug, input.roleSlug),
      });
      if (!role) throw new ORPCError("NOT_FOUND", { message: "Role tidak ditemukan." });
      await db.update(user).set({ role: role.slug }).where(eq(user.id, input.userId));
      return { ok: true };
    }),

  // Untuk Reseller Admin / role berizin users.create_below: buat & kelola user di bawah levelnya
  listSubUsers: protectedProcedure.handler(async ({ context }) => {
    const can = await hasPermission(context.session.user.role, "users.create_below");
    if (!can) throw new ORPCError("FORBIDDEN");

    const rows =
      context.session.user.role === "admin"
        ? await db.select().from(user).orderBy(desc(user.createdAt)).limit(100)
        : await db
            .select()
            .from(user)
            .where(eq(user.createdBy, context.session.user.id))
            .orderBy(desc(user.createdAt));

    return rows.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role ?? "user",
      createdAt: u.createdAt,
    }));
  }),

  createSubUser: protectedProcedure
    .input(
      z.object({
        name: z.string().min(2).max(120),
        email: z.string().email(),
        password: z.string().min(8).max(128),
        roleSlug: z.string(),
      }),
    )
    .handler(async ({ context, input }) => {
      const can = await hasPermission(context.session.user.role, "users.create_below");
      if (!can) throw new ORPCError("FORBIDDEN");

      const actorProfile = await getRoleProfile(context.session.user.role);
      const targetRole = await db.query.customRoles.findFirst({
        where: eq(customRoles.slug, input.roleSlug),
      });
      if (!targetRole) throw new ORPCError("NOT_FOUND", { message: "Role tujuan tidak ditemukan." });

      if (
        context.session.user.role !== "admin" &&
        targetRole.hierarchyLevel >= actorProfile.hierarchyLevel
      ) {
        throw new ORPCError("FORBIDDEN", {
          message: `Kamu hanya dapat membuat user dengan level role di bawah ${actorProfile.hierarchyLevel}.`,
        });
      }

      const authInstance = await getAuth();
      const created = await authInstance.api.createUser({
        body: {
          email: input.email.trim().toLowerCase(),
          password: input.password,
          name: input.name.trim(),
          role: targetRole.slug as "user" | "admin",
        },
      });
      const newUserId = created?.user?.id;
      if (newUserId) {
        await db
          .update(user)
          .set({ role: targetRole.slug, createdBy: context.session.user.id })
          .where(eq(user.id, newUserId));
      }

      return { ok: true, id: newUserId };
    }),

  updateSubUserRole: protectedProcedure
    .input(z.object({ targetUserId: z.string(), roleSlug: z.string() }))
    .handler(async ({ context, input }) => {
      const can = await hasPermission(context.session.user.role, "users.manage_below");
      if (!can) throw new ORPCError("FORBIDDEN");

      const actorProfile = await getRoleProfile(context.session.user.role);
      const targetRole = await db.query.customRoles.findFirst({
        where: eq(customRoles.slug, input.roleSlug),
      });
      if (!targetRole) throw new ORPCError("NOT_FOUND");
      if (
        context.session.user.role !== "admin" &&
        targetRole.hierarchyLevel >= actorProfile.hierarchyLevel
      ) {
        throw new ORPCError("FORBIDDEN", {
          message: "Tidak dapat menetapkan role setara atau lebih tinggi dari role kamu.",
        });
      }

      const targetUser = await db.query.user.findFirst({
        where:
          context.session.user.role === "admin"
            ? eq(user.id, input.targetUserId)
            : and(
                eq(user.id, input.targetUserId),
                eq(user.createdBy, context.session.user.id),
              ),
      });
      if (!targetUser) throw new ORPCError("NOT_FOUND");

      await db
        .update(user)
        .set({ role: targetRole.slug })
        .where(eq(user.id, targetUser.id));
      return { ok: true };
    }),

  // API Keys Management (Application / Client / Reseller)
  listApiKeys: protectedProcedure
    .input(z.object({ keyType: z.enum(["application", "client", "reseller"]).optional() }).optional())
    .handler(async ({ context, input }) => {
      const isAdmin = context.session.user.role === "admin";
      if (input?.keyType === "application" && !isAdmin) {
        throw new ORPCError("FORBIDDEN");
      }
      const rows =
        input?.keyType === "application" && isAdmin
          ? await db
              .select()
              .from(apiKeys)
              .where(eq(apiKeys.keyType, "application"))
              .orderBy(desc(apiKeys.createdAt))
          : await db
              .select()
              .from(apiKeys)
              .where(eq(apiKeys.userId, context.session.user.id))
              .orderBy(desc(apiKeys.createdAt));

      return rows
        .filter((r) => !input?.keyType || r.keyType === input.keyType)
        .map((r) => ({
          id: r.id,
          name: r.name,
          keyPrefix: r.keyPrefix,
          keyType: r.keyType,
          permissions: r.permissions,
          allowedIps: r.allowedIps,
          lastUsedAt: r.lastUsedAt,
          createdAt: r.createdAt,
        }));
    }),

  createApiKey: protectedProcedure
    .input(
      z.object({
        name: z.string().min(2).max(120),
        keyType: z.enum(["application", "client", "reseller"]).default("client"),
        permissions: z.array(z.string()).default([]),
        allowedIps: z.array(z.string()).default([]),
      }),
    )
    .handler(async ({ context, input }) => {
      if (input.keyType === "application" && context.session.user.role !== "admin") {
        throw new ORPCError("FORBIDDEN", {
          message: "Hanya admin yang dapat membuat Application API Key.",
        });
      }
      if (input.keyType === "reseller") {
        const canReseller = await hasPermission(context.session.user.role, "reseller.api");
        if (!canReseller) {
          throw new ORPCError("FORBIDDEN", {
            message: "Role kamu tidak memiliki izin Reseller API.",
          });
        }
      }

      const prefix =
        input.keyType === "application"
          ? "ptla_"
          : input.keyType === "reseller"
            ? "arj_"
            : "ptlc_";
      const rawToken = `${prefix}${randomBytes(24).toString("hex")}`;
      const id = randomUUID();

      await db.insert(apiKeys).values({
        id,
        userId: context.session.user.id,
        name: input.name.trim(),
        keyPrefix: rawToken.slice(0, 12),
        keyHash: hashApiKey(rawToken),
        keyType: input.keyType,
        permissions: input.permissions,
        allowedIps: input.allowedIps.filter(Boolean),
      });

      return { id, token: rawToken, keyPrefix: rawToken.slice(0, 12) };
    }),

  deleteApiKey: protectedProcedure
    .input(z.object({ id: z.string() }))
    .handler(async ({ context, input }) => {
      const row = await db.query.apiKeys.findFirst({ where: eq(apiKeys.id, input.id) });
      if (!row) throw new ORPCError("NOT_FOUND");
      if (row.userId !== context.session.user.id && context.session.user.role !== "admin") {
        throw new ORPCError("FORBIDDEN");
      }
      await db.delete(apiKeys).where(eq(apiKeys.id, row.id));
      return { ok: true };
    }),

  getRolesBelow: protectedProcedure.handler(async ({ context }) => {
    const profile = await getRoleProfile(context.session.user.role);
    if (context.session.user.role === "admin") return listAllRoles();
    return db
      .select()
      .from(customRoles)
      .where(lt(customRoles.hierarchyLevel, profile.hierarchyLevel))
      .orderBy(desc(customRoles.hierarchyLevel));
  }),
};
