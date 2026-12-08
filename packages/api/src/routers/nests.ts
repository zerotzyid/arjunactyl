import { randomUUID } from "crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@struxa/db";
import { eggs, eggVariables, nests } from "@struxa/db";
import { BOT_NEST_DESCRIPTION, BOT_NEST_NAME, BOT_TEMPLATES } from "../lib/bot-templates";
import { recordActivity } from "../services/activity";
import { adminProcedure, protectedProcedure } from "../index";

export const nestsRouter = {
  list: protectedProcedure.handler(async () => {
    return db.select().from(nests);
  }),

  get: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .handler(async ({ input }) => {
      return db.query.nests.findFirst({
        where: eq(nests.id, input.id),
        with: { eggs: true },
      });
    }),

  create: adminProcedure
    .input(
      z.object({
        name: z.string().min(1).max(255),
        description: z.string().optional(),
        author: z.string().min(1).max(255),
      }),
    )
    .handler(async ({ context, input }) => {
      const id = randomUUID();
      const uuid = randomUUID();
      await db.insert(nests).values({ id, uuid, ...input });
      recordActivity({ eventType: "admin:nest.create", userId: context.session.user.id, ip: context.ip, properties: { name: input.name } });
      return db.query.nests.findFirst({ where: eq(nests.id, id) });
    }),

  update: adminProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        name: z.string().min(1).max(255).optional(),
        description: z.string().optional(),
        author: z.string().min(1).max(255).optional(),
      }),
    )
    .handler(async ({ context, input }) => {
      const { id, ...data } = input;
      await db.update(nests).set(data).where(eq(nests.id, id));
      const nest = await db.query.nests.findFirst({ where: eq(nests.id, id) });
      recordActivity({ eventType: "admin:nest.update", userId: context.session.user.id, ip: context.ip, properties: { name: nest?.name } });
      return nest;
    }),

  delete: adminProcedure
    .input(z.object({ id: z.string().uuid() }))
    .handler(async ({ context, input }) => {
      const nest = await db.query.nests.findFirst({ where: eq(nests.id, input.id) });
      await db.delete(nests).where(eq(nests.id, input.id));
      recordActivity({ eventType: "admin:nest.delete", userId: context.session.user.id, ip: context.ip, properties: { name: nest?.name } });
    }),

  seedBotTemplates: adminProcedure.handler(async ({ context }) => {
    let nest = await db.query.nests.findFirst({
      where: eq(nests.name, BOT_NEST_NAME),
    });

    if (!nest) {
      const nestId = randomUUID();
      await db.insert(nests).values({
        id: nestId,
        uuid: randomUUID(),
        name: BOT_NEST_NAME,
        description: BOT_NEST_DESCRIPTION,
        author: "arjunactyl",
      });
      nest = await db.query.nests.findFirst({ where: eq(nests.id, nestId) });
    }

    if (!nest) throw new Error("Failed to create Bot & Otomasi nest");

    let created = 0;
    let skipped = 0;

    for (const tpl of BOT_TEMPLATES) {
      const existingEgg = await db.query.eggs.findFirst({
        where: and(eq(eggs.nestId, nest.id), eq(eggs.name, tpl.name)),
      });
      if (existingEgg) {
        skipped++;
        continue;
      }

      const eggId = randomUUID();
      await db.insert(eggs).values({
        id: eggId,
        uuid: randomUUID(),
        nestId: nest.id,
        name: tpl.name,
        description: tpl.description,
        dockerImages: JSON.stringify(tpl.dockerImages),
        startup: tpl.startup,
        stopCommand: tpl.stopCommand,
        configStartup: tpl.configStartup,
        scriptInstall: tpl.scriptInstall,
        scriptContainer: tpl.scriptContainer,
        scriptEntry: tpl.scriptEntry,
        scriptExtension: "sh",
      });

      if (tpl.variables.length > 0) {
        await db.insert(eggVariables).values(
          tpl.variables.map((v) => ({
            id: randomUUID(),
            eggId,
            ...v,
          })),
        );
      }
      created++;
    }

    recordActivity({
      eventType: "admin:nest.seed_bot_templates",
      userId: context.session.user.id,
      ip: context.ip,
      properties: { nestId: nest.id, created, skipped },
    });

    return { nestId: nest.id, created, skipped };
  }),
};
