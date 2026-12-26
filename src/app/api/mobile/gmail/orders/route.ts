import { isLicensePaidSyncAllowed } from "@/lib/client-google-auth";
import { sendPushToLicenseDevices } from "@/lib/fcm";
import {
  GmailIntegrationError,
  resolveMobileBusinessForGmail,
} from "@/lib/gmail-oauth";
import { fetchSwiggyZomatoOrderEmails } from "@/lib/gmail-orders";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const { businessId, licenseId } = await resolveMobileBusinessForGmail(request);
    if (!(await isLicensePaidSyncAllowed(licenseId))) {
      throw new GmailIntegrationError(
        "Swiggy & Zomato Gmail Sync is available on paid plans only.",
        403,
      );
    }
    const result = await fetchSwiggyZomatoOrderEmails(businessId);
    if (result.importedCount > 0) {
      void sendPushToLicenseDevices(licenseId, {
        title: `${result.importedCount} new delivery order${result.importedCount === 1 ? "" : "s"} synced`,
        body: "Swiggy & Zomato orders added to Invoices and Reports.",
        data: { type: "gmail-orders", count: String(result.importedCount) },
      }).catch(() => {});
    }
    return Response.json(
      { ok: true, ...result },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const status = error instanceof GmailIntegrationError ? error.status : 500;
    const message =
      error instanceof GmailIntegrationError
        ? error.message
        : "Unable to sync Swiggy and Zomato emails from Gmail.";
    return Response.json(
      { ok: false, message },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  }
}
