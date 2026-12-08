import { randomUUID } from "crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { ORPCError } from "@orpc/server";
import { db, user } from "@struxa/db";
import { adminProcedure } from "../index";
import { recordActivity } from "../services/activity";

interface PteroUserAttr {
  id: number;
  email: string;
  username: string;
  first_name?: string;
  last_name?: string;
  root_admin?: boolean;
}

export const migratorRouter = {
  previewPterodactyl: adminProcedure
    .input(
      z.object({
        panelUrl: z.string().url(),
        applicationApiKey: z.string().min(8),
      }),
    )
    .handler(async ({ input }) => {
      const base = input.panelUrl.replace(/\/+$/, "");
      const res = await fetch(`${base}/api/application/users?per_page=100`, {
        headers: {
          Authorization: `Bearer ${input.applicationApiKey}`,
          Accept: "Application/vnd.pterodactyl.v1+json",
        },
        signal: AbortSignal.timeout(15_000),
      });

      if (!res.ok) {
        throw new ORPCError("BAD_GATEWAY", {
          message: `Gagal terhubung ke Pterodactyl API (${res.status}). Pastikan Application API Key memiliki izin baca Users & Servers.`,
        });
      }

      const json = (await res.json()) as {
        data?: Array<{ attributes: PteroUserAttr }>;
        meta?: { pagination?: { total?: number } };
      };
      const usersList = (json.data ?? []).map((u) => ({
        pteroId: u.attributes.id,
        email: u.attributes.email,
        name:
          [u.attributes.first_name, u.attributes.last_name].filter(Boolean).join(" ") ||
          u.attributes.username,
        isAdmin: Boolean(u.attributes.root_admin),
      }));

      return {
        totalUsers: json.meta?.pagination?.total ?? usersList.length,
        sampleUsers: usersList.slice(0, 25),
        warnings: [
          "Password user Pterodactyl tidak dapat diekspor; user yang diimpor perlu memakai fitur Lupa Kata Sandi.",
          "Pastikan Node Wings sudah terhubung sebelum memindahkan container server.",
        ],
      };
    }),

  importPterodactylUsers: adminProcedure
    .input(
      z.object({
        panelUrl: z.string().url(),
        applicationApiKey: z.string().min(8),
      }),
    )
    .handler(async ({ context, input }) => {
      const base = input.panelUrl.replace(/\/+$/, "");
      const res = await fetch(`${base}/api/application/users?per_page=100`, {
        headers: {
          Authorization: `Bearer ${input.applicationApiKey}`,
          Accept: "Application/vnd.pterodactyl.v1+json",
        },
        signal: AbortSignal.timeout(15_000),
      });

      if (!res.ok) {
        throw new ORPCError("BAD_GATEWAY", {
          message: `Gagal mengambil data user dari Pterodactyl (${res.status}).`,
        });
      }

      const json = (await res.json()) as {
        data?: Array<{ attributes: PteroUserAttr }>;
      };

      let imported = 0;
      let skipped = 0;

      for (const item of json.data ?? []) {
        const attr = item.attributes;
        if (!attr.email) continue;
        const existing = await db.query.user.findFirst({
          where: eq(user.email, attr.email),
          columns: { id: true },
        });
        if (existing) {
          skipped++;
          continue;
        }
        await db.insert(user).values({
          id: randomUUID(),
          email: attr.email,
          name:
            [attr.first_name, attr.last_name].filter(Boolean).join(" ") ||
            attr.username ||
            attr.email,
          emailVerified: false,
          role: attr.root_admin ? "admin" : "user",
          locale: "id",
        });
        imported++;
      }

      recordActivity({
        eventType: "admin:migrator.pterodactyl_users",
        userId: context.session.user.id,
        ip: context.ip,
        properties: { imported, skipped },
      });

      return { imported, skipped };
    }),
};
