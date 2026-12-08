import { randomUUID } from "crypto";
import { asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@struxa/db";
import {
  nodes,
  statusComponents,
  statusIncidents,
  statusMaintenances,
  statusSubscribers,
} from "@struxa/db";
import { adminProcedure, publicProcedure } from "../index";
import { recordActivity } from "../services/activity";

export const COMPONENT_STATUSES = [
  "operational",
  "degraded",
  "partial_outage",
  "major_outage",
  "maintenance",
] as const;

export const INCIDENT_STATUSES = [
  "investigating",
  "identified",
  "monitoring",
  "resolved",
] as const;

const DEFAULT_CORE_COMPONENTS = [
  { name: "Panel & API", slug: "panel-api", description: "Dashboard web, autentikasi, dan REST API v1", sortOrder: 1 },
  { name: "Storefront & Checkout", slug: "storefront", description: "Katalog plan dan pembuatan pesanan", sortOrder: 2 },
  { name: "Pembayaran (QRIS)", slug: "qris-payments", description: "Pembuatan QRIS dan verifikasi webhook", sortOrder: 3 },
  { name: "Provisioning & Deploy", slug: "provisioning", description: "Pembuatan server dan instalasi template", sortOrder: 4 },
  { name: "Notifikasi", slug: "notifications", description: "Dispatcher Email, Telegram, dan WhatsApp", sortOrder: 5 },
];

export async function getPublicStatusSnapshot() {
  let components = await db
    .select()
    .from(statusComponents)
    .orderBy(asc(statusComponents.sortOrder), asc(statusComponents.name));

  if (components.length === 0) {
    for (const c of DEFAULT_CORE_COMPONENTS) {
      await db
        .insert(statusComponents)
        .values({
          id: randomUUID(),
          name: c.name,
          slug: c.slug,
          description: c.description,
          status: "operational",
          manualOverride: false,
          sortOrder: c.sortOrder,
        })
        .onDuplicateKeyUpdate({ set: { name: c.name } });
    }
    components = await db
      .select()
      .from(statusComponents)
      .orderBy(asc(statusComponents.sortOrder), asc(statusComponents.name));
  }

  const [incidents, maintenances] = await Promise.all([
    db.select().from(statusIncidents).orderBy(desc(statusIncidents.createdAt)).limit(20),
    db.select().from(statusMaintenances).orderBy(desc(statusMaintenances.scheduledStart)).limit(10),
  ]);

  // Never expose node IPs or internal IDs in public payload (PRD 14.4)
  const publicComponents = components.map((c) => ({
    id: c.id,
    name: c.name,
    slug: c.slug,
    description: c.description ?? "",
    status: c.status,
    updatedAt: c.updatedAt,
  }));

  const hasMajor = publicComponents.some((c) => c.status === "major_outage");
  const hasPartial = publicComponents.some((c) => c.status === "partial_outage");
  const hasDegraded = publicComponents.some((c) => c.status === "degraded");
  const hasMaint = publicComponents.some((c) => c.status === "maintenance");

  const overall = hasMajor
    ? "major_outage"
    : hasPartial
      ? "partial_outage"
      : hasDegraded
        ? "degraded"
        : hasMaint
          ? "maintenance"
          : "operational";

  return {
    overall,
    generatedAt: new Date().toISOString(),
    components: publicComponents,
    incidents,
    maintenances,
  };
}

export const statusPageRouter = {
  getPublic: publicProcedure.handler(async () => {
    return getPublicStatusSnapshot();
  }),

  subscribe: publicProcedure
    .input(
      z.object({
        channel: z.enum(["email", "telegram", "whatsapp"]),
        target: z.string().min(3).max(255),
      }),
    )
    .handler(async ({ input }) => {
      await db
        .insert(statusSubscribers)
        .values({
          id: randomUUID(),
          channel: input.channel,
          target: input.target.trim(),
          verified: true,
        })
        .onDuplicateKeyUpdate({ set: { verified: true } });
      return { subscribed: true };
    }),

  adminSyncNodes: adminProcedure.handler(async ({ context }) => {
    const allNodes = await db
      .select({ id: nodes.id, name: nodes.name, maintenanceMode: nodes.maintenanceMode })
      .from(nodes);

    let synced = 0;
    for (const node of allNodes) {
      const slug = `node-${node.id.slice(0, 8)}`;
      const existing = await db.query.statusComponents.findFirst({
        where: eq(statusComponents.nodeId, node.id),
      });
      const autoStatus = node.maintenanceMode ? "maintenance" : "operational";
      if (existing) {
        if (!existing.manualOverride) {
          await db
            .update(statusComponents)
            .set({ name: `Node · ${node.name}`, status: autoStatus })
            .where(eq(statusComponents.id, existing.id));
        }
      } else {
        await db.insert(statusComponents).values({
          id: randomUUID(),
          name: `Node · ${node.name}`,
          slug,
          description: "Kapasitas dan ketersediaan node komputasi",
          nodeId: node.id,
          status: autoStatus,
          manualOverride: false,
          sortOrder: 50,
        });
      }
      synced++;
    }
    recordActivity({
      eventType: "admin:status.sync_nodes",
      userId: context.session.user.id,
      ip: context.ip,
      properties: { synced },
    });
    return { synced };
  }),

  adminUpdateComponentStatus: adminProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        status: z.enum(COMPONENT_STATUSES),
        manualOverride: z.boolean().default(true),
      }),
    )
    .handler(async ({ context, input }) => {
      await db
        .update(statusComponents)
        .set({ status: input.status, manualOverride: input.manualOverride })
        .where(eq(statusComponents.id, input.id));
      recordActivity({
        eventType: "admin:status.component_update",
        userId: context.session.user.id,
        ip: context.ip,
        properties: { id: input.id, status: input.status },
      });
    }),

  adminCreateIncident: adminProcedure
    .input(
      z.object({
        title: z.string().min(3).max(255),
        status: z.enum(INCIDENT_STATUSES).default("investigating"),
        impact: z.enum(["none", "minor", "major", "critical"]).default("minor"),
        message: z.string().min(3).max(2000),
        componentIds: z.array(z.string().uuid()).default([]),
      }),
    )
    .handler(async ({ context, input }) => {
      const id = randomUUID();
      await db.insert(statusIncidents).values({
        id,
        title: input.title,
        status: input.status,
        impact: input.impact,
        componentIds: input.componentIds,
        updates: [
          {
            status: input.status,
            message: input.message,
            createdAt: new Date().toISOString(),
          },
        ],
        resolvedAt: input.status === "resolved" ? new Date() : null,
      });
      recordActivity({
        eventType: "admin:status.incident_create",
        userId: context.session.user.id,
        ip: context.ip,
        properties: { id, title: input.title },
      });
      return { id };
    }),

  adminAddIncidentUpdate: adminProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        status: z.enum(INCIDENT_STATUSES),
        message: z.string().min(3).max(2000),
      }),
    )
    .handler(async ({ context, input }) => {
      const inc = await db.query.statusIncidents.findFirst({
        where: eq(statusIncidents.id, input.id),
      });
      if (!inc) throw new Error("Incident not found");
      const updates = [
        {
          status: input.status,
          message: input.message,
          createdAt: new Date().toISOString(),
        },
        ...(inc.updates ?? []),
      ];
      await db
        .update(statusIncidents)
        .set({
          status: input.status,
          updates,
          resolvedAt: input.status === "resolved" ? new Date() : null,
        })
        .where(eq(statusIncidents.id, input.id));
      recordActivity({
        eventType: "admin:status.incident_update",
        userId: context.session.user.id,
        ip: context.ip,
        properties: { id: input.id, status: input.status },
      });
    }),

  adminCreateMaintenance: adminProcedure
    .input(
      z.object({
        title: z.string().min(3).max(255),
        description: z.string().max(2000).optional(),
        scheduledStart: z.string(),
        scheduledEnd: z.string(),
        componentIds: z.array(z.string().uuid()).default([]),
      }),
    )
    .handler(async ({ context, input }) => {
      const id = randomUUID();
      await db.insert(statusMaintenances).values({
        id,
        title: input.title,
        description: input.description,
        componentIds: input.componentIds,
        scheduledStart: new Date(input.scheduledStart),
        scheduledEnd: new Date(input.scheduledEnd),
        status: "scheduled",
      });
      recordActivity({
        eventType: "admin:status.maintenance_create",
        userId: context.session.user.id,
        ip: context.ip,
        properties: { id, title: input.title },
      });
      return { id };
    }),
};
