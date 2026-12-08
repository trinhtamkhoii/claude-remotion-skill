import { NextResponse } from "next/server";
import { config } from "@/lib/config";
import { DEV_RE, PACKS, walletState } from "@/lib/wallet";

import { walletFor, getViewer } from "@/lib/viewer";
import { shieldRedis } from "@/lib/shield";
import { AI_COST, aiOn } from "@/lib/aiEnding";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/wallet?device=... -> credits, unlocked episodes, pass expiry, packs on sale. */
export async function GET(req: Request) {
  const device = new URL(req.url).searchParams.get("device") || "";
  if (!DEV_RE.test(device)) return NextResponse.json({ error: "bad device" }, { status: 400 });
  const w = await walletState(await walletFor(device));
  return NextResponse.json({ ...w, packs: PACKS, payments: config.billing, google: config.googleLogin, email: await getViewer(),
    ai: aiOn(), aiCost: AI_COST,
    bonusLeft: !(await shieldRedis()?.get(`dev:${device}:bonus`)) });
}
