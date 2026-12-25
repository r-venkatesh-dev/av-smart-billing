import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { BrandLogo } from "@/components/brand-logo";
import { ClientLoginForm } from "@/app/login/client-login-form";
import { getBillingAccess } from "@/lib/billing-access";
import { verifyRegistrationToken } from "@/lib/client-google-auth";

export const metadata = { title: "Sign in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{
    register?: string;
    error?: string;
    reason?: string;
    next?: string;
  }>;
}) {
  await connection();
  const params = await searchParams;
  const rawRegisterToken = params.register?.trim() ?? "";
  const errorParam = params.error?.trim() ?? null;
  const reason = params.reason?.trim() ?? null;
  const nextPath = params.next?.trim() || "/billing/dashboard";

  if (!rawRegisterToken) {
    const access = await getBillingAccess();
    if (access) {
      redirect("/billing/dashboard");
    }
  }

  let registration: { token: string; email: string; name: string } | null = null;
  let tokenError: string | null = null;

  if (rawRegisterToken) {
    try {
      const payload = verifyRegistrationToken(rawRegisterToken);
      registration = {
        token: rawRegisterToken,
        email: payload.email,
        name: payload.name,
      };
    } catch (error) {
      tokenError = error instanceof Error ? error.message : "Registration link expired. Please sign in with Google again.";
    }
  }

  const reasonBanner =
    reason === "paid-expired"
      ? "Signed out because your paid plan expired. Sign in again with Google to renew or continue on Free Starter."
      : reason === "session-required"
        ? "Sign in with Google or your license key to access your Billing Desk."
        : null;

  return (
    <main className="min-h-screen bg-gradient-to-br from-slate-50 via-teal-50/35 to-slate-100 px-4 py-6 flex items-center justify-center">
      <div className="w-full max-w-[410px] space-y-4">
        <div className="flex flex-col items-center text-center">
          <Link href="/" className="inline-flex items-center gap-2.5 rounded-xl focus:outline-none">
            <BrandLogo size={38} />
            <div className="text-left">
              <strong className="block font-serif text-lg font-semibold leading-tight text-slate-900">
                AV Smartbilling
              </strong>
              <span className="block text-[10px] font-semibold uppercase tracking-[.16em] text-[#057c73]">
                Store Billing Desk
              </span>
            </div>
          </Link>
        </div>

        <section className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-xl shadow-slate-900/5">
          <ClientLoginForm
            nextPath={nextPath}
            initialError={tokenError ?? errorParam}
            initialNotice={reasonBanner}
            registration={registration}
          />
        </section>

        <p className="text-center text-xs text-slate-500">
          Need paid multi-channel billing?{" "}
          <Link href="/subscribe" className="font-semibold text-[#057c73] hover:underline">
            Explore Paid Plans
          </Link>
        </p>
      </div>
    </main>
  );
}
