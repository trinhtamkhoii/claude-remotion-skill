import { NextResponse } from "next/server";
import { getRedis } from "@/lib/redis";
import items from "@/lib/queue.json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type State = { status: string; note?: string; url?: string; at?: number };
const STATUS = ["needs_approval", "fix", "approved", "posted"];
const key = (id: string) => `q:${id}`;

/** GET -> every reel in lib/queue.json with its saved decision (Redis). persist=false means no database is set up. */
export async function GET() {
  const r = getRedis();
  const saved: (State | null)[] = r ? await Promise.all(items.map((i) => r.get<State>(key(i.id)).catch(() => null))) : [];
  return NextResponse.json({
    persist: !!r,
    items: items.map((i, n) => ({ ...i, state: saved[n] || { status: "needs_approval" } })),
  });
}

/** POST {id,status,note?,url?} -> saves the decision. Only known reels and known statuses are accepted. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { id?: string; status?: string; note?: string; url?: string };
  if (!items.some((i) => i.id === b.id) || !b.status || !STATUS.includes(b.status)) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const url = typeof b.url === "string" && /^https:\/\/[^\s]{3,300}$/.test(b.url) ? b.url : undefined;
  const state: State = { status: b.status, note: typeof b.note === "string" ? b.note.slice(0, 600) : undefined, url, at: Date.now() };
  const r = getRedis();
  if (!r) return NextResponse.json({ persist: false, state });
  await r.set(key(b.id as string), state);
  return NextResponse.json({ persist: true, state });
}
