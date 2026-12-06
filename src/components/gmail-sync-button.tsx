"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";

export function GmailSyncButton({
  compact = false,
  label = "Sync Gmail orders",
}: {
  compact?: boolean;
  label?: string;
}) {
  const router = useRouter();
  const [syncing, setSyncing] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  async function syncNow() {
    if (syncing) return;
    setSyncing(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/integrations/gmail/orders", { cache: "no-store" });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        message?: string;
        importedCount?: number;
        orders?: unknown[];
      } | null;
      if (!res.ok || !data?.ok) {
        setFeedback({
          ok: false,
          text: data?.message || "Could not sync Gmail orders.",
        });
        return;
      }
      const imported = data.importedCount ?? 0;
      const total = data.orders?.length ?? 0;
      setFeedback({
        ok: true,
        text:
          imported > 0
            ? `Imported ${imported} new order${imported === 1 ? "" : "s"}`
            : `Up to date (${total} checked)`,
      });
      router.refresh();
    } catch {
      setFeedback({ ok: false, text: "Network error during Gmail sync." });
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="inline-flex flex-wrap items-center gap-2.5">
      <button
        type="button"
        onClick={syncNow}
        disabled={syncing}
        className={`focus-ring inline-flex items-center justify-center gap-2 rounded-xl border border-[#057c73] bg-[#057c73] font-bold uppercase tracking-[.09em] text-white transition hover:bg-[#04665f] disabled:opacity-60 ${
          compact ? "h-9 px-3.5 text-[10px]" : "h-10 px-4 text-[10px]"
        }`}
      >
        <RefreshCw size={14} className={syncing ? "animate-spin" : ""} />
        {syncing ? "Syncing…" : label}
      </button>
      {feedback ? (
        <span
          role="status"
          className={`text-xs font-semibold ${
            feedback.ok ? "text-[#057c73]" : "text-rose-600"
          }`}
        >
          {feedback.text}
        </span>
      ) : null}
    </div>
  );
}
