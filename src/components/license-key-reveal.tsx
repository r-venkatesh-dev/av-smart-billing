"use client";

import { useState } from "react";
import { Copy, Eye, EyeOff, KeyRound } from "lucide-react";
import { revealLicenseKey } from "@/app/admin/license-key-actions";
import { ModalDialog } from "@/components/ui/modal-dialog";

export function LicenseKeyReveal({ licenseId, recoverable }: { licenseId: string; recoverable: boolean }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [licenseKey, setLicenseKey] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  function close() {
    setOpen(false); setPassword(""); setLicenseKey(""); setMessage(""); setBusy(false);
  }

  async function verify(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setMessage("");
    const result = await revealLicenseKey(licenseId, password);
    setBusy(false); setMessage(result.message); setPassword("");
    if (result.ok && result.licenseKey) setLicenseKey(result.licenseKey);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          if (!recoverable) setMessage("This legacy key was stored as a one-way hash and cannot be recovered.");
        }}
        aria-label="View license key"
        title="View license key"
        className="focus-ring grid size-8 place-items-center text-[#5b4df5] hover:bg-indigo-50 rounded-lg"
      >
        <Eye size={16} />
      </button>

      <ModalDialog
        open={open}
        onClose={close}
        title="Protected License Key"
        description="Verify your administrator password to reveal the complete license key"
        icon={<KeyRound size={20} />}
      >
        <div className="space-y-4">
          {licenseKey ? (
            <div>
              <p className="text-xs leading-5 text-amber-800">
                Visible only until this dialog closes or the page reloads.
              </p>
              <code className="mt-3 block select-all break-all rounded-xl border border-amber-300 bg-amber-50 p-4 text-center font-mono text-xl font-bold tracking-[.06em]">
                {licenseKey}
              </code>
              <button
                type="button"
                onClick={() => navigator.clipboard.writeText(licenseKey)}
                className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#057c73] text-xs font-bold uppercase tracking-[.08em] text-white shadow-sm transition hover:bg-[#04675f]"
              >
                <Copy size={16} />Copy key
              </button>
            </div>
          ) : recoverable ? (
            <form onSubmit={verify}>
              <label>
                <span className="mb-2 block text-xs font-bold uppercase text-[#475467]">
                  Admin login password
                </span>
                <input
                  autoFocus
                  type="password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="current-password"
                  className="focus-ring h-10 w-full rounded-xl border border-[#dfe3eb] bg-white px-3 text-sm text-[#101828]"
                />
              </label>
              <button
                disabled={busy}
                className="mt-4 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#171b36] text-xs font-bold uppercase tracking-[.08em] text-white shadow-sm transition hover:bg-[#282d4f] disabled:opacity-60"
              >
                <EyeOff size={16} />{busy ? "Verifying…" : "Verify and reveal"}
              </button>
            </form>
          ) : null}

          {message ? (
            <p className={`rounded-xl p-3 text-xs font-medium ${licenseKey ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-rose-50 text-rose-700 border border-rose-200"}`}>
              {message}
            </p>
          ) : null}
        </div>
      </ModalDialog>
    </>
  );
}
