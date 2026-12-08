import type { RouterClient } from "@orpc/server";

import { publicProcedure } from "../index";
import { locationsRouter } from "./locations";
import { nodesRouter } from "./nodes";
import { allocationsRouter } from "./allocations";
import { nestsRouter } from "./nests";
import { eggsRouter } from "./eggs";
import { serversRouter } from "./servers";
import { backupsRouter } from "./backups";
import { backupDestinationsRouter } from "./backup-destinations";
import { schedulesRouter } from "./schedules";
import { databaseHostsRouter } from "./database-hosts";
import { databasesRouter } from "./databases";
import { subusersRouter } from "./subusers";
import { activityRouter } from "./activity";
import { filesRouter } from "./files";
import { usersRouter } from "./users";
import { settingsRouter } from "./settings";
import { onboardingRouter } from "./onboarding";
import { emailRouter } from "./email";
import { billingRouter } from "./billing";
import { googleDriveRouter } from "./google-drive";
import { notificationsRouter } from "./notifications";
import { statusPageRouter } from "./status-page";
import { cloudflareRouter } from "./cloudflare";
import { abuseRouter } from "./abuse";
import { telegramBotRouter } from "./telegram-bot";
import { payLinksRouter } from "./pay-links";
import { webhooksRouter } from "./webhooks";
import { resellerRouter } from "./reseller";
import { migratorRouter } from "./migrator";
import { pluginsRouter } from "./plugins";
import { ticketsRouter } from "./tickets";
import { announcementsRouter } from "./announcements";
import { domainsRouter } from "./domains";
import { rolesRouter } from "./roles";
import { landingRouter } from "./landing";

export const appRouter = {
  healthCheck: publicProcedure.handler(() => {
    return "OK";
  }),
  locations: locationsRouter,
  nodes: nodesRouter,
  allocations: allocationsRouter,
  nests: nestsRouter,
  eggs: eggsRouter,
  servers: serversRouter,
  backups: backupsRouter,
  backupDestinations: backupDestinationsRouter,
  schedules: schedulesRouter,
  databaseHosts: databaseHostsRouter,
  databases: databasesRouter,
  subusers: subusersRouter,
  activity: activityRouter,
  files: filesRouter,
  users: usersRouter,
  settings: settingsRouter,
  onboarding: onboardingRouter,
  email: emailRouter,
  billing: billingRouter,
  googleDrive: googleDriveRouter,
  notifications: notificationsRouter,
  statusPage: statusPageRouter,
  cloudflare: cloudflareRouter,
  abuse: abuseRouter,
  telegramBot: telegramBotRouter,
  payLinks: payLinksRouter,
  webhooks: webhooksRouter,
  reseller: resellerRouter,
  migrator: migratorRouter,
  plugins: pluginsRouter,
  tickets: ticketsRouter,
  announcements: announcementsRouter,
  domains: domainsRouter,
  roles: rolesRouter,
  landing: landingRouter,
};

export type AppRouter = typeof appRouter;
export type AppRouterClient = RouterClient<typeof appRouter>;
