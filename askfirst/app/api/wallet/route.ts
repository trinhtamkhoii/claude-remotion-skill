import { NextResponse } from "next/server";
import { config } from "@/lib/config";
import { DEV_RE, walletState } from "@/lib/wallet";
import { BLOCKED, countryOf, packsFor } from "@/lib/pricing";

import { walletFor, getViewer } from "@/lib/viewer";
import { getRedis } from "@/lib/redis";
import { AI_COST, aiOn } from "@/lib/aiEnding";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/wallet?device=... -> credits, unlocked episodes, pass expiry, packs and passes on sale. */
export async function GET(req: Request) {
  const device = new URL(req.url).searchParams.get("device") || "";
  if (!DEV_RE.test(device)) return NextResponse.json({ error: "bad device" }, { status: 400 });
  const w = await walletState(await walletFor(device));
  const country = countryOf(req);
  return NextResponse.json({ ...w, packs: packsFor(country), payments: config.billing && !BLOCKED.has(country), google: config.googleLogin, email: await getViewer(),
    ai: aiOn(), aiCost: AI_COST,
    bonusLeft: !(await getRedis()?.get(`dev:${device}:bonus`)) });
}
