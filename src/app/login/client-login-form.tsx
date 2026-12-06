"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, KeyRound, LoaderCircle, RefreshCw } from "lucide-react";

type ActivationResponse = {
  ok: boolean;
  message?: string;
  grant?: {
    licenseId: string;
    deviceId: string;
    customerName: string;
    planName: string;
    expiresAt: string;
    validationWindowDays: number;
    maxDevices: number;
  };
  signed?: {
    token: string;
    validUntil: string;
    publicKey: string;
    keyId: string;
    issuer: string;
  };
};

const storageKey = "av-smartbilling-local-activation";

function formatLicenseKeyInput(raw: string): string {
  const clean = raw.toUpperCase().replaceAll(/[^A-Z0-9]/g, "").slice(0, 16);
  const groups: string[] = [];
  for (let i = 0; i < clean.length; i += 4) {
    groups.push(clean.slice(i, i + 4));
  }
  return groups.join("-");
}

async function browserDeviceIdentity() {
  if (typeof window !== "undefined" && window.avSmartbillingDesktop) {
    try {
      return await window.avSmartbillingDesktop.getDeviceIdentity();
    } catch {
      // Fallback to browser device identity
    }
  }
  const existing = localStorage.getItem("av-smartbilling-browser-device-id");
  if (existing) return { fingerprint: existing, deviceName: "Web Billing Browser" };
  const created = `${crypto.randomUUID()}-${crypto.randomUUID()}`;
  localStorage.setItem("av-smartbilling-browser-device-id", created);
  return { fingerprint: created, deviceName: "Web Billing Browser" };
}

function saveBrowserActivation(result: ActivationResponse, deviceFingerprint: string) {
  if (!result.grant || !result.signed) return;
  localStorage.setItem(
    storageKey,
    JSON.stringify({
      deviceId: result.grant.deviceId,
      deviceFingerprint,
      token: result.signed.token,
      validUntil: result.signed.validUntil,
      publicKey: result.signed.publicKey,
      keyId: result.signed.keyId,
    }),
  );
}

export function ClientLoginForm() {
  const router = useRouter();
  const [licenseKey, setLicenseKey] = useState("");
  const [maskedWarning, setMaskedWarning] = useState(false);
  const [deviceName, setDeviceName] = useState("Web Billing Browser");
  const [hasSavedSession, setHasSavedSession] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    browserDeviceIdentity().then((identity) => {
      if (!active) return;
      setDeviceName(identity.deviceName);
      if (localStorage.getItem(storageKey)) {
        setHasSavedSession(true);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  async function handleLicenseSignIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const formRaw = String(new FormData(event.currentTarget).get("licenseKey") ?? "");
    const rawValue = formRaw || licenseKey;
    const formatted = formatLicenseKeyInput(rawValue);
    const charCount = formatted.replaceAll("-", "").length;
    if (!/^[A-Z0-9]{4}(?:-[A-Z0-9]{4}){3}$/.test(formatted)) {
      setError(
        maskedWarning || rawValue.includes("•")
          ? "That is a masked license hint (••••). Reveal and copy the full 16-character key using the Eye icon in Admin → Licenses."
          : `Enter the complete 16-character license key (currently ${charCount}/16 characters).`,
      );
      return;
    }
    setPending(true);
    setError(null);
    try {
      const identity = await browserDeviceIdentity();
      const response = await fetch("/api/license/activate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          licenseKey: formatted,
          deviceName: deviceName.trim() || identity.deviceName,
          deviceFingerprint: identity.fingerprint,
        }),
      });
      const payload = (await response.json()) as ActivationResponse;
      if (!payload.ok) {
        setError(payload.message ?? "Unable to sign in with this license key.");
        return;
      }
      saveBrowserActivation(payload, identity.fingerprint);
      router.push("/billing/dashboard");
      router.refresh();
    } catch {
      setError("Unable to reach the sign-in server. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  async function handleResumeSession() {
    const raw = localStorage.getItem(storageKey);
    if (!raw || pending) return;
    setPending(true);
    setError(null);
    try {
      const stored = JSON.parse(raw) as {
        deviceId: string;
        deviceFingerprint: string;
      };
      const response = await fetch("/api/license/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deviceId: stored.deviceId,
          deviceFingerprint: stored.deviceFingerprint,
        }),
      });
      const payload = (await response.json()) as ActivationResponse;
      if (!payload.ok) {
        setError(payload.message ?? "Saved session expired. Enter your license key to sign in.");
        return;
      }
      saveBrowserActivation(payload, stored.deviceFingerprint);
      router.push("/billing/dashboard");
      router.refresh();
    } catch {
      setError("Unable to validate your saved session.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-3.5">
      <form onSubmit={handleLicenseSignIn} className="space-y-3.5">
        <label className="block">
          <span className="mb-1.5 flex items-center justify-between text-xs font-semibold text-[#344054]">
            <span>License key</span>
            <span
              className={`font-mono text-[10px] font-semibold ${licenseKey.replaceAll("-", "").length === 16
                  ? "text-[#057c73]"
                  : "text-[#98a2b3]"
                }`}
            >
              {licenseKey.replaceAll("-", "").length}/16 chars
            </span>
          </span>
          <div className="relative">
            <KeyRound
              size={15}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#057c73]"
            />
            <input
              name="licenseKey"
              required
              value={licenseKey}
              onChange={(event) => {
                const raw = event.target.value;
                setMaskedWarning(raw.includes("•") || raw.includes("*"));
                setLicenseKey(formatLicenseKeyInput(raw));
              }}
              placeholder="XXXX-XXXX-XXXX-XXXX"
              autoComplete="off"
              spellCheck={false}
              className="focus-ring h-11 w-full rounded-xl border border-[#d0d7de] bg-white pl-10 pr-3 font-mono text-sm font-semibold uppercase tracking-[.12em] text-[#172034] placeholder:font-normal placeholder:tracking-[.08em] placeholder:text-[#98a2b3]"
            />
          </div>
        </label>

        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-[#344054]">
            Terminal / device name
          </span>
          <input
            name="deviceName"
            required
            value={deviceName}
            onChange={(event) => setDeviceName(event.target.value)}
            className="focus-ring h-10 w-full rounded-xl border border-[#d0d7de] bg-white px-3 text-xs font-medium text-[#344054]"
          />
        </label>

        {error ? (
          <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            {error}
          </p>
        ) : null}

        <button
          disabled={pending}
          className="focus-ring flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#057c73] text-[11px] font-bold uppercase tracking-[.11em] text-white transition hover:bg-[#04665f] disabled:cursor-wait disabled:opacity-70"
        >
          {pending ? (
            <LoaderCircle className="animate-spin" size={16} />
          ) : (
            <ArrowRight size={16} />
          )}
          {pending ? "Verifying key…" : "Sign in to Billing Desk"}
        </button>
      </form>

      {hasSavedSession ? (
        <button
          type="button"
          disabled={pending}
          onClick={handleResumeSession}
          className="focus-ring flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-[#d9dde7] bg-[#f8fafc] text-[11px] font-bold uppercase tracking-[.08em] text-[#344054] transition hover:bg-[#eef2f6] disabled:opacity-60"
        >
          <RefreshCw size={14} />
          Resume saved session
        </button>
      ) : null}

      <div className="flex items-center justify-between border-t border-[#eef0f4] pt-3.5 text-xs text-[#667085]">
        <span>Don&apos;t have a license key?</span>
        <Link href="/subscribe" className="font-bold text-[#057c73] hover:underline">
          Get a key →
        </Link>
      </div>
    </div>
  );
}
