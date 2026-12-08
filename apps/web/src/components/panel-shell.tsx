"use client";

import { useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Megaphone, X } from "lucide-react";
import { orpc } from "@/utils/orpc";
import { SidebarProvider, SidebarInset, SidebarTrigger } from "@struxa/ui/components/sidebar";
import { PanelSidebar } from "./panel-sidebar";
import { PageTransition } from "./page-transition";
import { MobileBottomNav } from "./mobile-bottom-nav";
import { ModeToggle } from "./mode-toggle";

const AUTH_ROUTES = ["/login", "/register", "/forgot-password"];
const SIDEBAR_STORAGE_KEY = "sidebar:open";

export function PanelShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAuthRoute = AUTH_ROUTES.some((r) => pathname.startsWith(r));
  const isServerDetail = pathname.startsWith("/servers/");

  const [open, setOpen] = useState(true);
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const { data: branding } = useQuery(orpc.settings.getBranding.queryOptions());
  const { data: activeAnnouncements = [] } = useQuery(
    orpc.announcements.getActive.queryOptions(),
  );
  const visibleAnnouncements = activeAnnouncements.filter(
    (a) => !dismissedIds.includes(a.id),
  );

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

  if (isAuthRoute) return <>{children}</>;

  return (
    <SidebarProvider open={open} onOpenChange={handleOpenChange} className="h-svh overflow-hidden">
      <PanelSidebar />
      <SidebarInset className="flex flex-col overflow-hidden bg-background">
        {!isServerDetail && (
          <header className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-border bg-background px-5 lg:hidden">
            <span className="text-[17px] font-bold tracking-tight text-foreground truncate">{branding?.appName || "arjunactyl"}</span>
            <div className="flex items-center gap-2">
              <ModeToggle className="h-11 w-11" />
              <SidebarTrigger className="h-11 w-11 rounded-[10px] border border-border bg-card text-foreground" />
            </div>
          </header>
        )}
        {visibleAnnouncements.length > 0 && (
          <div className="space-y-1 border-b border-border bg-card/80 px-4 py-2">
            {visibleAnnouncements.map((ann) => (
              <div
                key={ann.id}
                className={`flex items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-xs ${
                  ann.tone === "danger"
                    ? "bg-destructive/15 text-destructive"
                    : ann.tone === "warning"
                      ? "bg-amber-500/15 text-amber-300"
                      : ann.tone === "success"
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-primary/15 text-primary"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Megaphone className="h-3.5 w-3.5 shrink-0" />
                  <span className="font-semibold shrink-0">{ann.title}:</span>
                  <span className="truncate">{ann.message}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setDismissedIds((prev) => [...prev, ann.id])}
                  className="shrink-0 opacity-70 hover:opacity-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
        <PageTransition>{children}</PageTransition>
        <MobileBottomNav />
      </SidebarInset>
    </SidebarProvider>
  );
}
