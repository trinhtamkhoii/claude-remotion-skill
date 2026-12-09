import { NextResponse } from "next/server";
import { getRedis } from "@/lib/redis";
import catalog from "@/public/feed/catalog.json";

export const runtime = "nodejs";
export const revalidate = 300; // re-rank every 5 minutes

/**
 * "For You" ranking of series, TikTok-style (see hq/growth/CREDITS_AND_FEED.md).
 * value = 1.0 P(complete) + 1.5 P(continue) + 0.5 P(vote) + 2.0 P(share) + 3.0 P(unlock) + 1.5 P(save) + 1.0 P(comment)
 *       + 1.0 P(watched the other ending) + 0.3 P(like) - 1.5 P(fastskip)
 * Each P is smoothed toward the catalog average with a prior of 30 views; new series get an exploration bonus (UCB).
 * The client multiplies by its own taste profile (tags it watched to the end) and keeps one series from repeating.
 */
const W: Record<string, number> = { complete: 1.0, cont: 1.5, vote: 0.5, share: 2.0, unlock: 3.0, fastskip: -1.5, like: 0.3, save: 1.5, comment: 1.0, flip: 1.0 };
const PRIOR = 30;

export async function GET() {
  const ids = (catalog as { series: { id: string }[] }).series.map((s) => s.id);
  const r = getRedis();
  const stats = r ? await Promise.all(ids.map((id) => r.hgetall<Record<string, number>>(`fs:${id}`))) : ids.map(() => null);
  const rows = stats.map((x) => Object.fromEntries(Object.entries(x || {}).map(([k, v]) => [k, Number(v) || 0])) as Record<string, number>);
  const tot = rows.reduce((a, x) => { for (const k in x) a[k] = (a[k] || 0) + x[k]; return a; }, {} as Record<string, number>);
  const N = Math.max(1, tot.impr || 0);
  const base = (k: string) => (tot.impr ? (tot[k] || 0) / tot.impr : { complete: 0.5, cont: 0.3, vote: 0.3, share: 0.02, unlock: 0.02, fastskip: 0.2, like: 0.1, save: 0.05, comment: 0.03, flip: 0.05 }[k] ?? 0);
  const ranked = ids.map((id, i) => {
    const x = rows[i], n = x.impr || 0;
    let v = 0;
    for (const k in W) v += W[k] * (((x[k] || 0) + PRIOR * base(k)) / (n + PRIOR));
    const explore = 0.3 * Math.sqrt(Math.log(N + 1) / (n + 1));
    return { id, score: Math.round((v + explore) * 1000) / 1000, n };
  }).sort((a, b) => b.score - a.score);
  return NextResponse.json({ ranked }, { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } });
}
