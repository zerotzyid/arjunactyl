"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useQuery, useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Play,
  Settings2,
  Loader2,
  ArrowLeft,
  FileCode2,
} from "lucide-react";
import { orpc, queryClient } from "@/utils/orpc";
import { renderPluginNativeBody, renderPluginUiHtml } from "@/lib/plugin-ui-renderer";

export function PluginBridgeView({
  pluginId,
  scope,
}: {
  pluginId: string;
  scope: "admin" | "user";
}) {
  const { data, isLoading, error } = useQuery({
    ...orpc.plugins.getBridgePage.queryOptions({ input: { id: pluginId, scope } }),
    refetchInterval: (q) => (q.state.data?.bridgeStatus === "pending" ? 2000 : false),
  });

  const [showAdminSettings, setShowAdminSettings] = useState(false);
  const [actionPath, setActionPath] = useState("/status");
  const [method, setMethod] = useState<"GET" | "POST" | "PUT" | "DELETE">("POST");
  const [payloadText, setPayloadText] = useState("{}");
  const [actionResult, setActionResult] = useState<string | null>(null);
  const [rotatedSecret, setRotatedSecret] = useState<string | null>(null);

  const [adminSidebar, setAdminSidebar] = useState(true);
  const [userSidebar, setUserSidebar] = useState(false);
  const [sidebarLabel, setSidebarLabel] = useState("");

  useEffect(() => {
    if (!data) return;
    setAdminSidebar(data.manifest.bridge?.adminSidebar ?? true);
    setUserSidebar(data.manifest.bridge?.userSidebar ?? false);
    setSidebarLabel(data.manifest.bridge?.sidebarLabel ?? data.name);
    const firstEndpoint = data.manifest.bridge?.endpoints?.[0]?.path;
    if (firstEndpoint) setActionPath(`/${firstEndpoint.replace(/^\/+/, "")}`);
  }, [data]);

  useEffect(() => {
    function onMsg(ev: MessageEvent) {
      const msg = ev.data as { type?: string; label?: string } | null;
      if (!msg || msg.type !== "arj-plugin-action" || !data) return;
      if (!data.hasWebhookBridge) {
        toast.info(
          `${data.name}: tautan/webhook tujuan belum diatur oleh admin di Pengaturan.`,
        );
        return;
      }
      invokeMut.mutate({
        id: pluginId,
        action: actionPath || "/action",
        method: "POST",
        payload: { label: msg.label ?? "" },
      });
    }
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [data, pluginId, actionPath]);

  const invokeMut = useMutation(
    orpc.plugins.invokeBridgeAction.mutationOptions({
      onSuccess: (res) => {
        setActionResult(JSON.stringify(res, null, 2));
        toast.success(`Respons bridge: ${res.status}`);
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  const placementMut = useMutation(
    orpc.plugins.updatePlacement.mutationOptions({
      onSuccess: () => {
        toast.success("Penempatan sidebar diperbarui");
        void queryClient.invalidateQueries({ queryKey: orpc.plugins.listNavigation.queryKey() });
        void queryClient.invalidateQueries({
          queryKey: orpc.plugins.getBridgePage.queryKey({ input: { id: pluginId, scope } }),
        });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  const retryMut = useMutation(
    orpc.plugins.retryHealthCheck.mutationOptions({
      onSuccess: (res) => {
        if (res.status === "ready") toast.success(`Bridge siap (${res.latencyMs} ms)`);
        else toast.error(res.error || `Status bridge: ${res.status}`);
        void queryClient.invalidateQueries({
          queryKey: orpc.plugins.getBridgePage.queryKey({ input: { id: pluginId, scope } }),
        });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  const rotateMut = useMutation(
    orpc.plugins.rotateSecret.mutationOptions({
      onSuccess: (res) => {
        setRotatedSecret(res.secret);
        toast.success("Secret HMAC baru dibuat; simpan sekarang karena hanya tampil sekali");
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  const isHtmlEntry = Boolean(data?.entryFile?.path.toLowerCase().endsWith(".html"));

  const renderedHtml = useMemo(() => {
    if (!data || !isHtmlEntry) return "";
    return renderPluginUiHtml({
      name: data.name,
      description: data.description,
      entryPath: data.entryFile?.path,
      rawSource: data.entryFile?.preview,
      css: data.cssPreviews,
      config: data.publicConfig,
      manifest: data.manifest,
    });
  }, [data, isHtmlEntry]);

  const nativeBodyHtml = useMemo(() => {
    if (!data || isHtmlEntry) return "";
    return renderPluginNativeBody({
      name: data.name,
      description: data.description,
      entryPath: data.entryFile?.path,
      rawSource: data.entryFile?.preview,
      config: data.publicConfig,
      manifest: data.manifest,
    });
  }, [data, isHtmlEntry]);

  function handleNativeClick(e: React.MouseEvent<HTMLDivElement>) {
    if (!data) return;
    const target = e.target as HTMLElement | null;
    const btn = target?.closest("button,[data-arj-action]");
    const anchor = target?.closest("a");
    if (anchor) {
      const href = anchor.getAttribute("href") || "";
      if (!href || href === "#" || href.startsWith("javascript:")) {
        e.preventDefault();
      } else {
        return;
      }
    } else if (!btn) {
      return;
    }

    if (!data.hasWebhookBridge) {
      toast.info(
        `${data.name}: tautan atau webhook tujuan belum diatur oleh admin di Pengaturan.`,
      );
      return;
    }
    invokeMut.mutate({
      id: pluginId,
      action: actionPath || "/action",
      method: "POST",
      payload: { label: (btn?.textContent || anchor?.textContent || "").trim() },
    });
  }

  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-xs text-muted-foreground gap-2">
        <Loader2 className="h-4 w-4 animate-spin" /> Memuat {pluginId}...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex-1 p-6">
        <div className="mx-auto max-w-xl rounded-xl border border-border bg-card p-6 text-center space-y-2">
          <p className="text-sm font-semibold text-foreground">Halaman plugin tidak tersedia</p>
          <p className="text-xs text-muted-foreground">
            {error instanceof Error ? error.message : "Plugin tidak ditemukan atau sedang nonaktif."}
          </p>
        </div>
      </div>
    );
  }

  function runBridge() {
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(payloadText || "{}") as Record<string, unknown>;
    } catch {
      toast.error("Payload JSON tidak valid");
      return;
    }
    invokeMut.mutate({
      id: pluginId,
      action: actionPath || "/status",
      method,
      payload: parsed,
    });
  }

  // User scope: directly opens the rendered plugin page without backend/developer chrome
  if (scope === "user") {
    if (isHtmlEntry) {
      return (
        <div className="flex-1 flex flex-col overflow-hidden">
          <iframe
            title={data.name}
            sandbox="allow-scripts allow-forms allow-popups"
            className="h-full min-h-[calc(100vh-4rem)] w-full border-0 bg-background"
            srcDoc={renderedHtml}
          />
        </div>
      );
    }
    return (
      <div
        className="flex-1 overflow-auto p-4 md:p-6"
        onClick={handleNativeClick}
        // eslint-disable-next-line react/no-danger
        dangerouslySetInnerHTML={{ __html: nativeBodyHtml }}
      />
    );
  }

  // Admin scope: opens directly into the rendered plugin page, with optional Settings drawer
  return (
    <div className="flex-1 flex flex-col overflow-auto">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <span className="text-sm font-semibold text-foreground">{data.name}</span>
          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground">
            v{data.version}
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
              data.bridgeStatus === "ready"
                ? "bg-emerald-500/15 text-emerald-400"
                : data.bridgeStatus === "degraded"
                  ? "bg-amber-500/15 text-amber-400"
                  : data.bridgeStatus === "failed"
                    ? "bg-red-500/15 text-red-400"
                    : "bg-muted text-muted-foreground"
            }`}
          >
            {data.bridgeStatus === "ready"
              ? "Siap"
              : data.bridgeStatus === "degraded"
                ? "Terganggu"
                : data.bridgeStatus === "failed"
                  ? "Gagal"
                  : "Memeriksa..."}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {data.bridgeStatus === "failed" && (
            <button
              type="button"
              disabled={retryMut.isPending}
              onClick={() => retryMut.mutate({ id: pluginId })}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-xs text-foreground hover:bg-muted"
            >
              {retryMut.isPending && <Loader2 className="h-3 w-3 animate-spin" />}
              Coba lagi
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAdminSettings((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1 text-xs font-medium ${
              showAdminSettings
                ? "bg-foreground text-background"
                : "bg-background text-foreground hover:bg-muted"
            }`}
          >
            <Settings2 className="h-3.5 w-3.5" />
            {showAdminSettings ? "Kembali ke halaman" : "Pengaturan"}
          </button>
          <Link
            href={"/admin/plugins" as never}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-xs text-foreground hover:bg-muted"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Semua plugin
          </Link>
        </div>
      </div>

      {!showAdminSettings ? (
        isHtmlEntry ? (
          <iframe
            title={data.name}
            sandbox="allow-scripts allow-forms allow-popups"
            className="flex-1 min-h-[calc(100vh-7rem)] w-full border-0 bg-background"
            srcDoc={renderedHtml}
          />
        ) : (
          <div
            className="flex-1 overflow-auto p-4 md:p-6"
            onClick={handleNativeClick}
            // eslint-disable-next-line react/no-danger
            dangerouslySetInnerHTML={{ __html: nativeBodyHtml }}
          />
        )
      ) : (
        <div className="mx-auto w-full max-w-5xl space-y-5 p-4 md:p-6">
          {data.bridgeLastError && (
            <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-400">
              Penyebab kegagalan bridge: {data.bridgeLastError}
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-border bg-card p-4 space-y-3">
              <h2 className="text-sm font-semibold text-foreground">Penempatan sidebar</h2>
              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-muted-foreground">
                  Label menu
                </label>
                <input
                  value={sidebarLabel}
                  onChange={(e) => setSidebarLabel(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground outline-none"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={adminSidebar}
                  onChange={(e) => setAdminSidebar(e.target.checked)}
                />
                Tampilkan di sidebar admin
              </label>
              <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={userSidebar}
                  onChange={(e) => setUserSidebar(e.target.checked)}
                />
                Tampilkan di sidebar pengguna
              </label>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  disabled={placementMut.isPending}
                  onClick={() =>
                    placementMut.mutate({
                      id: pluginId,
                      adminSidebar,
                      userSidebar,
                      sidebarLabel: sidebarLabel.trim() || data.name,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-foreground px-3.5 py-1.5 text-xs font-medium text-background"
                >
                  {placementMut.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Simpan penempatan
                </button>
                <button
                  type="button"
                  disabled={rotateMut.isPending}
                  onClick={() => rotateMut.mutate({ id: pluginId })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
                >
                  {rotateMut.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Putar secret HMAC
                </button>
              </div>
              {rotatedSecret && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-[11px] space-y-1">
                  <p className="font-semibold text-amber-300">
                    Secret HMAC baru (hanya tampil sekali):
                  </p>
                  <code className="block break-all font-mono text-foreground">{rotatedSecret}</code>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-border bg-card p-4 space-y-2">
              <h2 className="text-sm font-semibold text-foreground">
                Berkas paket ({data.files.length})
              </h2>
              <div className="max-h-60 overflow-auto divide-y divide-border rounded-lg border border-border bg-background">
                {data.files.map((f) => (
                  <div
                    key={f.path}
                    className="flex items-center justify-between px-3 py-1.5 text-[11px]"
                  >
                    <span className="inline-flex items-center gap-1.5 truncate font-mono text-foreground">
                      <FileCode2 className="h-3 w-3 shrink-0 text-muted-foreground" />
                      {f.path}
                    </span>
                    <span className="shrink-0 text-muted-foreground">{f.size} B</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-4 space-y-3">
            <h2 className="text-sm font-semibold text-foreground">Uji endpoint bridge</h2>
            <div className="grid gap-2 sm:grid-cols-4">
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as typeof method)}
                className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground outline-none"
              >
                <option value="GET">GET</option>
                <option value="POST">POST</option>
                <option value="PUT">PUT</option>
                <option value="DELETE">DELETE</option>
              </select>
              <input
                value={actionPath}
                onChange={(e) => setActionPath(e.target.value)}
                placeholder="/status"
                className="sm:col-span-3 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-mono text-foreground outline-none"
              />
            </div>
            <textarea
              rows={3}
              value={payloadText}
              onChange={(e) => setPayloadText(e.target.value)}
              className="w-full rounded-lg border border-border bg-background p-2.5 text-xs font-mono text-foreground outline-none"
            />
            <button
              type="button"
              disabled={invokeMut.isPending}
              onClick={runBridge}
              className="inline-flex items-center gap-1.5 rounded-lg bg-foreground px-3.5 py-1.5 text-xs font-medium text-background"
            >
              {invokeMut.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              Kirim permintaan
            </button>
            {actionResult && (
              <pre className="max-h-60 overflow-auto rounded-lg border border-border bg-background p-3 text-[11px] font-mono text-emerald-400">
                {actionResult}
              </pre>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
