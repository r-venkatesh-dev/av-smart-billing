import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { verifyRegistrationToken } from "@/lib/client-google-auth";
import { GoogleRegisterForm } from "@/components/google-register-form";

export const dynamic = "force-dynamic";

export default async function RegisterStorePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const params = await searchParams;
  const rawToken = params.token?.trim() ?? "";

  let tokenPayload: ReturnType<typeof verifyRegistrationToken> | null = null;
  let errorMessage: string | null = null;
  try {
    if (!rawToken) {
      errorMessage = "Missing registration token. Please return to AV Smartbilling and sign in with Google again.";
    } else {
      tokenPayload = verifyRegistrationToken(rawToken);
    }
  } catch (error) {
    errorMessage = error instanceof Error ? error.message : "Invalid or expired registration link.";
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-teal-50/40 to-slate-100 px-4 py-8 flex items-center justify-center">
      <div className="w-full max-w-[420px] rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#004d40] text-white">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-900">Complete Store Setup</h1>
            <p className="text-xs text-slate-500">AV Smartbilling &bull; Free Starter Account</p>
          </div>
        </div>

        {errorMessage || !tokenPayload ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {errorMessage}
            </div>
            <Link
              href="/login"
              className="block w-full rounded-lg bg-[#004d40] py-2 text-center text-xs font-semibold text-white hover:opacity-95"
            >
              Go to Sign In
            </Link>
          </div>
        ) : (
          <GoogleRegisterForm
            token={rawToken}
            email={tokenPayload.email}
            defaultName={tokenPayload.name}
            mode={tokenPayload.sessionId ? "client" : "web"}
          />
        )}
      </div>
    </div>
  );
}
