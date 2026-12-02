import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { checkForScam, type Verdict } from "@/lib/scam";
import { config, originOf } from "@/lib/config";
import { emailLayout, escapeHtml, sendEmail } from "@/lib/email";
import { getFamily, recordFamilyCheck, updateFamily, type Family } from "@/lib/family";
import { getSessionEmail } from "@/lib/session";
import { getStore, today } from "@/lib/store";
import { getUser, hasPlan } from "@/lib/users";
import { getFamilyId, getVisitorId } from "@/lib/visitor";

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_TEXT = 8000;
const MAX_IMAGE_B64 = 5_000_000;
const LANG_RE = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;

const VERDICT_WORDS: Record<Verdict["verdict"], string> = {
  scam: "a scam",
  suspicious: "something suspicious",
  likely_safe: "something that looked OK",
  not_sure: "something we weren't sure about",
};

async function alertFamily(fam: Family, verdict: Verdict, origin: string): Promise<boolean> {
  if (verdict.verdict !== "scam" && verdict.verdict !== "suspicious") return false;
  const name = escapeHtml(fam.parentName);
  return sendEmail(
    fam.ownerEmail,
    verdict.verdict === "scam" ? `${fam.parentName} just checked a scam on AskFirst` : `${fam.parentName} checked something suspicious`,
    emailLayout(`<p><strong>${name}</strong> just used AskFirst and we found <strong>${VERDICT_WORDS[verdict.verdict]}</strong>.</p>
<p>What we told them: “${escapeHtml(verdict.headline)}”</p>
<p>It might be a good moment to give ${name} a call.</p>
<p style="font-size:14px;color:#4a5563">We never keep what ${name} checked. <a href="${origin}/account">See activity</a></p>`),
  );
}

export async function POST(req: Request) {
  const store = getStore();
  const vid = await getVisitorId();

  let body: { text?: unknown; imageBase64?: unknown; lang?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 400 });
  }
  const text = typeof body.text === "string" ? body.text.slice(0, MAX_TEXT) : "";
  const imageBase64 =
    typeof body.imageBase64 === "string" && body.imageBase64.length <= MAX_IMAGE_B64 ? body.imageBase64 : undefined;
  const lang = typeof body.lang === "string" && LANG_RE.test(body.lang) ? body.lang : undefined;
  if (!text.trim() && !imageBase64) {
    return NextResponse.json({ error: "Please add a screenshot, or type or say what you want checked." }, { status: 400 });
  }

  // Who pays for this check? Their own plan, their family's plan, or a free check.
  const email = await getSessionEmail();
  const user = email ? await getUser(email) : null;
  const fam = await getFamily(await getFamilyId());
  const familyCovered = fam ? hasPlan(await getUser(fam.ownerEmail)) : false;
  const covered = hasPlan(user) || familyCovered;

  const lifetime = await store.get(`checks:visitor:${vid}`);
  if (!covered && lifetime >= config.freeChecks) {
    if (!email) return NextResponse.json({ needLogin: true }, { status: 401 });
    return NextResponse.json({ needTrial: true }, { status: 402 });
  }
  const dayKey = `checks:visitor:${vid}:${today()}`;
  if ((await store.get(dayKey)) >= config.dailyLimit) {
    return NextResponse.json({ error: "You've reached today's limit. Please come back tomorrow." }, { status: 429 });
  }

  try {
    const verdict = await checkForScam({ text, imageBase64, lang });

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

    let familyAlerted = false;
    if (fam && familyCovered && !hasPlan(user)) {
      await recordFamilyCheck(fam.id, verdict.verdict);
      if (lang && fam.lang !== lang) await updateFamily(fam, { lang });
      familyAlerted = await alertFamily(fam, verdict, originOf(req));
    }

    return NextResponse.json({ verdict, familyAlerted });
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) {
      return NextResponse.json({ error: "We're very busy right now. Please try again in a minute." }, { status: 503 });
    }
    if (err instanceof Anthropic.APIError) {
      console.error("Claude API error", err.status, err.message);
    } else {
      console.error(err);
    }
    return NextResponse.json({ error: "Sorry, we couldn't check that right now. Please try again." }, { status: 500 });
  }
}
