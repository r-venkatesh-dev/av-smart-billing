import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AppShell } from "@/components/app-shell";
import { PaidExpiryModal } from "@/components/paid-expiry-modal";
import { getBillingAccess, getExpiredPaidLicenseFromCookie } from "@/lib/billing-access";

export default async function BillingLayout({ children }: { children: ReactNode }) {
  await connection();
  const access = await getBillingAccess();
  if (!access) {
    const expiredPaid = await getExpiredPaidLicenseFromCookie();
    if (expiredPaid) {
      return (
        <PaidExpiryModal
          customerName={expiredPaid.customerName}
          planName={expiredPaid.planName}
          expiresAt={expiredPaid.expiresAt}
        />
      );
    }
    redirect("/login?reason=session-required");
  }
  return (
    <AppShell
      mode="billing"
      user={{ fullName: access.displayName, role: access.role }}
      allowReportsExports={access.allowReportsExports}
      isFreePlan={access.isFreePlan}
    >
      {children}
    </AppShell>
  );
}
