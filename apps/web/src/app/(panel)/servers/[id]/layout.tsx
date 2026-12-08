"use client";

import { use } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ShieldOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { orpc } from "@/utils/orpc";
import { SidebarTrigger } from "@struxa/ui/components/sidebar";

function BlockedPage({
  name,
  state,
}: {
  name: string;
  state: "installing" | "suspended";
}) {
  const t = useTranslations("panel.server");
  const suspended = state === "suspended";

  return (
    <div className="flex flex-1 flex-col bg-background">
      <div className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-border bg-background px-5">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            aria-label="Kembali"
            className="flex h-11 w-11 items-center justify-center rounded-[10px] border border-border bg-card text-foreground transition-colors hover:bg-muted"
          >
            <ChevronLeft className="h-5 w-5" />
          </Link>
          <span className="text-lg font-bold text-foreground">{name}</span>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold ${
            suspended
              ? "border border-danger-border bg-danger-bg text-danger-foreground"
              : "bg-muted text-muted-foreground"
          }`}
        >
          {suspended ? t("suspended") : t("installing")}
        </span>
      </div>

      <div className="flex flex-1 items-center justify-center p-6">
        <div className="flex w-full max-w-sm flex-col items-center gap-4 rounded-xl border border-border bg-card p-8 text-center">
          {suspended ? (
            <>
              <div className="flex h-11 w-11 items-center justify-center rounded-full border border-danger-border bg-danger-bg">
                <ShieldOff className="h-5 w-5 text-danger-foreground" />
              </div>
              <div className="flex flex-col gap-1.5">
                <p className="text-sm font-semibold text-foreground">{t("suspendedTitle")}</p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {t("suspendedDescription")}
                </p>
              </div>
            </>
          ) : (
            <div className="flex flex-col gap-1.5">
              <p className="text-sm font-semibold text-foreground">{t("installingTitle")}</p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {t("installingDescription")}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function ServerLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const pathname = usePathname();
  const tc = useTranslations("panel.console");
  const tStatus = useTranslations("panel.serverStatus");

  const { data: server, isLoading } = useQuery({
    ...orpc.servers.get.queryOptions({ input: { id } }),
    refetchInterval: (query) => (query.state.data?.status === "installing" ? 1500 : 5000),
    select: (s) => ({
      status: s.status,
      suspended: s.suspended,
      name: s.name,
      powerState: s.powerState,
    }),
  });

  if (isLoading || !server) return <>{children}</>;

  if (server.status === "installing") {
    return <BlockedPage name={server.name} state="installing" />;
  }

  if (server.suspended) {
    return <BlockedPage name={server.name} state="suspended" />;
  }

  const activeSegment = pathname.split(`/servers/${id}`)[1]?.split("/")[1] ?? "console";
  const isRunning = server.powerState === "running";

  const MOBILE_TABS = [
    { key: "console", label: tc("tabConsole"), href: `/servers/${id}` },
    { key: "files", label: tc("tabFiles"), href: `/servers/${id}/files` },
    { key: "backups", label: tc("tabBackups"), href: `/servers/${id}/backups` },
    { key: "settings", label: tc("tabEnv"), href: `/servers/${id}/settings` },
  ];

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {/* Mobile Nusantara Server Header + Segmented Tabs (< lg) */}
      <header className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-border bg-background px-5 lg:hidden">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/"
            aria-label="Kembali"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] border border-border bg-card text-foreground transition-colors hover:bg-muted"
          >
            <ChevronLeft className="h-5 w-5" />
          </Link>
          <h1 className="truncate text-lg font-bold text-foreground">{server.name}</h1>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span
            className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold ${
              isRunning
                ? "bg-[#3B82F6]/15 text-[#2563EB] dark:text-[#60A5FA]"
                : "bg-muted text-muted-foreground"
            }`}
          >
            {tStatus.has((server.powerState ?? "offline") as never)
              ? tStatus((server.powerState ?? "offline") as never)
              : tStatus("offline")}
          </span>
          <SidebarTrigger className="h-11 w-11 rounded-[10px] border border-border bg-card text-foreground" />
        </div>
      </header>

      {/* Mobile Segmented Tabs (Console | File | Backup | Env) */}
      <div className="shrink-0 px-5 pt-3 pb-1 lg:hidden">
        <div className="flex gap-1 rounded-xl border border-border bg-card p-1">
          {MOBILE_TABS.map((tab) => {
            const active = activeSegment === tab.key;
            return (
              <Link
                key={tab.key}
                href={tab.href as never}
                className={`flex h-10 flex-1 items-center justify-center rounded-lg text-[13px] font-semibold transition-colors duration-150 ${
                  active
                    ? "bg-primary text-primary-foreground"
                    : "bg-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                {tab.label}
              </Link>
            );
          })}
        </div>
      </div>

      {children}
    </div>
  );
}
