import { NextResponse } from "next/server";
import { MEDIA } from "@/lib/media";
import { BRANCH_RE, STORY_RE, storyOf, unlockKey } from "@/lib/part2";
import { getRedis } from "@/lib/redis";
import { DEV_RE, owns, walletOf } from "@/lib/wallet";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The majority ending is free: real votes only, at least 20 of them, and strictly more for this branch than the other (same sets as /api/vote). */
async function isMajority(story: string, branch: string): Promise<boolean> {
  const st = storyOf(story), r = getRedis();
  if (!st || !r) return false;
  const side = branch === st.a.id ? "a" : branch === st.b.id ? "b" : "";
  if (!side) return false;
  const [x, y] = await Promise.all([r.scard(`vote:p2-${story}:a`), r.scard(`vote:p2-${story}:b`)]);
  const a = Number(x) || 0, b = Number(y) || 0;
  return a + b >= 20 && (side === "a" ? a > b : b > a);
}

/**
 * GET /api/play?story=thin-ice&b=crawl&device=...        -> the full Part 2 clip, only if this device unlocked the story or this branch is the vote majority (else 402)
 * GET /api/play?story=thin-ice&b=crawl&device=...&t=1    -> the 6 s teaser, free
 * Redirects to the clip's real (unguessable) file name from lib/media.json.
 */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const story = u.searchParams.get("story") || "", branch = u.searchParams.get("b") || "", device = u.searchParams.get("device") || "";
  if (!STORY_RE.test(story) || !BRANCH_RE.test(branch) || !DEV_RE.test(device)) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const teaser = u.searchParams.get("t") === "1";
  const src = MEDIA[`${story}:${branch}${teaser ? ":teaser" : ""}`];
  if (!src) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!teaser && !(await owns(walletOf(device), unlockKey(story))) && !(await isMajority(story, branch))) return NextResponse.json({ error: "locked" }, { status: 402 });
  return NextResponse.redirect(new URL(src, u.origin), { status: 302, headers: { "Cache-Control": "private, no-store" } });
}
