"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Server, Monitor, Activity } from "lucide-react";
import Link from "next/link";
import { orpc } from "@/utils/orpc";
import { FleetResources } from "./_components/fleet-resources";
import { StatCard } from "./_components/stat-card";

export default function AdminDashboard() {
  const t = useTranslations("admin.dashboard");
  const { data: nodes } = useQuery(orpc.nodes.list.queryOptions());
  const { data: servers } = useQuery(orpc.servers.list.queryOptions());
  const { data: zipPlugins } = useQuery(orpc.plugins.list.queryOptions());
  const { data: tgInfo } = useQuery(orpc.telegramBot.adminGetWebhookInfo.queryOptions());

  const onlineNodes = nodes?.filter((n) => !n.maintenanceMode).length ?? 0;

  const QUICK_LINKS = [
    { href: "/admin/locations", label: t("manageLocations"), description: t("manageLocationsDesc") },
    { href: "/admin/nodes", label: t("manageNodes"), description: t("manageNodesDesc") },
    { href: "/admin/nests", label: t("nestsAndEggs"), description: t("nestsAndEggsDesc") },
    { href: "/admin/servers/new", label: t("createServer"), description: t("createServerDesc") },
    { href: "/admin/billing", label: "Billing & Plugin QRIS", description: "Kelola plan, Midtrans, Pixpayz, Tako, MustikaPayment, Payinaja" },
    {
      href: "/admin/plugins",
      label: "Plugin Manager (.ZIP)",
      description: "Auto-Deploy plugin .zip & atur integrasi website",
      badge: zipPlugins ? `${zipPlugins.filter((p) => p.isActive).length} aktif` : undefined,
    },
    {
      href: "/admin/telegram",
      label: "Bot Telegram Resmi",
      description: "Atur token bot, SetWebhook, alert admin, & pengguna tertaut",
      badge: tgInfo?.configured && tgInfo.valid ? "Online" : "Belum aktif",
    },
    {
      href: "/admin/ai",
      label: "AI Support & Provider Pool",
      description: "OpenRouter, Gemini, NVIDIA NIM, failover otomatis & efisiensi token",
    },
    { href: "/status", label: "Status Layanan Publik", description: "Pantau komponen, insiden, RSS/JSON feed, dan lencana SVG" },
    { href: "/report-abuse", label: "Formulir Laporan Abuse", description: "Halaman publik pelaporan penyalahgunaan node/domain" },
  ];

  return (
    <div className="flex-1 overflow-auto px-4 py-5 md:px-6">
      <div className="mx-auto max-w-5xl">
        <div className="mb-5 flex items-center gap-2.5">
          <h1 className="text-sm font-semibold text-foreground">{t("title")}</h1>
        </div>

        <div className="mb-6">
          <h2 className="mb-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">{t("overview")}</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <StatCard
              icon={Server}
              label={t("nodesLabel")}
              value={nodes?.length ?? "-"}
              sub={t("nodesOnline", { count: onlineNodes })}
              color="#22c55e"
            />
            <StatCard
              icon={Monitor}
              label={t("serversLabel")}
              value={servers?.length ?? "-"}
              color="#3b82f6"
            />
            <StatCard
              icon={Activity}
              label={t("activeNodesLabel")}
              value={onlineNodes}
              color="#f59e0b"
            />
          </div>
        </div>

        {nodes && servers && <FleetResources nodes={nodes} servers={servers} />}

        <div>
          <h2 className="mb-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">{t("quickLinks")}</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {QUICK_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href as never}
                className="group flex flex-col gap-1 rounded-xl border border-border bg-card p-4 transition-colors hover:bg-muted/40"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-foreground group-hover:text-foreground">{link.label}</span>
                  {"badge" in link && link.badge && (
                    <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-medium text-primary">
                      {link.badge}
                    </span>
                  )}
                </div>
                <span className="text-xs text-muted-foreground">{link.description}</span>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
