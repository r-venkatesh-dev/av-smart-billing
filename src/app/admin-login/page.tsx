import { CheckCircle2, LockKeyhole, ShieldCheck } from "lucide-react";
import { LoginForm } from "@/app/login/login-form";
import { BrandLogo } from "@/components/brand-logo";

export const metadata = { title: "Admin Sign in | AV Smartbilling" };

export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const reason = typeof params.reason === "string" ? params.reason : undefined;
  const redirectTo =
    typeof params.redirectTo === "string" ? params.redirectTo : undefined;

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f4f6fb] px-4 py-8">
      <div className="w-full max-w-[400px] rounded-2xl border border-[#e2e6f0] bg-white p-6 shadow-[0_14px_40px_rgba(23,27,54,0.08)] sm:p-7">
        <div className="flex items-center justify-between border-b border-[#eef0f6] pb-4">
          <div className="flex items-center gap-2.5">
            <BrandLogo size={34} />
            <div>
              <p className="text-sm font-bold leading-4 text-[#171b36]">
                AV Smartbilling
              </p>
              <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#5b4df5]">
                Control Center
              </p>
            </div>
          </div>
          <span className="grid size-9 place-items-center rounded-xl bg-[#efedff] text-[#5b4df5]">
            <LockKeyhole size={17} />
          </span>
        </div>

        <div className="mt-5 mb-5">
          <h1 className="text-xl font-bold tracking-tight text-[#172034]">
            Administrator sign in
          </h1>
          <p className="mt-1 text-xs leading-5 text-[#667085]">
            Authorized platform staff only.
          </p>
        </div>

        {reason === "session-required" ? (
          <p className="mb-4 rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
            Your admin session expired. Sign in to continue.
          </p>
        ) : null}
        {reason === "not-authorized" ? (
          <p className="mb-4 rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            Your account does not have an active control-center profile.
          </p>
        ) : null}

        <LoginForm redirectTo={redirectTo} />

        <div className="mt-5 flex items-center gap-2 rounded-xl bg-[#f8f9fc] px-3 py-2.5 text-[11px] text-[#667085]">
          <ShieldCheck size={14} className="shrink-0 text-[#5b4df5]" />
          <span>Protected by Supabase Auth &amp; role verification</span>
          <CheckCircle2 size={13} className="ml-auto shrink-0 text-emerald-600" />
        </div>
      </div>
    </main>
  );
}
