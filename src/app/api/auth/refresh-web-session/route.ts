import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { activateLicenseRecordById, LicenseLifecycleError } from "@/lib/license-service";
import { readUnverifiedGrantMeta } from "@/lib/license-signing";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const bodySchema = z.object({ licenseId: z.uuid() });

export async function POST(request: Request) {
  try {
    const cookieStore = await cookies();
    const existingToken = cookieStore.get("avsb_license")?.value?.trim();
    if (!existingToken) {
      return NextResponse.json({ error: "No active license cookie." }, { status: 401 });
    }
    const existingMeta = readUnverifiedGrantMeta(existingToken);
    if (!existingMeta?.licenseId) {
      return NextResponse.json({ error: "Invalid license cookie." }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid licenseId." }, { status: 400 });
    }

    const admin = createAdminClient();
    const [currentLic, targetLic] = await Promise.all([
      admin.from("licenses").select("customer_id").eq("id", existingMeta.licenseId).maybeSingle(),
      admin.from("licenses").select("id, customer_id, status").eq("id", parsed.data.licenseId).maybeSingle(),
    ]);

    if (
      !currentLic.data ||
      !targetLic.data ||
      currentLic.data.customer_id !== targetLic.data.customer_id ||
      targetLic.data.status !== "ACTIVE"
    ) {
      return NextResponse.json({ error: "License does not belong to signed-in store." }, { status: 403 });
    }

    const existingDeviceId = cookieStore.get("avsb_device_id")?.value?.trim();
    const browserDeviceId = existingDeviceId || randomUUID().replaceAll("-", "");
    const deviceFingerprint = `web-google-${browserDeviceId}`.padEnd(32, "0");

    const result = await activateLicenseRecordById({
      licenseId: targetLic.data.id,
      deviceFingerprint,
      deviceName: "Web Browser",
      client: "DESKTOP",
      ipAddress: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
      userAgent: request.headers.get("user-agent") ?? null,
    });

    const response = NextResponse.json({ ok: true, planName: result.grant.planName });
    response.cookies.set("avsb_license", result.signed.token, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 365,
      secure: process.env.NODE_ENV === "production",
    });
    if (!existingDeviceId) {
      response.cookies.set("avsb_device_id", browserDeviceId, {
        path: "/",
        httpOnly: true,
        sameSite: "lax",
        maxAge: 60 * 60 * 24 * 365 * 5,
        secure: process.env.NODE_ENV === "production",
      });
    }
    return response;
  } catch (error) {
    if (error instanceof LicenseLifecycleError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: "Could not refresh web session." }, { status: 500 });
  }
}
