"use client";

import Link from "next/link";
import { usePathname, useParams, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  Sidebar,
  SidebarHeader,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarTrigger,
  useSidebar,
} from "@struxa/ui/components/sidebar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@struxa/ui/components/dropdown-menu";
import { DitherAvatar } from "@struxa/ui/components/dither-kit/avatar";
import {
  Server,
  Plug,
  User,
  Settings,
  Terminal,
  FolderOpen,
  Database,
  Clock,
  Users,
  Archive,
  Globe,
  Activity,
  LogOut,
  ShieldCheck,
  ChevronLeft,
  Wallet,
  ShoppingBag,
  Package,
  Box,
  Radio,
  LifeBuoy,
  Briefcase,
} from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { parseEggFeatures } from "@/lib/egg-features";
import { formatCurrency } from "@/lib/format";
import { useQuery } from "@tanstack/react-query";
import { orpc } from "@/utils/orpc";
import { ModeToggle } from "./mode-toggle";

export function PanelSidebar() {
  const t = useTranslations("nav");
  const tc = useTranslations("common");
  const { state } = useSidebar();
  const pathname = usePathname();
  const params = useParams();
  const router = useRouter();
  const { data: session } = authClient.useSession();
  const user = session?.user;
  const avatarImage = user?.image ?? null;

  async function handleLogout() {
    await authClient.signOut();
    router.push("/login");
  }

  const isServerPage = pathname.startsWith("/servers/");
  const serverId = isServerPage ? (params.id as string) : null;
  const activeServerTab = pathname.split("/servers/")[1]?.split("/")[1] ?? "console";

  const { data: billingConfig } = useQuery(orpc.billing.getConfig.queryOptions());
  const { data: roleProfile } = useQuery({
    ...orpc.roles.getMyProfile.queryOptions(),
    enabled: Boolean(session),
  });
  const canReseller =
    roleProfile?.role === "admin" ||
    roleProfile?.permissions?.some((p) =>
      ["reseller.panel", "server.create", "users.create_below"].includes(p),
    );
  const { data: branding } = useQuery(orpc.settings.getBranding.queryOptions());
  const { data: pluginNav = [] } = useQuery({
    ...orpc.plugins.listNavigation.queryOptions(),
    enabled: Boolean(session),
  });
  const userPluginNav = pluginNav.filter((p) => p.userSidebar);
  const panelName = branding?.appName || "arjunactyl";
  const { data: wallet } = useQuery({
    ...orpc.billing.getWallet.queryOptions(),
    enabled: !!billingConfig?.enabled,
  });

  const { data: serverFeatures } = useQuery({
    ...orpc.servers.get.queryOptions({ input: { id: serverId ?? "" } }),
    enabled: !!serverId,
    select: (s) => parseEggFeatures(s.egg?.features),
  });

  const NAV_PRIMARY = [
    { key: "servers", label: t("panel.gameServers"), icon: Server, href: "/" },
    { key: "domains", label: "Klaim Subdomain", icon: Globe, href: "/domains" },
    ...(canReseller
      ? [{ key: "reseller", label: "Portal Reseller", icon: Briefcase, href: "/reseller" }]
      : []),
    ...(billingConfig?.enabled
      ? [
          { key: "wallet", label: t("panel.wallet"), icon: Wallet, href: "/billing/wallet" },
          { key: "shop", label: t("panel.shop"), icon: ShoppingBag, href: "/billing" },
        ]
      : []),
    { key: "status", label: "Status Layanan", icon: Radio, href: "/status" },
    { key: "tickets", label: "Tiket & AI Support", icon: LifeBuoy, href: "/tickets" },
    { key: "account", label: t("panel.account"), icon: User, href: "/account" },
  ];

  const hasPlugins = serverFeatures?.includes("minecraft_plugins") ?? false;
  const hasMods = serverFeatures?.includes("minecraft_mods") ?? false;

  const NAV_SERVER = [
    { key: "console", label: t("server.console"), icon: Terminal },
    { key: "files", label: t("server.files"), icon: FolderOpen },
    ...(hasPlugins ? [{ key: "plugins", label: t("server.plugins"), icon: Package }] : []),
    ...(hasMods ? [{ key: "mods", label: t("server.mods"), icon: Box }] : []),
    { key: "databases", label: t("server.databases"), icon: Database },
    { key: "schedules", label: t("server.schedules"), icon: Clock },
    { key: "users", label: t("server.users"), icon: Users },
    { key: "backups", label: t("server.backups"), icon: Archive },
    { key: "network", label: t("server.network"), icon: Globe },
    { key: "settings", label: t("server.settings"), icon: Settings },
    { key: "activity", label: t("server.activity"), icon: Activity },
  ];

  return (
    <Sidebar collapsible="icon" className="border-r border-sidebar-border bg-sidebar">
      <SidebarHeader className="p-0">
        <div className="group-data-[collapsible=icon]:hidden flex items-center justify-between border-b border-sidebar-border px-4 py-3.5">
          <Link href="/" className="text-[17px] font-bold tracking-tight text-foreground truncate">
            {panelName}
          </Link>
          <ModeToggle className="h-8 w-8 rounded-lg" />
        </div>

        <div className="hidden group-data-[collapsible=icon]:flex justify-center py-2">
          <DropdownMenu>
            <DropdownMenuTrigger className="flex h-8 w-8 items-center justify-center rounded-lg text-xs font-semibold text-foreground transition-colors hover:bg-sidebar-accent overflow-hidden">
              {avatarImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={avatarImage} alt={user?.name ?? "avatar"} className="h-8 w-8 rounded-lg object-cover" />
              ) : (
                <DitherAvatar name={user?.name ?? "?"} className="h-8 w-8 rounded-lg overflow-hidden" />
              )}
            </DropdownMenuTrigger>
            <DropdownMenuContent side="right" align="start" className="w-48 rounded-xl border border-border bg-card p-1">
              {user?.role === "admin" && (
                <DropdownMenuItem
                  onClick={() => router.push("/admin" as never)}
                  className="flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground focus:bg-muted focus:text-foreground"
                >
                  <ShieldCheck className="h-4 w-4" />
                  {tc("adminPanel")}
                </DropdownMenuItem>
              )}
              {user?.role === "admin" && <DropdownMenuSeparator className="my-1 border-border" />}
              <DropdownMenuItem
                onClick={handleLogout}
                className="flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground focus:bg-muted focus:text-foreground"
              >
                <LogOut className="h-4 w-4" />
                {tc("signOut")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <div className="group-data-[collapsible=icon]:hidden px-2 py-2">
          <DropdownMenu>
            <DropdownMenuTrigger className="flex w-full items-center gap-2 rounded-[10px] px-2.5 py-2 transition-colors hover:bg-sidebar-accent">
              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-muted text-xs font-semibold text-foreground overflow-hidden">
                {avatarImage ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={avatarImage} alt={user?.name ?? "avatar"} className="h-6 w-6 rounded-md object-cover" />
                ) : (
                  <DitherAvatar name={user?.name ?? "?"} className="h-6 w-6 rounded-md overflow-hidden" />
                )}
              </div>
              <div className="min-w-0 flex-1 text-left">
                <p className="truncate text-sm font-medium text-foreground">{user?.name ?? "-"}</p>
              </div>
              {billingConfig?.enabled && wallet && (
                <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-foreground leading-none">
                  {formatCurrency(wallet.balanceCents, wallet.currency)}
                </span>
              )}
            </DropdownMenuTrigger>
            <DropdownMenuContent side="right" align="start" className="w-52 rounded-xl border border-border bg-card p-1">
              {user?.role === "admin" && (
                <DropdownMenuItem
                  onClick={() => router.push("/admin" as never)}
                  className="flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground focus:bg-muted focus:text-foreground"
                >
                  <ShieldCheck className="h-4 w-4" />
                  {tc("adminPanel")}
                </DropdownMenuItem>
              )}
              {user?.role === "admin" && <DropdownMenuSeparator className="my-1 border-border" />}
              <DropdownMenuItem
                onClick={handleLogout}
                className="flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground focus:bg-muted focus:text-foreground"
              >
                <LogOut className="h-4 w-4" />
                {tc("signOut")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </SidebarHeader>

      <SidebarContent className="px-2 py-1">
        {isServerPage ? (
          <SidebarGroup className="p-0">
            {state === "expanded" && (
              <Link
                href="/"
                className="mb-1 flex items-center gap-1.5 px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                {t("panel.allServers")}
              </Link>
            )}
            <SidebarGroupContent>
              <SidebarMenu>
                {NAV_SERVER.map((item) => (
                  <SidebarMenuItem key={item.key}>
                    <SidebarMenuButton
                      render={
                        <Link
                          href={
                            item.key === "console"
                              ? (`/servers/${serverId}` as never)
                              : (`/servers/${serverId}/${item.key}` as never)
                          }
                        />
                      }
                      isActive={item.key === activeServerTab}
                      tooltip={item.label}
                      className="h-auto gap-2.5 rounded-[10px] px-3 py-2 text-sm transition-colors duration-150 data-[active=true]:bg-primary/12 data-[active=true]:text-primary data-[active=true]:font-medium"
                    >
                      <item.icon className="h-4 w-4" />
                      {item.label}
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ) : (
          <SidebarGroup className="p-0">
            <SidebarGroupContent>
              <SidebarMenu>
                {NAV_PRIMARY.map((item) => (
                  <SidebarMenuItem key={item.key}>
                    <SidebarMenuButton
                      render={<Link href={item.href as never} />}
                      isActive={
                        item.key === "servers"
                          ? pathname === "/"
                          : item.key === "shop"
                            ? pathname === "/billing" ||
                              (pathname.startsWith("/billing/") && !pathname.startsWith("/billing/wallet"))
                            : pathname.startsWith(item.href)
                      }
                      tooltip={item.label}
                      className="h-auto gap-2.5 rounded-[10px] px-3 py-2 text-sm transition-colors duration-150 data-[active=true]:bg-primary/12 data-[active=true]:text-primary data-[active=true]:font-medium"
                    >
                      <item.icon className="h-4 w-4" />
                      {item.label}
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}
        {!isServerPage && userPluginNav.length > 0 && (
          <SidebarGroup className="mt-2 p-0">
            <p className="group-data-[collapsible=icon]:hidden px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/70">
              Ekstensi
            </p>
            <SidebarGroupContent>
              <SidebarMenu>
                {userPluginNav.map((plg) => (
                  <SidebarMenuItem key={`plg-${plg.id}`}>
                    <SidebarMenuButton
                      render={<Link href={plg.userHref as never} />}
                      isActive={pathname === plg.userHref}
                      tooltip={`${plg.label} (${plg.ecosystem})`}
                      className="h-auto gap-2.5 rounded-[10px] px-3 py-2 text-sm transition-colors duration-150 data-[active=true]:bg-primary/12 data-[active=true]:text-primary data-[active=true]:font-medium"
                    >
                      <Plug className="h-4 w-4 shrink-0" />
                      <span className="truncate">{plg.label}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}
      </SidebarContent>

      <div className="p-2">
        <div className="hidden group-data-[collapsible=icon]:flex justify-center py-2">
          <SidebarTrigger className="text-muted-foreground hover:text-foreground" />
        </div>
        <div className="group-data-[collapsible=icon]:hidden rounded-xl border border-border/80 bg-card/80 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="h-2 w-2 rounded-full bg-emerald-400 shrink-0" />
              <span className="truncate text-xs font-semibold text-foreground">{panelName}</span>
            </div>
            <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground">
              {process.env.NODE_ENV === "development"
                ? "dev"
                : process.env.NEXT_PUBLIC_APP_VERSION ?? "v2"}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 pt-0.5 border-t border-border/60">
            <Link
              href={"/status" as never}
              className="text-[11px] font-medium text-muted-foreground hover:text-primary transition-colors"
            >
              Status Layanan
            </Link>
            <SidebarTrigger className="h-6 w-6 text-muted-foreground hover:text-foreground" />
          </div>
        </div>
      </div>
    </Sidebar>
  );
}
