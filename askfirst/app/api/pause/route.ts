import { NextResponse } from "next/server";
import { originOf } from "@/lib/config";
import { emailLayout, escapeHtml, sendEmail } from "@/lib/email";
import { getFamily, recordFamilyEvent } from "@/lib/family";
import { getStore, today } from "@/lib/store";
import { getUser, hasPlan } from "@/lib/users";
import { getFamilyId } from "@/lib/visitor";

export const runtime = "nodejs";

/**
 * "Pause before you pay": the parent taps the button before sending money, gift cards or crypto,
 * or giving out a code. Their family gets an urgent email to call them.
 */
export async function POST(req: Request) {
  const fam = await getFamily(await getFamilyId());
  if (!fam || !hasPlan(await getUser(fam.ownerEmail))) {
    return NextResponse.json({ ok: false, linked: false });
  }
  const store = getStore();
  const key = `pause:${fam.id}:${today()}`;
  if ((await store.get(key)) >= 5) return NextResponse.json({ ok: true, emailed: false });
  await store.incr(key);
  await store.expire(key, 60 * 60 * 48);
  await store.incr("pause:total");
  await recordFamilyEvent(fam.id, "pause");

  const name = escapeHtml(fam.parentName);
  const emailed = await sendEmail(
    fam.ownerEmail,
    `Call ${fam.parentName} now: they're about to send money`,
    emailLayout(`<p style="font-size:22px"><strong>${name} tapped “Pause before I pay”.</strong></p>
<p>They are about to send money, buy gift cards, send crypto or give out a code, and asked AskFirst to stop and tell you first.</p>
<p><strong>Please call ${name} now.</strong> Ask who asked for the money and how they got in touch. Real banks, police and government offices never ask for gift cards, crypto or a transfer to a “safe account”.</p>
<p style="font-size:14px;color:#4a5563"><a href="${originOf(req)}/account">See activity</a></p>`),
  );
  return NextResponse.json({ ok: true, emailed, linked: true });
}
