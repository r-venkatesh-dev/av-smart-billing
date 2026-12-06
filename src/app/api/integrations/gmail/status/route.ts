import {
  getGmailConnectionStatus,
  getGoogleOAuthConfig,
  GmailIntegrationError,
  resolveWebBusinessForGmail,
} from "@/lib/gmail-oauth";

export const runtime = "nodejs";

export async function GET() {
  try {
    const { businessId } = await resolveWebBusinessForGmail();
    const [connection, oauth] = await Promise.all([
      getGmailConnectionStatus(businessId),
      Promise.resolve(getGoogleOAuthConfig()),
    ]);
    return Response.json(
      { ok: true, configured: oauth.configured, connection },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const status = error instanceof GmailIntegrationError ? error.status : 500;
    const message =
      error instanceof GmailIntegrationError
        ? error.message
        : "Unable to load Gmail connection status.";
    return Response.json(
      { ok: false, message },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  }
}
