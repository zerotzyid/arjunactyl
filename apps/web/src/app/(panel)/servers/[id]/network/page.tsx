"use client";

import { useEffect, useState } from "react";
import { use } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Globe, Copy, Star, Trash2, Loader2, Plus } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { orpc, queryClient } from "@/utils/orpc";
import { authClient } from "@/lib/auth-client";
import Loader from "@/components/loader";

function StatRow({
  icon: Icon,
  label,
  children,
}: {
  icon: LucideIcon;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col border-b border-border last:border-b-0">
      <div className="flex flex-col gap-1.5 px-4 pt-3 pb-2.5">
        <div className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-widest text-muted-foreground">
          <Icon className="h-3 w-3" />
          {label}
        </div>
        {children}
      </div>
    </div>
  );
}

export default function NetworkPage({ params }: { params: Promise<{ id: string }> }) {
  const t = useTranslations("panel.network");
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const { id } = use(params);
  const [subdomainInput, setSubdomainInput] = useState("");

  const { data: domains = [] } = useQuery({
    ...orpc.cloudflare.listServerDomains.queryOptions({ input: { serverId: id } }),
    enabled: Boolean(session),
  });

  const createDomainMut = useMutation(
    orpc.cloudflare.createSubdomain.mutationOptions({
      onSuccess: (res) => {
        toast.success(`Subdomain ${res.fullDomain} berhasil dibuat!`);
        setSubdomainInput("");
        void queryClient.invalidateQueries({
          queryKey: orpc.cloudflare.listServerDomains.queryKey({ input: { serverId: id } }),
        });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  const deleteDomainMut = useMutation(
    orpc.cloudflare.deleteSubdomain.mutationOptions({
      onSuccess: () => {
        toast.success("Subdomain dihapus");
        void queryClient.invalidateQueries({
          queryKey: orpc.cloudflare.listServerDomains.queryKey({ input: { serverId: id } }),
        });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  useEffect(() => {
    if (!isPending && !session) router.replace("/login");
  }, [isPending, session, router]);

  const { data: server, isPending: serverPending } = useQuery(
    orpc.servers.get.queryOptions({ input: { id } }),
  );

  if (isPending || !session) return <Loader />;

  const alloc = server?.allocation as { ip: string; ipAlias: string | null; port: number } | null | undefined;
  const allocations = (server?.allocations ?? []) as { id: string; ip: string; ipAlias: string | null; port: number }[];
  const sorted = [...allocations].sort((a, b) =>
    Number(!!alloc && a.ip === alloc.ip && a.port === alloc.port ? 0 : 1) -
    Number(!!alloc && b.ip === alloc.ip && b.port === alloc.port ? 0 : 1),
  );

  function copy(text: string) {
    void navigator.clipboard.writeText(text);
  }

  return (
    <>
      <div className="flex flex-1 flex-col gap-3 overflow-auto px-4 py-4 md:flex-row md:overflow-hidden">
        <div className="flex flex-1 flex-col overflow-hidden rounded-xl border border-border bg-card">
          <div className="grid grid-cols-[32px_1fr_100px_120px] border-b border-border bg-muted/40 px-4 py-2.5">
            <span />
            <span className="text-xs font-medium text-muted-foreground">{t("colIp")}</span>
            <span className="text-xs font-medium text-muted-foreground">{t("colPort")}</span>
            <span className="text-xs font-medium text-muted-foreground">{t("colType")}</span>
          </div>
          <div className="flex-1 overflow-y-auto">
            {serverPending ? (
              <div className="flex items-center justify-center py-12 text-sm text-muted-foreground">{t("loading")}</div>
            ) : sorted.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 gap-2">
                <Globe className="h-8 w-8 text-muted-foreground/30" />
                <p className="text-sm text-muted-foreground">{t("noAllocation")}</p>
              </div>
            ) : (
              sorted.map((a) => {
                const isPrimary = !!alloc && a.ip === alloc.ip && a.port === alloc.port;
                const ip = a.ipAlias ?? a.ip;
                return (
                  <div key={a.id} className="grid grid-cols-[32px_1fr_100px_120px] items-center px-4 py-3 hover:bg-muted/40 transition-colors">
                    <span className="flex items-center justify-center">
                      {isPrimary && <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-sm text-foreground">{ip}</span>
                      <button
                        type="button"
                        onClick={() => copy(ip)}
                        className="rounded p-0.5 text-muted-foreground/50 hover:bg-muted hover:text-foreground transition-colors"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <span className="text-sm text-foreground">{a.port}</span>
                    <span>
                      {isPrimary ? (
                        <span className="rounded-full bg-blue-500/10 px-2 py-0.5 text-[11px] font-medium text-blue-600 dark:text-blue-400">
                          {t("typePrimary")}
                        </span>
                      ) : (
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                          {t("typeAdditional")}
                        </span>
                      )}
                    </span>
                  </div>
                );
              })
            )}
          </div>

          {/* Subdomain Otomatis Cloudflare */}
          <div className="mt-4 overflow-hidden rounded-xl border border-border bg-card">
            <div className="border-b border-border px-4 py-3">
              <h2 className="text-xs font-semibold text-foreground">
                Subdomain Otomatis (Cloudflare)
              </h2>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Klaim alamat domain ramah pengguna untuk terhubung ke server ini tanpa mengetik IP &amp; port.
              </p>
            </div>
            <div className="p-4 space-y-3">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={subdomainInput}
                  onChange={(e) => setSubdomainInput(e.target.value.toLowerCase())}
                  placeholder="Contoh: server-ku"
                  className="flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground outline-none placeholder:text-muted-foreground/50 focus:border-ring"
                />
                <button
                  type="button"
                  disabled={createDomainMut.isPending || subdomainInput.trim().length < 3}
                  onClick={() =>
                    createDomainMut.mutate({
                      serverId: id,
                      subdomain: subdomainInput.trim(),
                      proxiedHttp: false,
                    })
                  }
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-foreground px-3 py-1.5 text-xs font-medium text-background hover:opacity-90 disabled:opacity-50"
                >
                  {createDomainMut.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  Klaim Subdomain
                </button>
              </div>

              {domains.length > 0 && (
                <div className="divide-y divide-border rounded-lg border border-border bg-background">
                  {domains.map((dom) => (
                    <div
                      key={dom.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-mono font-medium text-foreground truncate">
                          {dom.fullDomain}
                        </p>
                        <p className="text-[10px] text-muted-foreground">
                          Tipe: {dom.recordType}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard.writeText(dom.fullDomain);
                            toast.success("Domain disalin");
                          }}
                          className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                          title="Salin domain"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={deleteDomainMut.isPending}
                          onClick={() => deleteDomainMut.mutate({ id: dom.id })}
                          className="rounded-md p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          title="Hapus subdomain"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <aside className="flex w-full shrink-0 flex-col overflow-hidden rounded-xl border border-border bg-card md:w-[220px]">
          <div className="overflow-y-auto">
            <StatRow icon={Globe} label={t("statPrimary")}>
              <span className="text-sm font-semibold text-foreground leading-snug">
                {alloc ? `${alloc.ipAlias ?? alloc.ip}:${alloc.port}` : "-"}
              </span>
            </StatRow>
            <StatRow icon={Globe} label={t("statAllocations")}>
              <span className="text-xl font-bold text-foreground">{sorted.length}</span>
            </StatRow>
            <StatRow icon={Globe} label={t("statNote")}>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {t("statNoteText")}
              </p>
            </StatRow>
          </div>
        </aside>
      </div>
    </>
  );
}
