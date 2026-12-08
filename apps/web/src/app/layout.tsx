import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { getLocale, getMessages } from "next-intl/server";

import "../index.css";
import Providers from "@/components/providers";
import { getInstanceSettings } from "@/lib/instance-settings";
import { buildSiteMetadata } from "@/lib/seo";

const plusJakartaSans = Plus_Jakarta_Sans({
  variable: "--font-plus-jakarta-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

export async function generateViewport(): Promise<Viewport> {
  const { themeColor } = await getInstanceSettings();
  return {
    themeColor: themeColor || "#0A0A0A",
  };
}

export async function generateMetadata(): Promise<Metadata> {
  return buildSiteMetadata();
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await getLocale();
  const messages = await getMessages();
  const { themeColor } = await getInstanceSettings();

  const customThemeStyle =
    themeColor && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(themeColor.trim())
      ? ({ "--info": themeColor.trim(), "--ring": themeColor.trim(), "--chart-1": themeColor.trim() } as React.CSSProperties)
      : undefined;

  return (
    <html
      lang={locale}
      suppressHydrationWarning
      className={`${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
      style={customThemeStyle}
    >
      <body className="font-sans antialiased bg-background text-foreground">
        <Providers locale={locale} messages={messages}>
          {children}
        </Providers>
      </body>
    </html>
  );
}
