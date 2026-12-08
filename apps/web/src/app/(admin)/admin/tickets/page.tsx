"use client";

import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { LifeBuoy, Send, Loader2, MessageSquare, Sparkles, Bot } from "lucide-react";
import { orpc, queryClient } from "@/utils/orpc";

const inputCls =
  "w-full rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground outline-none placeholder:text-muted-foreground/50 focus:border-ring transition-colors";

export default function AdminTicketsPage() {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");

  const { data: tickets = [], isLoading } = useQuery(
    orpc.tickets.adminList.queryOptions(),
  );

  const { data: detail, isFetching: detailLoading } = useQuery({
    ...orpc.tickets.get.queryOptions({ input: { id: selectedId ?? "" } }),
    enabled: Boolean(selectedId),
  });

  const replyMut = useMutation(
    orpc.tickets.adminReply.mutationOptions({
      onSuccess: () => {
        toast.success("Balasan dikirim (notifikasi Telegram otomatis jika user tertaut)");
        setReplyText("");
        void queryClient.invalidateQueries({
          queryKey: orpc.tickets.get.queryKey({ input: { id: selectedId ?? "" } }),
        });
        void queryClient.invalidateQueries({
          queryKey: orpc.tickets.adminList.queryKey(),
        });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  const statusMut = useMutation(
    orpc.tickets.adminUpdateStatus.mutationOptions({
      onSuccess: () => {
        toast.success("Status tiket diperbarui");
        void queryClient.invalidateQueries({
          queryKey: orpc.tickets.get.queryKey({ input: { id: selectedId ?? "" } }),
        });
        void queryClient.invalidateQueries({
          queryKey: orpc.tickets.adminList.queryKey(),
        });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  const draftMut = useMutation(
    orpc.tickets.adminGenerateDraft.mutationOptions({
      onSuccess: (res) => {
        setReplyText(res.draft);
        toast.success(
          res.cached ? "Draft AI dimuat dari cache (0 token)" : "Draft balasan AI siap dikirim",
        );
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  return (
    <div className="flex-1 overflow-auto px-4 py-5 md:px-6">
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex items-center gap-2.5">
          <LifeBuoy className="h-5 w-5 text-primary" />
          <div>
            <h1 className="text-base font-semibold text-foreground">
              Manajemen Tiket Support
            </h1>
            <p className="text-xs text-muted-foreground">
              Jawab tiket pengguna. Balasan admin otomatis dikirim ke Bot Telegram user jika akunnya tertaut.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="rounded-xl border border-border bg-card p-3 space-y-2">
            <h2 className="text-xs font-semibold text-foreground px-1">
              Semua Tiket ({tickets.length})
            </h2>
            {isLoading ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground p-3">
                <Loader2 className="h-4 w-4 animate-spin" /> Memuat...
              </div>
            ) : tickets.length === 0 ? (
              <p className="text-xs text-muted-foreground p-3">
                Belum ada tiket masuk.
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
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          tk.status === "answered"
                            ? "bg-emerald-500/15 text-emerald-400"
                            : tk.status === "closed"
                              ? "bg-muted text-muted-foreground"
                              : "bg-amber-500/15 text-amber-400"
                        }`}
                      >
                        {tk.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1 truncate">
                      {tk.userName || tk.userEmail} · {tk.category}
                      {tk.escalated ? " · Eskalasi" : ""}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-2 rounded-xl border border-border bg-card p-4 flex flex-col min-h-[400px]">
            {!selectedId ? (
              <div className="flex-1 flex flex-col items-center justify-center gap-2 text-muted-foreground">
                <MessageSquare className="h-8 w-8 opacity-50" />
                <p className="text-xs">Pilih tiket untuk melihat detail dan membalas.</p>
              </div>
            ) : detailLoading || !detail ? (
              <div className="flex-1 flex items-center justify-center text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin mr-2" /> Memuat...
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">
                      {detail.ticket.subject}
                    </h3>
                    <p className="text-[11px] text-muted-foreground">
                      {detail.ticket.category} · prioritas {detail.ticket.priority}
                    </p>
                  </div>
                  <select
                    value={detail.ticket.status}
                    onChange={(e) =>
                      statusMut.mutate({
                        ticketId: detail.ticket.id,
                        status: e.target.value as "open" | "answered" | "closed",
                      })
                    }
                    className="rounded-md border border-border bg-background px-2.5 py-1 text-xs text-foreground"
                  >
                    <option value="open">Open</option>
                    <option value="answered">Answered</option>
                    <option value="closed">Closed</option>
                  </select>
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
                          {m.senderRole === "ai"
                            ? "Asisten AI"
                            : `${m.senderName || m.senderRole} (${m.senderRole})`}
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

                <div className="pt-3 border-t border-border flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={draftMut.isPending}
                    onClick={() => draftMut.mutate({ ticketId: detail.ticket.id })}
                    className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
                  >
                    {draftMut.isPending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5 text-primary" />
                    )}
                    Draft AI
                  </button>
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
                    placeholder="Tulis balasan admin..."
                    className={`${inputCls} flex-1 min-w-[180px]`}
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
                    <Send className="h-3.5 w-3.5" /> Balas
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
