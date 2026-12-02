import { NextResponse } from "next/server";
import { originOf } from "@/lib/config";
import { emailLayout, escapeHtml, sendEmail } from "@/lib/email";
import { getFamily, recordFamilyEvent } from "@/lib/family";
import { HOST_RE, shieldRedis } from "@/lib/shield";
import { getStore, today } from "@/lib/store";
import { getUser, hasPlan } from "@/lib/users";

export const runtime = "nodejs";

const CORS = { "Access-Control-Allow-Origin": "*" };
const KINDS = { blocked: "shield_blocked", popup: "shield_popup", help: "help" } as const;

export function OPTIONS() {
  return new NextResponse(null, { headers: { ...CORS, "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Content-Type" } });
}

/** The extension tells us it blocked something (or the parent tapped "Tell my family"). */
export async function POST(req: Request) {
  let body: { kind?: unknown; host?: unknown; fam?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400, headers: CORS });
  }
  const kind = KINDS[body.kind as keyof typeof KINDS];
  if (!kind) return NextResponse.json({ ok: false }, { status: 400, headers: CORS });
  const host = typeof body.host === "string" && HOST_RE.test(body.host) ? body.host : "";
  const store = getStore();
  await store.incr(`shield:${kind}:total`);
  await store.incr(`shield:${kind}:day:${today()}`);

  const fam = await getFamily(body.fam);
  if (!fam) return NextResponse.json({ ok: true, linked: false }, { headers: CORS });
  const owner = await getUser(fam.ownerEmail);
  if (!hasPlan(owner)) return NextResponse.json({ ok: true, linked: false }, { headers: CORS });

  // At most 30 events per family per day, so a broken page can't flood anyone.
  const r = shieldRedis();
  if (r) {
    const key = `shield:fam:${fam.id}:${today()}`;
    const n = await r.incr(key);
    if (n === 1) await r.expire(key, 60 * 60 * 48);
    if (n > 30) return NextResponse.json({ ok: true, linked: true }, { headers: CORS });
  }
  await recordFamilyEvent(fam.id, kind, host);

  const name = escapeHtml(fam.parentName);
  const site = host ? ` (<code>${escapeHtml(host)}</code>)` : "";
  const origin = originOf(req);
  const subject =
    kind === "help"
      ? `${fam.parentName} is asking for your help`
      : kind === "shield_popup"
        ? `AskFirst stopped a fake virus warning on ${fam.parentName}'s computer`
        : `AskFirst blocked a scam website for ${fam.parentName}`;
  const text =
    kind === "help"
      ? `<p><strong>${name}</strong> landed on a website AskFirst flagged as dangerous${site} and tapped <strong>“Tell my family”</strong>.</p><p>Please give ${name} a call now.</p>`
      : kind === "shield_popup"
        ? `<p>A fake “your computer has a virus, call this number” page opened on <strong>${name}</strong>'s computer${site}. AskFirst covered it and told ${name} not to call.</p><p>These scams often call back. A quick call to ${name} today helps.</p>`
        : `<p>AskFirst Shield blocked a known scam website${site} before it opened on <strong>${name}</strong>'s computer. Nothing was typed or paid.</p>`;
  // Blocks are summarised in the weekly report; urgent ones are emailed now.
  if (kind !== "shield_blocked") {
    await sendEmail(fam.ownerEmail, subject, emailLayout(`${text}<p style="font-size:14px;color:#4a5563"><a href="${origin}/account">See activity</a></p>`));
  }
  return NextResponse.json({ ok: true, linked: true }, { headers: CORS });
}
