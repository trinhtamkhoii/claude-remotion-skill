import { NextResponse } from "next/server";
import { MEDIA } from "@/lib/media";
import { BRANCH_RE, STORY_RE, unlockKey } from "@/lib/part2";
import { DEV_RE, owns } from "@/lib/wallet";
import { walletFor } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/play?story=thin-ice&b=crawl&device=...        -> the full Part 2 clip, only if this device unlocked the story (else 402)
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
  if (!teaser && !(await owns(walletFor(req, device), unlockKey(story)))) return NextResponse.json({ error: "locked" }, { status: 402 });
  return NextResponse.redirect(new URL(src, u.origin), { status: 302, headers: { "Cache-Control": "private, no-store" } });
}
