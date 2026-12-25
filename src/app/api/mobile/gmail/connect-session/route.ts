import { isLicensePaidSyncAllowed } from "@/lib/client-google-auth";
import {
  createMobileGmailConnectToken,
  getGoogleOAuthConfig,
  GmailIntegrationError,
  resolveMobileBusinessForGmail,
  resolveRequestOrigin,
} from "@/lib/gmail-oauth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const oauth = getGoogleOAuthConfig();
    if (!oauth.configured) {
      throw new GmailIntegrationError(
        "Google OAuth credentials are not configured on the server.",
        503,
      );
    }
    const resolved = await resolveMobileBusinessForGmail(request);
    if (!(await isLicensePaidSyncAllowed(resolved.licenseId))) {
      throw new GmailIntegrationError(
        "Swiggy & Zomato Gmail Sync is available on paid plans only.",
        403,
      );
    }
    const token = createMobileGmailConnectToken({
      businessId: resolved.businessId,
      licenseId: resolved.licenseId,
      deviceId: resolved.deviceId,
    });
    const origin = resolveRequestOrigin(request);
    const connectUrl = `${origin}/api/integrations/gmail/connect?token=${encodeURIComponent(token)}`;
    return Response.json(
      { ok: true, connectUrl },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const status = error instanceof GmailIntegrationError ? error.status : 500;
    const message =
      error instanceof GmailIntegrationError
        ? error.message
        : "Unable to create Gmail sign-in session.";
    return Response.json(
      { ok: false, message },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  }
}
