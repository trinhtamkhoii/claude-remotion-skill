import { NextResponse } from "next/server";
import { getRedis } from "@/lib/redis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/stats?days=2 -> aggregate counts only (no personal data), for the founder's daily report. */
export async function GET(req: Request) {
  const r = getRedis();
  if (!r) return NextResponse.json({ error: "no db" }, { status: 503 });
  const days = Math.min(7, Math.max(1, Number(new URL(req.url).searchParams.get("days")) || 2));
  const out: Record<string, Record<string, number>> = {};
  for (let i = 0; i < days; i++) {
    const d = new Date(Date.now() - i * 86400e3).toISOString().slice(0, 10);
    const h = ((await r.hgetall(`ev:${d}`)) || {}) as Record<string, unknown>;
    // top-level events only (skip per-episode fields) to keep it short
    out[d] = Object.fromEntries(Object.entries(h).filter(([k]) => !k.includes(":") || k.startsWith("ttff")).map(([k, v]) => [k, Number(v)]));
    const s = await r.get(`studio:${d}`);
    if (s) out[d].studio_scripts = Number(s);
  }
  const [checkouts, paidUnlocks, aiEndings] = await Promise.all(["credits:checkout", "unlock:paid", "ai:endings"].map((k) => r.get(k)));
  return NextResponse.json(
    { days: out, total: { checkouts: Number(checkouts || 0), paid_unlocks: Number(paidUnlocks || 0), ai_endings: Number(aiEndings || 0) } },
    { headers: { "cache-control": "no-store" } },
  );
}
