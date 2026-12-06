import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { ClientLoginForm } from "@/app/login/client-login-form";
import { BrandLogo } from "@/components/brand-logo";

export const metadata = { title: "Client Sign in | AV Smartbilling" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { reason } = await searchParams;

  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center bg-[#f4f6f5] px-4 py-8">
      <div className="w-full max-w-[400px]">
        <Link
          href="/"
          className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#667085] hover:text-[#057c73]"
        >
          <ArrowLeft size={14} />
          Back to home
        </Link>

        <section className="rounded-2xl border border-[#dfe5e3] bg-white p-6 shadow-[0_14px_40px_rgba(15,23,42,0.06)] sm:p-7">
          <div className="flex items-center gap-3 border-b border-[#edf1f0] pb-4">
            <BrandLogo size={36} />
            <div>
              <p className="text-sm font-bold leading-4 text-[#172034]">
                AV Smartbilling
              </p>
              <p className="mt-0.5 text-[10px] font-bold uppercase tracking-[.15em] text-[#057c73]">
                Client Billing Desk
              </p>
            </div>
          </div>

          <div className="mt-5 mb-5">
            <h1 className="text-xl font-bold tracking-tight text-[#172034]">
              Sign in with license key
            </h1>
            <p className="mt-1 text-xs leading-5 text-[#667085]">
              Enter your store&apos;s active license key to open POS, invoices, Gmail orders, and reports.
            </p>
          </div>

          {reason === "session-required" ? (
            <p className="mb-4 rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
              Your workspace session expired. Enter your license key or resume your saved session.
            </p>
          ) : null}

          <ClientLoginForm />

          <div className="mt-4 flex items-center gap-2 rounded-xl bg-[#f7fbfa] px-3 py-2 text-[11px] text-[#5f6663]">
            <ShieldCheck size={14} className="shrink-0 text-[#057c73]" />
            <span>Encrypted Ed25519 license verification · Store-isolated workspace</span>
          </div>
        </section>
      </div>
    </main>
  );
}
