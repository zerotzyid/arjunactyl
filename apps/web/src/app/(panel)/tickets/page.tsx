"use client";

import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  LifeBuoy,
  Plus,
  Send,
  Loader2,
  MessageSquare,
  CheckCircle2,
  HelpCircle,
  X,
  Bot,
  UserCheck,
} from "lucide-react";
import { orpc, queryClient } from "@/utils/orpc";

const inputCls =
  "w-full rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground outline-none placeholder:text-muted-foreground/50 focus:border-ring transition-colors";

const FAQ_ITEMS = [
  {
    q: "Bagaimana cara menautkan Bot Telegram agar dapat notifikasi & cek saldo?",
    a: "Buka menu Akun -> tab Notifikasi -> klik Buat Kode Tautan (format ARJ-XXXXXX), lalu kirim /link KODE ke bot Telegram resmi kami.",
  },
  {
    q: "Bagaimana cara upload project atau bot .zip ke server?",
    a: "Buka Server -> tab Files -> klik ikon Roket (Auto-Deploy .ZIP), pilih file .zip kamu, lalu klik Deploy Sekarang. File akan otomatis diekstrak dan server di-restart.",
  },
  {
    q: "Bagaimana cara klaim subdomain gratis untuk server?",
    a: "Buka Server -> tab Network -> bagian Subdomain Otomatis (Cloudflare), masukkan nama subdomain yang kamu inginkan lalu klik Klaim.",
  },
  {
    q: "Pembayaran QRIS sudah berhasil tapi saldo/server belum masuk?",
    a: "Tunggu 10–30 detik untuk sinkronisasi otomatis. Jika masih tertunda, buat tiket kategori Billing dengan menyertakan ID invoice kamu.",
  },
];

