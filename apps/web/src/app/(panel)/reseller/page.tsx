"use client";

import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Briefcase,
  Server,
  Users,
  KeyRound,
  Plus,
  Trash2,
  Copy,
  Loader2,
} from "lucide-react";
import { orpc, queryClient } from "@/utils/orpc";

const inputCls =
  "w-full rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground outline-none placeholder:text-muted-foreground/50 focus:border-ring";

export default function ResellerPage() {
  const { data: profile, isLoading } = useQuery(orpc.roles.getMyProfile.queryOptions());
  const perms = profile?.permissions ?? [];
  const isAdmin = profile?.role === "admin";
  const canCreateServer = isAdmin || perms.includes("server.create") || perms.includes("reseller.panel");
  const canManageUsers = isAdmin || perms.includes("users.create_below");
  const canResellerApi = isAdmin || perms.includes("reseller.api");

  const [tab, setTab] = useState<"server" | "users" | "api">("server");

  // Create Server State
  const { data: nests = [] } = useQuery(orpc.nests.list.queryOptions());
  const [nestId, setNestId] = useState("");
  const activeNestId = nestId || nests[0]?.id || "";
  const { data: nestEggs = [] } = useQuery({
    ...orpc.eggs.listByNest.queryOptions({ input: { nestId: activeNestId } }),
    enabled: Boolean(activeNestId),
  });
  const { data: subUsers = [] } = useQuery({
    ...orpc.roles.listSubUsers.queryOptions(),
    enabled: canManageUsers,
  });
  const [srvName, setSrvName] = useState("");
  const [eggId, setEggId] = useState("");
  const [targetUserId, setTargetUserId] = useState("");
  const [ramMb, setRamMb] = useState(1024);
  const [diskMb, setDiskMb] = useState(5120);
  const [cpuPct, setCpuPct] = useState(100);
  const [creatingSrv, setCreatingSrv] = useState(false);

  // Sub-user State
  const { data: belowRoles = [] } = useQuery({
    ...orpc.roles.getRolesBelow.queryOptions(),
    enabled: canManageUsers,
  });
  const [uName, setUName] = useState("");
  const [uEmail, setUEmail] = useState("");
  const [uPassword, setUPassword] = useState("");
  const [uRoleSlug, setURoleSlug] = useState("user");

  const createSubUserMut = useMutation(
    orpc.roles.createSubUser.mutationOptions({
      onSuccess: () => {
        toast.success("Sub-user berhasil dibuat");
        setUName("");
        setUEmail("");
        setUPassword("");
        void queryClient.invalidateQueries({ queryKey: orpc.roles.listSubUsers.queryKey() });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  // API Keys State
  const { data: keys = [] } = useQuery({
    ...orpc.roles.listApiKeys.queryOptions({ input: { keyType: "reseller" } }),
    enabled: canResellerApi,
  });
  const [keyName, setKeyName] = useState("");
  const [newToken, setNewToken] = useState<string | null>(null);

  const createKeyMut = useMutation(
    orpc.roles.createApiKey.mutationOptions({
      onSuccess: (res) => {
        setNewToken(res.token);
        setKeyName("");
        toast.success("Reseller API Key dibuat! Salin sekarang, hanya tampil 1 kali.");
        void queryClient.invalidateQueries({
          queryKey: orpc.roles.listApiKeys.queryKey({ input: { keyType: "reseller" } }),
        });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  const deleteKeyMut = useMutation(
    orpc.roles.deleteApiKey.mutationOptions({
      onSuccess: () => {
        toast.success("API Key dihapus");
        void queryClient.invalidateQueries({
          queryKey: orpc.roles.listApiKeys.queryKey({ input: { keyType: "reseller" } }),
        });
      },
    }),
  );

  async function handleQuickCreateServer() {
    if (!srvName.trim() || !eggId) {
      toast.error("Nama server dan Egg wajib dipilih.");
      return;
    }
    setCreatingSrv(true);
    try {
      const apiKeyRes = await createKeyMut.mutateAsync({
        name: `auto-web-${Date.now()}`,
        keyType: "reseller",
        permissions: ["server.create"],
        allowedIps: [],
      });
      const res = await fetch("/api/reseller/servers", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKeyRes.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: srvName.trim(),
          egg_id: eggId,
          ...(targetUserId ? { target_user_id: targetUserId } : {}),
          memory_mb: ramMb,
          disk_mb: diskMb,
          cpu_percent: cpuPct,
        }),
      });
      await deleteKeyMut.mutateAsync({ id: apiKeyRes.id }).catch(() => {});
      const data = (await res.json()) as { ok?: boolean; uuid?: string; errors?: Array<{ detail?: string }> };
      if (!res.ok) throw new Error(data.errors?.[0]?.detail || "Gagal membuat server");
      toast.success(`Server berhasil dibuat (UUID: ${data.uuid})`);
      setSrvName("");
      setNewToken(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal membuat server");
    } finally {
      setCreatingSrv(false);
    }
  }

  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center text-xs text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin mr-2" /> Memuat akses role...
      </div>
    );
  }

  if (!canCreateServer && !canManageUsers && !canResellerApi) {
    return (
      <div className="flex-1 p-6">
        <div className="mx-auto max-w-xl rounded-xl border border-border bg-card p-6 text-center space-y-2">
          <h1 className="text-sm font-semibold text-foreground">Akses Reseller Tidak Tersedia</h1>
          <p className="text-xs text-muted-foreground">
            Role kamu saat ini ({profile?.roleName}) belum memiliki izin Reseller. Hubungi admin untuk upgrade role.
          </p>
        </div>
      </div>
    );
  }

  const allEggs = nestEggs.map((e) => ({ id: e.id, label: e.name }));

  return (
    <div className="flex-1 overflow-auto px-4 py-5 md:px-6">
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Briefcase className="h-5 w-5 text-primary" />
            <div>
              <h1 className="text-base font-semibold text-foreground">
                Portal Reseller ({profile?.roleName})
              </h1>
              <p className="text-xs text-muted-foreground">
                Level Hierarki: {profile?.hierarchyLevel} · Buat server cepat, kelola sub-user, dan gunakan Reseller API.
              </p>
            </div>
          </div>
        </div>

        <div className="flex gap-2 border-b border-border overflow-x-auto">
          {canCreateServer && (
            <button
              type="button"
              onClick={() => setTab("server")}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 -mb-px ${
                tab === "server" ? "border-foreground text-foreground" : "border-transparent text-muted-foreground"
              }`}
            >
              <Server className="h-3.5 w-3.5" /> Create Server
            </button>
          )}
          {canManageUsers && (
            <button
              type="button"
              onClick={() => setTab("users")}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 -mb-px ${
                tab === "users" ? "border-foreground text-foreground" : "border-transparent text-muted-foreground"
              }`}
            >
              <Users className="h-3.5 w-3.5" /> Sub-User ({subUsers.length})
            </button>
          )}
          {canResellerApi && (
            <button
              type="button"
              onClick={() => setTab("api")}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 -mb-px ${
                tab === "api" ? "border-foreground text-foreground" : "border-transparent text-muted-foreground"
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" /> Reseller API
            </button>
          )}
        </div>

        {tab === "server" && canCreateServer && (
          <div className="rounded-xl border border-border bg-card p-4 space-y-4">
            <h2 className="text-sm font-semibold text-foreground">Buat Server Baru (Mode Reseller)</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">Nama Server</label>
                <input type="text" value={srvName} onChange={(e) => setSrvName(e.target.value)} placeholder="Server Klien #1" className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">Nest</label>
                <select
                  value={activeNestId}
                  onChange={(e) => {
                    setNestId(e.target.value);
                    setEggId("");
                  }}
                  className={inputCls}
                >
                  {nests.map((n) => (
                    <option key={n.id} value={n.id}>{n.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">Egg / Runtime</label>
                <select value={eggId} onChange={(e) => setEggId(e.target.value)} className={inputCls}>
                  <option value="">-- Pilih Egg --</option>
                  {allEggs.map((e) => (
                    <option key={e.id} value={e.id}>{e.label}</option>
                  ))}
                </select>
              </div>
              {canManageUsers && (
                <div>
                  <label className="block text-[11px] text-muted-foreground mb-1">Pemilik Server (Opsional)</label>
                  <select value={targetUserId} onChange={(e) => setTargetUserId(e.target.value)} className={inputCls}>
                    <option value="">Akun Saya Sendiri</option>
                    {subUsers.map((u) => (
                      <option key={u.id} value={u.id}>{u.name} ({u.email})</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] text-muted-foreground mb-1">RAM (MB)</label>
                  <input type="number" value={ramMb} onChange={(e) => setRamMb(Number(e.target.value) || 512)} className={inputCls} />
                </div>
                <div>
                  <label className="block text-[11px] text-muted-foreground mb-1">Disk (MB)</label>
                  <input type="number" value={diskMb} onChange={(e) => setDiskMb(Number(e.target.value) || 1024)} className={inputCls} />
                </div>
                <div>
                  <label className="block text-[11px] text-muted-foreground mb-1">CPU (%)</label>
                  <input type="number" value={cpuPct} onChange={(e) => setCpuPct(Number(e.target.value) || 100)} className={inputCls} />
                </div>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                disabled={creatingSrv || !srvName.trim() || !eggId}
                onClick={() => void handleQuickCreateServer()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-foreground px-4 py-2 text-xs font-medium text-background hover:opacity-90 disabled:opacity-50"
              >
                {creatingSrv && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Deploy Server
              </button>
            </div>
          </div>
        )}

        {tab === "users" && canManageUsers && (
          <div className="space-y-4">
            <div className="rounded-xl border border-border bg-card p-4 space-y-3">
              <h2 className="text-sm font-semibold text-foreground">
                Tambah Sub-User (Hanya Role di Bawah Level {profile?.hierarchyLevel})
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <input type="text" value={uName} onChange={(e) => setUName(e.target.value)} placeholder="Nama lengkap" className={inputCls} />
                <input type="email" value={uEmail} onChange={(e) => setUEmail(e.target.value)} placeholder="Email" className={inputCls} />
                <input type="password" value={uPassword} onChange={(e) => setUPassword(e.target.value)} placeholder="Password (min 8)" className={inputCls} />
                <select value={uRoleSlug} onChange={(e) => setURoleSlug(e.target.value)} className={inputCls}>
                  {belowRoles.map((r) => (
                    <option key={r.slug} value={r.slug}>{r.name} (Lv.{r.hierarchyLevel})</option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={createSubUserMut.isPending || !uName.trim() || !uEmail.trim() || uPassword.length < 8}
                  onClick={() => createSubUserMut.mutate({ name: uName, email: uEmail, password: uPassword, roleSlug: uRoleSlug })}
                  className="inline-flex items-center gap-1 rounded-lg bg-foreground px-3.5 py-1.5 text-xs font-medium text-background disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" /> Buat Sub-User
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-border bg-card p-4">
              <h3 className="text-xs font-semibold text-foreground mb-2">Daftar Sub-User Kamu</h3>
              {subUsers.length === 0 ? (
                <p className="text-xs text-muted-foreground">Belum ada sub-user.</p>
              ) : (
                <div className="divide-y divide-border rounded-lg border border-border bg-background">
                  {subUsers.map((u) => (
                    <div key={u.id} className="flex items-center justify-between px-3 py-2 text-xs">
                      <div>
                        <p className="font-medium text-foreground">{u.name}</p>
                        <p className="text-[11px] text-muted-foreground">{u.email}</p>
                      </div>
                      <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-medium text-primary">
                        {u.role}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === "api" && canResellerApi && (
          <div className="space-y-4">
            <div className="rounded-xl border border-border bg-card p-4 space-y-3">
              <h2 className="text-sm font-semibold text-foreground">Reseller API Keys (Prefix <code>arj_</code>)</h2>
              {newToken && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs">
                  <code className="break-all text-emerald-300">{newToken}</code>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(newToken);
                      toast.success("Token disalin");
                    }}
                    className="shrink-0 rounded bg-emerald-500/20 px-2 py-1 text-[11px] text-emerald-200"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
              <div className="flex gap-2">
                <input type="text" value={keyName} onChange={(e) => setKeyName(e.target.value)} placeholder="Nama API Key (mis. Bot Order WA)" className={inputCls} />
                <button
                  type="button"
                  disabled={createKeyMut.isPending || keyName.trim().length < 2}
                  onClick={() => createKeyMut.mutate({ name: keyName, keyType: "reseller", permissions: ["server.create"], allowedIps: [] })}
                  className="shrink-0 rounded-lg bg-foreground px-3 py-1.5 text-xs font-medium text-background disabled:opacity-50"
                >
                  Buat Key
                </button>
              </div>
              {keys.length > 0 && (
                <div className="divide-y divide-border rounded-lg border border-border bg-background">
                  {keys.map((k) => (
                    <div key={k.id} className="flex items-center justify-between px-3 py-2 text-xs">
                      <div>
                        <p className="font-medium text-foreground">{k.name}</p>
                        <p className="text-[11px] font-mono text-muted-foreground">{k.keyPrefix}...</p>
                      </div>
                      <button type="button" onClick={() => deleteKeyMut.mutate({ id: k.id })} className="p-1 text-muted-foreground hover:text-destructive">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <pre className="overflow-auto rounded-lg border border-border bg-background p-3 text-[11px] text-muted-foreground">
{`POST /api/reseller/servers
Authorization: Bearer arj_...
Content-Type: application/json

{"name": "Server-01", "egg_id": "<EGG_ID>", "memory_mb": 1024, "disk_mb": 5120}`}
              </pre>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
