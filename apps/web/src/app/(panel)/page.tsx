"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { ChevronRight, Search, Server, X, Globe, LifeBuoy, Radio } from "lucide-react";
import { orpc } from "@/utils/orpc";
import { authClient } from "@/lib/auth-client";
import { formatCurrency } from "@/lib/format";
import Loader from "@/components/loader";

type DbStatus = "" | "installing" | "install_failed" | "suspended" | "restoring_backup" | string;
type FilterKey = "all" | "active" | "installing" | "offline";

type StatusStyle = {
  dotClass: string;
  pillClass: string;
  labelKey: string;
  pulse: boolean;
  category: "active" | "installing" | "offline" | "danger";
};

const STATUS_STYLES: Record<string, StatusStyle> = {
  running: {
    dotClass: "bg-[#3B82F6]",
    pillClass: "bg-[#3B82F6]/15 text-[#2563EB] dark:text-[#60A5FA]",
    labelKey: "running",
    pulse: false,
    category: "active",
  },
  starting: {
    dotClass: "bg-[#3B82F6]",
    pillClass: "bg-[#3B82F6]/15 text-[#2563EB] dark:text-[#60A5FA]",
    labelKey: "starting",
    pulse: true,
    category: "active",
  },
  stopping: {
    dotClass: "bg-[#737373]",
    pillClass: "bg-muted text-muted-foreground",
    labelKey: "stopping",
    pulse: true,
    category: "offline",
  },
  installing: {
    dotClass: "bg-[#737373]",
    pillClass: "bg-muted text-muted-foreground",
    labelKey: "installing",
    pulse: true,
    category: "installing",
  },
  restoring_backup: {
    dotClass: "bg-[#737373]",
    pillClass: "bg-muted text-muted-foreground",
    labelKey: "restoring_backup",
    pulse: true,
    category: "installing",
  },
  install_failed: {
    dotClass: "bg-[#EF4444]",
    pillClass: "border border-danger-border bg-danger-bg text-danger-foreground",
    labelKey: "install_failed",
    pulse: false,
    category: "danger",
  },
  suspended: {
    dotClass: "bg-[#EF4444]",
    pillClass: "border border-danger-border bg-danger-bg text-danger-foreground",
    labelKey: "suspended",
    pulse: false,
    category: "danger",
  },
  offline: {
    dotClass: "bg-[#737373]",
    pillClass: "bg-muted text-muted-foreground",
    labelKey: "offline",
    pulse: false,
    category: "offline",
  },
};

function getStatus(
  dbStatus: DbStatus,
  suspended: boolean,
  powerState: string | undefined,
  loading: boolean,
): StatusStyle {
  if (suspended) return STATUS_STYLES.suspended!;
  if (dbStatus !== "") {
    return (
      STATUS_STYLES[dbStatus] ?? {
        dotClass: "bg-[#737373]",
        pillClass: "bg-muted text-muted-foreground",
        labelKey: dbStatus,
        pulse: false,
        category: "offline",
      }
    );
  }
  if (loading) {
    return {
      dotClass: "bg-[#737373]",
      pillClass: "bg-muted text-muted-foreground",
      labelKey: "offline",
      pulse: true,
      category: "offline",
    };
  }
  return STATUS_STYLES[powerState ?? "offline"] ?? STATUS_STYLES.offline!;
}

function fmtMbLimit(mb: number) {
  if (!mb || mb <= 0) return "∞";
  return mb >= 1024 ? `${(mb / 1024).toFixed(mb % 1024 === 0 ? 0 : 1)} GB` : `${mb} MB`;
}

type ServerItem = {
  uuid: string;
  name: string;
  status: string;
  suspended?: boolean;
  memory: number;
  disk: number;
  cpu: number;
  allocation: { ip: string; ipAlias?: string | null; port: number } | null;
  egg: { name: string } | null;
};

