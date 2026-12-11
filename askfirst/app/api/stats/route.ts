import { NextResponse } from "next/server";
import { getRedis } from "@/lib/redis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DAY = ["visit", "run", "win", "next", "ret1", "shop_open", "checkout", "paid"] as const;

/**
 * GET /api/stats?days=7 -> counts only (no personal data), for the daily report.
 * days: per UTC day, the funnel events. sources: per day, visits per ?s= source (yt, ig, fb...). episodes: per game over the same days, run, step 3 reached, win.
 * Team devices (/?team=1) send nothing, so every count here is strangers.
 */
export async function GET(req: Request) {
  const r = getRedis();
  if (!r) return NextResponse.json({ error: "no db" }, { status: 503 });
  const days = Math.min(30, Math.max(1, Number(new URL(req.url).searchParams.get("days")) || 7));
  const out: Record<string, Record<string, number>> = {};
  const eps: Record<string, { run: number; step3: number; win: number }> = {};
  const src: Record<string, Record<string, number>> = {};
  for (let i = 0; i < days; i++) {
    const d = new Date(Date.now() - i * 86400e3).toISOString().slice(0, 10);
    const h = ((await r.hgetall(`ev:${d}`)) || {}) as Record<string, unknown>;
    out[d] = Object.fromEntries(DAY.map((k) => [k, Number(h[k] || 0)]));
    src[d] = {};
    for (const [k, v] of Object.entries(h)) {
      const sv = /^visit:([a-z0-9-]+):0$/.exec(k);
      if (sv) { src[d][sv[1]] = Number(v); continue; }
      const m = /^(run|step|win):([a-z0-9-]+):(\d+)$/.exec(k);
      if (!m || (m[1] === "step" && m[3] !== "3")) continue;
      const e = (eps[m[2]] ||= { run: 0, step3: 0, win: 0 });
      e[m[1] === "step" ? "step3" : (m[1] as "run" | "win")] += Number(v);
    }
  }
  return NextResponse.json({ days: out, sources: src, episodes: eps }, { headers: { "cache-control": "no-store" } });
}
