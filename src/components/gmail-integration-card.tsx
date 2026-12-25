"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Lock, Mail, RefreshCw, ShoppingBag, Unlink } from "lucide-react";
import type { GmailConnectionSummary } from "@/lib/gmail-oauth";
import type { GmailDeliveryOrderPreview } from "@/lib/gmail-orders";

interface Props {
  initialConnection: GmailConnectionSummary;
  oauthConfigured: boolean;
  initialBanner?: { ok: boolean; message: string } | null;
}

export function GmailIntegrationCard({
  initialConnection,
  oauthConfigured,
  initialBanner = null,
}: Props) {
  const router = useRouter();
  const [connection, setConnection] = useState<GmailConnectionSummary>(initialConnection);
  const [banner, setBanner] = useState<{ ok: boolean; message: string } | null>(initialBanner);
  const [syncing, setSyncing] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [orders, setOrders] = useState<GmailDeliveryOrderPreview[] | null>(null);
  const [paidLocked, setPaidLocked] = useState(false);

  useEffect(() => {
    void refreshStatus();
  }, []);

  async function refreshStatus() {
    const res = await fetch("/api/integrations/gmail/status", { cache: "no-store" });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      paidLocked?: boolean;
      connection?: GmailConnectionSummary;
    } | null;
    if (res.ok && data?.ok) {
      if (typeof data.paidLocked === "boolean") setPaidLocked(data.paidLocked);
      if (data.connection) setConnection(data.connection);
    }
  }

  async function handleSyncOrders() {
    if (syncing) return;
    setSyncing(true);
    setBanner(null);
    try {
      const res = await fetch("/api/integrations/gmail/orders", { cache: "no-store" });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        message?: string;
        importedCount?: number;
        orders?: GmailDeliveryOrderPreview[];
        syncedAt?: string;
      } | null;
      if (!res.ok || !data?.ok) {
        setBanner({
          ok: false,
          message: data?.message || "Unable to fetch Swiggy and Zomato emails from Gmail.",
        });
        await refreshStatus();
        return;
      }
      const fetched = data.orders ?? [];
      const imported = data.importedCount ?? 0;
      setOrders(fetched);
      setConnection((prev) => ({
        ...prev,
        lastSyncedAt: data.syncedAt ?? new Date().toISOString(),
        lastError: "",
        status: "CONNECTED",
        connected: true,
      }));
      setBanner({
        ok: true,
        message: fetched.length
          ? `Found ${fetched.length} Swiggy / Zomato order email${fetched.length === 1 ? "" : "s"}${
              imported > 0
                ? ` and automatically added ${imported} new invoice${imported === 1 ? "" : "s"} to Invoices, Dashboard, and Reports.`
                : " (all already synced to Invoices & Reports)."
            }`
          : "Gmail synced successfully. No recent Swiggy or Zomato order emails were found.",
      });
      router.refresh();
    } catch {
      setBanner({ ok: false, message: "Network error while syncing Gmail orders." });
    } finally {
      setSyncing(false);
    }
  }

  async function handleDisconnect() {
    if (disconnecting) return;
    setDisconnecting(true);
    setBanner(null);
    try {
      const res = await fetch("/api/integrations/gmail/disconnect", { method: "POST" });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        message?: string;
      } | null;
      if (!res.ok || !data?.ok) {
        setBanner({ ok: false, message: data?.message || "Failed to disconnect Gmail." });
        return;
      }
      setConnection({
        connected: false,
        email: null,
        status: "DISCONNECTED",
        lastSyncedAt: null,
        lastError: "",
        connectedBySource: null,
      });
      setOrders(null);
      setConfirmDisconnect(false);
      setBanner({ ok: true, message: "Gmail account disconnected." });
    } catch {
      setBanner({ ok: false, message: "Network error while disconnecting Gmail." });
    } finally {
      setDisconnecting(false);
    }
  }

  const isLinked = Boolean(connection.email) && connection.status !== "DISCONNECTED";
  const needsReconnect = connection.status === "ERROR";

  if (paidLocked) {
    return (
      <section className="surface p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center bg-amber-50 text-amber-700">
              <Lock size={20} />
            </span>
            <div>
              <h2 className="text-xl">Gmail order sync (Swiggy &amp; Zomato)</h2>
              <p className="mt-1 text-sm leading-6 text-[#6d716f]">
                Automatic Swiggy and Zomato order sync from Gmail is available on paid plans only. Upgrade to unlock online billing, cloud backup, and Gmail sync.
              </p>
            </div>
          </div>
          <Link
            href="/subscribe"
            className="inline-flex h-10 shrink-0 items-center justify-center rounded-xl bg-[#004d40] px-4 text-xs font-bold uppercase tracking-[.08em] text-white hover:opacity-95"
          >
            Upgrade Plan
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="surface p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center bg-[#e6f2f0] text-[#057c73]">
            <Mail size={21} />
          </span>
          <div>
            <h2 className="text-xl">Gmail order sync (Swiggy &amp; Zomato)</h2>
            <p className="mt-1 text-sm leading-6 text-[#6d716f]">
              Link your client Gmail account via Google sign-in to read Swiggy and Zomato order emails directly into AV Smartbilling.
            </p>
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ring-1 ring-inset ${
            connection.connected
              ? "bg-emerald-50 text-emerald-700 ring-emerald-600/20"
              : needsReconnect
                ? "bg-rose-50 text-rose-700 ring-rose-600/20"
                : "bg-amber-50 text-amber-700 ring-amber-600/20"
          }`}
        >
          {connection.connected ? (
            <>
              <CheckCircle2 size={14} /> Connected
            </>
          ) : needsReconnect ? (
            <>
              <AlertCircle size={14} /> Reconnect required
            </>
          ) : (
            "Not connected"
          )}
        </span>
      </div>

      {!oauthConfigured ? (
        <p className="mt-5 border-l-2 border-amber-500 bg-amber-50 p-3 text-sm text-amber-800">
          Google OAuth credentials are not configured yet on this server. Set <code>GOOGLE_OAUTH_CLIENT_ID</code> and <code>GOOGLE_OAUTH_CLIENT_SECRET</code> to enable Gmail connection.
        </p>
      ) : null}

      {isLinked ? (
        <div className="mt-6 space-y-5">
          <div className="grid gap-4 border border-[#dfe3e1] bg-[#f7fbfa] p-4 sm:grid-cols-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[.08em] text-[#6d716f]">
                Linked Gmail ID
              </p>
              <p className="mt-1 break-all text-sm font-semibold text-[#172034]">
                {connection.email}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[.08em] text-[#6d716f]">
                Last Synced
              </p>
              <p className="mt-1 text-sm font-medium text-[#344054]">
                {connection.lastSyncedAt
                  ? new Date(connection.lastSyncedAt).toLocaleString("en-IN")
                  : "Not synced yet"}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[.08em] text-[#6d716f]">
                Linked From
              </p>
              <p className="mt-1 text-sm font-medium text-[#344054]">
                {connection.connectedBySource === "MOBILE" ? "Mobile app" : "Web workspace"}
              </p>
            </div>
          </div>

          {connection.lastError ? (
            <p className="border-l-2 border-rose-500 bg-rose-50 p-3 text-sm text-rose-700">
              {connection.lastError}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={syncing || !oauthConfigured || needsReconnect}
              onClick={handleSyncOrders}
              className="focus-ring inline-flex min-h-11 items-center justify-center gap-2 bg-[#057c73] px-5 text-[10px] font-bold uppercase tracking-[.1em] text-white disabled:opacity-50"
            >
              <RefreshCw size={15} className={syncing ? "animate-spin" : ""} />
              {syncing ? "Syncing orders…" : "Fetch Swiggy & Zomato orders"}
            </button>

            <a
              href="/api/integrations/gmail/connect"
              className="focus-ring inline-flex min-h-11 items-center justify-center gap-2 border border-[#dfe3e1] bg-white px-5 text-[10px] font-bold uppercase tracking-[.1em] text-[#172034] hover:bg-[#f7f8f7]"
            >
              <Mail size={15} />
              {needsReconnect ? "Reconnect your Gmail" : "Switch Gmail account"}
            </a>

            {!confirmDisconnect ? (
              <button
                type="button"
                onClick={() => setConfirmDisconnect(true)}
                className="focus-ring inline-flex min-h-11 items-center justify-center gap-2 border border-rose-200 px-5 text-[10px] font-bold uppercase tracking-[.1em] text-rose-700 hover:bg-rose-50"
              >
                <Unlink size={15} />
                Disconnect
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={disconnecting}
                  onClick={handleDisconnect}
                  className="focus-ring inline-flex min-h-11 items-center justify-center bg-rose-600 px-4 text-[10px] font-bold uppercase tracking-[.1em] text-white disabled:opacity-50"
                >
                  {disconnecting ? "Disconnecting…" : "Confirm disconnect"}
                </button>
                <button
                  type="button"
                  disabled={disconnecting}
                  onClick={() => setConfirmDisconnect(false)}
                  className="focus-ring inline-flex min-h-11 items-center justify-center border border-[#dfe3e1] px-4 text-[10px] font-bold uppercase tracking-[.1em]"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-6 flex flex-col gap-4 border border-dashed border-[#bddbd7] bg-[#f7fbfa] p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-[#172034]">
              No Gmail account linked yet
            </p>
            <p className="mt-1 text-xs leading-5 text-[#6d716f]">
              Click &ldquo;Connect your Gmail&rdquo; to sign in with your Google email and password and grant read-only access for Swiggy &amp; Zomato order emails.
            </p>
          </div>
          {oauthConfigured ? (
            <a
              href="/api/integrations/gmail/connect"
              className="focus-ring inline-flex min-h-11 shrink-0 items-center justify-center gap-2 bg-[#057c73] px-5 text-[10px] font-bold uppercase tracking-[.1em] text-white hover:bg-[#04665f]"
            >
              <Mail size={16} />
              Connect your Gmail
            </a>
          ) : (
            <button
              type="button"
              disabled
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 bg-[#057c73] px-5 text-[10px] font-bold uppercase tracking-[.1em] text-white opacity-50"
            >
              <Mail size={16} />
              Connect your Gmail
            </button>
          )}
        </div>
      )}

      {banner ? (
        <p
          role="status"
          className={`mt-5 border-l-2 p-3 text-sm ${
            banner.ok
              ? "border-[#057c73] bg-[#e6f2f0] text-[#035f58]"
              : "border-rose-500 bg-rose-50 text-rose-700"
          }`}
        >
          {banner.message}
        </p>
      ) : null}

      {orders !== null ? (
        <div className="mt-6 border-t border-[#eaecf0] pt-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ShoppingBag size={17} className="text-[#057c73]" />
              <h3 className="text-sm font-bold uppercase tracking-[.08em] text-[#172034]">
                Recent Swiggy &amp; Zomato order emails ({orders.length})
              </h3>
            </div>
            <div className="flex items-center gap-3 text-xs font-bold">
              <Link href="/billing/invoices" className="text-[#057c73] hover:underline">
                Open Invoices →
              </Link>
              <Link href="/billing/reports" className="text-[#5b4df5] hover:underline">
                Open Reports →
              </Link>
            </div>
          </div>
          {orders.length === 0 ? (
            <p className="rounded-xl border border-[#eaecf0] bg-[#f8fafc] p-4 text-sm text-[#667085]">
              No Swiggy or Zomato order receipts were matched in the most recent emails of {connection.email}.
            </p>
          ) : (
            <div className="divide-y divide-[#eaecf0] border border-[#dfe3e1]">
              {orders.map((order) => (
                <div key={order.messageId} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                          order.platform === "SWIGGY"
                            ? "bg-orange-100 text-orange-800"
                            : "bg-rose-100 text-rose-800"
                        }`}
                      >
                        {order.platform}
                      </span>
                      {order.orderId ? (
                        <span className="text-xs font-bold text-[#172034]">
                          Order #{order.orderId}
                        </span>
                      ) : null}
                      {order.invoiceNumber && order.invoiceId ? (
                        <Link
                          href={`/billing/invoices/${order.invoiceId}`}
                          className="font-mono text-xs font-semibold text-[#057c73] hover:underline"
                        >
                          {order.invoiceNumber}
                        </Link>
                      ) : null}
                      <span className="text-xs text-[#667085]">
                        {new Date(order.receivedAt).toLocaleString("en-IN")}
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm font-semibold text-[#172034]">
                      {order.subject}
                    </p>
                    {order.snippet ? (
                      <p className="mt-1 line-clamp-2 text-xs leading-5 text-[#667085]">
                        {order.snippet}
                      </p>
                    ) : null}
                  </div>
                  <div className="shrink-0 text-left sm:text-right">
                    <p className="text-sm font-bold text-[#057c73]">
                      {order.totalFormatted ?? "Amount not detected"}
                    </p>
                    {order.invoiceId ? (
                      <Link
                        href={`/billing/invoices/${order.invoiceId}`}
                        className="mt-1 inline-block text-[11px] font-semibold text-[#057c73] hover:underline"
                      >
                        View invoice
                      </Link>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
