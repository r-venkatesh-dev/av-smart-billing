"use client";

import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

function subscribe() {
  return () => {};
}

export interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  maxWidth?: "sm" | "md" | "lg" | "xl" | "2xl";
  destructive?: boolean;
}

const MAX_WIDTH_MAP = {
  sm: "max-w-sm",
  md: "max-w-md",
  lg: "max-w-lg",
  xl: "max-w-xl",
  "2xl": "max-w-2xl",
};

export function ModalDialog({
  open,
  onClose,
  title,
  description,
  icon,
  children,
  footer,
  maxWidth = "md",
  destructive = false,
}: ModalDialogProps) {
  const isClient = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  if (!open || !isClient) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[99999] flex items-center justify-center p-3 sm:p-5 overflow-hidden"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-900/65 backdrop-blur-sm transition-opacity animate-in fade-in duration-150"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal Dialog Container */}
      <div
        ref={contentRef}
        className={`relative z-10 flex flex-col w-full ${MAX_WIDTH_MAP[maxWidth]} max-h-[calc(100dvh-2.5rem)] rounded-2xl border border-slate-200/90 bg-white text-left shadow-2xl overflow-hidden transition-all animate-in zoom-in-95 duration-150`}
      >
        {/* Header */}
        <div className="flex flex-none items-center justify-between gap-3 border-b border-slate-100 bg-white px-5 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            {icon ? (
              <div
                className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${
                  destructive
                    ? "bg-rose-50 text-rose-600"
                    : "bg-[#e6f4f2] text-[#057c73]"
                }`}
              >
                {icon}
              </div>
            ) : null}
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 truncate leading-snug">
                {title}
              </h3>
              {description ? (
                <div className="text-[11px] text-slate-500 truncate leading-tight mt-0.5">
                  {description}
                </div>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
          >
            <X size={16} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-4 text-xs sm:text-sm text-slate-600">
          {children}
        </div>

        {/* Sticky Footer */}
        {footer ? (
          <div className="flex flex-none items-center justify-end gap-2.5 border-t border-slate-100 bg-slate-50/90 px-5 py-3">
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body
  );
}
