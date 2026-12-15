import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { originOf } from "@/lib/config";
import { getRedis } from "@/lib/redis";
import { facebookDeletion, uidOf } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/login/delete  (Facebook's "data deletion request callback", form field signed_request)
 * Deletes the stored display name for that Facebook person and answers with the status link Facebook wants.
 * Purchases stay attached to the anonymous account number (nothing there identifies the person).
 */
export async function POST(req: Request) {
  let signed = "";
  try {
    const v = (await req.formData()).get("signed_request");
    signed = typeof v === "string" ? v : "";
  } catch {
    /* empty */
  }
  const id = facebookDeletion(signed);
  const r = getRedis();
  if (!id || !r) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const code = randomBytes(8).toString("hex");
  await r.del(`user:${uidOf("facebook", id)}`);
  await r.set(`deletion:${code}`, "deleted", { ex: 90 * 86400 });
  return NextResponse.json({ url: `${originOf(req)}/feed/legal/privacy.html?deleted=${code}`, confirmation_code: code });
}
