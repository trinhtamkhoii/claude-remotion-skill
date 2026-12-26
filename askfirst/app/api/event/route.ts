import { NextResponse } from "next/server";
import { getRedis } from "@/lib/redis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Game analytics without a third-party key: daily counters in Redis. Counts only: no device id, IP or user agent.
 * POST /api/event { e, s?, ep? }   (sendBeacon, so the body may be text/plain)
 * Daily hash ev:{YYYY-MM-DD}: "{event}" and "{event}:{game}:{step}". All-time hash fs:{game}: run, win, share, like, save.
 */
const EVENTS = new Set(["run", "step", "die", "win", "timeout", "cont", "cont_try", "retry", "share", "like", "save", "tab",
  "shop_open", "checkout", "paid", "visit", "install", "next", "ret1", "skip", "hold_2x",
  "wa", // WhatsApp link tapped, counted per place ("wa:home:0")
  // Part 2 funnel, counted per story and source ("p2_vote:thin-ice:ig"): landing seen, A/B tapped, unlock card seen, unlock tapped, paid, played, finished, shared
  "p2_view", "p2_vote", "p2_card", "p2_buy", "p2_paid", "p2_play", "p2_done", "p2_share", "p2_next"]);
const GAME_LEVEL = new Set(["run", "win", "share", "like", "save", "cont"]);
const GAME_RE = /^[a-z0-9-]{1,40}$/;
const EP_RE = /^[a-z0-9]{1,8}$/;
const KEEP_SECONDS = 400 * 86400;

export async function POST(req: Request) {
  let body: { e?: unknown; s?: unknown; ep?: unknown } = {};
  try {
    body = JSON.parse(await req.text()) ?? {};
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  const e = String(body.e || "");
  if (!EVENTS.has(e)) return new NextResponse(null, { status: 400 });
  const r = getRedis();
  if (!r) return new NextResponse(null, { status: 204 });
  const key = `ev:${new Date().toISOString().slice(0, 10)}`;
  const s = String(body.s ?? ""), ep = String(body.ep ?? "0");
  const jobs: Promise<unknown>[] = [r.hincrby(key, e, 1), r.expire(key, KEEP_SECONDS)];
  if (GAME_RE.test(s) && EP_RE.test(ep)) {
    jobs.push(r.hincrby(key, `${e}:${s}:${ep}`, 1));
    if (GAME_LEVEL.has(e)) jobs.push(r.hincrby(`fs:${s}`, e, 1));
  }
  await Promise.all(jobs);
  return new NextResponse(null, { status: 204 });
}
