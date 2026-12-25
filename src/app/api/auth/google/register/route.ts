import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  ClientGoogleAuthError,
  registerGoogleCustomerAndProvisionFree,
  verifyRegistrationToken,
} from "@/lib/client-google-auth";
import { activateLicenseRecordById, LicenseLifecycleError } from "@/lib/license-service";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const registerBodySchema = z.object({
  token: z.string().trim().min(10),
  companyName: z.string().trim(),
  contactPerson: z.string().trim(),
  phone: z.string().trim(),
  address: z.string().trim(),
  gstin: z.string().trim().optional().default(""),
});

export async function POST(request: Request) {
  try {
    const raw = await request.json().catch(() => null);
    const parsed = registerBodySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: "Please fill all required store details." }, { status: 400 });
    }

    const tokenPayload = verifyRegistrationToken(parsed.data.token);
    const { licenseId } = await registerGoogleCustomerAndProvisionFree({
      email: tokenPayload.email,
      googleSubject: tokenPayload.sub,
      companyName: parsed.data.companyName,
      contactPerson: parsed.data.contactPerson,
      phone: parsed.data.phone,
      address: parsed.data.address,
      gstin: parsed.data.gstin,
    });

    const ipAddress = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
    const userAgent = request.headers.get("user-agent") ?? null;

    if (tokenPayload.sessionId) {
      const admin = createAdminClient();
      const sessionRes = await admin
        .from("client_auth_sessions")
        .select("id, client, device_fingerprint, device_name, status, expires_at")
        .eq("id", tokenPayload.sessionId)
        .maybeSingle();

      if (sessionRes.error || !sessionRes.data) {
        return NextResponse.json(
          { error: "App sign-in session expired. Please return to the app and tap Continue with Google again." },
          { status: 400 },
        );
      }
      if (
        sessionRes.data.status !== "PENDING" ||
        new Date(sessionRes.data.expires_at).getTime() <= Date.now()
      ) {
        return NextResponse.json(
          { error: "App sign-in session expired. Please return to the app and start again." },
          { status: 400 },
        );
      }

      const result = await activateLicenseRecordById({
        licenseId,
        deviceFingerprint: sessionRes.data.device_fingerprint,
        deviceName: sessionRes.data.device_name,
        client: sessionRes.data.client as "MOBILE" | "DESKTOP",
        ipAddress,
        userAgent,
      });

      const updated = await admin
        .from("client_auth_sessions")
        .update({
          status: "COMPLETED",
          grant_payload: result.grant,
          signed_payload: result.signed,
          backup_key_seed: result.backupKeySeed,
          error_message: null,
        })
        .eq("id", sessionRes.data.id)
        .eq("status", "PENDING");

      if (updated.error) {
        return NextResponse.json({ error: updated.error.message }, { status: 500 });
      }

      return NextResponse.json({
        mode: "client",
        completed: true,
        customerName: result.grant.customerName,
        planName: result.grant.planName,
        email: tokenPayload.email,
      });
    }

    const cookieStore = await cookies();
    const existingDeviceId = cookieStore.get("avsb_device_id")?.value?.trim();
    const browserDeviceId = existingDeviceId || randomUUID().replaceAll("-", "");
    const deviceFingerprint = `web-google-${browserDeviceId}`.padEnd(32, "0");

    const result = await activateLicenseRecordById({
      licenseId,
      deviceFingerprint,
      deviceName: "Web Browser",
      client: "DESKTOP",
      ipAddress,
      userAgent,
    });

    const response = NextResponse.json({
      mode: "web",
      redirectTo: "/billing/dashboard",
      customerName: result.grant.customerName,
      planName: result.grant.planName,
    });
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
    if (error instanceof ClientGoogleAuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof LicenseLifecycleError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Registration failed." },
      { status: 500 },
    );
  }
}
