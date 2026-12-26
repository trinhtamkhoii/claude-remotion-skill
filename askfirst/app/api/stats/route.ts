import { NextResponse } from "next/server";
import { getRedis } from "@/lib/redis";
import { COUNTS, countKey } from "@/lib/sv";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DAY = ["visit", "wa", "run", "win", "next", "ret1", "shop_open", "checkout", "paid", "paid_srv", "p2_view", "p2_vote", "p2_card", "p2_buy", "p2_paid", "p2_play", "p2_done", "p2_share"] as const;

/**
 * GET /api/stats?days=7 -> counts only (no personal data), for the daily report.
 * days: per UTC day, the funnel events. sources: per day, visits per ?s= source (yt, ig, fb...). episodes: per game over the same days, run, step 3 reached, win.
 * Team devices (/?team=1) send nothing, so every count here is strangers.
 * paid_srv and revenue_cents are counted by the server when a payment is really given out: those are the sales numbers (the page's own "paid" event is only a hint).
 */
export async function GET(req: Request) {
  const r = getRedis();
  if (!r) return NextResponse.json({ error: "no db" }, { status: 503 });
  const days = Math.min(30, Math.max(1, Number(new URL(req.url).searchParams.get("days")) || 7));
  const out: Record<string, Record<string, number>> = {};
  const eps: Record<string, { run: number; step3: number; win: number }> = {};
  const src: Record<string, Record<string, number>> = {};
  const p2: Record<string, Record<string, number>> = {}; // Part 2 funnel: "<story>:<source>" -> { p2_view, p2_vote, ... } summed over the days
  const made: Record<string, Record<string, number>> = {}; // per day: sign-ups, idea sets written and videos ordered
  for (let i = 0; i < days; i++) {
    const d = new Date(Date.now() - i * 86400e3).toISOString().slice(0, 10);
    const h = ((await r.hgetall(`ev:${d}`)) || {}) as Record<string, unknown>;
    out[d] = Object.fromEntries(DAY.map((k) => [k, Number(h[k] || 0)]));
    src[d] = {};
    const n = ((await r.hgetall(countKey(d))) || {}) as Record<string, unknown>;
    made[d] = Object.fromEntries(COUNTS.map((k) => [k, Number(n[k] || 0)]));
    for (const [k, v] of Object.entries(h)) {
      const sv = /^visit:([a-z0-9-]+):0$/.exec(k);
      if (sv) { src[d][sv[1]] = Number(v); continue; }
      const pm = /^(p2_[a-z]+):([a-z0-9-]+):([a-z0-9]+)$/.exec(k);
      if (pm) { const row = (p2[`${pm[2]}:${pm[3]}`] ||= {}); row[pm[1]] = (row[pm[1]] || 0) + Number(v); continue; }
      const m = /^(run|step|win):([a-z0-9-]+):(\d+)$/.exec(k);
      if (!m || (m[1] === "step" && m[3] !== "3")) continue;
      const e = (eps[m[2]] ||= { run: 0, step3: 0, win: 0 });
      e[m[1] === "step" ? "step3" : (m[1] as "run" | "win")] += Number(v);
    }
  }
  const revenue_cents = Number(await r.get("stat:revenue_cents")) || 0; // all time, USD cents actually paid
  return NextResponse.json({ days: out, sources: src, made, episodes: eps, part2: p2, revenue_cents }, { headers: { "cache-control": "no-store" } });
}
