import { NextResponse } from "next/server";
import { shieldRedis } from "@/lib/shield";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * "You Decide" votes for the drama feed.
 * GET  /api/vote?poll=silent-wife-1          -> { a, b }
 * POST /api/vote { poll, choice: "a"|"b", device } -> { a, b, mine }
 * One vote per device per poll (a device can change its vote).
 */
const POLL_RE = /^[a-z0-9-]{1,60}$/;
const DEV_RE = /^[a-zA-Z0-9-]{8,64}$/;

async function counts(poll: string) {
  const r = shieldRedis();
  if (!r) return { a: 0, b: 0 };
  const [a, b] = await Promise.all([r.scard(`vote:${poll}:a`), r.scard(`vote:${poll}:b`)]);
  return { a: Number(a) || 0, b: Number(b) || 0 };
}

export async function GET(req: Request) {
  const poll = new URL(req.url).searchParams.get("poll") || "";
  if (!POLL_RE.test(poll)) return NextResponse.json({ error: "bad poll" }, { status: 400 });
  return NextResponse.json(await counts(poll));
}

export async function POST(req: Request) {
  let body: { poll?: string; choice?: string; device?: string } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  const poll = String(body.poll || "");
  const choice = body.choice === "a" ? "a" : body.choice === "b" ? "b" : "";
  const device = String(body.device || "");
  if (!POLL_RE.test(poll) || !choice || !DEV_RE.test(device)) {
    return NextResponse.json({ error: "bad vote" }, { status: 400 });
  }
  const r = shieldRedis();
  if (r) {
    const other = choice === "a" ? "b" : "a";
    await r.srem(`vote:${poll}:${other}`, device);
    await r.sadd(`vote:${poll}:${choice}`, device);
  }
  return NextResponse.json({ ...(await counts(poll)), mine: choice });
}