function ServerCard({
  server,
  powerState,
  statusLoading,
}: {
  server: ServerItem;
  powerState: string | undefined;
  statusLoading: boolean;
}) {
  const ts = useTranslations("panel.serverStatus");
  const tp = useTranslations("panel.servers");
  const status = getStatus(server.status, Boolean(server.suspended), powerState, statusLoading);
  const label = ts.has(status.labelKey as never) ? ts(status.labelKey as never) : status.labelKey;
  const address = server.allocation
    ? `${server.allocation.ipAlias ?? server.allocation.ip}:${server.allocation.port}`
    : tp("noAllocation");
  const isInstalling = status.category === "installing";
  const isActive = status.category === "active";

  return (
    <Link href={`/servers/${server.uuid}` as never} className="group block">
      <div className="flex flex-col gap-3.5 rounded-xl border border-border bg-card p-4 transition-colors duration-150 hover:border-foreground/30">
        {/* Row 1: status dot + server name + pill */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className={`h-2.5 w-2.5 shrink-0 rounded-full ${status.dotClass} ${
                status.pulse ? "animate-pulse" : ""
              }`}
              aria-hidden="true"
            />
            <span className="truncate text-[17px] font-semibold text-foreground">
              {server.name}
            </span>
          </div>
          <span
            className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold ${status.pillClass}`}
          >
            {label}
          </span>
        </div>

        {/* Row 2: mono address + template tag */}
        <div className="flex items-center justify-between gap-2">
          <span className="truncate font-mono text-[13px] text-muted-foreground">{address}</span>
          {server.egg && (
            <span className="shrink-0 rounded-lg border border-border px-2 py-1 text-xs text-muted-foreground">
              {server.egg.name}
            </span>
          )}
        </div>

        {/* Row 3: resource meter / install progress + chevron */}
        <div className="flex items-center gap-4 border-t border-border pt-3.5">
          <div className="min-w-0 flex-1">
            <div className="mb-1.5 flex items-center justify-between text-xs text-muted-foreground">
              <span>{isInstalling ? tp("installingProgress") : tp("ramLimit")}</span>
              <span className="font-mono tabular-nums">
                {isInstalling
                  ? "…"
                  : `${fmtMbLimit(server.memory)} · ${server.cpu}% CPU`}
              </span>
            </div>
            <div className="h-1 w-full overflow-hidden rounded-full bg-border">
              <div
                className={`h-1 rounded-full bg-[#3B82F6] transition-all duration-150 ${
                  isInstalling ? "w-3/5 animate-pulse" : isActive ? "w-full" : "w-0"
                }`}
              />
            </div>
          </div>
          <span
            aria-label={tp("manage")}
            className="-my-3 -mr-2.5 flex min-h-[44px] min-w-[44px] items-center justify-center text-muted-foreground transition-colors group-hover:text-foreground"
          >
            <ChevronRight className="h-5 w-5" />
          </span>
        </div>
      </div>
    </Link>
  );
}

export default function ServersPage() {
  const t = useTranslations("panel.servers");
  const ts = useTranslations("panel.serverStatus");
  const tc = useTranslations("common");
  const router = useRouter();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const [filter, setFilter] = useState<FilterKey>("all");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const { data: landingCfg } = useQuery({
    ...orpc.landing.getConfig.queryOptions(),
    enabled: !sessionPending && !session,
  });

  useEffect(() => {
    if (!sessionPending && !session) {
      if (landingCfg?.enabled && landingCfg?.useAsHomeForGuests) {
        window.location.replace("/landing");
      } else if (landingCfg !== undefined) {
        window.location.replace("/login");
      }
    }
  }, [sessionPending, session, landingCfg]);

  const { data: servers, isPending: serversPending } = useQuery({
    ...orpc.servers.list.queryOptions(),
    enabled: !!session,
  });

  const { data: statuses, isPending: statusesPending } = useQuery({
    ...orpc.servers.listStatuses.queryOptions(),
    enabled: !serversPending && !!servers,
    refetchInterval: 30_000,
  });

  const { data: billingConfig } = useQuery({
    ...orpc.billing.getConfig.queryOptions(),
    enabled: !!session,
  });
  const { data: wallet } = useQuery({
    ...orpc.billing.getWallet.queryOptions(),
    enabled: !!billingConfig?.enabled,
  });
  const { data: myDomains = [] } = useQuery({
    ...orpc.domains.listMine.queryOptions(),
    enabled: !!session,
  });
  const { data: myTickets = [] } = useQuery({
    ...orpc.tickets.listMine.queryOptions(),
    enabled: !!session,
  });
  const { data: statusSnap } = useQuery(orpc.statusPage.getPublic.queryOptions());

  const list = (servers ?? []) as ServerItem[];

  const activeCount = useMemo(
    () =>
      list.filter((s) => {
        const st = getStatus(s.status, Boolean(s.suspended), statuses?.[s.uuid], statusesPending);
        return st.category === "active";
      }).length,
    [list, statuses, statusesPending],
  );

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return list.filter((s) => {
      const st = getStatus(s.status, Boolean(s.suspended), statuses?.[s.uuid], statusesPending);
      if (filter === "active" && st.category !== "active") return false;
      if (filter === "installing" && st.category !== "installing") return false;
      if (filter === "offline" && st.category !== "offline" && st.category !== "danger") return false;
      if (q) {
        const matchName = s.name.toLowerCase().includes(q);
        const matchEgg = s.egg?.name.toLowerCase().includes(q) ?? false;
        const matchIp = s.allocation
          ? `${s.allocation.ipAlias ?? s.allocation.ip}:${s.allocation.port}`.toLowerCase().includes(q)
          : false;
        return matchName || matchEgg || matchIp;
      }
      return true;
    });
  }, [list, statuses, statusesPending, filter, searchQuery]);

  if (sessionPending || !session) return <Loader />;

  const balanceDisplay = wallet
    ? formatCurrency(wallet.balanceCents, wallet.currency)
    : formatCurrency(0, "IDR");

  const FILTERS: { key: FilterKey; label: string }[] = [
    { key: "all", label: t("filterAll") },
    { key: "active", label: t("filterActive") },
    { key: "installing", label: t("filterInstalling") },
    { key: "offline", label: t("filterOffline") },
  ];

  return (
    <div className="flex-1 overflow-auto">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 p-5 lg:p-6">
        {/* Page heading + search */}
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-[26px] font-bold tracking-tight text-foreground">{t("title")}</h1>
          <div className="flex items-center gap-2">
            {/* Desktop always-visible search */}
            <div className="relative hidden lg:block">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t("searchPlaceholder")}
                className="h-10 w-64 rounded-[10px] border border-border bg-card pr-3 pl-9 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-ring"
              />
            </div>
            {/* Mobile search toggle */}
            <button
              type="button"
              aria-label={tc("search")}
              onClick={() => {
                setSearchOpen((prev) => !prev);
                if (searchOpen) setSearchQuery("");
              }}
              className="flex h-11 w-11 items-center justify-center rounded-[10px] border border-border bg-card text-foreground transition-colors hover:bg-muted lg:hidden"
            >
              {searchOpen ? <X className="h-5 w-5" /> : <Search className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile collapsible search input */}
        {searchOpen && (
          <div className="relative lg:hidden">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t("searchPlaceholder")}
              className="h-12 w-full rounded-[10px] border border-border bg-card pr-4 pl-10 text-[15px] text-foreground outline-none placeholder:text-muted-foreground focus:border-ring"
            />
          </div>
        )}

        {/* Nusantara Summary Strip */}
        <div className="flex overflow-hidden rounded-xl border border-border bg-card divide-x divide-border">
          <div className="flex-1 px-4 py-3.5">
            <div className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground">
              {t("summaryTotal")}
            </div>
            <div className="mt-1.5 text-xl font-bold tabular-nums text-foreground">
              {list.length}
            </div>
          </div>
          <div className="flex-1 px-4 py-3.5">
            <div className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground">
              {t("summaryActive")}
            </div>
            <div className="mt-1.5 text-xl font-bold tabular-nums text-foreground">
              {activeCount}
            </div>
          </div>
          <Link
            href="/billing/wallet"
            className="flex-1 px-4 py-3.5 transition-colors hover:bg-muted/50"
          >
            <div className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground">
              {t("summaryBalance")}
            </div>
            <div className="mt-1.5 truncate text-xl font-bold tabular-nums text-foreground">
              {balanceDisplay}
            </div>
          </Link>
        </div>

        {/* User Quick Widgets */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Link
            href={"/domains" as never}
            className="group flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 transition-colors hover:border-primary/40 hover:bg-muted/40"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary">
                <Globe className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-foreground truncate">Subdomain Gratis</p>
                <p className="text-[11px] text-muted-foreground truncate">
                  {myDomains.length} subdomain diklaim
                </p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-foreground shrink-0" />
          </Link>

          <Link
            href={"/tickets" as never}
            className="group flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 transition-colors hover:border-primary/40 hover:bg-muted/40"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/12 text-emerald-400">
                <LifeBuoy className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-foreground truncate">Tiket &amp; AI Support</p>
                <p className="text-[11px] text-muted-foreground truncate">
                  {myTickets.filter((tk) => tk.status !== "closed").length} tiket aktif
                </p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-foreground shrink-0" />
          </Link>

          <Link
            href={"/status" as never}
            className="group flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 transition-colors hover:border-primary/40 hover:bg-muted/40"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/12 text-amber-400">
                <Radio className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-foreground truncate">Status Layanan</p>
                <p className="text-[11px] text-muted-foreground truncate">
                  {statusSnap?.overall === "operational"
                    ? "Semua sistem normal"
                    : statusSnap?.overall ?? "Memeriksa..."}
                </p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-foreground shrink-0" />
          </Link>
        </div>

        {/* Filter Pills */}
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Filter server">
          {FILTERS.map((f) => {
            const active = filter === f.key;
            return (
              <button
                key={f.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(f.key)}
                className={`h-9 rounded-full border px-3.5 text-[13px] font-semibold transition-colors duration-150 ${
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-muted-foreground hover:text-foreground"
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        {/* Server List */}
        {serversPending ? (
          <div className="py-12">
            <Loader />
          </div>
        ) : list.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-border bg-card px-6 py-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
              <Server className="h-6 w-6 text-muted-foreground" />
            </div>
            <div>
              <p className="text-base font-semibold text-foreground">{t("noServersTitle")}</p>
              <p className="mt-1 text-sm text-muted-foreground">{t("noServersDescription")}</p>
            </div>
          </div>
        ) : filteredList.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-border bg-card px-6 py-12 text-center">
            <p className="text-sm font-semibold text-foreground">{t("noMatchTitle")}</p>
            <p className="text-xs text-muted-foreground">{t("noMatchDescription")}</p>
          </div>
        ) : (
          <>
            {/* Mobile Cards (< lg) */}
            <div className="flex flex-col gap-3 lg:hidden">
              {filteredList.map((server) => (
                <ServerCard
                  key={server.uuid}
                  server={server}
                  powerState={statuses?.[server.uuid]}
                  statusLoading={statusesPending}
                />
              ))}
            </div>

            {/* Desktop Table (>= lg, per PRD 11.4) */}
            <div className="hidden overflow-x-auto rounded-xl border border-border bg-card lg:block">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-border text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                    <th className="px-4 py-3">{t("colServer")}</th>
                    <th className="px-4 py-3">{t("colStatus")}</th>
                    <th className="px-4 py-3">{t("colAddress")}</th>
                    <th className="px-4 py-3">{t("colTemplate")}</th>
                    <th className="px-4 py-3">{t("colResources")}</th>
                    <th className="w-12 px-4 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-sm">
                  {filteredList.map((server) => {
                    const status = getStatus(
                      server.status,
                      Boolean(server.suspended),
                      statuses?.[server.uuid],
                      statusesPending,
                    );
                    const label = ts.has(status.labelKey as never)
                      ? ts(status.labelKey as never)
                      : status.labelKey;
                    const address = server.allocation
                      ? `${server.allocation.ipAlias ?? server.allocation.ip}:${server.allocation.port}`
                      : t("noAllocation");
                    return (
                      <tr
                        key={server.uuid}
                        onClick={() => router.push(`/servers/${server.uuid}` as never)}
                        className="cursor-pointer transition-colors duration-150 hover:bg-muted/50"
                      >
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`h-2.5 w-2.5 shrink-0 rounded-full ${status.dotClass} ${
                                status.pulse ? "animate-pulse" : ""
                              }`}
                              aria-hidden="true"
                            />
                            <span className="font-semibold text-foreground">{server.name}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${status.pillClass}`}
                          >
                            {label}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-[13px] text-muted-foreground">
                          {address}
                        </td>
                        <td className="px-4 py-3.5">
                          {server.egg ? (
                            <span className="rounded-lg border border-border px-2 py-0.5 text-xs text-muted-foreground">
                              {server.egg.name}
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground">-</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs tabular-nums text-muted-foreground">
                          {fmtMbLimit(server.memory)} · {server.cpu}% · {fmtMbLimit(server.disk)}
                        </td>
                        <td className="px-4 py-3.5 text-right text-muted-foreground">
                          <ChevronRight className="ml-auto h-4 w-4" />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
