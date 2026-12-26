"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { LoaderCircle } from "lucide-react";

const NAVIGATION_EVENT = "avsb:navigation-start";

export function announceNavigation(message = "Loading page…") {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<{ message?: string }>(NAVIGATION_EVENT, {
      detail: { message },
    }),
  );
}

export function NavigationFeedback() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const query = searchParams.toString();
  const currentLocationKey = query ? `${pathname}?${query}` : pathname;
  const [pendingState, setPendingState] = useState<{
    fromKey: string;
    message: string;
  } | null>(null);
  const timeoutRef = useRef<number | null>(null);

  const navigating = pendingState?.fromKey === currentLocationKey;

  useEffect(() => {
    function startPending(message = "Loading page…") {
      const fromKey = window.location.pathname + window.location.search;
      setPendingState({
        fromKey,
        message,
      });
      if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
      timeoutRef.current = window.setTimeout(() => setPendingState(null), 10000);
    }

    function onClick(event: MouseEvent) {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a[href]");
      if (
        !(anchor instanceof HTMLAnchorElement) ||
        anchor.target === "_blank" ||
        anchor.hasAttribute("download")
      ) {
        return;
      }
      const destination = new URL(anchor.href, window.location.href);
      if (destination.origin !== window.location.origin) return;
      const nextKey = destination.pathname + destination.search;
      const currentKey = window.location.pathname + window.location.search;
      if (nextKey === currentKey) return;

      const isOAuth = destination.pathname.startsWith("/api/auth/google");
      startPending(isOAuth ? "Redirecting to Google…" : "Loading page…");
    }

    function onCustomStart(event: Event) {
      const custom = event as CustomEvent<{ message?: string }>;
      startPending(custom.detail?.message || "Redirecting…");
    }

    function onClear() {
      setPendingState(null);
      if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
    }

    document.addEventListener("click", onClick, true);
    window.addEventListener(NAVIGATION_EVENT, onCustomStart);
    window.addEventListener("pageshow", onClear);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener(NAVIGATION_EVENT, onCustomStart);
      window.removeEventListener("pageshow", onClear);
      if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
    };
  }, []);

  if (!navigating) return null;

  return (
    <div
      className="screen-only pointer-events-none fixed inset-x-0 top-0 z-[100]"
      role="status"
      aria-live="polite"
      aria-label={pendingState.message}
    >
      <div className="h-1 w-full overflow-hidden bg-[#d7e5e2]">
        <div className="route-progress h-full bg-[#057c73] shadow-[0_0_12px_rgba(5,124,115,.45)]" />
      </div>
      <div className="mx-auto mt-3 flex w-fit items-center gap-2 rounded-full border border-[#dfe3e1] bg-white/95 px-4 py-2 text-xs font-semibold text-[#26272a] shadow-lg backdrop-blur">
        <LoaderCircle size={14} className="animate-spin text-[#057c73]" />
        <span>{pendingState.message}</span>
      </div>
    </div>
  );
}
