import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { checkForScam } from "@/lib/scam";
import { getStore, today } from "@/lib/store";
import { getVisitorId } from "@/lib/visitor";

export const runtime = "nodejs";
export const maxDuration = 120;

const FREE_CHECKS = Number(process.env.FREE_CHECKS_BEFORE_SIGNUP ?? 2);
const DAILY_LIMIT = Number(process.env.DAILY_CHECKS_PER_USER ?? 20);
const MAX_TEXT = 8000;
const MAX_IMAGE_B64 = 5_000_000;

export async function POST(req: Request) {
  const store = getStore();
  const vid = await getVisitorId();

  let body: { text?: unknown; imageBase64?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 400 });
  }
  const text = typeof body.text === "string" ? body.text.slice(0, MAX_TEXT) : "";
  const imageBase64 =
    typeof body.imageBase64 === "string" && body.imageBase64.length <= MAX_IMAGE_B64
      ? body.imageBase64
      : undefined;
  if (!text.trim() && !imageBase64) {
    return NextResponse.json(
      { error: "Please type, say, or add a picture of what you want checked." },
      { status: 400 },
    );
  }

  // Free checks first, then a free signup; signed-up people get a daily limit.
  const signedUp = (await store.get(`signedup:${vid}`)) > 0;
  const lifetime = await store.get(`checks:visitor:${vid}`);
  if (!signedUp && lifetime >= FREE_CHECKS) {
    return NextResponse.json({ needSignup: true }, { status: 402 });
  }
  const dayKey = `checks:visitor:${vid}:${today()}`;
  if ((await store.get(dayKey)) >= DAILY_LIMIT) {
    return NextResponse.json(
      { error: "You've reached today's limit. Please come back tomorrow." },
      { status: 429 },
    );
  }

  try {
    const verdict = await checkForScam({ text, imageBase64 });

    // Count usage only. We never store what people submitted.
    await store.incr(`checks:visitor:${vid}`);
    await store.incr(dayKey);
    await store.expire(dayKey, 60 * 60 * 48);
    await store.incr("checks:total");
    await store.incr(`checks:day:${today()}`);
    await store.incr(`verdict:${verdict.verdict}`);
    await store.sadd(`active:${vid}`, today());
    await store.sadd(`visitors:checked:${today()}`, vid);
    await store.sadd("visitors:checked", vid);
    if (imageBase64) await store.incr("checks:with_image");

    return NextResponse.json({ verdict });
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) {
      return NextResponse.json(
        { error: "We're very busy right now. Please try again in a minute." },
        { status: 503 },
      );
    }
    if (err instanceof Anthropic.APIError) {
      console.error("Claude API error", err.status, err.message);
    } else {
      console.error(err);
    }
    return NextResponse.json(
      { error: "Sorry, we couldn't check that right now. Please try again." },
      { status: 500 },
    );
  }
}
