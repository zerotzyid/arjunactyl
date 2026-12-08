"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import { Server, Wallet, Globe, LifeBuoy, User } from "lucide-react";
import { orpc } from "@/utils/orpc";
import { authClient } from "@/lib/auth-client";

export function MobileBottomNav() {
  const pathname = usePathname();
  const t = useTranslations("nav.mobile");
  const { data: session } = authClient.useSession();
  const { data: billingConfig } = useQuery({
    ...orpc.billing.getConfig.queryOptions(),
    enabled: !!session,
  });

  // Hidden inside individual server detail routes (where segmented tabs take focus)
  if (pathname.startsWith("/servers/")) return null;

  const items = [
    {
      key: "servers",
      label: t("servers"),
      href: "/",
      icon: Server,
      active: pathname === "/",
    },
    {
      key: "domains",
      label: "Domain",
      href: "/domains",
      icon: Globe,
      active: pathname.startsWith("/domains"),
    },
    {
      key: "billing",
      label: billingConfig?.enabled ? t("shop") : t("wallet"),
      href: billingConfig?.enabled ? "/billing" : "/billing/wallet",
      icon: Wallet,
      active: pathname.startsWith("/billing"),
    },
    {
      key: "tickets",
      label: "Tiket",
      href: "/tickets",
      icon: LifeBuoy,
      active: pathname.startsWith("/tickets"),
    },
    {
      key: "account",
      label: t("account"),
      href: "/account",
      icon: User,
      active: pathname.startsWith("/account"),
    },
  ];

  return (
    <div className="px-2.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1 lg:hidden">
      <nav
        aria-label="Navigasi utama"
        className="flex items-stretch rounded-2xl border border-border/80 bg-card/90 p-1 shadow-lg backdrop-blur-xl"
      >
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.key}
              href={item.href as never}
              aria-current={item.active ? "page" : undefined}
              className={`flex min-h-[46px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[10px] font-semibold transition-all duration-150 ${
                item.active
                  ? "bg-primary/14 text-primary"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="h-[18px] w-[18px]" strokeWidth={item.active ? 2.2 : 1.75} />
              <span className="truncate max-w-full">{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
