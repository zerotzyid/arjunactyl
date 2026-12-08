"use client";

import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { KeyRound, Plus, Trash2, Copy, BookOpen } from "lucide-react";
import { orpc, queryClient } from "@/utils/orpc";

const inputCls =
  "w-full rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground outline-none focus:border-ring";

export default function AdminApiKeysPage() {
  const { data: appKeys = [] } = useQuery(
    orpc.roles.listApiKeys.queryOptions({ input: { keyType: "application" } }),
  );
  const [name, setName] = useState("");
  const [newToken, setNewToken] = useState<string | null>(null);

  const createMut = useMutation(
    orpc.roles.createApiKey.mutationOptions({
      onSuccess: (res) => {
        setNewToken(res.token);
        setName("");
        toast.success("Application API Key dibuat! Salin sekarang.");
        void queryClient.invalidateQueries({
          queryKey: orpc.roles.listApiKeys.queryKey({ input: { keyType: "application" } }),
        });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  const deleteMut = useMutation(
    orpc.roles.deleteApiKey.mutationOptions({
      onSuccess: () => {
        toast.success("API Key dihapus");
        void queryClient.invalidateQueries({
          queryKey: orpc.roles.listApiKeys.queryKey({ input: { keyType: "application" } }),
        });
      },
    }),
  );

  return (
    <div className="flex-1 overflow-auto px-4 py-5 md:px-6">
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex items-center gap-2.5">
          <KeyRound className="h-5 w-5 text-primary" />
          <div>
            <h1 className="text-base font-semibold text-foreground">
              Pterodactyl-Style REST API &amp; Application Keys
            </h1>
            <p className="text-xs text-muted-foreground">
              Kelola Application API Key (<code>ptla_...</code>) untuk integrasi WHMCS, bot billing, atau skrip eksternal.
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <h2 className="text-sm font-semibold text-foreground">Buat Application API Key</h2>
          {newToken && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs">
              <code className="break-all text-emerald-300">{newToken}</code>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(newToken);
                  toast.success("Token disalin");
                }}
                className="shrink-0 rounded bg-emerald-500/20 px-2 py-1 text-emerald-200"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          <div className="flex gap-2">
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Deskripsi Key (mis. WHMCS Production)" className={inputCls} />
            <button
              type="button"
              disabled={createMut.isPending || name.trim().length < 2}
              onClick={() => createMut.mutate({ name, keyType: "application", permissions: ["*"], allowedIps: [] })}
              className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-foreground px-3 py-1.5 text-xs font-medium text-background disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" /> Generate
            </button>
          </div>

          {appKeys.length > 0 && (
            <div className="divide-y divide-border rounded-lg border border-border bg-background">
              {appKeys.map((k) => (
                <div key={k.id} className="flex items-center justify-between px-3 py-2 text-xs">
                  <div>
                    <p className="font-medium text-foreground">{k.name}</p>
                    <p className="text-[11px] font-mono text-muted-foreground">{k.keyPrefix}...</p>
                  </div>
                  <button type="button" onClick={() => deleteMut.mutate({ id: k.id })} className="p-1 text-muted-foreground hover:text-destructive">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <BookOpen className="h-4 w-4 text-primary" /> Referensi Endpoint Kompatibel Pterodactyl
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px]">
            <div className="rounded-lg border border-border bg-background p-3 space-y-1">
              <p className="font-semibold text-primary">Application API (ptla_)</p>
              <p><code>GET / POST /api/application/users</code></p>
              <p><code>GET / PATCH / DELETE /api/application/users/:id</code></p>
              <p><code>GET / POST /api/application/servers</code></p>
              <p><code>POST /api/application/servers/:id/suspend|unsuspend|reinstall</code></p>
              <p><code>GET /api/application/nodes|locations|nests</code></p>
            </div>
            <div className="rounded-lg border border-border bg-background p-3 space-y-1">
              <p className="font-semibold text-emerald-400">Client API (ptlc_)</p>
              <p><code>GET /api/client</code></p>
              <p><code>GET /api/client/account</code></p>
              <p><code>GET /api/client/servers/:uuid/resources</code></p>
              <p><code>POST /api/client/servers/:uuid/power</code></p>
              <p><code>POST /api/client/servers/:uuid/command</code></p>
              <p><code>GET / POST /api/client/servers/:uuid/files/list|contents|write|delete</code></p>
            </div>
            <div className="rounded-lg border border-border bg-background p-3 space-y-1">
              <p className="font-semibold text-amber-400">Reseller API (arj_)</p>
              <p><code>GET /api/reseller/balance</code></p>
              <p><code>GET / POST /api/reseller/servers</code></p>
              <p><code>POST /api/reseller/users</code> (sub-user di bawah level)</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
