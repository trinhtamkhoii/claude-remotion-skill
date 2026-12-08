import { NextResponse } from "next/server";
import { shieldRedis } from "@/lib/shield";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Share-to-unlock referrals for the drama feed.
 * POST /api/ref { ref, device } -> records that this device arrived through code `ref` (once per device).
 * GET  /api/ref?code=abc123     -> { friends } = how many different devices arrived through that code.
 */
const CODE_RE = /^[a-z0-9]{6,12}$/;
const DEV_RE = /^[a-zA-Z0-9-]{8,64}$/;

export async function GET(req: Request) {
  const code = new URL(req.url).searchParams.get("code") || "";
  if (!CODE_RE.test(code)) return NextResponse.json({ error: "bad code" }, { status: 400 });
  const r = shieldRedis();
  const friends = r ? Number(await r.scard(`ref:${code}`)) || 0 : 0;
  return NextResponse.json({ friends });
}

export async function POST(req: Request) {
  let body: { ref?: unknown; device?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  const ref = String(body.ref || "");
  const device = String(body.device || "");
  if (!CODE_RE.test(ref) || !DEV_RE.test(device)) return NextResponse.json({ error: "bad ref" }, { status: 400 });
  // A device's own code is the start of its id, so it can't refer itself.
  if (device.replace(/[^a-z0-9]/gi, "").toLowerCase().startsWith(ref)) return NextResponse.json({ counted: false });
  const r = shieldRedis();
  if (!r) return NextResponse.json({ counted: false });
  const first = await r.set(`refby:${device}`, ref, { nx: true });
  if (first) {
    await Promise.all([r.sadd(`ref:${ref}`, device), r.incr("ref:total")]);
  }
  return NextResponse.json({ counted: Boolean(first) });
}
