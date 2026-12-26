import { z } from "zod";
import { verifyLicenseGrant } from "@/lib/license-signing";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const registerSchema = z.object({
  fcmToken: z.string().trim().min(20).max(512),
  platform: z.enum(["ANDROID", "IOS"]).default("ANDROID"),
});

function failure(message: string, status: number) {
  return Response.json(
    { ok: false, message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

async function authorizeMobileDevice(request: Request) {
  const authorization = request.headers.get("authorization") ?? "";
  if (!authorization.startsWith("Bearer ")) {
    throw failure("Mobile license authorization is required.", 401);
  }

  try {
    return await verifyLicenseGrant(authorization.slice(7), "MOBILE");
  } catch {
    throw failure("The mobile license requires online validation.", 401);
  }
}

export async function POST(request: Request) {
  try {
    const grant = await authorizeMobileDevice(request);
    const body = registerSchema.safeParse(await request.json().catch(() => null));
    if (!body.success) {
      return failure("A valid FCM token is required.", 400);
    }

    const supabase = createAdminClient();
    const { data: device } = await supabase
      .from("devices")
      .select("id, status")
      .eq("id", grant.deviceId)
      .eq("license_id", grant.licenseId)
      .maybeSingle();

    if (!device || device.status !== "ACTIVE") {
      return failure("This mobile device is no longer active.", 403);
    }

    const { error } = await supabase
      .from("devices")
      .update({
        fcm_token: body.data.fcmToken,
        fcm_platform: body.data.platform,
        fcm_updated_at: new Date().toISOString(),
      })
      .eq("id", device.id);

    if (error) {
      return failure("Could not save push notification token.", 500);
    }

    return Response.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof Response) return error;
    return failure("Could not register notification token.", 500);
  }
}

export async function DELETE(request: Request) {
  try {
    const grant = await authorizeMobileDevice(request);
    const supabase = createAdminClient();
    await supabase
      .from("devices")
      .update({
        fcm_token: null,
        fcm_updated_at: new Date().toISOString(),
      })
      .eq("id", grant.deviceId)
      .eq("license_id", grant.licenseId);

    return Response.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof Response) return error;
    return failure("Could not remove notification token.", 500);
  }
}
