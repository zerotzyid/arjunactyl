"use client";

import { useEffect, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Bot,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Send,
  Link2,
  Trash2,
  Loader2,
  BellRing,
  Webhook,
  Megaphone,
} from "lucide-react";
import { orpc, queryClient } from "@/utils/orpc";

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

export default function AdminTelegramPage() {
  const { data: cfg } = useQuery(orpc.telegramBot.adminGetConfig.queryOptions());
  const {
    data: info,
    isFetching: infoLoading,
    refetch: refetchInfo,
  } = useQuery(orpc.telegramBot.adminGetWebhookInfo.queryOptions());

  const [enabled, setEnabled] = useState(false);
  const [botToken, setBotToken] = useState("");
  const [botUsername, setBotUsername] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");
  const [adminChatId, setAdminChatId] = useState("");
  const [alertPayment, setAlertPayment] = useState(true);
  const [alertNodeOffline, setAlertNodeOffline] = useState(true);
  const [alertAbuse, setAlertAbuse] = useState(true);

  const [webhookUrl, setWebhookUrl] = useState("");
  const [testChatId, setTestChatId] = useState("");
  const [testMessage, setTestMessage] = useState(
    "Tes pesan berhasil dari Bot Resmi Arjunactyl!",
  );
  const [broadcastMsg, setBroadcastMsg] = useState("");
  const [annTitle, setAnnTitle] = useState("");
  const [annMsg, setAnnMsg] = useState("");
  const [annTone, setAnnTone] = useState<"info" | "warning" | "success" | "danger">("info");

  const { data: annList = [] } = useQuery(
    orpc.announcements.adminList.queryOptions(),
  );

  useEffect(() => {
    if (typeof window !== "undefined") {
      setWebhookUrl(`${window.location.origin}/api/telegram/webhook`);
    }
  }, []);

  useEffect(() => {
    if (!cfg) return;
    setEnabled(cfg.enabled);
    setBotUsername(cfg.botUsername ?? "");
    setAdminChatId(cfg.adminChatId ?? "");
    setTestChatId((prev) => prev || cfg.adminChatId || "");
    setAlertPayment(cfg.alertPayment);
    setAlertNodeOffline(cfg.alertNodeOffline);
    setAlertAbuse(cfg.alertAbuse);
  }, [cfg]);

  const saveMut = useMutation(
    orpc.telegramBot.adminSaveConfig.mutationOptions({
      onSuccess: () => {
        toast.success("Pengaturan Bot Telegram Resmi disimpan");
        setBotToken("");
        setWebhookSecret("");
        void queryClient.invalidateQueries({
          queryKey: orpc.telegramBot.adminGetConfig.queryKey(),
        });
        void refetchInfo();
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  const setWebhookMut = useMutation(
    orpc.telegramBot.adminSetWebhook.mutationOptions({
      onSuccess: (res) => {
        toast.success(res.description);
        void refetchInfo();
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  const deleteWebhookMut = useMutation(
    orpc.telegramBot.adminDeleteWebhook.mutationOptions({
      onSuccess: () => {
        toast.success("Webhook Telegram dihapus");
        void refetchInfo();
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  const testMsgMut = useMutation(
    orpc.telegramBot.adminSendTestMessage.mutationOptions({
      onSuccess: () => toast.success("Pesan tes berhasil dikirim ke Telegram"),
      onError: (err) => toast.error(err.message),
    }),
  );

  const unlinkMut = useMutation(
    orpc.telegramBot.adminUnlinkUser.mutationOptions({
      onSuccess: () => {
        toast.success("Tautan pengguna diputuskan");
        void queryClient.invalidateQueries({
          queryKey: orpc.telegramBot.adminGetConfig.queryKey(),
        });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  const syncMut = useMutation(
    orpc.telegramBot.adminSyncUpdates.mutationOptions({
      onSuccess: (res) => {
        if (res.skippedBecauseWebhook) {
          toast.info("Webhook sedang aktif, pesan masuk diproses otomatis lewat webhook.");
        } else {
          toast.success(`Berhasil memproses ${res.processed} pesan tertunda`);
          void queryClient.invalidateQueries({
            queryKey: orpc.telegramBot.adminGetConfig.queryKey(),
          });
          void refetchInfo();
        }
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  const broadcastMut = useMutation(
    orpc.announcements.adminBroadcastTelegram.mutationOptions({
      onSuccess: (res) => {
        toast.success(`Broadcast terkirim ke ${res.sent}/${res.total} pengguna Telegram`);
        setBroadcastMsg("");
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  const createAnnMut = useMutation(
    orpc.announcements.adminCreate.mutationOptions({
      onSuccess: () => {
        toast.success("Banner pengumuman panel ditambahkan");
        setAnnTitle("");
        setAnnMsg("");
        void queryClient.invalidateQueries({
          queryKey: orpc.announcements.adminList.queryKey(),
        });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  const toggleAnnMut = useMutation(
    orpc.announcements.adminToggle.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries({
          queryKey: orpc.announcements.adminList.queryKey(),
        });
      },
    }),
  );

  const deleteAnnMut = useMutation(
    orpc.announcements.adminDelete.mutationOptions({
      onSuccess: () => {
        toast.success("Pengumuman dihapus");
        void queryClient.invalidateQueries({
          queryKey: orpc.announcements.adminList.queryKey(),
        });
      },
    }),
  );

  return (
    <div className="flex-1 overflow-auto px-4 py-5 md:px-6">
      <div className="mx-auto max-w-4xl space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Bot className="h-5 w-5 text-primary" />
            <div>
              <h1 className="text-base font-semibold text-foreground">
                Pengaturan Bot Telegram Resmi
              </h1>
              <p className="text-xs text-muted-foreground">
                Kelola token @BotFather, webhook resmi, notifikasi admin otomatis, perintah /stats, dan pengguna tertaut.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={syncMut.isPending}
              onClick={() => syncMut.mutate(undefined)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted transition-colors"
            >
              {syncMut.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Sync Pesan Masuk
            </button>
            <button
              type="button"
              disabled={infoLoading}
              onClick={() => void refetchInfo()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted transition-colors"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${infoLoading ? "animate-spin" : ""}`} />
              Cek Status Bot
            </button>
          </div>
        </div>

        {/* Live Status Card */}
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {info?.configured && info.valid ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
              ) : (
                <XCircle className="h-5 w-5 text-amber-400 shrink-0" />
              )}
              <div>
                <p className="text-sm font-semibold text-foreground">
                  {!info?.configured
                    ? "Bot Token belum dikonfigurasi"
                    : info.valid
                      ? `${info.bot?.firstName || "Bot"} (@${info.bot?.username || "-"})`
                      : `Token tidak valid: ${info.error}`}
                </p>
                <p className="text-xs text-muted-foreground">
                  {info?.configured && info.valid
                    ? info.webhook?.url
                      ? `Webhook aktif: ${info.webhook.url} (Pending: ${info.webhook.pendingUpdateCount})`
                      : `Webhook belum dipasang — Mode Auto-Polling aktif setiap 4 detik (Pending: ${info.webhook?.pendingUpdateCount ?? 0})`
                    : "Masukkan token dari @BotFather di bawah lalu klik Simpan."}
                </p>
                {info?.configured && info.valid && info.webhook?.lastErrorMessage && (
                  <p className="text-[11px] text-destructive mt-0.5">
                    Error terakhir Telegram: {info.webhook.lastErrorMessage}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Config Form */}
        <div className="rounded-xl border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Kredensial & Alert Bot Resmi
              </h2>
              <p className="text-xs text-muted-foreground">
                Token & secret disimpan terenkripsi di database.
              </p>
            </div>
            <Toggle enabled={enabled} onChange={setEnabled} />
          </div>
          <div className="p-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-foreground mb-1">
                  Bot Token (@BotFather){" "}
                  {cfg?.tokenSet && (
                    <span className="text-emerald-400 font-normal">(Tersimpan)</span>
                  )}
                </label>
                <input
                  type="password"
                  value={botToken}
                  onChange={(e) => setBotToken(e.target.value)}
                  placeholder={
                    cfg?.tokenSet
                      ? "Kosongkan jika tidak ingin mengubah"
                      : "123456789:ABCdef..."
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-foreground mb-1">
                  Username Bot (tanpa @)
                </label>
                <input
                  type="text"
                  value={botUsername}
                  onChange={(e) => setBotUsername(e.target.value)}
                  placeholder="ArjunactylOfficialBot"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-foreground mb-1">
                  Webhook Secret Token (Opsional){" "}
                  {cfg?.webhookSecretSet && (
                    <span className="text-emerald-400 font-normal">(Tersimpan)</span>
                  )}
                </label>
                <input
                  type="password"
                  value={webhookSecret}
                  onChange={(e) => setWebhookSecret(e.target.value)}
                  placeholder={
                    cfg?.webhookSecretSet
                      ? "Kosongkan jika tidak mengubah"
                      : "Rahasia verifikasi header webhook"
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-foreground mb-1">
                  Admin Alert Chat ID (untuk alert & perintah /stats)
                </label>
                <input
                  type="text"
                  value={adminChatId}
                  onChange={(e) => setAdminChatId(e.target.value)}
                  placeholder="Contoh: 123456789"
                  className={inputCls}
                />
              </div>
            </div>

            <div className="rounded-lg border border-border bg-background p-3 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <BellRing className="h-3.5 w-3.5 text-primary" />
                Notifikasi Otomatis ke Admin Chat ID
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <label className="flex items-center justify-between rounded-md border border-border px-2.5 py-2 cursor-pointer">
                  <span>Pembayaran QRIS masuk</span>
                  <Toggle enabled={alertPayment} onChange={setAlertPayment} />
                </label>
                <label className="flex items-center justify-between rounded-md border border-border px-2.5 py-2 cursor-pointer">
                  <span>Node Wings offline</span>
                  <Toggle
                    enabled={alertNodeOffline}
                    onChange={setAlertNodeOffline}
                  />
                </label>
                <label className="flex items-center justify-between rounded-md border border-border px-2.5 py-2 cursor-pointer">
                  <span>Laporan abuse baru</span>
                  <Toggle enabled={alertAbuse} onChange={setAlertAbuse} />
                </label>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={saveMut.isPending}
                onClick={() =>
                  saveMut.mutate({
                    enabled,
                    ...(botToken.trim() ? { botToken: botToken.trim() } : {}),
                    botUsername,
                    ...(webhookSecret.trim()
                      ? { webhookSecret: webhookSecret.trim() }
                      : {}),
                    adminChatId,
                    alertPayment,
                    alertNodeOffline,
                    alertAbuse,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-foreground px-3.5 py-1.5 text-xs font-medium text-background hover:opacity-90 disabled:opacity-50"
              >
                {saveMut.isPending && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                Simpan Pengaturan Bot
              </button>
            </div>
          </div>
        </div>

        {/* Webhook Setup */}
        <div className="rounded-xl border border-border bg-card">
          <div className="flex items-center gap-2 border-b border-border px-4 py-3">
            <Webhook className="h-4 w-4 text-primary" />
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                SetWebhook Otomatis ke Telegram API
              </h2>
              <p className="text-xs text-muted-foreground">
                Wajib HTTPS publik agar Telegram dapat mengirim perintah /start, /link, /saldo, /servers, /status, dan /stats.
              </p>
            </div>
          </div>
          <div className="p-4 flex flex-col sm:flex-row gap-2.5">
            <input
              type="url"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://panel-kamu.com/api/telegram/webhook"
              className={inputCls}
            />
            <button
              type="button"
              disabled={setWebhookMut.isPending || !webhookUrl.trim()}
              onClick={() =>
                setWebhookMut.mutate({ webhookUrl: webhookUrl.trim() })
              }
              className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-lg bg-foreground px-3 py-1.5 text-xs font-medium text-background hover:opacity-90 disabled:opacity-50"
            >
              {setWebhookMut.isPending && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              )}
              Pasang Webhook
            </button>
            <button
              type="button"
              disabled={deleteWebhookMut.isPending}
              onClick={() => deleteWebhookMut.mutate(undefined)}
              className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
            >
              Hapus Webhook
            </button>
          </div>
        </div>

        {/* Test Message */}
        <div className="rounded-xl border border-border bg-card">
          <div className="flex items-center gap-2 border-b border-border px-4 py-3">
            <Send className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-semibold text-foreground">
              Tes Kirim Pesan Telegram
            </h2>
          </div>
          <div className="p-4 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              value={testChatId}
              onChange={(e) => setTestChatId(e.target.value)}
              placeholder="Chat ID tujuan"
              className={inputCls}
            />
            <input
              type="text"
              value={testMessage}
              onChange={(e) => setTestMessage(e.target.value)}
              placeholder="Isi pesan tes"
              className={inputCls}
            />
            <button
              type="button"
              disabled={testMsgMut.isPending || !testChatId.trim()}
              onClick={() =>
                testMsgMut.mutate({
                  chatId: testChatId.trim(),
                  message: testMessage,
                })
              }
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-foreground px-3 py-1.5 text-xs font-medium text-background hover:opacity-90 disabled:opacity-50"
            >
              {testMsgMut.isPending && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              )}
              Kirim Tes Pesan
            </button>
          </div>
        </div>

        {/* Linked Users */}
        <div className="rounded-xl border border-border bg-card">
          <div className="flex items-center gap-2 border-b border-border px-4 py-3">
            <Link2 className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-semibold text-foreground">
              Pengguna Tertaut ({cfg?.linkedUsers.length ?? 0})
            </h2>
          </div>
          <div className="p-4">
            {!cfg || cfg.linkedUsers.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Belum ada pengguna yang menautkan akun Telegramnya.
              </p>
            ) : (
              <div className="divide-y divide-border rounded-lg border border-border bg-background">
                {cfg.linkedUsers.map((u) => (
                  <div
                    key={u.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-medium text-foreground">
                        {u.userName || u.userEmail || u.userId}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Chat ID: {u.telegramChatId}
                        {u.telegramUsername ? ` · @${u.telegramUsername}` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={unlinkMut.isPending}
                      onClick={() => unlinkMut.mutate({ linkId: u.id })}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="h-3 w-3" /> Putuskan
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Broadcast Telegram & Pengumuman Global Panel */}
        <div className="rounded-xl border border-border bg-card">
          <div className="flex items-center gap-2 border-b border-border px-4 py-3">
            <Megaphone className="h-4 w-4 text-primary" />
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Broadcast Telegram & Banner Pengumuman Panel
              </h2>
              <p className="text-xs text-muted-foreground">
                Kirim pesan massal ke semua user Telegram tertaut atau tampilkan banner pengumuman di panel user.
              </p>
            </div>
          </div>
          <div className="p-4 space-y-4">
            <div className="space-y-2">
              <label className="block text-xs font-medium text-foreground">
                Broadcast Massal ke User Telegram ({cfg?.linkedUsers.length ?? 0} user)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={broadcastMsg}
                  onChange={(e) => setBroadcastMsg(e.target.value)}
                  placeholder="Tulis pengumuman untuk dikirim ke semua Telegram user..."
                  className={inputCls}
                />
                <button
                  type="button"
                  disabled={broadcastMut.isPending || broadcastMsg.trim().length < 2}
                  onClick={() => broadcastMut.mutate({ message: broadcastMsg })}
                  className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-lg bg-foreground px-3 py-1.5 text-xs font-medium text-background hover:opacity-90 disabled:opacity-50"
                >
                  {broadcastMut.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Kirim Broadcast
                </button>
              </div>
            </div>

            <div className="border-t border-border pt-3 space-y-2.5">
              <label className="block text-xs font-medium text-foreground">
                Tambah Banner Pengumuman Global di Panel
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  placeholder="Judul singkat"
                  className={inputCls}
                />
                <input
                  type="text"
                  value={annMsg}
                  onChange={(e) => setAnnMsg(e.target.value)}
                  placeholder="Isi pengumuman untuk user panel"
                  className={inputCls}
                />
                <div className="flex gap-2">
                  <select
                    value={annTone}
                    onChange={(e) =>
                      setAnnTone(e.target.value as "info" | "warning" | "success" | "danger")
                    }
                    className={inputCls}
                  >
                    <option value="info">Info</option>
                    <option value="success">Sukses / Promo</option>
                    <option value="warning">Peringatan</option>
                    <option value="danger">Darurat</option>
                  </select>
                  <button
                    type="button"
                    disabled={createAnnMut.isPending || !annTitle.trim() || !annMsg.trim()}
                    onClick={() =>
                      createAnnMut.mutate({
                        title: annTitle,
                        message: annMsg,
                        tone: annTone,
                      })
                    }
                    className="shrink-0 rounded-lg bg-foreground px-3 py-1.5 text-xs font-medium text-background hover:opacity-90 disabled:opacity-50"
                  >
                    Terbitkan
                  </button>
                </div>
              </div>

              {annList.length > 0 && (
                <div className="divide-y divide-border rounded-lg border border-border bg-background">
                  {annList.map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-foreground truncate">
                          [{a.tone.toUpperCase()}] {a.title}
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">
                          {a.message}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Toggle
                          enabled={a.isActive}
                          onChange={(v) =>
                            toggleAnnMut.mutate({ id: a.id, isActive: v })
                          }
                        />
                        <button
                          type="button"
                          onClick={() => deleteAnnMut.mutate({ id: a.id })}
                          className="p-1 text-muted-foreground hover:text-destructive"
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
      </div>
    </div>
  );
}
