import { NextResponse } from "next/server";
import { getRedis } from "@/lib/redis";
import { walletFor } from "@/lib/viewer";
import { addCredits, DEV_RE } from "@/lib/wallet";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Invite friends, get credits.
 * POST /api/ref { ref, device }       -> this device arrived through code `ref` (counted once per device, once per IP a day).
 * GET  /api/ref?code=abc&device=...   -> { friends, credits }: pays REF_BONUS credits per new friend, up to REF_MAX friends.
 * A code is the first 10 letters/digits of the inviter's device id, so only that device can collect.
 */
const CODE_RE = /^[a-z0-9]{6,12}$/;
const REF_BONUS = 20;
const REF_MAX = 10;
const codeOf = (device: string) => device.replace(/[^a-z0-9]/gi, "").toLowerCase().slice(0, 10);

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const code = q.get("code") || "";
  const device = q.get("device") || "";
  if (!CODE_RE.test(code)) return NextResponse.json({ error: "bad code" }, { status: 400 });
  const r = getRedis();
  if (!r) return NextResponse.json({ friends: 0, credits: 0 });
  const friends = Number(await r.scard(`ref:${code}`)) || 0;
  let credits = 0;
  if (DEV_RE.test(device) && codeOf(device) === code && friends > 0) {
    const target = Math.min(friends, REF_MAX);
    const before = Number(await r.getset(`refpaid:${code}`, target)) || 0;
    if (target > before) {
      credits = (target - before) * REF_BONUS;
      await addCredits(await walletFor(device), credits);
    } else if (before > target) {
      await r.set(`refpaid:${code}`, before); // never go backwards
    }
  }
  return NextResponse.json({ friends, credits, bonus: REF_BONUS, max: REF_MAX });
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
  if (codeOf(device) === ref) return NextResponse.json({ counted: false });
  const r = getRedis();
  if (!r) return NextResponse.json({ counted: false });
  // One counted friend per network per day, so one person can't fake many friends.
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
  const day = new Date().toISOString().slice(0, 10);
  const freshIp = await r.set(`refip:${ip}:${day}`, 1, { nx: true, ex: 172800 });
  if (!freshIp) return NextResponse.json({ counted: false });
  const first = await r.set(`refby:${device}`, ref, { nx: true });
  if (first) await Promise.all([r.sadd(`ref:${ref}`, device), r.incr("ref:total")]);
  return NextResponse.json({ counted: Boolean(first) });
}
