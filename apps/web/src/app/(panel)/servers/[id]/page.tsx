"use client";

import { useEffect, useRef, useState } from "react";
import { use } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Globe,
  Cpu,
  HardDrive,
  ArrowDown,
  ArrowUp,
  Copy,
  SendHorizontal,
  MemoryStick,
  Timer,
  ChevronDown,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { orpc } from "@/utils/orpc";
import { authClient } from "@/lib/auth-client";
import { toast } from "sonner";
import Loader from "@/components/loader";
import {
  Dialog,
  DialogPopup,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
} from "@struxa/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@struxa/ui/components/dropdown-menu";
import { Sparkline } from "@struxa/ui/components/dither-kit/sparkline";

function fmtUptime(ms: number): string {
  if (ms <= 0) return "-";
  const secs = Math.floor(ms / 1000);
  const d = Math.floor(secs / 86400);
  const h = Math.floor((secs % 86400) / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  const parts: string[] = [];
  if (d > 0) parts.push(`${d}d`);
  if (h > 0 || d > 0) parts.push(`${h}h`);
  if (m > 0 || h > 0 || d > 0) parts.push(`${m}m`);
  parts.push(`${s}s`);
  return parts.join(" ");
}

function fmtMb(mb: number) {
  return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${mb.toFixed(1)} MB`;
}

function fmtBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B/s`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB/s`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB/s`;
}

function StatRow({
  icon: Icon,
  label,
  chart,
  children,
}: {
  icon: LucideIcon;
  label: string;
  chart?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col border-b border-border last:border-b-0">
      <div className="flex flex-col gap-1.5 px-4 pt-3 pb-2.5">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
          <Icon className="h-3.5 w-3.5" />
          {label}
        </div>
        {children}
      </div>
      {chart}
    </div>
  );
}

type WsStatus = "offline" | "running" | "starting" | "stopping";

const ANSI_FG: Record<number, string> = {
  30: "#525252", 31: "#f5a3a3", 32: "#60a5fa", 33: "#a3a3a3",
  34: "#3b82f6", 35: "#93c5fd", 36: "#60a5fa", 37: "#d4d4d4",
  90: "#737373", 91: "#fca5a5", 92: "#60a5fa", 93: "#d4d4d4",
  94: "#60a5fa", 95: "#93c5fd", 96: "#93c5fd", 97: "#fafafa",
};
const ANSI_BG: Record<number, string> = {
  40: "#262626", 41: "#5b1a1a", 42: "#1e3a8a", 43: "#262626",
  44: "#1d4ed8", 45: "#1e3a8a", 46: "#1e3a8a", 47: "#404040",
  100: "#404040", 101: "#7f1d1d", 102: "#2563eb", 103: "#404040",
  104: "#2563eb", 105: "#2563eb", 106: "#2563eb", 107: "#737373",
};

interface AnsiSpan { text: string; color?: string; bg?: string; bold?: boolean }

function parseAnsi(raw: string): AnsiSpan[] {
  const spans: AnsiSpan[] = [];
  const re = /\x1b\[([0-9;]*)m/g;
  let pos = 0;
  let color: string | undefined;
  let bg: string | undefined;
  let bold = false;

  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    if (m.index > pos) {
      spans.push({ text: raw.slice(pos, m.index), color, bg, bold });
    }
    const codes = m[1] === "" ? [0] : m[1].split(";").map(Number);
    for (const code of codes) {
      if (code === 0) { color = undefined; bg = undefined; bold = false; }
      else if (code === 1) { bold = true; }
      else if (code === 22) { bold = false; }
      else if (ANSI_FG[code]) { color = ANSI_FG[code]; }
      else if (ANSI_BG[code]) { bg = ANSI_BG[code]; }
    }
    pos = m.index + m[0].length;
  }
  if (pos < raw.length) spans.push({ text: raw.slice(pos), color, bg, bold });
  return spans;
}

function processConsoleLine(raw: string): string {
  const frames = raw.split(/\x1b\[\d*G/);
  let result = frames[0] ?? "";
  for (let i = 1; i < frames.length; i++) {
    const frame = (frames[i] ?? "").replace(/^\x1b\[\d*[JK]/g, "");
    if (frame.replace(/\x1b\[[\d;]*m/g, "").trim()) result = frame;
  }
  return result.replace(/\x1b\[[\d;]*[a-ln-zA-Z]/g, "");
}

function AnsiLine({ raw }: { raw: string }) {
  const spans = parseAnsi(processConsoleLine(raw));
  return (
    <>
      {spans.map((s, i) => (
        <span
          key={i}
          style={{
            color: s.color,
            backgroundColor: s.bg,
            fontWeight: s.bold ? "bold" : undefined,
          }}
        >
          {s.text}
        </span>
      ))}
    </>
  );
}

const EMPTY_HISTORY = Array(60).fill(0) as number[];

export default function ServerPage({ params }: { params: Promise<{ id: string }> }) {
  const t = useTranslations("panel.console");
  const tStatus = useTranslations("panel.serverStatus");
  const tc = useTranslations("common");
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const { id } = use(params);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!isPending && !session) router.replace("/login");
  }, [isPending, session, router]);

  const wsRef = useRef<WebSocket | null>(null);
  const intentionalClose = useRef(false);
  const consoleEndRef = useRef<HTMLDivElement>(null);
  const prevRxRef = useRef(0);
  const prevTxRef = useRef(0);
  const [lines, setLines] = useState<string[]>([]);
  const [command, setCommand] = useState("");
  const [wsStatus, setWsStatus] = useState<WsStatus>("offline");
  const [connected, setConnected] = useState(false);
  const ZERO_STATS = { cpu: 0, memBytes: 0, memLimitBytes: 0, diskMb: 0, rxBytes: 0, txBytes: 0, uptimeMs: 0 };
  const [stats, setStats] = useState(ZERO_STATS);
  const statsRef = useRef(ZERO_STATS);
  const [cpuHistory, setCpuHistory] = useState<number[]>(EMPTY_HISTORY);
  const [ramHistory, setRamHistory] = useState<number[]>(EMPTY_HISTORY);
  const [diskHistory, setDiskHistory] = useState<number[]>(EMPTY_HISTORY);
  const [rxHistory, setRxHistory] = useState<number[]>(EMPTY_HISTORY);
  const [txHistory, setTxHistory] = useState<number[]>(EMPTY_HISTORY);
  const [eulaDialogOpen, setEulaDialogOpen] = useState(false);
  const [javaDialogOpen, setJavaDialogOpen] = useState(false);
  const [javaSelectedImage, setJavaSelectedImage] = useState("");
  const eulaShownRef = useRef(false);
  const javaShownRef = useRef(false);

  const { data: server } = useQuery(orpc.servers.get.queryOptions({ input: { id } }));
  const eggFeaturesRef = useRef<string[]>([]);
  const serverImageRef = useRef("");
  useEffect(() => {
    const prev = eggFeaturesRef.current;
    try {
      const parsed = JSON.parse(server?.egg?.features ?? "[]") as string[];
      eggFeaturesRef.current = Array.isArray(parsed) ? parsed : [];
    } catch {
      eggFeaturesRef.current = [];
    }
    serverImageRef.current = server?.image ?? "";
    const features = eggFeaturesRef.current;
    if (prev.length === 0 && features.length > 0) {
      if (features.includes("eula") && !eulaShownRef.current && lines.some((l) => /you need to agree to the eula/i.test(l))) {
        eulaShownRef.current = true;
        setEulaDialogOpen(true);
      }
      if (features.includes("java_version") && !javaShownRef.current && lines.some((l) => /unrecognized option|could not create the java virtual machine|unsupported java|requires java/i.test(l))) {
        javaShownRef.current = true;
        setJavaSelectedImage(serverImageRef.current);
        setJavaDialogOpen(true);
      }
    }
  }, [server?.egg?.features, server?.image, lines]);

  const [reconnectKey, setReconnectKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    intentionalClose.current = false;

    const ZERO = { cpu: 0, memBytes: 0, memLimitBytes: 0, diskMb: 0, rxBytes: 0, txBytes: 0, uptimeMs: 0 };

    void queryClient
      .fetchQuery({
        ...orpc.servers.getWebSocketToken.queryOptions({ input: { serverId: id } }),
        staleTime: 0,
      })
      .then((wsData) => {
        if (cancelled) return;

        const ws = new WebSocket(wsData.socket);
        wsRef.current = ws;
        setConnected(false);

        ws.onopen = () => {
          setConnected(true);
          ws.send(JSON.stringify({ event: "auth", args: [wsData.token] }));
        };

        ws.onmessage = (event: MessageEvent<string>) => {
          const msg = JSON.parse(event.data) as { event: string; args?: string[] };

          if (msg.event === "auth success") {
            ws.send(JSON.stringify({ event: "send logs", args: [] }));
            ws.send(JSON.stringify({ event: "send stats", args: [] }));
          } else if (msg.event === "console output") {
            const rawLine = msg.args?.[0] ?? "";
            const line = rawLine
              .replace(/Pterodactyl Daemon/gi, "Arjunactyl Daemon")
              .replace(/container@pterodactyl/gi, "container@arjunactyl");
            setLines((prev) => [...prev.slice(-499), line]);
            const features = eggFeaturesRef.current;
            if (features.includes("eula") && !eulaShownRef.current && /you need to agree to the eula/i.test(line)) {
              eulaShownRef.current = true;
              setEulaDialogOpen(true);
            }
            if (features.includes("java_version") && !javaShownRef.current && /unrecognized option|could not create the java virtual machine|unsupported java|requires java/i.test(line)) {
              javaShownRef.current = true;
              setJavaSelectedImage(serverImageRef.current);
              setJavaDialogOpen(true);
            }
          } else if (msg.event === "stats") {
            try {
              const raw = JSON.parse(msg.args?.[0] ?? "{}") as {
                cpu_absolute?: number;
                memory_bytes?: number;
                memory_limit_bytes?: number;
                disk_bytes?: number;
                uptime?: number;
                network?: { rx_bytes?: number; tx_bytes?: number };
              };
              const cpu = raw.cpu_absolute ?? 0;
              const memBytes = raw.memory_bytes ?? 0;
              const memLimitBytes = raw.memory_limit_bytes ?? 0;
              const diskMb = (raw.disk_bytes ?? 0) / (1024 * 1024);
              const rxBytes = raw.network?.rx_bytes ?? 0;
              const txBytes = raw.network?.tx_bytes ?? 0;
              const uptimeMs = raw.uptime ?? 0;
              statsRef.current = { cpu, memBytes, memLimitBytes, diskMb, rxBytes, txBytes, uptimeMs };
              setStats({ cpu, memBytes, memLimitBytes, diskMb, rxBytes, txBytes, uptimeMs });
            } catch {}
          } else if (msg.event === "status") {
            const status = (msg.args?.[0] as WsStatus) ?? "offline";
            setWsStatus(status);
            if (status === "offline") {
              statsRef.current = ZERO;
              setStats(ZERO);
            }
          } else if (msg.event === "token expiring") {
            void queryClient
              .fetchQuery({
                ...orpc.servers.getWebSocketToken.queryOptions({ input: { serverId: id } }),
                staleTime: 0,
              })
              .then((fresh) => {
                if (ws.readyState === WebSocket.OPEN) {
                  ws.send(JSON.stringify({ event: "auth", args: [fresh.token] }));
                }
              });
          }
        };

        ws.onclose = () => {
          if (cancelled) return;
          setConnected(false);
          statsRef.current = ZERO;
          setStats(ZERO);
          if (!intentionalClose.current) {
            setTimeout(() => setReconnectKey((k) => k + 1), 3000);
          }
        };
      });

    return () => {
      cancelled = true;
      intentionalClose.current = true;
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [reconnectKey, queryClient, id]);

  useEffect(() => {
    consoleEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [lines]);

  useEffect(() => {
    const intervalId = setInterval(() => {
      const s = statsRef.current;
      const rxRate = Math.max(0, s.rxBytes - prevRxRef.current) / 2;
      const txRate = Math.max(0, s.txBytes - prevTxRef.current) / 2;
      prevRxRef.current = s.rxBytes;
      prevTxRef.current = s.txBytes;
      setCpuHistory((prev) => [...prev.slice(1), s.cpu]);
      setRamHistory((prev) => [...prev.slice(1), s.memBytes / (1024 * 1024)]);
      setDiskHistory((prev) => [...prev.slice(1), s.diskMb]);
      setRxHistory((prev) => [...prev.slice(1), rxRate]);
      setTxHistory((prev) => [...prev.slice(1), txRate]);
    }, 2000);
    return () => clearInterval(intervalId);
  }, []);

  const powerMutation = useMutation(orpc.servers.power.mutationOptions());

  const [eulaAccepting, setEulaAccepting] = useState(false);
  async function acceptEula() {
    setEulaAccepting(true);
    try {
      const res = await fetch(`/api/servers/${id}/files/write?file=${encodeURIComponent("/eula.txt")}`, {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: "#By changing the setting below to TRUE you are indicating your agreement to our EULA (https://aka.ms/MinecraftEULA).\neula=true\n",
      });
      if (!res.ok) throw new Error(await res.text());
      setEulaDialogOpen(false);
      toast.success(t("eulaAcceptedToast"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("eulaErrorToast"));
    } finally {
      setEulaAccepting(false);
    }
  }

  const updateImageMutation = useMutation({
    ...orpc.servers.updateDockerImage.mutationOptions(),
    onSuccess: () => {
      setJavaDialogOpen(false);
      void queryClient.invalidateQueries(orpc.servers.get.queryOptions({ input: { id } }));
      toast.success(t("javaImageUpdatedToast"));
    },
  });

  function sendCommand() {
    if (!command.trim() || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({ event: "send command", args: [command.trim()] }));
    setCommand("");
  }

  function copy(text: string) {
    void navigator.clipboard.writeText(text);
    toast.success(tc("copied"));
  }

  if (isPending || !session) return <Loader />;

  const alloc = server?.allocation as { ip: string; ipAlias: string | null; port: number } | null | undefined;
  const allocHost = alloc ? (alloc.ipAlias ?? alloc.ip) : "-";
  const allocPort = alloc ? `:${alloc.port}` : "-";
  const allocDisplay = alloc ? `${allocHost}:${alloc.port}` : "-";
  const canStart = wsStatus === "offline";
  const canStop = wsStatus === "running";
  const canKill = wsStatus === "starting" || wsStatus === "stopping";
  const canRestart = wsStatus === "running";

  const memLimitMb = stats.memLimitBytes > 0 ? stats.memLimitBytes / (1024 * 1024) : (server?.memory ?? 0);
  const isRunning = wsStatus === "running";

  const dockerImageOptions: { tag: string; label: string }[] = (() => {
    try {
      const parsed = JSON.parse(server?.egg?.dockerImages ?? "{}") as Record<string, string>;
      return Object.entries(parsed).map(([alias, tag]) => ({ tag, label: alias || tag }));
    } catch { return []; }
  })();

  const waPairingCode = (() => {
    for (let i = lines.length - 1; i >= 0; i--) {
      const clean = processConsoleLine(lines[i] ?? "").replace(/\x1b\[[\d;]*m/g, "");
      const m = clean.match(/(?:\[PAIRING_CODE\]|pairing\s*code\s*:?)\s*([A-Z0-9]{4}-?[A-Z0-9]{4})/i);
      if (m?.[1]) return m[1].toUpperCase();
    }
    return null;
  })();

  const waConnected = lines.some((l) =>
    /bot whatsapp terhubung|connection.*open|connected to whatsapp/i.test(l),
  );
  const waDisconnected =
    !waConnected &&
    lines.some((l) => /loggedOut|sesi whatsapp terputus|device_removed/i.test(l));

  return (
    <>
      <div className="flex flex-1 flex-col gap-3 overflow-auto px-5 py-3 lg:flex-row lg:overflow-hidden lg:p-5">
        {waDisconnected && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger-border bg-danger-bg px-4 py-3 text-xs text-danger-foreground lg:hidden">
            <span>Sesi WhatsApp bot terputus. Mulai ulang server untuk pairing ulang.</span>
            <button
              type="button"
              disabled={powerMutation.isPending}
              onClick={() => powerMutation.mutate({ serverId: id, action: "restart" })}
              className="rounded-lg border border-danger-border bg-background px-3 py-1.5 font-semibold text-foreground"
            >
              Pairing Ulang
            </button>
          </div>
        )}
        {waPairingCode && !waConnected && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#3B82F6]/40 bg-[#3B82F6]/10 px-4 py-3 text-xs lg:hidden">
            <div>
              <p className="font-semibold text-foreground">Pairing WhatsApp Siap</p>
              <p className="text-muted-foreground">Masukkan kode ini di WhatsApp → Perangkat Tertaut:</p>
            </div>
            <button
              type="button"
              onClick={() => copy(waPairingCode)}
              className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-1.5 font-mono text-sm font-bold text-[#60A5FA]"
            >
              {waPairingCode}
              <Copy className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
        {/* Mobile Action Buttons + 2x2 Stat Grid (< lg, matching Nusantara prototype) */}
        <div className="flex flex-col gap-3 lg:hidden">
          <div className="flex gap-2.5">
            {canStart ? (
              <button
                type="button"
                disabled={powerMutation.isPending}
                onClick={() => powerMutation.mutate({ serverId: id, action: "start" })}
                className="h-11 flex-1 rounded-[10px] bg-primary text-sm font-semibold text-primary-foreground transition-colors duration-150 hover:bg-primary/90 disabled:opacity-40"
              >
                {t("start")}
              </button>
            ) : (
              <button
                type="button"
                disabled={!canRestart || powerMutation.isPending}
                onClick={() => powerMutation.mutate({ serverId: id, action: "restart" })}
                className="h-11 flex-1 rounded-[10px] bg-primary text-sm font-semibold text-primary-foreground transition-colors duration-150 hover:bg-primary/90 disabled:opacity-40"
              >
                {t("restart")}
              </button>
            )}
            {canKill ? (
              <button
                type="button"
                disabled={powerMutation.isPending}
                onClick={() => powerMutation.mutate({ serverId: id, action: "kill" })}
                className="h-11 flex-1 rounded-[10px] border border-danger-border bg-danger-bg text-sm font-semibold text-danger-foreground transition-colors duration-150 disabled:opacity-40"
              >
                {t("kill")}
              </button>
            ) : (
              <button
                type="button"
                disabled={!canStop || powerMutation.isPending}
                onClick={() => powerMutation.mutate({ serverId: id, action: "stop" })}
                className="h-11 flex-1 rounded-[10px] border border-border bg-card text-sm font-semibold text-foreground transition-colors duration-150 hover:bg-muted disabled:opacity-40"
              >
                {t("stop")}
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            {/* CPU */}
            <div className="relative overflow-hidden rounded-xl border border-border bg-card p-3.5">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                <Cpu className="h-3.5 w-3.5" />
                {t("statsCpu")}
              </div>
              <div className="mt-2 text-xl font-bold tabular-nums text-foreground">
                {stats.cpu.toFixed(1)}%
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                {t("ofLimit", { limit: `${server?.cpu ?? 0}%` })}
              </div>
              <div className="absolute right-0 bottom-0 left-0 h-0.5 bg-[#3B82F6]" />
            </div>

            {/* Memory */}
            <div className="relative overflow-hidden rounded-xl border border-border bg-card p-3.5">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                <MemoryStick className="h-3.5 w-3.5" />
                {t("statsMemory")}
              </div>
              <div className="mt-2 text-xl font-bold tabular-nums text-foreground">
                {fmtMb(stats.memBytes / (1024 * 1024))}
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                {t("ofLimit", { limit: fmtMb(memLimitMb) })}
              </div>
              <div className="absolute right-0 bottom-0 left-0 h-0.5 bg-[#3B82F6]" />
            </div>

            {/* Uptime */}
            <div className="relative overflow-hidden rounded-xl border border-border bg-card p-3.5">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                <Timer className="h-3.5 w-3.5" />
                {t("statsUptime")}
              </div>
              <div className="mt-2 text-xl font-bold tabular-nums text-foreground">
                {fmtUptime(stats.uptimeMs)}
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                {stats.uptimeMs > 0 ? tStatus(wsStatus) : t("notRunning")}
              </div>
            </div>

            {/* Address */}
            <button
              type="button"
              onClick={() => alloc && copy(allocDisplay)}
              className="relative overflow-hidden rounded-xl border border-border bg-card p-3.5 text-left transition-colors hover:bg-muted/50"
            >
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                <Globe className="h-3.5 w-3.5" />
                {t("statsAddress")}
              </div>
              <div className="mt-2 font-mono text-[15px] font-bold text-foreground">
                {allocPort}
              </div>
              <div className="mt-0.5 truncate font-mono text-xs text-muted-foreground">
                {allocHost}
              </div>
            </button>
          </div>
        </div>

        {/* Console Panel (Mobile & Desktop) */}
        <div className="flex min-h-[300px] flex-1 flex-col overflow-hidden rounded-xl border border-border bg-card lg:min-h-0">
          {/* Desktop console top bar */}
          <div className="hidden h-12 shrink-0 items-center justify-between border-b border-border px-4 lg:flex">
            <div className="flex items-center gap-2.5">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  !connected
                    ? "animate-pulse bg-[#737373]"
                    : isRunning
                      ? "bg-[#3B82F6]"
                      : wsStatus === "starting" || wsStatus === "stopping"
                        ? "animate-pulse bg-[#3B82F6]"
                        : "bg-[#737373]"
                }`}
              />
              <span className="text-sm font-semibold text-foreground">{server?.name}</span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  isRunning
                    ? "bg-[#3B82F6]/15 text-[#2563EB] dark:text-[#60A5FA]"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                {tStatus(wsStatus)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!canStart || powerMutation.isPending}
                onClick={() => powerMutation.mutate({ serverId: id, action: "start" })}
                className="h-8 rounded-[10px] bg-primary px-3 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-35"
              >
                {t("start")}
              </button>
              <button
                type="button"
                disabled={!canRestart || powerMutation.isPending}
                onClick={() => powerMutation.mutate({ serverId: id, action: "restart" })}
                className="h-8 rounded-[10px] border border-border bg-background px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-35"
              >
                {t("restart")}
              </button>
              {canKill ? (
                <button
                  type="button"
                  disabled={powerMutation.isPending}
                  onClick={() => powerMutation.mutate({ serverId: id, action: "kill" })}
                  className="h-8 rounded-[10px] border border-danger-border bg-danger-bg px-3 text-xs font-semibold text-danger-foreground transition-colors disabled:cursor-not-allowed disabled:opacity-35"
                >
                  {t("kill")}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!canStop || powerMutation.isPending}
                  onClick={() => powerMutation.mutate({ serverId: id, action: "stop" })}
                  className="h-8 rounded-[10px] border border-danger-border bg-danger-bg px-3 text-xs font-semibold text-danger-foreground transition-colors disabled:cursor-not-allowed disabled:opacity-35"
                >
                  {t("stop")}
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto bg-card p-3.5 font-mono text-xs leading-[1.7]">
            {waDisconnected && (
              <div className="mb-3 hidden items-center justify-between gap-3 rounded-xl border border-danger-border bg-danger-bg px-4 py-2.5 font-sans text-xs text-danger-foreground lg:flex">
                <span>Sesi WhatsApp bot terputus. Mulai ulang server untuk pairing ulang.</span>
                <button
                  type="button"
                  disabled={powerMutation.isPending}
                  onClick={() => powerMutation.mutate({ serverId: id, action: "restart" })}
                  className="rounded-lg border border-danger-border bg-background px-3 py-1 font-semibold text-foreground"
                >
                  Pairing Ulang
                </button>
              </div>
            )}
            {waPairingCode && !waConnected && (
              <div className="mb-3 hidden items-center justify-between gap-3 rounded-xl border border-[#3B82F6]/40 bg-[#3B82F6]/10 px-4 py-2.5 font-sans text-xs lg:flex">
                <div>
                  <p className="font-semibold text-foreground">Pairing WhatsApp Siap</p>
                  <p className="text-muted-foreground">Buka WhatsApp → Perangkat Tertaut → Tautkan dengan nomor telepon:</p>
                </div>
                <button
                  type="button"
                  onClick={() => copy(waPairingCode)}
                  className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-1.5 font-mono text-sm font-bold text-[#60A5FA]"
                >
                  {waPairingCode}
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            {lines.length === 0 ? (
              <div className="text-muted-foreground">{t("waitingOutput")}</div>
            ) : (
              lines.map((line, i) => (
                <div key={i} className="whitespace-pre-wrap break-all text-muted-foreground">
                  <AnsiLine raw={line} />
                </div>
              ))
            )}
            <div ref={consoleEndRef} />
          </div>

          <div className="flex h-[52px] shrink-0 items-center gap-2.5 border-t border-border bg-card pr-1.5 pl-4">
            <span className="font-mono text-sm text-muted-foreground">{">"}</span>
            <input
              aria-label={t("commandPlaceholder")}
              className="flex-1 bg-transparent font-mono text-[13px] text-foreground outline-none placeholder:text-muted-foreground/70"
              placeholder={t("commandPlaceholder")}
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") sendCommand();
              }}
            />
            <button
              type="button"
              aria-label={t("send")}
              onClick={sendCommand}
              className="flex h-11 w-11 items-center justify-center rounded-lg text-foreground transition-colors hover:bg-muted"
            >
              <SendHorizontal className="h-[18px] w-[18px]" />
            </button>
          </div>
        </div>

        {/* Desktop Stats Sidebar (>= lg, Nusantara single-palette blue sparklines) */}
        <aside className="hidden w-[272px] shrink-0 flex-col overflow-hidden rounded-xl border border-border bg-card lg:flex">
          <div className="overflow-y-auto">
            <StatRow icon={Globe} label={t("statsAddress")}>
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-mono text-sm font-semibold text-foreground">
                  {allocDisplay}
                </span>
                {alloc && (
                  <button
                    type="button"
                    aria-label={tc("copy")}
                    onClick={() => copy(allocDisplay)}
                    className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </StatRow>
            <StatRow icon={Timer} label={t("statsUptime")}>
              <span className="text-sm font-semibold tabular-nums text-foreground">
                {stats.uptimeMs > 0 ? fmtUptime(stats.uptimeMs) : t("notRunning")}
              </span>
            </StatRow>
            <StatRow icon={Cpu} label={t("statsCpu")} chart={<Sparkline data={cpuHistory} color="blue" className="h-12 w-full" />}>
              <div className="flex items-baseline gap-1.5">
                <span className="text-xl font-bold tabular-nums text-foreground">{stats.cpu.toFixed(1)}%</span>
                <span className="text-xs text-muted-foreground">{t("ofLimit", { limit: `${server?.cpu ?? 0}%` })}</span>
              </div>
            </StatRow>
            <StatRow icon={MemoryStick} label={t("statsMemory")} chart={<Sparkline data={ramHistory} color="blue" className="h-12 w-full" />}>
              <div className="flex items-baseline gap-1.5">
                <span className="text-xl font-bold tabular-nums text-foreground">
                  {fmtMb(stats.memBytes / (1024 * 1024))}
                </span>
                <span className="text-xs text-muted-foreground">{t("ofLimit", { limit: fmtMb(memLimitMb) })}</span>
              </div>
            </StatRow>
            <StatRow icon={HardDrive} label={t("statsDisk")} chart={<Sparkline data={diskHistory} color="blue" className="h-12 w-full" />}>
              <div className="flex items-baseline gap-1.5">
                <span className="text-xl font-bold tabular-nums text-foreground">{fmtMb(stats.diskMb)}</span>
                <span className="text-xs text-muted-foreground">{t("ofLimit", { limit: fmtMb(server?.disk ?? 0) })}</span>
              </div>
            </StatRow>
            <StatRow icon={ArrowDown} label={t("statsInbound")} chart={<Sparkline data={rxHistory} color="blue" className="h-12 w-full" />}>
              <span className="text-xl font-bold tabular-nums text-foreground">{fmtBytes(rxHistory[rxHistory.length - 1] ?? 0)}</span>
            </StatRow>
            <StatRow icon={ArrowUp} label={t("statsOutbound")} chart={<Sparkline data={txHistory} color="blue" className="h-12 w-full" />}>
              <span className="text-xl font-bold tabular-nums text-foreground">{fmtBytes(txHistory[txHistory.length - 1] ?? 0)}</span>
            </StatRow>
          </div>
        </aside>
      </div>

      <Dialog open={eulaDialogOpen} onOpenChange={(open) => { if (!open) eulaShownRef.current = false; setEulaDialogOpen(open); }}>
        <DialogPopup showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{t("eulaTitle")}</DialogTitle>
            <DialogDescription>{t("eulaDescription")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button
              type="button"
              onClick={() => setEulaDialogOpen(false)}
              className="rounded-[10px] px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted"
            >
              {tc("cancel")}
            </button>
            <button
              type="button"
              disabled={eulaAccepting}
              onClick={() => void acceptEula()}
              className="rounded-[10px] bg-primary px-3.5 py-1.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {t("eulaAccept")}
            </button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      <Dialog open={javaDialogOpen} onOpenChange={(open) => { if (!open) javaShownRef.current = false; setJavaDialogOpen(open); }}>
        <DialogPopup showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{t("javaTitle")}</DialogTitle>
            <DialogDescription>{t("javaDescription")}</DialogDescription>
          </DialogHeader>
          {dockerImageOptions.length > 0 && (
            <div className="px-5 py-3">
              <DropdownMenu>
                <DropdownMenuTrigger className="flex w-full items-center justify-between rounded-[10px] border border-border bg-background px-3 py-2 text-sm text-foreground outline-none transition-colors hover:bg-muted data-[popup-open]:border-ring">
                  <span className="truncate">{dockerImageOptions.find((o) => o.tag === javaSelectedImage)?.label ?? javaSelectedImage}</span>
                  <ChevronDown className="ml-2 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  {dockerImageOptions.map(({ tag, label }) => (
                    <DropdownMenuItem
                      key={tag}
                      onClick={() => setJavaSelectedImage(tag)}
                      className="flex cursor-pointer items-center gap-2.5 text-sm"
                    >
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${tag === javaSelectedImage ? "bg-[#3B82F6]" : "bg-transparent"}`} />
                      {label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )}
          <DialogFooter>
            <button
              type="button"
              onClick={() => setJavaDialogOpen(false)}
              className="rounded-[10px] px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted"
            >
              {tc("cancel")}
            </button>
            <button
              type="button"
              disabled={updateImageMutation.isPending || !javaSelectedImage}
              onClick={() => updateImageMutation.mutate({ serverId: id, image: javaSelectedImage })}
              className="rounded-[10px] bg-primary px-3.5 py-1.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {t("javaApply")}
            </button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </>
  );
}
