import { NextResponse } from "next/server";
import { getRedis } from "@/lib/redis";
import data from "@/public/feed/games.json";

export const runtime = "nodejs";
export const revalidate = 120;

/** GET /api/feed -> { [gameId]: { run, win, share, like, save } } all-time counts, for the real "X% survive" numbers. */
export async function GET() {
  const ids = (data as { games: { id: string }[] }).games.map((g) => g.id);
  const r = getRedis();
  const rows = r ? await Promise.all(ids.map((id) => r.hgetall<Record<string, number>>(`fs:${id}`))) : ids.map(() => null);
  const out = Object.fromEntries(ids.map((id, i) => [id, Object.fromEntries(Object.entries(rows[i] || {}).map(([k, v]) => [k, Number(v) || 0]))]));
  return NextResponse.json(out, { headers: { "cache-control": "public, s-maxage=120" } });
}