function StatusBadge({ status }: { status: string }) {
  const cls =
    status === "answered"
      ? "bg-emerald-500/15 text-emerald-400"
      : status === "closed"
        ? "bg-muted text-muted-foreground"
        : "bg-amber-500/15 text-amber-400";
  const label =
    status === "answered"
      ? "Dijawab Admin"
      : status === "closed"
        ? "Ditutup"
        : "Menunggu Balasan";
  return (
    <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${cls}`}>
      {label}
    </span>
  );
}

export default function UserTicketsPage() {
  const [tab, setTab] = useState<"tickets" | "faq">("tickets");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);

  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState<"general" | "billing" | "technical" | "abuse">("general");
  const [priority, setPriority] = useState<"low" | "normal" | "high">("normal");
  const [message, setMessage] = useState("");
  const [replyText, setReplyText] = useState("");

  const { data: tickets = [], isLoading } = useQuery(
    orpc.tickets.listMine.queryOptions(),
  );

  const { data: detail, isFetching: detailLoading } = useQuery({
    ...orpc.tickets.get.queryOptions({ input: { id: selectedId ?? "" } }),
    enabled: Boolean(selectedId),
  });

  const createMut = useMutation(
    orpc.tickets.create.mutationOptions({
      onSuccess: (res) => {
        toast.success("Tiket support berhasil dibuat");
        setNewOpen(false);
        setSubject("");
        setMessage("");
        setSelectedId(res.id);
        void queryClient.invalidateQueries({
          queryKey: orpc.tickets.listMine.queryKey(),
        });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  const replyMut = useMutation(
    orpc.tickets.reply.mutationOptions({
      onSuccess: () => {
        setReplyText("");
        void queryClient.invalidateQueries({
          queryKey: orpc.tickets.get.queryKey({ input: { id: selectedId ?? "" } }),
        });
        void queryClient.invalidateQueries({
          queryKey: orpc.tickets.listMine.queryKey(),
        });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  const closeMut = useMutation(
    orpc.tickets.close.mutationOptions({
      onSuccess: () => {
        toast.success("Tiket ditutup");
        void queryClient.invalidateQueries({
          queryKey: orpc.tickets.get.queryKey({ input: { id: selectedId ?? "" } }),
        });
        void queryClient.invalidateQueries({
          queryKey: orpc.tickets.listMine.queryKey(),
        });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  const escalateMut = useMutation(
    orpc.tickets.escalate.mutationOptions({
      onSuccess: () => {
        toast.success("Tiket diteruskan ke Admin");
        void queryClient.invalidateQueries({
          queryKey: orpc.tickets.get.queryKey({ input: { id: selectedId ?? "" } }),
        });
        void queryClient.invalidateQueries({
          queryKey: orpc.tickets.listMine.queryKey(),
        });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  return (
    <div className="flex-1 overflow-auto px-4 py-5 md:px-6">
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <LifeBuoy className="h-5 w-5 text-primary" />
            <div>
              <h1 className="text-base font-semibold text-foreground">
                Pusat Bantuan & Tiket Support
              </h1>
              <p className="text-xs text-muted-foreground">
                Baca panduan cepat atau hubungi tim support. Balasan admin otomatis dikirim ke Telegram kamu jika tertaut.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setNewOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-foreground px-3 py-1.5 text-xs font-medium text-background hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" />
            Buat Tiket Baru
          </button>
        </div>

        <div className="flex gap-2 border-b border-border">
          <button
            type="button"
            onClick={() => setTab("tickets")}
            className={`px-3 py-2 text-xs font-medium border-b-2 -mb-px transition-colors ${
              tab === "tickets"
                ? "border-foreground text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            Tiket Saya ({tickets.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("faq")}
            className={`px-3 py-2 text-xs font-medium border-b-2 -mb-px transition-colors ${
              tab === "faq"
                ? "border-foreground text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            Panduan Cepat & FAQ
          </button>
        </div>

        {tab === "faq" ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {FAQ_ITEMS.map((item) => (
              <div
                key={item.q}
                className="rounded-xl border border-border bg-card p-4 space-y-1.5"
              >
                <div className="flex items-start gap-2">
                  <HelpCircle className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                  <h2 className="text-xs font-semibold text-foreground">{item.q}</h2>
                </div>
                <p className="text-xs text-muted-foreground pl-6">{item.a}</p>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="rounded-xl border border-border bg-card p-3 space-y-2">
              <h2 className="text-xs font-semibold text-foreground px-1">
                Daftar Tiket
              </h2>
              {isLoading ? (
                <div className="flex items-center gap-2 text-xs text-muted-foreground p-3">
                  <Loader2 className="h-4 w-4 animate-spin" /> Memuat...
                </div>
              ) : tickets.length === 0 ? (
                <p className="text-xs text-muted-foreground p-3">
                  Belum ada tiket support.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {tickets.map((tk) => (
                    <button
                      key={tk.id}
                      type="button"
                      onClick={() => setSelectedId(tk.id)}
                      className={`w-full text-left rounded-lg border p-2.5 transition-colors ${
                        selectedId === tk.id
                          ? "border-primary bg-primary/10"
                          : "border-border bg-background hover:bg-muted/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-foreground truncate">
                          {tk.subject}
                        </span>
                        <StatusBadge status={tk.status} />
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-1">
                        {tk.category} · prioritas {tk.priority}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-2 rounded-xl border border-border bg-card p-4 flex flex-col min-h-[380px]">
              {!selectedId ? (
                <div className="flex-1 flex flex-col items-center justify-center gap-2 text-center text-muted-foreground">
                  <MessageSquare className="h-8 w-8 opacity-50" />
                  <p className="text-xs">Pilih tiket di sebelah kiri atau buat tiket baru.</p>
                </div>
              ) : detailLoading || !detail ? (
                <div className="flex-1 flex items-center justify-center text-xs text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin mr-2" /> Memuat percakapan...
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                    <div>
                      <h3 className="text-sm font-semibold text-foreground">
                        {detail.ticket.subject}
                      </h3>
                      <p className="text-[11px] text-muted-foreground">
                        Kategori: {detail.ticket.category} · Prioritas: {detail.ticket.priority}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={detail.ticket.status} />
                      {detail.ticket.status !== "closed" && !detail.ticket.escalated && (
                        <button
                          type="button"
                          disabled={escalateMut.isPending}
                          onClick={() => escalateMut.mutate({ ticketId: detail.ticket.id })}
                          className="inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-2 py-1 text-[11px] font-medium text-primary hover:bg-primary/20"
                        >
                          <UserCheck className="h-3 w-3" /> Hubungi Admin
                        </button>
                      )}
                      {detail.ticket.status !== "closed" && (
                        <button
                          type="button"
                          disabled={closeMut.isPending}
                          onClick={() => closeMut.mutate({ ticketId: detail.ticket.id })}
                          className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] text-muted-foreground hover:text-foreground"
                        >
                          <CheckCircle2 className="h-3 w-3" /> Tandai Selesai
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex-1 overflow-auto py-3 space-y-2.5 max-h-96">
                    {detail.messages.map((m) => (
                      <div
                        key={m.id}
                        className={`rounded-lg border px-3 py-2 text-xs ${
                          m.senderRole === "admin"
                            ? "border-primary/30 bg-primary/10"
                            : m.senderRole === "ai"
                              ? "border-emerald-500/30 bg-emerald-500/10"
                              : "border-border bg-background"
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px] text-muted-foreground mb-1">
                          <span className="inline-flex items-center gap-1 font-semibold text-foreground">
                            {m.senderRole === "ai" && <Bot className="h-3 w-3 text-emerald-400" />}
                            {m.senderRole === "admin"
                              ? `${m.senderName || "Admin"} (Staff)`
                              : m.senderRole === "ai"
                                ? "Asisten AI Arjunactyl"
                                : m.senderName || "Kamu"}
                          </span>
                          <span>
                            {new Date(m.createdAt).toLocaleString("id-ID")}
                          </span>
                        </div>
                        <p className="whitespace-pre-wrap text-foreground">
                          {m.message}
                        </p>
                      </div>
                    ))}
                  </div>

                  {detail.ticket.status !== "closed" && (
                    <div className="pt-3 border-t border-border flex gap-2">
                      <input
                        type="text"
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && replyText.trim()) {
                            replyMut.mutate({
                              ticketId: detail.ticket.id,
                              message: replyText,
                            });
                          }
                        }}
                        placeholder="Tulis balasan kamu..."
                        className={inputCls}
                      />
                      <button
                        type="button"
                        disabled={replyMut.isPending || !replyText.trim()}
                        onClick={() =>
                          replyMut.mutate({
                            ticketId: detail.ticket.id,
                            message: replyText,
                          })
                        }
                        className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-foreground px-3 py-1.5 text-xs font-medium text-background hover:opacity-90 disabled:opacity-50"
                      >
                        <Send className="h-3.5 w-3.5" /> Kirim
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {newOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setNewOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-foreground">
                Buat Tiket Support Baru
              </h3>
              <button
                type="button"
                onClick={() => setNewOpen(false)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-foreground mb-1">
                  Subjek
                </label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Contoh: Kendala topup QRIS / server tidak start"
                  className={inputCls}
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-foreground mb-1">
                    Kategori
                  </label>
                  <select
                    value={category}
                    onChange={(e) =>
                      setCategory(
                        e.target.value as "general" | "billing" | "technical" | "abuse",
                      )
                    }
                    className={inputCls}
                  >
                    <option value="general">Umum</option>
                    <option value="billing">Billing & QRIS</option>
                    <option value="technical">Teknis Server</option>
                    <option value="abuse">Keamanan / Abuse</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-foreground mb-1">
                    Prioritas
                  </label>
                  <select
                    value={priority}
                    onChange={(e) =>
                      setPriority(e.target.value as "low" | "normal" | "high")
                    }
                    className={inputCls}
                  >
                    <option value="low">Rendah</option>
                    <option value="normal">Normal</option>
                    <option value="high">Tinggi</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-foreground mb-1">
                  Pesan Detail
                </label>
                <textarea
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Jelaskan kendala kamu secara singkat..."
                  className={inputCls}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setNewOpen(false)}
                className="rounded-lg border border-border px-3 py-1.5 text-xs text-muted-foreground"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={
                  createMut.isPending ||
                  subject.trim().length < 4 ||
                  message.trim().length < 5
                }
                onClick={() =>
                  createMut.mutate({ subject, category, priority, message })
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-foreground px-3 py-1.5 text-xs font-medium text-background hover:opacity-90 disabled:opacity-50"
              >
                {createMut.isPending && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                Kirim Tiket
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
