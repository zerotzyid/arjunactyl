import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { unstable_noStore as noStore } from "next/cache";
import { eq } from "drizzle-orm";
import { getAuth } from "@struxa/auth";
import { db, settings } from "@struxa/db";

async function guestsShouldSeeLanding(): Promise<boolean> {
  noStore();
  try {
    const row = await db.query.settings.findFirst({
      where: eq(settings.key, "landing_config"),
    });
    if (!row?.value) return false;
    const cfg = JSON.parse(row.value) as { enabled?: boolean; useAsHomeForGuests?: boolean };
    return Boolean(cfg.enabled && cfg.useAsHomeForGuests);
  } catch {
    return false;
  }
}

/**
 * Server-side guard: pengunjung yang belum login langsung dialihkan ke /login
 * (atau /landing untuk halaman utama jika landing diaktifkan admin).
 */
export async function requireSessionOrRedirect() {
  noStore();
  const h = await headers();
  const auth = await getAuth();
  const session = await auth.api.getSession({ headers: h });
  if (session) return session;

  const pathname = h.get("x-pathname") ?? "/";
  if (pathname === "/" && (await guestsShouldSeeLanding())) {
    redirect("/landing" as never);
  }
  const next = pathname !== "/" ? `?next=${encodeURIComponent(pathname)}` : "";
  redirect(`/login${next}` as never);
}
