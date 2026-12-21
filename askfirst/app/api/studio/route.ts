import { NextResponse } from "next/server";
import { config } from "@/lib/config";
import { COST, PLANS, balance, cleanDevice, perAd, studioMock } from "@/lib/studio";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/studio?device= -> mock flag, plans with cost per ad, credit costs, and the balance (live mode only; mock mode keeps demo credits in the browser). */
export async function GET(req: Request) {
  const mock = studioMock();
  const device = cleanDevice(new URL(req.url).searchParams.get("device"));
  return NextResponse.json({
    mock,
    cost: COST,
    plans: PLANS.map((p) => ({ ...p, perAd: perAd(p) })),
    payments: config.billing,
    credits: mock ? null : await balance(device),
  });
}
