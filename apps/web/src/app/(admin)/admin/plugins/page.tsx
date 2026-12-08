"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Plug,
  Upload,
  Download,
  Settings,
  FileCode2,
  Trash2,
  Loader2,
  X,
  CheckCircle2,
  PackageOpen,
} from "lucide-react";
import { orpc, queryClient } from "@/utils/orpc";
import { AdminPluginsTab } from "../settings/_components/plugins-tab";

const inputCls =
  "w-full rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground outline-none placeholder:text-muted-foreground/50 focus:border-ring transition-colors";

function Toggle({
  enabled,
  onChange,
}: {
  enabled: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!enabled);
      }}
      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        enabled ? "bg-foreground" : "bg-input"
      }`}
    >
      <span
        className={`pointer-events-none block h-4 w-4 rounded-full bg-background shadow-sm transition-transform ${
          enabled ? "translate-x-4" : "translate-x-0"
        }`}
      />
    </button>
  );
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Gagal membaca file"));
    reader.readAsDataURL(file);
  });
}

export default function AdminPluginsPage() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [autoActivate, setAutoActivate] = useState(true);

  const { data: zipPlugins = [], isLoading } = useQuery(
    orpc.plugins.list.queryOptions(),
  );

  const [configPluginId, setConfigPluginId] = useState<string | null>(null);
  const [configDraft, setConfigDraft] = useState<
    Record<string, string | number | boolean>
  >({});
  const [filesPluginId, setFilesPluginId] = useState<string | null>(null);
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);

  const uploadZipMut = useMutation(
    orpc.plugins.uploadZip.mutationOptions({
      onSuccess: (res) => {
        toast.success(
          `Auto-Deploy (${res.ecosystem ?? "Plugin"}) berhasil: ${res.name} v${res.version} (${res.filesCount} file)`,
        );
        void queryClient.invalidateQueries({
          queryKey: orpc.plugins.list.queryKey(),
        });
        void queryClient.invalidateQueries({
          queryKey: orpc.plugins.listNavigation.queryKey(),
        });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  const toggleMut = useMutation(
    orpc.plugins.toggle.mutationOptions({
      onSuccess: () => {
        toast.success("Status plugin diperbarui");
        void queryClient.invalidateQueries({
          queryKey: orpc.plugins.list.queryKey(),
        });
        void queryClient.invalidateQueries({
          queryKey: orpc.plugins.listNavigation.queryKey(),
        });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  const saveConfigMut = useMutation(
    orpc.plugins.updateConfig.mutationOptions({
      onSuccess: () => {
        toast.success("Konfigurasi plugin disimpan");
        setConfigPluginId(null);
        void queryClient.invalidateQueries({
          queryKey: orpc.plugins.list.queryKey(),
        });
        void queryClient.invalidateQueries({
          queryKey: orpc.plugins.listNavigation.queryKey(),
        });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  const removeMut = useMutation(
    orpc.plugins.remove.mutationOptions({
      onSuccess: () => {
        toast.success("Plugin dihapus");
        void queryClient.invalidateQueries({
          queryKey: orpc.plugins.list.queryKey(),
        });
        void queryClient.invalidateQueries({
          queryKey: orpc.plugins.listNavigation.queryKey(),
        });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  const sampleMut = useMutation(
    orpc.plugins.downloadSampleZip.mutationOptions({
      onSuccess: (res) => {
        const link = document.createElement("a");
        link.href = `data:application/zip;base64,${res.base64}`;
        link.download = res.fileName;
        link.click();
        toast.success("Contoh plugin .zip berhasil diunduh");
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  async function handleZipFile(file: File | undefined) {
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (!lower.endsWith(".zip") && !lower.endsWith(".blueprint")) {
      toast.error("File harus berformat .zip atau .blueprint");
      return;
    }
    try {
      const base64 = await readFileAsBase64(file);
      uploadZipMut.mutate({
        fileName: file.name,
        base64,
        autoActivate,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal membaca ZIP");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  const activeConfigPlugin = zipPlugins.find((p) => p.id === configPluginId);
  const activeFilesPlugin = zipPlugins.find((p) => p.id === filesPluginId);
  const activeFileObj = activeFilesPlugin?.files.find(
    (f) => f.path === selectedFilePath,
  );

  return (
    <div className="flex-1 overflow-auto px-4 py-5 md:px-6">
      <div className="mx-auto max-w-4xl space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Plug className="h-5 w-5 text-primary" />
            <div>
              <h1 className="text-base font-semibold text-foreground">
                Plugin Manager & Auto-Deploy (.ZIP)
              </h1>
              <p className="text-xs text-muted-foreground">
                Upload paket plugin .zip untuk langsung diekstrak & aktif otomatis, serta kelola integrasi website.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={sampleMut.isPending}
            onClick={() => sampleMut.mutate(undefined)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted transition-colors"
          >
            {sampleMut.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            Download Contoh Plugin (.ZIP)
          </button>
        </div>

        {/* Auto-Deploy ZIP Dropzone */}
        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Auto-Deploy Plugin (.ZIP / .BLUEPRINT)
              </h2>
              <p className="text-xs text-muted-foreground">
                Mendukung paket <code className="text-foreground">plugin.json</code> (Arjunactyl & Pelican) serta{" "}
                <code className="text-foreground">conf.yml</code> (Pterodactyl Marketplace / Blueprint).
              </p>
            </div>
            <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
              <Toggle enabled={autoActivate} onChange={setAutoActivate} />
              Aktifkan otomatis setelah upload
            </label>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              void handleZipFile(e.dataTransfer.files[0]);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-7 text-center cursor-pointer transition-colors ${
              dragging
                ? "border-primary bg-primary/10"
                : "border-border bg-background/60 hover:border-ring hover:bg-muted/30"
            }`}
          >
            {uploadZipMut.isPending ? (
              <>
                <Loader2 className="h-7 w-7 animate-spin text-primary" />
                <p className="text-xs font-medium text-foreground">
                  Mengekstrak & mengaktifkan plugin...
                </p>
              </>
            ) : (
              <>
                <Upload className="h-7 w-7 text-muted-foreground" />
                <p className="text-xs font-medium text-foreground">
                  Tarik & lepas file <span className="text-primary">.zip</span> atau{" "}
                  <span className="text-primary">.blueprint</span> ke sini, atau klik untuk memilih file
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Maksimal 10 MB · Support Arjunactyl, Pelican (pelican.dev/plugins), & Blueprint (pterodactyl.io)
                </p>
              </>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept=".zip,.blueprint,application/zip"
              className="hidden"
              onChange={(e) => void handleZipFile(e.target.files?.[0])}
            />
          </div>
        </div>

        {/* Installed ZIP Plugins List */}
        <div className="rounded-xl border border-border bg-card">
          <div className="border-b border-border px-4 py-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Plugin Terpasang ({zipPlugins.length})
              </h2>
              <p className="text-xs text-muted-foreground">
                Plugin yang diunggah lewat ZIP dan tersimpan persisten di database.
              </p>
            </div>
          </div>
          <div className="p-4">
            {isLoading ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground py-4">
                <Loader2 className="h-4 w-4 animate-spin" /> Memuat daftar plugin...
              </div>
            ) : zipPlugins.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-1.5 py-8 text-center">
                <PackageOpen className="h-8 w-8 text-muted-foreground/60" />
                <p className="text-xs font-medium text-foreground">
                  Belum ada plugin ZIP yang diunggah
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Unduh contoh plugin .zip di kanan atas lalu unggah untuk mencoba Auto-Deploy.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border rounded-lg border border-border bg-background">
                {zipPlugins.map((plg) => (
                  <div
                    key={plg.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-foreground">
                          {plg.name}
                        </span>
                        <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground">
                          v{plg.version}
                        </span>
                        <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-medium text-sky-400">
                          {plg.manifest.ecosystem ?? "Arjunactyl"}
                        </span>
                        <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-medium text-primary">
                          {plg.category}
                        </span>
                        {plg.isActive && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-400">
                            <CheckCircle2 className="h-2.5 w-2.5" /> Aktif
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        {plg.description || "Tidak ada deskripsi"} · ID:{" "}
                        <code className="text-foreground/80">{plg.id}</code>
                        {plg.author ? ` · oleh ${plg.author}` : ""}
                      </p>
                      {(plg.manifest.pelican || plg.manifest.blueprint || plg.manifest.detectedAssets) && (
                        <p className="text-[10px] text-muted-foreground/80">
                          {plg.manifest.pelican?.namespace && `Namespace: ${plg.manifest.pelican.namespace} · `}
                          {plg.manifest.pelican?.panels && `Panels: ${plg.manifest.pelican.panels.join(", ")} · `}
                          {plg.manifest.blueprint?.target && `Blueprint Target: ${plg.manifest.blueprint.target} · `}
                          {plg.manifest.detectedAssets &&
                            `Assets: ${plg.manifest.detectedAssets.routes.length} routes, ${plg.manifest.detectedAssets.views.length} views, ${plg.manifest.detectedAssets.components.length} components, ${plg.manifest.detectedAssets.migrations.length} migrations`}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <Link
                        href={`/admin/plugins/${plg.id}` as never}
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted"
                      >
                        Buka Bridge
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          setFilesPluginId(plg.id);
                          setSelectedFilePath(plg.files[0]?.path ?? null);
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-[11px] text-foreground hover:bg-muted"
                      >
                        <FileCode2 className="h-3 w-3" />
                        File ({plg.files.length})
                      </button>

                      {(plg.manifest.configSchema?.length ?? 0) > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setConfigPluginId(plg.id);
                            setConfigDraft({ ...(plg.config ?? {}) });
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-[11px] text-foreground hover:bg-muted"
                        >
                          <Settings className="h-3 w-3" />
                          Konfigurasi
                        </button>
                      )}

                      <Toggle
                        enabled={plg.isActive}
                        onChange={(v) =>
                          toggleMut.mutate({ id: plg.id, isActive: v })
                        }
                      />

                      <button
                        type="button"
                        disabled={removeMut.isPending}
                        onClick={() => removeMut.mutate({ id: plg.id })}
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
                        title="Hapus plugin"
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

        {/* Built-in Website Plugins & Integrations */}
        <div className="space-y-3 pt-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Plugin & Integrasi Bawaan Website
          </h2>
          <AdminPluginsTab />
        </div>
      </div>

      {/* Dynamic Config Modal */}
      {activeConfigPlugin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setConfigPluginId(null)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-foreground">
                  Konfigurasi: {activeConfigPlugin.name}
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  ID: {activeConfigPlugin.id}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfigPluginId(null)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              {(activeConfigPlugin.manifest.configSchema ?? []).map((field) => {
                const val = configDraft[field.key];
                if (field.type === "boolean") {
                  return (
                    <div
                      key={field.key}
                      className="flex items-center justify-between rounded-lg border border-border bg-background px-3 py-2"
                    >
                      <span className="text-xs font-medium text-foreground">
                        {field.label}
                      </span>
                      <Toggle
                        enabled={Boolean(val)}
                        onChange={(v) =>
                          setConfigDraft((prev) => ({ ...prev, [field.key]: v }))
                        }
                      />
                    </div>
                  );
                }
                return (
                  <div key={field.key}>
                    <label className="block text-xs font-medium text-foreground mb-1">
                      {field.label}
                    </label>
                    <input
                      type={
                        field.type === "password"
                          ? "password"
                          : field.type === "number"
                            ? "number"
                            : "text"
                      }
                      value={val !== undefined ? String(val) : ""}
                      placeholder={field.placeholder}
                      onChange={(e) =>
                        setConfigDraft((prev) => ({
                          ...prev,
                          [field.key]:
                            field.type === "number"
                              ? Number(e.target.value)
                              : e.target.value,
                        }))
                      }
                      className={inputCls}
                    />
                  </div>
                );
              })}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfigPluginId(null)}
                className="rounded-lg border border-border px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={saveConfigMut.isPending}
                onClick={() =>
                  saveConfigMut.mutate({
                    id: activeConfigPlugin.id,
                    config: configDraft,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-foreground px-3 py-1.5 text-xs font-medium text-background hover:opacity-90 disabled:opacity-50"
              >
                {saveConfigMut.isPending && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                Simpan Konfigurasi
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Files Viewer Modal */}
      {activeFilesPlugin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setFilesPluginId(null)}
        >
          <div
            className="w-full max-w-2xl rounded-xl border border-border bg-card p-5 shadow-xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-foreground">
                Isi Arsip ZIP: {activeFilesPlugin.name}
              </h3>
              <button
                type="button"
                onClick={() => setFilesPluginId(null)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-h-80">
              <div className="overflow-auto rounded-lg border border-border bg-background divide-y divide-border">
                {activeFilesPlugin.files.map((f) => (
                  <button
                    key={f.path}
                    type="button"
                    onClick={() => setSelectedFilePath(f.path)}
                    className={`w-full text-left px-2.5 py-2 text-[11px] flex items-center justify-between gap-2 transition-colors ${
                      selectedFilePath === f.path
                        ? "bg-primary/15 text-primary font-medium"
                        : "text-foreground hover:bg-muted"
                    }`}
                  >
                    <span className="truncate">{f.path}</span>
                    <span className="text-[10px] text-muted-foreground shrink-0">
                      {f.size}B
                    </span>
                  </button>
                ))}
              </div>
              <div className="sm:col-span-2 overflow-auto rounded-lg border border-border bg-background p-3 font-mono text-[11px] text-foreground whitespace-pre-wrap">
                {activeFileObj?.preview ??
                  "File biner atau ukuran melebihi batas pratinjau teks."}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
