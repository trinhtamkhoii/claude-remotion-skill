import { NextResponse } from "next/server";
import { getRadar } from "@/lib/radar";

export const runtime = "nodejs";
export const maxDuration = 120;

/** Today's Scam Radar in the reader's language. */
export async function GET(req: Request) {
  const lang = new URL(req.url).searchParams.get("lang");
  const radar = await getRadar(lang);
  if (!radar) return NextResponse.json({ pending: true }, { status: 202 });
  return NextResponse.json({ radar }, { headers: { "Cache-Control": "public, s-maxage=600" } });
}
