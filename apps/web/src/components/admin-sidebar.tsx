"use client";

import { usePathname, useRouter } from "next/navigation";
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
} from "@struxa/ui/components/sidebar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@struxa/ui/components/dropdown-menu";
import {
  LayoutDashboard,
  Server,
  Package,
  Database,
  Monitor,
  Users,
  Settings2,
  LogOut,
  ChevronLeft,
  Activity,
  CreditCard,
  Plug,
  Bot,
  LifeBuoy,
  Sparkles,
  Globe,
  Workflow,
  Shield,
  LayoutTemplate,
  ShoppingBag,
  KeyRound,
} from "lucide-react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { orpc } from "@/utils/orpc";
import { authClient } from "@/lib/auth-client";
import { DitherAvatar } from "@struxa/ui/components/dither-kit/avatar";
import { ModeToggle } from "./mode-toggle";

export function AdminSidebar() {
  const t = useTranslations("nav.admin");
  const tc = useTranslations("common");
  const pathname = usePathname();
  const router = useRouter();
  const { data: session } = authClient.useSession();
  const { data: branding } = useQuery(orpc.settings.getBranding.queryOptions());
  const { data: pluginNav = [] } = useQuery({
    ...orpc.plugins.listNavigation.queryOptions(),
    enabled: Boolean(session),
  });
  const adminPluginNav = pluginNav.filter((p) => p.adminSidebar);
  const panelName = branding?.appName || "arjunactyl";
  const user = session?.user;
  const avatarImage = user?.image ?? null;

  async function handleLogout() {
    await authClient.signOut();
    router.push("/login");
  }

  function isActive(href: string) {
    if (href === "/admin") return pathname === "/admin";
    return pathname.startsWith(href);
  }

  const NAV_ITEMS = [
    { key: "dashboard", label: t("dashboard"), icon: LayoutDashboard, href: "/admin" },
    { key: "nodes", label: t("nodes"), icon: Server, href: "/admin/nodes" },
    { key: "nests", label: t("nestsAndEggs"), icon: Package, href: "/admin/nests" },
    { key: "database-hosts", label: t("databaseHosts"), icon: Database, href: "/admin/database-hosts" },
    { key: "servers", label: t("servers"), icon: Monitor, href: "/admin/servers" },
    { key: "users", label: t("users"), icon: Users, href: "/admin/users" },
    { key: "billing", label: t("billing"), icon: CreditCard, href: "/admin/billing" },
    { key: "landing", label: "Landing Page", icon: LayoutTemplate, href: "/admin/landing" },
    { key: "domains", label: "Subdomain", icon: Globe, href: "/admin/domains" },
    { key: "roles", label: "Multi-Role", icon: Shield, href: "/admin/roles" },
    { key: "api-keys", label: "API Keys", icon: KeyRound, href: "/admin/api-keys" },
    { key: "plugins", label: "Plugin", icon: Plug, href: "/admin/plugins" },
    { key: "integrations", label: "Integrasi", icon: Workflow, href: "/admin/integrations" },
    { key: "telegram", label: "Bot Telegram", icon: Bot, href: "/admin/telegram" },
    { key: "ai", label: "AI Support", icon: Sparkles, href: "/admin/ai" },
    { key: "tickets", label: "Tiket", icon: LifeBuoy, href: "/admin/tickets" },
    { key: "activity", label: t("activity"), icon: Activity, href: "/admin/activity" },
    { key: "settings", label: t("settings"), icon: Settings2, href: "/admin/settings" },
  ];

  return (
    <Sidebar collapsible="icon" className="border-r border-sidebar-border bg-sidebar">
      <SidebarHeader className="p-0">
        <div className="group-data-[collapsible=icon]:hidden flex items-center justify-between border-b border-sidebar-border px-4 py-3.5">
          <Link href="/admin" className="text-[17px] font-bold tracking-tight text-foreground truncate">
            {panelName}
          </Link>
          <ModeToggle className="h-8 w-8 rounded-lg" />
        </div>

        <div className="hidden group-data-[collapsible=icon]:flex justify-center py-2">
          <DropdownMenu>
            <DropdownMenuTrigger className="flex h-8 w-8 items-center justify-center rounded-lg bg-muted text-xs font-semibold text-foreground transition-colors hover:bg-sidebar-accent overflow-hidden">
              {avatarImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={avatarImage} alt={user?.name ?? "avatar"} className="h-8 w-8 object-cover" />
              ) : (
                <DitherAvatar name={user?.name ?? "?"} className="h-8 w-8" />
              )}
            </DropdownMenuTrigger>
            <DropdownMenuContent side="right" align="start" className="w-48 rounded-xl border border-border bg-card p-1">
              <DropdownMenuItem
                onClick={() => router.push("/" as never)}
                className="flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground focus:bg-muted focus:text-foreground"
              >
                <ChevronLeft className="h-4 w-4" />
                {tc("backToPanel")}
              </DropdownMenuItem>
              <DropdownMenuSeparator className="my-1 border-border" />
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
                  <img src={avatarImage} alt={user?.name ?? "avatar"} className="h-6 w-6 object-cover" />
                ) : (
                  <DitherAvatar name={user?.name ?? "?"} className="h-6 w-6" />
                )}
              </div>
              <div className="min-w-0 flex-1 text-left">
                <p className="truncate text-sm font-medium text-foreground">{user?.name ?? "-"}</p>
              </div>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="right" align="start" className="w-52 rounded-xl border border-border bg-card p-1">
              <DropdownMenuItem
                onClick={() => router.push("/" as never)}
                className="flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground focus:bg-muted focus:text-foreground"
              >
                <ChevronLeft className="h-4 w-4" />
                {tc("backToPanel")}
              </DropdownMenuItem>
              <DropdownMenuSeparator className="my-1 border-border" />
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

      <SidebarContent className="px-2 py-2 space-y-3">
        <SidebarGroup className="p-0">
          <p className="group-data-[collapsible=icon]:hidden px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/70">
            Infrastruktur
          </p>
          <SidebarGroupContent>
            <SidebarMenu>
              {NAV_ITEMS.slice(0, 5).map((item) => (
                <SidebarMenuItem key={item.key}>
                  <SidebarMenuButton
                    render={<Link href={item.href as never} />}
                    isActive={isActive(item.href)}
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

        <SidebarGroup className="p-0">
          <p className="group-data-[collapsible=icon]:hidden px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/70">
            Bisnis, Plugin &amp; Sistem
          </p>
          <SidebarGroupContent>
            <SidebarMenu>
              {NAV_ITEMS.slice(5).map((item) => (
                <SidebarMenuItem key={item.key}>
                  <SidebarMenuButton
                    render={<Link href={item.href as never} />}
                    isActive={isActive(item.href)}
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

        {adminPluginNav.length > 0 && (
          <SidebarGroup className="p-0">
            <p className="group-data-[collapsible=icon]:hidden px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/70">
              Plugin Ekstensi
            </p>
            <SidebarGroupContent>
              <SidebarMenu>
                {adminPluginNav.map((plg) => (
                  <SidebarMenuItem key={`plg-${plg.id}`}>
                    <SidebarMenuButton
                      render={<Link href={plg.adminHref as never} />}
                      isActive={pathname === plg.adminHref}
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
              href={"/" as never}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-primary transition-colors"
            >
              <ChevronLeft className="h-3 w-3" /> Panel User
            </Link>
            <SidebarTrigger className="h-6 w-6 text-muted-foreground hover:text-foreground" />
          </div>
        </div>
      </div>
    </Sidebar>
  );
}
