import {
  disconnectGmailConnection,
  GmailIntegrationError,
  resolveWebBusinessForGmail,
} from "@/lib/gmail-oauth";

export const runtime = "nodejs";

export async function POST() {
  try {
    const { businessId } = await resolveWebBusinessForGmail();
    await disconnectGmailConnection(businessId);
    return Response.json(
      { ok: true, message: "Gmail account disconnected." },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const status = error instanceof GmailIntegrationError ? error.status : 500;
    const message =
      error instanceof GmailIntegrationError
        ? error.message
        : "Unable to disconnect Gmail.";
    return Response.json(
      { ok: false, message },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  }
}
