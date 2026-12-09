import { NextResponse } from "next/server";
import { getRedis } from "@/lib/redis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Feed analytics without a third-party key: daily counters in Redis.
 * POST /api/event { e, s?, ep?, ttff? }   (sent with navigator.sendBeacon, so the body may be text/plain)
 * Keys: hash ev:{YYYY-MM-DD} with fields "{event}" and "{event}:{series}:{ep}", plus "ttff:fast|ok|slow".
 * Counts only: no device id, IP or user agent is stored.
 */
const EVENTS = new Set(["start", "complete", "swipe", "vote", "share", "install", "ref", "fastskip", "unlock", "unlock_try", "shop_open",
  "checkout", "paid", "signup", "login", "ai_open", "ai_ok", "google_start", "google_ok", "like", "comment", "decide_open", "soon_view", "tab_entertain", "tab_learn", "seek", "skip_end", "story_next", "story_prev", "save", "hold_2x", "flip_ending", "manage_sub", "speed_0.75", "speed_1", "speed_1.25", "speed_1.5", "speed_2"]);
// All-time per-series counters feed the ranking in /api/feed.
const RANK_EVENTS: Record<string, string> = { start: "impr", complete: "complete", vote: "vote", share: "share", unlock: "unlock", fastskip: "fastskip", like: "like", save: "save", comment: "comment", flip_ending: "flip" };
// Whole-story signals (count the same whichever episode they happen on).
const STORY_LEVEL = new Set(["save", "comment", "flip"]);
const SERIES_RE = /^[a-z0-9-]{1,40}$/;
const EP_RE = /^[a-z0-9]{1,8}$/;
const KEEP_SECONDS = 400 * 86400;

export async function POST(req: Request) {
  let body: { e?: unknown; s?: unknown; ep?: unknown; ttff?: unknown } = {};
  try {
    body = JSON.parse(await req.text());
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  const e = String(body.e || "");
  if (!EVENTS.has(e)) return new NextResponse(null, { status: 400 });
  const r = getRedis();
  if (!r) return new NextResponse(null, { status: 204 });

  const key = `ev:${new Date().toISOString().slice(0, 10)}`;
  const s = String(body.s ?? "");
  const ep = String(body.ep ?? "");
  const jobs: Promise<unknown>[] = [r.hincrby(key, e, 1)];
  if (SERIES_RE.test(s) && EP_RE.test(ep)) {
    jobs.push(r.hincrby(key, `${e}:${s}:${ep}`, 1));
    const f = RANK_EVENTS[e];
    // Episode 1 events judge the series' hook; later-episode "start" means the viewer continued.
    if (f) jobs.push(r.hincrby(`fs:${s}`, STORY_LEVEL.has(f) || ep === "1" ? f : f === "impr" ? "cont" : f + "_later", 1));
  }
  const ttff = Number(body.ttff);
  if (e === "start" && Number.isFinite(ttff) && ttff > 0) {
    jobs.push(r.hincrby(key, ttff < 300 ? "ttff:fast" : ttff < 1000 ? "ttff:ok" : "ttff:slow", 1));
  }
  jobs.push(r.expire(key, KEEP_SECONDS));
  await Promise.all(jobs);
  return new NextResponse(null, { status: 204 });
}
