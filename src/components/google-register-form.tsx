"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Loader2, Lock, Store, WifiOff } from "lucide-react";
import { announceNavigation } from "@/components/navigation-feedback";

function normalizeMobileInput(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
  return digits.slice(0, 10);
}

interface GoogleRegisterFormProps {
  token: string;
  email: string;
  defaultName?: string;
  mode: "web" | "client";
}

const inputCls =
  "focus-ring h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400";
const labelCls = "block text-xs font-semibold text-slate-700";

export function GoogleRegisterForm({ token, email, defaultName = "", mode }: GoogleRegisterFormProps) {
  const router = useRouter();
  const phoneInputRef = useRef<HTMLInputElement>(null);
  const [contactPerson, setContactPerson] = useState(defaultName);
  const [companyName, setCompanyName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [gstin, setGstin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [offlineModalOpen, setOfflineModalOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [completedInfo, setCompletedInfo] = useState<{ customerName: string; planName: string } | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const normalizedPhone = normalizeMobileInput(phoneInputRef.current?.value ?? phone);
    if (!/^\d{10}$/.test(normalizedPhone)) {
      setError("Enter a valid 10-digit mobile number.");
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setOfflineModalOpen(true);
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/google/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          companyName,
          contactPerson,
          phone: normalizedPhone,
          address,
          gstin,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        mode?: "web" | "client";
        redirectTo?: string;
        completed?: boolean;
        customerName?: string;
        planName?: string;
      };

      if (!res.ok) {
        setError(data.error ?? "Could not create your store account. Check details and try again.");
        setLoading(false);
        return;
      }

      if (data.mode === "client" || mode === "client") {
        setCompletedInfo({
          customerName: data.customerName ?? companyName,
          planName: data.planName ?? "Free Starter",
        });
        setLoading(false);
        return;
      }

      announceNavigation("Setting up your Billing Desk…");
      router.replace(data.redirectTo ?? "/billing/dashboard");
      router.refresh();
    } catch {
      setOfflineModalOpen(true);
      setLoading(false);
    }
  }

  if (completedInfo) {
    return (
      <div className="space-y-4 text-center py-2">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
          <CheckCircle2 className="h-6 w-6" />
        </div>
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-slate-900">Store Created &amp; Activated</h2>
          <p className="text-xs text-slate-600">
            <strong>{completedInfo.customerName}</strong> is now active on <strong>{completedInfo.planName}</strong>.
          </p>
        </div>
        <div className="rounded-lg bg-slate-100 p-3 text-xs text-slate-600">
          Switch back to the <strong>AV Smartbilling</strong> app now. It will sign you in automatically.
        </div>
      </div>
    );
  }

  return (
    <>
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2">
          <Lock className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">Verified Gmail</div>
            <div className="truncate text-xs font-semibold text-slate-800">{email}</div>
          </div>
          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
            Free Starter
          </span>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-1">
          <label htmlFor="reg-contact" className={labelCls}>
            Your Name *
          </label>
          <input
            id="reg-contact"
            value={contactPerson}
            onChange={(e) => setContactPerson(e.target.value)}
            placeholder="Owner / Manager name"
            required
            className={inputCls}
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="reg-company" className={labelCls}>
            Store / Business Name *
          </label>
          <input
            id="reg-company"
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            placeholder="e.g., Sri Murugan Supermarket"
            required
            className={inputCls}
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <label htmlFor="reg-phone" className={labelCls}>
              Mobile Number *
            </label>
            <input
              ref={phoneInputRef}
              id="reg-phone"
              type="tel"
              inputMode="numeric"
              data-skip-global-rules="true"
              value={phone}
              onChange={(e) => setPhone(normalizeMobileInput(e.target.value))}
              placeholder="10-digit mobile"
              required
              className={inputCls}
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="reg-gstin" className={labelCls}>
              GSTIN (Optional)
            </label>
            <input
              id="reg-gstin"
              value={gstin}
              onChange={(e) => setGstin(e.target.value.toUpperCase())}
              placeholder="33XXXXX0000X1Z5"
              maxLength={20}
              className={`${inputCls} uppercase`}
            />
          </div>
        </div>

        <div className="space-y-1">
          <label htmlFor="reg-address" className={labelCls}>
            Store Address *
          </label>
          <input
            id="reg-address"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Street, City, State, PIN"
            required
            className={inputCls}
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="focus-ring inline-flex h-10 w-full items-center justify-center rounded-xl bg-gradient-to-r from-[#004d40] to-[#00695c] px-4 text-sm font-semibold text-white transition hover:opacity-95 disabled:opacity-60"
        >
          {loading ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Creating Store Account...
            </>
          ) : (
            <>
              <Store className="mr-2 h-4 w-4" />
              Create Free Store &amp; Sign In
            </>
          )}
        </button>

        <p className="text-center text-[11px] text-slate-500">
          Includes Free Starter plan: Offline POS, Invoices, Reports &amp; up to 50 products (Unlimited validity).
        </p>
      </form>

      {offlineModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reg-offline-title"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-amber-100 text-amber-700">
              <WifiOff className="h-5 w-5" />
            </div>
            <h3 id="reg-offline-title" className="text-center text-base font-bold text-slate-900">
              Internet is required for sign-in
            </h3>
            <p className="mt-1.5 text-center text-xs leading-relaxed text-slate-600">
              Please check your Wi-Fi or mobile data connection to complete your store registration and sign in.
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
