import { NextResponse } from "next/server";
import { config } from "@/lib/config";
import { DEV_RE, walletState } from "@/lib/wallet";
import { walletFor } from "@/lib/auth";
import { BLOCKED, countryOf, packsFor } from "@/lib/pricing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/wallet?device=... -> credits, unlocked items (for example "p2:thin-ice"), the offers on sale here, and whether payments work. */
export async function GET(req: Request) {
  const device = new URL(req.url).searchParams.get("device") || "";
  if (!DEV_RE.test(device)) return NextResponse.json({ error: "bad device" }, { status: 400 });
  const w = await walletState(walletFor(req, device));
  const country = countryOf(req);
  return NextResponse.json({ ...w, packs: packsFor(country), payments: config.billing && !BLOCKED.has(country) });
}
