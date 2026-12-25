"use client";

import { useState } from "react";
import { AlertTriangle, ArrowUpRight, Loader2, LogIn } from "lucide-react";

interface PaidExpiryModalProps {
  customerName: string;
  planName: string;
  expiresAt: string;
}

export function PaidExpiryModal({ customerName, planName, expiresAt }: PaidExpiryModalProps) {
  const [busyAction, setBusyAction] = useState<"subscribe" | "login" | null>(null);

  const formattedExpiry = Number.isNaN(Date.parse(expiresAt))
    ? expiresAt
    : new Date(expiresAt).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      });

  async function handleAction(action: "subscribe" | "login") {
    if (busyAction) return;
    setBusyAction(action);
    try {
      await fetch("/api/auth/logout-client", { method: "POST" });
    } catch {
      // Ignore network issues; redirect still resets workspace flow at /login.
    }
    if (action === "subscribe") {
      window.open("/subscribe", "_blank", "noopener,noreferrer");
    }
    window.location.assign("/login?reason=paid-expired");
  }

  return (
    <div className="min-h-screen bg-[#f6f7fb] flex items-center justify-center p-4">
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        aria-labelledby="paid-expired-title"
      >
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h1 id="paid-expired-title" className="text-center text-lg font-bold text-slate-900">
            Your Paid Plan Has Expired
          </h1>
          <p className="mt-2 text-center text-xs leading-relaxed text-slate-600">
            <strong>{customerName}</strong>&apos;s <strong>{planName}</strong> subscription expired on{" "}
            <strong>{formattedExpiry}</strong>.
          </p>
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600">
            Subscribe or choose a new plan to keep <strong>Online Billing</strong>,{" "}
            <strong>Cloud Backup</strong>, and <strong>Swiggy / Zomato Gmail Sync</strong> active, or sign in
            again with Google to continue on the <strong>Free Starter</strong> offline plan (up to 50 products).
          </div>
          <div className="mt-5 space-y-2.5">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleAction("subscribe")}
              className="focus-ring inline-flex h-10 w-full items-center justify-center rounded-xl bg-gradient-to-r from-[#004d40] to-[#00695c] px-4 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-60"
            >
              {busyAction === "subscribe" ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <ArrowUpRight className="mr-2 h-4 w-4" />
              )}
              Subscribe / Choose New Plan
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleAction("login")}
              className="focus-ring inline-flex h-10 w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              {busyAction === "login" ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <LogIn className="mr-2 h-4 w-4" />
              )}
              Sign Out &amp; Sign In Again
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
