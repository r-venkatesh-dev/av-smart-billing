import { NextResponse } from "next/server";
import { z } from "zod";
import { ClientGoogleAuthError, requireGoogleLoginConfig } from "@/lib/client-google-auth";
import { resolveRequestOrigin } from "@/lib/gmail-oauth";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const createSessionSchema = z.object({
  client: z.enum(["MOBILE", "DESKTOP"]),
  deviceFingerprint: z.string().trim().min(16).max(512),
  deviceName: z.string().trim().min(1).max(120),
});

export async function POST(request: Request) {
  try {
    requireGoogleLoginConfig();
    const body = await request.json().catch(() => null);
    const parsed = createSessionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid sign-in session payload." },
        { status: 400 },
      );
    }

    const admin = createAdminClient();
    const cutoffIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    await admin.from("client_auth_sessions").delete().lt("expires_at", cutoffIso);

    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    const inserted = await admin
      .from("client_auth_sessions")
      .insert({
        client: parsed.data.client,
        device_fingerprint: parsed.data.deviceFingerprint,
        device_name: parsed.data.deviceName,
        status: "PENDING",
        expires_at: expiresAt,
      })
      .select("id")
      .single();

    if (inserted.error || !inserted.data) {
      return NextResponse.json(
        { error: inserted.error?.message ?? "Could not start Google sign-in session." },
        { status: 500 },
      );
    }

    const origin = resolveRequestOrigin(request);
    const connectUrl = `${origin}/api/auth/google/connect?sessionId=${encodeURIComponent(inserted.data.id)}`;
    return NextResponse.json(
      { sessionId: inserted.data.id, connectUrl, expiresAt },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const status = error instanceof ClientGoogleAuthError ? error.status : 500;
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not start Google sign-in session." },
      { status },
    );
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const sessionId = url.searchParams.get("sessionId")?.trim() ?? "";
  if (!sessionId) {
    return NextResponse.json({ error: "sessionId is required." }, { status: 400 });
  }

  const admin = createAdminClient();
  const rowRes = await admin
    .from("client_auth_sessions")
    .select("id, status, grant_payload, signed_payload, backup_key_seed, error_message, expires_at")
    .eq("id", sessionId)
    .maybeSingle();

  if (rowRes.error) {
    return NextResponse.json({ error: rowRes.error.message }, { status: 500 });
  }
  if (!rowRes.data) {
    return NextResponse.json(
      { status: "NOT_FOUND", errorMessage: "Sign-in session was not found." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  const row = rowRes.data;
  if (row.status === "PENDING" && new Date(row.expires_at).getTime() <= Date.now()) {
    await admin
      .from("client_auth_sessions")
      .update({ status: "FAILED", error_message: "Sign-in session expired. Please try again." })
      .eq("id", row.id)
      .eq("status", "PENDING");
    return NextResponse.json(
      { status: "EXPIRED", errorMessage: "Sign-in session expired. Please try again." },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  if (row.status === "COMPLETED") {
    const claimed = await admin
      .from("client_auth_sessions")
      .update({ status: "CONSUMED" })
      .eq("id", row.id)
      .eq("status", "COMPLETED")
      .select("id, grant_payload, signed_payload, backup_key_seed")
      .maybeSingle();

    if (claimed.data) {
      return NextResponse.json(
        {
          status: "COMPLETED",
          grant: claimed.data.grant_payload,
          signed: claimed.data.signed_payload,
          backupKeySeed: claimed.data.backup_key_seed,
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json({ status: "CONSUMED" }, { headers: { "Cache-Control": "no-store" } });
  }

  return NextResponse.json(
    {
      status: row.status,
      errorMessage: row.error_message ?? undefined,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
