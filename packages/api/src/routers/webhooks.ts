import { randomUUID } from "crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, outgoingWebhooks } from "@struxa/db";
import { encrypt } from "../lib/crypto";
import { adminProcedure } from "../index";

export const webhooksRouter = {
  list: adminProcedure.handler(async () => {
    const rows = await db.select().from(outgoingWebhooks);
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      url: r.url,
      events: r.events,
      isActive: r.isActive,
      createdAt: r.createdAt,
    }));
  }),

  create: adminProcedure
    .input(
      z.object({
        name: z.string().min(1).max(120),
        url: z.string().url(),
        secret: z.string().min(8).max(255),
        events: z.array(z.string()).default([]),
      }),
    )
    .handler(async ({ input }) => {
      const id = randomUUID();
      await db.insert(outgoingWebhooks).values({
        id,
        name: input.name,
        url: input.url,
        secret: encrypt(input.secret),
        events: input.events,
        isActive: true,
      });
      return { id };
    }),

  delete: adminProcedure
    .input(z.object({ id: z.string().uuid() }))
    .handler(async ({ input }) => {
      await db.delete(outgoingWebhooks).where(eq(outgoingWebhooks.id, input.id));
    }),
};
