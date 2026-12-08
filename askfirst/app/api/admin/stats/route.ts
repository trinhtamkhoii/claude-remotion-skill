import { NextResponse } from "next/server";
import { shieldRedis } from "@/lib/shield";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * JSON readout of the feed analytics for the founder.
 * GET /api/admin/stats?key=<ADMIN_KEY>&days=14
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const adminKey = process.env.ADMIN_KEY;
  if (!adminKey || url.searchParams.get("key") !== adminKey) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const r = shieldRedis();
  if (!r) return NextResponse.json({ error: "redis not connected" }, { status: 503 });

  const days = Math.min(Math.max(Number(url.searchParams.get("days")) || 14, 1), 90);
  const dates: string[] = [];
  for (let i = 0; i < days; i++) dates.push(new Date(Date.now() - i * 86400000).toISOString().slice(0, 10));

  const rows = await Promise.all(
    dates.map(async (d) => {
      const [events, visits, visitors] = await Promise.all([
        r.hgetall<Record<string, number>>(`ev:${d}`),
        r.get<number>(`visits:day:${d}`),
        r.scard(`visitors:day:${d}`),
      ]);
      const ev: Record<string, number> = {};
      for (const [k, v] of Object.entries(events ?? {})) ev[k] = Number(v) || 0;
      const starts = ev["start"] || 0;
      return {
        date: d,
        visits: Number(visits) || 0,
        uniqueVisitors: Number(visitors) || 0,
        starts,
        completions: ev["complete"] || 0,
        swipeAways: ev["swipe"] || 0,
        votes: ev["vote"] || 0,
        shares: ev["share"] || 0,
        installs: ev["install"] || 0,
        referralArrivals: ev["ref"] || 0,
        completionRate: starts ? Math.round(((ev["complete"] || 0) / starts) * 100) / 100 : null,
        events: ev,
      };
    })
  );
  const refTotal = Number(await r.get<number>("ref:total")) || 0;
  return NextResponse.json({ generated: new Date().toISOString(), referralsAllTime: refTotal, days: rows });
}
