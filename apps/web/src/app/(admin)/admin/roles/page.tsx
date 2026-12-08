"use client";

import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Shield, Plus, Trash2, Loader2, UserCog } from "lucide-react";
import { orpc, queryClient } from "@/utils/orpc";

const inputCls =
  "w-full rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground outline-none placeholder:text-muted-foreground/50 focus:border-ring";

export default function AdminRolesPage() {
  const { data: roles = [], isLoading } = useQuery(orpc.roles.list.queryOptions());
  const { data: permCatalog = [] } = useQuery(orpc.roles.permissionCatalog.queryOptions());
  const { data: usersData } = useQuery(
    orpc.users.list.queryOptions({ input: { page: 1 } }),
  );
  const users = usersData?.users ?? [];

  const [slug, setSlug] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [level, setLevel] = useState(15);
  const [selectedPerms, setSelectedPerms] = useState<string[]>(["server.view", "server.create"]);

  const [assignUserId, setAssignUserId] = useState("");
  const [assignRoleSlug, setAssignRoleSlug] = useState("reseller");

  const createMut = useMutation(
    orpc.roles.create.mutationOptions({
      onSuccess: () => {
        toast.success("Role baru berhasil dibuat");
        setSlug("");
        setName("");
        setDescription("");
        void queryClient.invalidateQueries({ queryKey: orpc.roles.list.queryKey() });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  const updateMut = useMutation(
    orpc.roles.update.mutationOptions({
      onSuccess: () => {
        toast.success("Role diperbarui");
        void queryClient.invalidateQueries({ queryKey: orpc.roles.list.queryKey() });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  const deleteMut = useMutation(
    orpc.roles.delete.mutationOptions({
      onSuccess: () => {
        toast.success("Role dihapus");
        void queryClient.invalidateQueries({ queryKey: orpc.roles.list.queryKey() });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  const assignMut = useMutation(
    orpc.roles.adminAssignUserRole.mutationOptions({
      onSuccess: () => {
        toast.success("Role pengguna berhasil diubah");
        void queryClient.invalidateQueries({
          queryKey: orpc.users.list.queryKey({ input: { page: 1 } }),
        });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  function togglePerm(key: string) {
    setSelectedPerms((prev) =>
      prev.includes(key) ? prev.filter((p) => p !== key) : [...prev, key],
    );
  }

  return (
    <div className="flex-1 overflow-auto px-4 py-5 md:px-6">
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex items-center gap-2.5">
          <Shield className="h-5 w-5 text-primary" />
          <div>
            <h1 className="text-base font-semibold text-foreground">
              Multi-Role &amp; Hierarki Akses
            </h1>
            <p className="text-xs text-muted-foreground">
              Buat role kustom dengan level hierarki (misal Reseller Admin Lv.50 bisa menambah role di bawahnya seperti Reseller Lv.20 atau User Lv.1).
            </p>
          </div>
        </div>

        {/* Assign Role to User */}
        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <UserCog className="h-4 w-4 text-primary" /> Tetapkan Role Pengguna
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <select value={assignUserId} onChange={(e) => setAssignUserId(e.target.value)} className={inputCls}>
              <option value="">-- Pilih User --</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.email}) — [{u.role}]
                </option>
              ))}
            </select>
            <select value={assignRoleSlug} onChange={(e) => setAssignRoleSlug(e.target.value)} className={inputCls}>
              {roles.map((r) => (
                <option key={r.slug} value={r.slug}>
                  {r.name} (Lv.{r.hierarchyLevel})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={assignMut.isPending || !assignUserId}
              onClick={() => assignMut.mutate({ userId: assignUserId, roleSlug: assignRoleSlug })}
              className="rounded-lg bg-foreground px-3 py-1.5 text-xs font-medium text-background disabled:opacity-50"
            >
              Simpan Role User
            </button>
          </div>
        </div>

        {/* Create New Role */}
        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <h2 className="text-sm font-semibold text-foreground">Tambah Role Baru</h2>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <input type="text" value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} placeholder="slug_role (mis. vip_reseller)" className={inputCls} />
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Nama Role" className={inputCls} />
            <input type="number" min={1} max={99} value={level} onChange={(e) => setLevel(Number(e.target.value) || 1)} placeholder="Level (1-99)" className={inputCls} />
            <input type="text" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Deskripsi singkat" className={inputCls} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1">
            {permCatalog.map((p) => (
              <label key={p.key} className="flex items-center gap-2 rounded-md border border-border bg-background px-2.5 py-1.5 text-[11px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedPerms.includes(p.key)}
                  onChange={() => togglePerm(p.key)}
                />
                <span className="truncate">{p.label}</span>
              </label>
            ))}
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              disabled={createMut.isPending || !slug.trim() || !name.trim()}
              onClick={() =>
                createMut.mutate({
                  slug: slug.trim(),
                  name: name.trim(),
                  description: description.trim() || undefined,
                  hierarchyLevel: level,
                  permissions: selectedPerms,
                })
              }
              className="inline-flex items-center gap-1 rounded-lg bg-foreground px-3.5 py-1.5 text-xs font-medium text-background disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" /> Buat Role
            </button>
          </div>
        </div>

        {/* Roles List */}
        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <h2 className="text-sm font-semibold text-foreground">Daftar Role ({roles.length})</h2>
          {isLoading ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Memuat...
            </div>
          ) : (
            <div className="space-y-3">
              {roles.map((r) => (
                <div key={r.id} className="rounded-lg border border-border bg-background p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-semibold text-foreground">{r.name}</span>{" "}
                      <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-mono text-primary">
                        {r.slug} · Lv.{r.hierarchyLevel}
                      </span>
                    </div>
                    {!r.isSystem && (
                      <button
                        type="button"
                        onClick={() => deleteMut.mutate({ id: r.id })}
                        className="rounded p-1 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground">{r.description}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {permCatalog.map((p) => {
                      const has = r.permissions.includes(p.key);
                      return (
                        <button
                          key={p.key}
                          type="button"
                          disabled={r.slug === "admin"}
                          onClick={() => {
                            const next = has
                              ? r.permissions.filter((x) => x !== p.key)
                              : [...r.permissions, p.key];
                            updateMut.mutate({
                              id: r.id,
                              name: r.name,
                              description: r.description ?? undefined,
                              hierarchyLevel: r.hierarchyLevel,
                              permissions: next,
                            });
                          }}
                          className={`rounded border px-2 py-0.5 text-[10px] transition-colors ${
                            has
                              ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                              : "border-border bg-card text-muted-foreground"
                          }`}
                        >
                          {p.key}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
