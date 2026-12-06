import { BillingBusinessForm } from "@/components/billing-forms";
import { GmailIntegrationCard } from "@/components/gmail-integration-card";
import { PaymentQrSettings } from "@/components/payment-qr";
import { PageHeader } from "@/components/ui";
import { getBillingBusiness } from "@/data/billing";
import { getGmailConnectionStatus, getGoogleOAuthConfig } from "@/lib/gmail-oauth";

export default async function Page({ searchParams }: PageProps<"/billing/settings">) {
  const [business, params] = await Promise.all([getBillingBusiness(), searchParams]);
  const gmailConnection = business ? await getGmailConnectionStatus(business.id) : null;
  const oauthConfigured = getGoogleOAuthConfig().configured;
  const gmailParam = typeof params.gmail === "string" ? params.gmail : undefined;
  const gmailError = typeof params.gmail_error === "string" ? params.gmail_error : undefined;
  const initialBanner =
    gmailParam === "connected"
      ? {
          ok: true,
          message: gmailConnection?.email
            ? `Gmail connected (${gmailConnection.email}).`
            : "Gmail connected successfully.",
        }
      : gmailError
        ? { ok: false, message: gmailError }
        : null;

  return (
    <div className="space-y-7">
      <PageHeader
        eyebrow="Billing desk"
        title={business ? "Business settings" : "Set up billing workspace"}
        description={
          business
            ? "Update company details, invoice defaults, payment QR code, and Gmail order sync."
            : "Create the business profile that owns your operational billing data."
        }
      />
      <BillingBusinessForm business={business ?? undefined} />
      {business ? <PaymentQrSettings paymentQrUrl={business.paymentQrUrl} /> : null}
      {business && gmailConnection ? (
        <GmailIntegrationCard
          initialConnection={gmailConnection}
          oauthConfigured={oauthConfigured}
          initialBanner={initialBanner}
        />
      ) : null}
    </div>
  );
}
