import { NextResponse } from "next/server";
import { DEV_RE, KEY_RE, unlock } from "@/lib/wallet";
import { count } from "@/lib/redis";

import { walletFor } from "@/lib/viewer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/unlock { device, key: "silent-wife:4" } -> { ok, how, credits } (spends credits once per episode). */
export async function POST(req: Request) {
  let b: { device?: unknown; key?: unknown } = {};
  try {
    b = await req.json();
  } catch {
    /* empty */
  }
  const device = String(b.device || ""), key = String(b.key || "");
  if (!DEV_RE.test(device) || !KEY_RE.test(key)) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const r = await unlock(await walletFor(device), key);
  if (r.how === "paid") await count("unlock:paid");
  return NextResponse.json(r, { status: r.ok ? 200 : 402 });
}
