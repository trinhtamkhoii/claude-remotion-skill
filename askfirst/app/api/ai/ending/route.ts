import { NextResponse } from "next/server";
import { AI_COST, aiOn, dailyOk, debit, refund, writeEnding } from "@/lib/aiEnding";
import { walletFor } from "@/lib/viewer";
import { DEV_RE } from "@/lib/wallet";
import { getStore } from "@/lib/store";

export const runtime = "nodejs";
export const maxDuration = 60;

/** POST /api/ai/ending { device, series, blurb, cast[], question, idea } -> { ending, credits } (costs AI_COST credits). */
export async function POST(req: Request) {
  if (!aiOn()) return NextResponse.json({ error: "Coming soon." }, { status: 503 });
  let b: Record<string, unknown> = {};
  try {
    b = await req.json();
  } catch {
    /* empty */
  }
  const device = String(b.device || "");
  const idea = String(b.idea || "").trim().slice(0, 300);
  if (!DEV_RE.test(device) || idea.length < 3) return NextResponse.json({ error: "Tell us your idea first." }, { status: 400 });
  const w = await walletFor(device);
  if (!(await dailyOk(w))) return NextResponse.json({ error: "That's 20 endings today. Come back tomorrow!" }, { status: 429 });
  const [code, bal] = await debit(w);
  if (code === 0) return NextResponse.json({ error: "not enough credits", need: AI_COST, credits: bal }, { status: 402 });
  try {
    const cast = (Array.isArray(b.cast) ? b.cast : []).map(String).filter((x) => /^[A-Za-z .'-]{1,30}$/.test(x)).slice(0, 8);
    const ending = await writeEnding({
      series: String(b.series || "").slice(0, 80), blurb: String(b.blurb || "").slice(0, 200), cast,
      question: b.question ? String(b.question).slice(0, 200) : undefined, idea,
    });
    await getStore().incr("ai:endings").catch(() => {});
    return NextResponse.json({ ending, credits: code === 1 ? bal : undefined });
  } catch (err) {
    console.error("ai ending", err);
    if (code === 1) await refund(w);
    return NextResponse.json({ error: "The writers' room is busy. You weren't charged. Try again." }, { status: 502 });
  }
}
