import { NextResponse } from "next/server";
import { listSample } from "@/lib/shield";

export const runtime = "nodejs";

/** Scam domains the extension blocks before the page even loads. Cached at the edge for 6 hours. */
export async function GET() {
  const domains = await listSample(25000);
  return NextResponse.json(
    { domains, updated: Date.now() },
    {
      headers: {
        "Access-Control-Allow-Origin": "*",
        // Never cache an empty list (feed not loaded yet), or browsers would get nothing for hours.
        "Cache-Control": domains.length ? "public, s-maxage=21600, stale-while-revalidate=86400" : "no-store",
      },
    },
  );
}
