import { NextResponse } from "next/server";
import { claimSession } from "@/lib/credits";
import { walletState } from "@/lib/wallet";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CS = /^cs_(test|live)_[A-Za-z0-9]{10,200}$/;

/** POST /api/credits/claim { session } -> wallet after the purchase (safe to call many times). */
export async function POST(req: Request) {
  let b: { session?: unknown } = {};
  try {
    b = await req.json();
  } catch {
    /* empty */
  }
  const id = String(b.session || "");
  if (!CS.test(id)) return NextResponse.json({ error: "bad session" }, { status: 400 });
  try {
    const r = await claimSession(id);
    if (!r.ok || !r.wallet) return NextResponse.json({ ok: false }, { status: 402 });
    return NextResponse.json({ ok: true, pack: r.pack, ...(await walletState(r.wallet)) });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "try again" }, { status: 502 });
  }
}
