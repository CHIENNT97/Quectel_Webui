import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  MailPlus,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  Trash2,
} from "lucide-react";
import { apiFetch, apiPost, CGI } from "../lib/api";
import { cachedFetch } from "../lib/cache";
import { useI18n } from "../lib/i18n";
import { useToast } from "../lib/toast";
import type { SmsInboxResponse, SmsMessage, SmsThread } from "../types/api";
import { Badge, Button, Card, Modal, SectionHeader, Skeleton } from "../components/ui";

function deriveThreads(messages: SmsMessage[]): SmsThread[] {
  const map = new Map<string, SmsThread>();
  for (const m of messages) {
    const key = m.addr || m.sender || "unknown";
    const ts = m.time ?? 0;
    const prev = map.get(key);
    if (!prev || ts >= prev.timestampSec) {
      map.set(key, {
        addr: key,
        sender: m.sender,
        display_name: m.display_name || key,
        latestMessage: m.content,
        timestamp: m.timestamp,
        timestampSec: ts,
        direction: m.direction,
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => b.timestampSec - a.timestampSec);
}

export function SmsPage({ embedded = false }: { embedded?: boolean }) {
  const { t } = useI18n();
  const toast = useToast();

  const [data, setData] = useState<SmsInboxResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedAddr, setSelectedAddr] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);
  const [busyDelete, setBusyDelete] = useState(false);

  // Compose modal
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeTo, setComposeTo] = useState("");
  const [composeBody, setComposeBody] = useState("");

  // Confirm Delete All modal
  const [deleteAllOpen, setDeleteAllOpen] = useState(false);

  const loadInbox = useCallback(async (force = false) => {
    setLoading(true);
    try {
      const res = await cachedFetch<SmsInboxResponse>(
        CGI.sms,
        () => apiFetch<SmsInboxResponse>(CGI.sms, { timeoutMs: 15000 }),
        { maxAgeMs: 25_000, force },
      );
      if (res.success) {
        setData(res);
      } else {
        toast.error(res.detail || res.error || "Failed to load SMS");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load SMS");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadInbox();
  }, [loadInbox]);

  const threads = useMemo(() => {
    const base =
      data?.threads && data.threads.length > 0
        ? [...data.threads].sort((a, b) => (b.timestampSec || 0) - (a.timestampSec || 0))
        : deriveThreads(data?.messages ?? []);
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (th) =>
        (th.display_name || th.addr).toLowerCase().includes(q) ||
        th.addr.toLowerCase().includes(q) ||
        (th.latestMessage || th.content || "").toLowerCase().includes(q),
    );
  }, [data, search]);

  const activeMessages = useMemo(() => {
    if (!selectedAddr || !data?.messages) return [];
    return data.messages
      .filter((m) => (m.addr || m.sender) === selectedAddr)
      .sort((a, b) => (a.time ?? 0) - (b.time ?? 0));
  }, [data, selectedAddr]);

  const activeThread = useMemo(
    () => threads.find((th) => th.addr === selectedAddr) || null,
    [threads, selectedAddr],
  );

  const sendMessage = async (phone: string, message: string): Promise<boolean> => {
    if (!phone.trim() || !message.trim()) return false;
    setSending(true);
    try {
      const res = await apiPost<{ success: boolean; error?: string; detail?: string }>(
        CGI.sms,
        { action: "send", phone: phone.trim(), message: message.trim() },
        { timeoutMs: 25000 },
      );
      if (!res.success) throw new Error(res.detail || res.error || "Send SMS failed");
      toast.success(t("sms.sentOk"));
      await loadInbox(true);
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Send SMS failed");
      return false;
    } finally {
      setSending(false);
    }
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAddr || !replyText.trim()) return;
    const ok = await sendMessage(selectedAddr, replyText);
    if (ok) setReplyText("");
  };

  const handleCompose = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await sendMessage(composeTo, composeBody);
    if (ok) {
      setSelectedAddr(composeTo.trim());
      setComposeTo("");
      setComposeBody("");
      setComposeOpen(false);
    }
  };

  const deleteSingle = async (msg: SmsMessage) => {
    setBusyDelete(true);
    try {
      const body =
        msg.storage === "SENT"
          ? { action: "delete", storage: "SENT", identities: msg.identity ? [msg.identity] : [] }
          : { action: "delete", indexes: msg.indexes, storage: msg.storage };
      const res = await apiPost<{ success: boolean; error?: string; detail?: string }>(
        CGI.sms,
        body,
      );
      if (!res.success) throw new Error(res.detail || res.error || "Delete failed");
      await loadInbox(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setBusyDelete(false);
    }
  };

  const deleteThread = async (addr: string) => {
    setBusyDelete(true);
    try {
      const res = await apiPost<{ success: boolean; error?: string; detail?: string }>(
        CGI.sms,
        { action: "delete", addr, index: "ALL" },
      );
      if (!res.success) throw new Error(res.detail || res.error || "Delete thread failed");
      setSelectedAddr(null);
      await loadInbox(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete thread failed");
    } finally {
      setBusyDelete(false);
    }
  };

  const deleteAll = async () => {
    setBusyDelete(true);
    try {
      const res = await apiPost<{ success: boolean; error?: string; detail?: string }>(
        CGI.sms,
        { action: "delete_all" },
      );
      if (!res.success) throw new Error(res.detail || res.error || "Delete all failed");
      setSelectedAddr(null);
      setDeleteAllOpen(false);
      await loadInbox(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete all failed");
    } finally {
      setBusyDelete(false);
    }
  };

  const used = data?.storage?.used ?? 0;
  const total = data?.storage?.total ?? 0;

  return (
    <div className="qm-fade space-y-5">
      {embedded ? (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {total > 0 && (
            <Badge tone="neutral">
              {t("sms.storage")}: {used}/{total}
            </Badge>
          )}
          <Button variant="secondary" size="sm" onClick={() => void loadInbox(true)}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            {t("app.refresh")}
          </Button>
          <Button size="sm" onClick={() => setComposeOpen(true)}>
            <MailPlus className="w-3.5 h-3.5" />
            {t("sms.compose")}
          </Button>
        </div>
      ) : (
        <SectionHeader
          title={t("sms.title")}
          subtitle={t("sms.subtitle")}
          action={
            <>
              {total > 0 && (
                <Badge tone="neutral">
                  {t("sms.storage")}: {used}/{total}
                </Badge>
              )}
              <Button variant="secondary" size="sm" onClick={() => void loadInbox(true)}>
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                {t("app.refresh")}
              </Button>
              <Button size="sm" onClick={() => setComposeOpen(true)}>
                <MailPlus className="w-3.5 h-3.5" />
                {t("sms.compose")}
              </Button>
            </>
          }
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[520px]">
          {/* Threads List */}
          <Card className="lg:col-span-4 flex flex-col overflow-hidden">
            <div className="p-3 border-b border-[var(--border-subtle)] flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t("app.search")}
                  className="qm-input w-full h-9 pl-8 pr-3 text-xs"
                />
              </div>
              {threads.length > 0 && (
                <button
                  type="button"
                  title={t("sms.deleteAll")}
                  onClick={() => setDeleteAllOpen(true)}
                  className="p-2 rounded-lg text-[var(--text-muted)] hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)] max-h-[540px]">
              {threads.length === 0 ? (
                <div className="p-8 text-center text-xs text-[var(--text-muted)]">
                  {loading ? t("app.loading") : t("sms.noThreads")}
                </div>
              ) : (
                threads.map((th) => {
                  const active = th.addr === selectedAddr;
                  return (
                    <button
                      key={th.addr}
                      type="button"
                      onClick={() => setSelectedAddr(th.addr)}
                      className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                        active
                          ? "bg-[var(--accent-soft)]"
                          : "hover:bg-[var(--bg-subtle)]"
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-sm font-semibold text-[var(--text-primary)] truncate">
                          {th.display_name || th.addr}
                        </span>
                        <span className="text-[10px] font-mono-num text-[var(--text-muted)] shrink-0">
                          {th.timestamp}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
                        {th.latestMessage || th.content}
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          </Card>

          {/* Conversation View */}
          <Card className="lg:col-span-8 flex flex-col overflow-hidden">
            {!selectedAddr ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-[var(--text-muted)]">
                <MessageSquare className="w-10 h-10 opacity-30 mb-3" />
                <p className="text-sm">{t("sms.selectThread")}</p>
              </div>
            ) : (
              <>
                <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[var(--text-primary)] truncate">
                      {activeThread?.display_name || selectedAddr}
                    </div>
                    {activeThread?.display_name && activeThread.display_name !== selectedAddr && (
                      <div className="font-mono-num text-[11px] text-[var(--text-muted)]">
                        {selectedAddr}
                      </div>
                    )}
                  </div>
                  <Button
                    variant="danger"
                    size="sm"
                    loading={busyDelete}
                    onClick={() => void deleteThread(selectedAddr)}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {t("sms.deleteThread")}
                  </Button>
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-3 max-h-[430px]">
                  {activeMessages.map((m, idx) => {
                    const outbound = m.direction === "outbound" || m.storage === "SENT" || m.type === 0;
                    return (
                      <div
                        key={m.identity || `${m.timestamp}-${idx}`}
                        className={`flex ${outbound ? "justify-end" : "justify-start"}`}
                      >
                        <div
                          className={`group max-w-[82%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm border ${
                            outbound
                              ? "bg-[var(--accent-soft)] border-[var(--accent-ring)] text-[var(--text-primary)]"
                              : "bg-[var(--bg-subtle)] border-[var(--border-subtle)] text-[var(--text-primary)]"
                          }`}
                        >
                          <div className="whitespace-pre-wrap break-words leading-relaxed">
                            {m.content}
                          </div>
                          <div className="mt-1.5 flex items-center justify-between gap-3 text-[10px] font-mono-num text-[var(--text-muted)]">
                            <span>
                              {m.timestamp} • {m.storage}
                            </span>
                            <button
                              type="button"
                              disabled={busyDelete}
                              onClick={() => void deleteSingle(m)}
                              className="opacity-60 hover:opacity-100 hover:text-rose-400 cursor-pointer"
                              title={t("app.delete")}
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <form
                  onSubmit={handleReply}
                  className="p-3 border-t border-[var(--border-subtle)] flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder={t("sms.replyPlaceholder")}
                    className="qm-input flex-1 h-10 px-3.5 text-sm"
                  />
                  <Button
                    type="submit"
                    loading={sending}
                    disabled={!replyText.trim()}
                  >
                    <Send className="w-4 h-4" />
                    {t("sms.send")}
                  </Button>
                </form>
              </>
            )}
          </Card>
        </div>

      {/* Compose SMS Modal */}
      <Modal
        open={composeOpen}
        onClose={() => !sending && setComposeOpen(false)}
        title={t("sms.compose")}
      >
        <form onSubmit={handleCompose} className="space-y-3.5">
          <div className="space-y-1">
            <label className="text-xs text-[var(--text-secondary)]">{t("sms.to")}</label>
            <input
              type="text"
              required
              value={composeTo}
              onChange={(e) => setComposeTo(e.target.value)}
              placeholder="+84..."
              className="qm-input w-full h-10 px-3 text-sm font-mono-num"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-[var(--text-secondary)]">{t("sms.message")}</label>
            <textarea
              required
              rows={4}
              value={composeBody}
              onChange={(e) => setComposeBody(e.target.value)}
              className="qm-input w-full p-3 text-sm resize-none"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="secondary"
              onClick={() => setComposeOpen(false)}
              disabled={sending}
            >
              {t("app.cancel")}
            </Button>
            <Button
              type="submit"
              loading={sending}
              disabled={!composeTo.trim() || !composeBody.trim()}
            >
              <Send className="w-3.5 h-3.5" />
              {t("sms.send")}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Confirm Delete All */}
      <Modal
        open={deleteAllOpen}
        onClose={() => !busyDelete && setDeleteAllOpen(false)}
        title={t("sms.deleteAll")}
        description={t("sms.confirmDeleteAll")}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setDeleteAllOpen(false)}
              disabled={busyDelete}
            >
              {t("app.cancel")}
            </Button>
            <Button variant="danger" loading={busyDelete} onClick={deleteAll}>
              {t("app.delete")}
            </Button>
          </>
        }
      />
    </div>
  );
}
