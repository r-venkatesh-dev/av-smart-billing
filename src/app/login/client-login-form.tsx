"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  KeyRound,
  Loader2,
  ShieldCheck,
  WifiOff,
} from "lucide-react";
import { GoogleRegisterForm } from "@/components/google-register-form";
import { announceNavigation } from "@/components/navigation-feedback";

interface ClientLoginFormProps {
  nextPath?: string;
  initialError?: string | null;
  initialNotice?: string | null;
  registration?: {
    token: string;
    email: string;
    name: string;
  } | null;
}

function getOrCreateWebDeviceFingerprint(): string {
  const storageKey = "avsb_web_device_fingerprint_v1";
  try {
    const existing = window.localStorage.getItem(storageKey);
    if (existing && existing.length >= 32) return existing;
    const bytes = new Uint8Array(24);
    window.crypto.getRandomValues(bytes);
    const created = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    window.localStorage.setItem(storageKey, created);
    return created;
  } catch {
    return "web-browser-fallback-fingerprint-0000000000";
  }
}

function formatLicenseKeyInput(raw: string): string {
  const clean = raw.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 16);
  const groups: string[] = [];
  for (let i = 0; i < clean.length; i += 4) {
    groups.push(clean.slice(i, i + 4));
  }
  return groups.join("-");
}

export function ClientLoginForm({
  nextPath = "/billing/dashboard",
  initialError = null,
  initialNotice = null,
  registration = null,
}: ClientLoginFormProps) {
  const router = useRouter();
  const [googleBusy, setGoogleBusy] = useState(false);
  const [offlineModalOpen, setOfflineModalOpen] = useState(false);
  const [showKeyFallback, setShowKeyFallback] = useState(false);
  const [licenseKey, setLicenseKey] = useState("");
  const [keyBusy, setKeyBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  async function handleGoogleContinue() {
    if (googleBusy) return;
    setError(null);

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setOfflineModalOpen(true);
      return;
    }

    setGoogleBusy(true);
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      await fetch("/api/auth/google/session?sessionId=ping", {
        method: "GET",
        cache: "no-store",
        signal: controller.signal,
      });
      clearTimeout(timeout);
      const target = `/api/auth/google/connect?next=${encodeURIComponent(nextPath)}`;
      announceNavigation("Redirecting to Google Sign-In…");
      window.location.assign(target);
    } catch {
      setOfflineModalOpen(true);
      setGoogleBusy(false);
    }
  }

  async function handleLicenseSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const normalized = formatLicenseKeyInput(licenseKey);
    if (normalized.replaceAll("-", "").length !== 16) {
      setError("Enter the complete 16-character license key (XXXX-XXXX-XXXX-XXXX).");
      return;
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setOfflineModalOpen(true);
      return;
    }

    setKeyBusy(true);
    try {
      const res = await fetch("/api/license/activate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          licenseKey: normalized,
          deviceFingerprint: getOrCreateWebDeviceFingerprint(),
          deviceName: "Web Browser",
          client: "DESKTOP",
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
      if (!res.ok) {
        setError(data.error ?? data.message ?? "Invalid license key or device limit reached.");
        setKeyBusy(false);
        return;
      }
      announceNavigation("Opening your Billing Desk…");
      router.replace(nextPath);
      router.refresh();
    } catch {
      setOfflineModalOpen(true);
      setKeyBusy(false);
    }
  }

  if (registration) {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h1 className="text-base font-bold text-slate-900">Finish Store Setup</h1>
            <p className="text-xs text-slate-500">One-time registration for your Free Starter store</p>
          </div>
          <button
            type="button"
            onClick={() => router.replace("/login")}
            className="text-xs font-semibold text-[#057c73] hover:underline"
          >
            Back
          </button>
        </div>
        <GoogleRegisterForm
          token={registration.token}
          email={registration.email}
          defaultName={registration.name}
          mode="web"
        />
      </div>
    );
  }

  return (
    <>
      <div className="space-y-4">
        <div className="space-y-1 text-center">
          <div className="mx-auto mb-2 inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-[#057c73]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Start Free · Upgrade Anytime
          </div>
          <h1 className="text-lg font-bold tracking-tight text-slate-900">
            Sign in to your Store
          </h1>
          <p className="text-xs text-slate-500">
            Sign in with Gmail to get Free Starter automatically, or sync your active Paid Plan.
          </p>
        </div>

        {initialNotice && !error && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            {initialNotice}
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="button"
          disabled={googleBusy}
          onClick={() => void handleGoogleContinue()}
          className="focus-ring inline-flex h-11 w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 shadow-xs transition hover:bg-slate-50 hover:text-slate-900 disabled:opacity-60"
        >
          {googleBusy ? (
            <>
              <Loader2 className="mr-2.5 h-4 w-4 animate-spin text-[#057c73]" />
              Opening Google Sign-In...
            </>
          ) : (
            <>
              <svg className="mr-2.5 h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              Continue with Google
            </>
          )}
        </button>

        <div className="pt-1">
          <button
            type="button"
            onClick={() => {
              setShowKeyFallback((v) => !v);
              setError(null);
            }}
            className="flex w-full items-center justify-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-700"
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span>Sign in with license key instead</span>
            {showKeyFallback ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>

          {showKeyFallback && (
            <form onSubmit={handleLicenseSubmit} className="mt-3 space-y-2.5 border-t border-slate-100 pt-3">
              <div className="space-y-1">
                <label htmlFor="license-key-input" className="block text-xs font-semibold text-slate-700">
                  16-Character License Key
                </label>
                <input
                  id="license-key-input"
                  value={licenseKey}
                  onChange={(e) => setLicenseKey(formatLicenseKeyInput(e.target.value))}
                  placeholder="XXXX-XXXX-XXXX-XXXX"
                  maxLength={19}
                  autoComplete="off"
                  className="focus-ring h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-center font-mono text-sm tracking-widest uppercase text-slate-900 placeholder:text-slate-400"
                />
              </div>
              <button
                type="submit"
                disabled={keyBusy}
                className="focus-ring inline-flex h-9 w-full items-center justify-center rounded-xl bg-[#004d40] px-4 text-xs font-semibold text-white hover:bg-[#003d33] disabled:opacity-60"
              >
                {keyBusy ? (
                  <>
                    <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                    Activating Key...
                  </>
                ) : (
                  "Activate & Sign In"
                )}
              </button>
            </form>
          )}
        </div>
      </div>

      {offlineModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="login-offline-title"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-amber-100 text-amber-700">
              <WifiOff className="h-5 w-5" />
            </div>
            <h2 id="login-offline-title" className="text-center text-base font-bold text-slate-900">
              Internet is required for sign-in
            </h2>
            <p className="mt-1.5 text-center text-xs leading-relaxed text-slate-600">
              Please connect to the internet to verify your Google account or license key and try again.
            </p>
            <button
              type="button"
              onClick={() => setOfflineModalOpen(false)}
              className="mt-4 h-9 w-full rounded-xl bg-[#004d40] text-sm font-semibold text-white hover:opacity-95"
            >
              OK
            </button>
          </div>
        </div>
      )}
    </>
  );
}
