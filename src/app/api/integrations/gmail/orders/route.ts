import {
  GmailIntegrationError,
  resolveWebBusinessForGmail,
} from "@/lib/gmail-oauth";
import { fetchSwiggyZomatoOrderEmails } from "@/lib/gmail-orders";

export const runtime = "nodejs";

export async function GET() {
  try {
    const { businessId } = await resolveWebBusinessForGmail();
    const result = await fetchSwiggyZomatoOrderEmails(businessId);
    return Response.json(
      { ok: true, ...result },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const status = error instanceof GmailIntegrationError ? error.status : 500;
    const message =
      error instanceof GmailIntegrationError
        ? error.message
        : "Unable to fetch Swiggy and Zomato emails from Gmail.";
    return Response.json(
      { ok: false, message },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  }
}
