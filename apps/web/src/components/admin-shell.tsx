"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  LayoutDashboard,
  Server,
  CreditCard,
  Sparkles,
  Settings2,
} from "lucide-react";
import { SidebarProvider, SidebarInset, SidebarTrigger } from "@struxa/ui/components/sidebar";
import { orpc } from "@/utils/orpc";
import { AdminSidebar } from "./admin-sidebar";
import { PageTransition } from "./page-transition";
import { ModeToggle } from "./mode-toggle";

const SIDEBAR_STORAGE_KEY = "sidebar:open";

const ADMIN_MOBILE_NAV = [
  { key: "dashboard", label: "Home", href: "/admin", icon: LayoutDashboard },
  { key: "nodes", label: "Nodes", href: "/admin/nodes", icon: Server },
  { key: "billing", label: "Billing", href: "/admin/billing", icon: CreditCard },
  { key: "ai", label: "AI", href: "/admin/ai", icon: Sparkles },
  { key: "settings", label: "Setting", href: "/admin/settings", icon: Settings2 },
];

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(true);
  const { data: branding } = useQuery(orpc.settings.getBranding.queryOptions());
  const panelName = branding?.appName || "arjunactyl";

  useEffect(() => {
    try {
      const saved = localStorage.getItem(SIDEBAR_STORAGE_KEY);
      if (saved !== null) setOpen(saved === "true");
    } catch {}
  }, []);

  function handleOpenChange(value: boolean) {
    setOpen(value);
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, String(value));
    } catch {}
  }

  return (
    <div className="h-svh overflow-hidden">
      <SidebarProvider open={open} onOpenChange={handleOpenChange} className="h-svh overflow-hidden">
        <AdminSidebar />
        <SidebarInset className="flex flex-col overflow-hidden bg-background">
          <div className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-card/70 backdrop-blur-md px-4 lg:hidden">
            <div className="flex items-center gap-2 min-w-0">
              <span className="h-2 w-2 rounded-full bg-primary shrink-0" />
              <span className="text-[16px] font-bold tracking-tight text-foreground truncate">
                {panelName}
              </span>
              <span className="rounded-md bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary shrink-0">
                Admin
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <ModeToggle className="h-9 w-9" />
              <SidebarTrigger className="h-9 w-9 rounded-[10px] border border-border bg-background text-foreground" />
            </div>
          </div>

          <PageTransition>{children}</PageTransition>

          {/* Redesigned Admin Mobile Footer Dock */}
          <div className="px-2.5 pb-2 pt-1 lg:hidden">
            <nav
              aria-label="Navigasi admin"
              className="flex items-stretch rounded-2xl border border-border/80 bg-card/90 p-1 shadow-lg backdrop-blur-xl"
            >
              {ADMIN_MOBILE_NAV.map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === "/admin"
                    ? pathname === "/admin"
                    : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.key}
                    href={item.href as never}
                    className={`flex flex-1 flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold transition-all ${
                      active
                        ? "bg-primary/14 text-primary"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Icon className="h-[18px] w-[18px]" strokeWidth={active ? 2.2 : 1.75} />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>
        </SidebarInset>
      </SidebarProvider>
    </div>
  );
}
