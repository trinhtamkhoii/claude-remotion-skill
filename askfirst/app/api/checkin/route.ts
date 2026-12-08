import { NextResponse } from "next/server";
import { shieldRedis } from "@/lib/shield";
import { walletFor } from "@/lib/viewer";
import { DEV_RE } from "@/lib/wallet";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Daily check-in: free credits once per day per wallet (and per device, so a second account can't double-dip).
 * Days 1-6: +5, day 7: +20, then the week repeats. Missing a day restarts the week (no penalty beyond that).
 */
const REWARD = (day: number) => (day % 7 === 0 ? 20 : 5);

export async function POST(req: Request) {
  let b: { device?: unknown; tz?: unknown } = {};
  try {
    b = await req.json();
  } catch {
    /* empty */
  }
  const device = String(b.device || "");
  if (!DEV_RE.test(device)) return NextResponse.json({ error: "bad device" }, { status: 400 });
  const r = shieldRedis();
  if (!r) return NextResponse.json({ ok: false });
  const w = await walletFor(device);
  const tz = Math.max(-14, Math.min(14, Number(b.tz) || 0)); // viewer's UTC offset in hours, so "today" is their today
  const day = new Date(Date.now() + tz * 3600e3).toISOString().slice(0, 10);
  const first = await r.set(`ck:${w}:${day}`, 1, { nx: true, ex: 3 * 86400 });
  const devFirst = first ? await r.set(`ckd:${device}:${day}`, 1, { nx: true, ex: 3 * 86400 }) : null;
  const st = (await r.get<{ n: number; last: string }>(`ck:${w}:streak`)) || { n: 0, last: "" };
  if (!first || !devFirst) return NextResponse.json({ ok: false, already: true, streak: st.n % 7 || (st.n ? 7 : 0) });
  const yest = new Date(Date.parse(day) - 86400e3).toISOString().slice(0, 10);
  const n = st.last === yest ? st.n + 1 : 1;
  await r.set(`ck:${w}:streak`, { n, last: day });
  const add = REWARD(n);
  const bal = await r.incrby(`wal:${w}:bal`, add);
  await r.incr("stat:checkins");
  return NextResponse.json({ ok: true, add, day: ((n - 1) % 7) + 1, credits: bal, nextBig: 7 - (((n - 1) % 7) + 1) });
}
