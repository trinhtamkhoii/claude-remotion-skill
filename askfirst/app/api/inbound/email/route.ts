import { NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "crypto";
import { checkForScam, type Verdict } from "@/lib/scam";
import { cleanEmail } from "@/lib/config";
import { emailLayout, escapeHtml, sendEmail } from "@/lib/email";
import { familyByParentEmail, recordFamilyEvent, type Family } from "@/lib/family";
import { getStore, today } from "@/lib/store";
import { getUser, hasPlan } from "@/lib/users";

export const runtime = "nodejs";
export const maxDuration = 120;

/**
 * check@askfirst.now: forward any suspicious email and get the answer back by email.
 * Resend (inbound) posts an `email.received` event here; we fetch the email, check it, reply and,
 * for a scam, tell the family. Like the website, we never store the email's content.
 */

const LABEL: Record<Verdict["verdict"], string> = {
  scam: "🛑 This is a scam",
  suspicious: "⚠️ Be careful",
  likely_safe: "✅ Looks OK",
  not_sure: "❔ Not sure",
};
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"] as const;
type ImageType = (typeof IMAGE_TYPES)[number];

function verifySvix(raw: string, h: Headers): boolean {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) return false;
  const id = h.get("svix-id");
  const ts = h.get("svix-timestamp");
  const sigs = h.get("svix-signature");
  if (!id || !ts || !sigs) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
  const key = Buffer.from(secret.startsWith("whsec_") ? secret.slice(6) : secret, "base64");
  const expected = createHmac("sha256", key).update(`${id}.${ts}.${raw}`).digest();
  return sigs.split(" ").some((part) => {
    const [, sig] = part.split(",");
    if (!sig) return false;
    const got = Buffer.from(sig, "base64");
    return got.length === expected.length && timingSafeEqual(got, expected);
  });
}

async function resend<T>(path: string): Promise<T> {
  const res = await fetch(`https://api.resend.com${path}`, { headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}` } });
  if (!res.ok) throw new Error(`Resend ${path} ${res.status}`);
  return (await res.json()) as T;
}

function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, "\n")
    .replace(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, "$2 [link: $1]")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();
}

type Received = {
  from: string;
  subject?: string;
  text?: string | null;
  html?: string | null;
  authentication?: { spf?: string; dkim?: string; dmarc?: string };
  attachments?: { id: string; content_type: string; size?: number }[];
};

export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifySvix(raw, req.headers)) return NextResponse.json({ error: "bad signature" }, { status: 401 });

  const event = JSON.parse(raw) as { type?: string; data?: { email_id?: string; from?: string } };
  if (event.type !== "email.received" || !event.data?.email_id) return NextResponse.json({ ok: true });
  const emailId = event.data.email_id;
  const store = getStore();
  // Resend may retry; handle each email once.
  if ((await store.incr(`inbound:seen:${emailId}`)) > 1) return NextResponse.json({ ok: true });
  await store.expire(`inbound:seen:${emailId}`, 60 * 60 * 24 * 3);

  const email = await resend<Received>(`/emails/receiving/${encodeURIComponent(emailId)}`);
  const from = cleanEmail((email.from.match(/<([^>]+)>/)?.[1] ?? email.from).trim());
  if (!from) return NextResponse.json({ ok: true });
  const auth = email.authentication ?? {};
  if (auth.dkim !== "pass" && auth.spf !== "pass") return NextResponse.json({ ok: true, skipped: "unauthenticated" });

  // Who is this? A parent whose family added their email, or a subscriber themself.
  const fam: Family | null = await familyByParentEmail(from);
  const covered = fam ? hasPlan(await getUser(fam.ownerEmail)) : hasPlan(await getUser(from));
  const subject = email.subject ? `Re: ${email.subject}` : "Your AskFirst check";

  if (!covered) {
    const k = `inbound:unknown:${from}:${today()}`;
    if ((await store.incr(k)) === 1) {
      await store.expire(k, 60 * 60 * 48);
      await sendEmail(
        from,
        subject,
        emailLayout(`<p>Thanks for asking first! This address checks emails for AskFirst families.</p>
<p>Ask your family to add your email address on their AskFirst account page, or start a free trial at <a href="https://askfirst.now">askfirst.now</a>. Then forward the email again.</p>`),
      );
    }
    return NextResponse.json({ ok: true, covered: false });
  }

  const dayKey = `inbound:count:${from}:${today()}`;
  if ((await store.incr(dayKey)) > 20) return NextResponse.json({ ok: true, limited: true });
  await store.expire(dayKey, 60 * 60 * 48);

  const body = (email.text?.trim() || htmlToText(email.html ?? "")).slice(0, 8000);
  let imageBase64: string | undefined;
  let mediaType: ImageType | undefined;
  const img = (email.attachments ?? []).find((a) => (IMAGE_TYPES as readonly string[]).includes(a.content_type) && (a.size ?? 0) < 3_500_000);
  if (img) {
    try {
      const meta = await resend<{ download_url: string; content_type: string }>(
        `/emails/receiving/${encodeURIComponent(emailId)}/attachments/${encodeURIComponent(img.id)}`,
      );
      const bin = Buffer.from(await (await fetch(meta.download_url)).arrayBuffer());
      if (bin.length < 3_500_000) {
        imageBase64 = bin.toString("base64");
        mediaType = img.content_type as ImageType;
      }
    } catch (err) {
      console.error("attachment failed", err);
    }
  }
  if (!body && !imageBase64) return NextResponse.json({ ok: true, empty: true });

  const verdict = await checkForScam({
    text: `(Forwarded by email. Subject: ${email.subject ?? "none"})\n\n${body}`,
    imageBase64,
    mediaType,
    lang: fam?.lang,
  });
  await store.incr("checks:total");
  await store.incr("checks:email");
  await store.incr(`checks:day:${today()}`);
  await store.incr(`verdict:${verdict.verdict}`);

  const list = (items: string[], tag: "ul" | "ol") =>
    items.length ? `<${tag}>${items.map((i) => `<li>${escapeHtml(i)}</li>`).join("")}</${tag}>` : "";
  await sendEmail(
    from,
    `${LABEL[verdict.verdict]}: ${subject}`,
    emailLayout(`<p style="font-size:24px;font-weight:bold">${LABEL[verdict.verdict]}</p>
<p style="font-size:20px">${escapeHtml(verdict.headline)}</p>
${list(verdict.reasons, "ul")}
${list(verdict.what_to_do, "ol")}
${verdict.shopping_note ? `<p>${escapeHtml(verdict.shopping_note)}</p>` : ""}
<p style="font-size:14px;color:#4a5563">Please don't reply with passwords, card numbers or codes. We never need them.</p>`),
  );

  if (fam) {
    await recordFamilyEvent(fam.id, verdict.verdict, "email");
    if (verdict.verdict === "scam" || verdict.verdict === "suspicious") {
      const name = escapeHtml(fam.parentName);
      await sendEmail(
        fam.ownerEmail,
        `${fam.parentName} forwarded ${verdict.verdict === "scam" ? "a scam" : "a suspicious"} email to AskFirst`,
        emailLayout(`<p><strong>${name}</strong> forwarded an email to AskFirst and we found <strong>${verdict.verdict === "scam" ? "a scam" : "something suspicious"}</strong>.</p>
<p>What we told them: “${escapeHtml(verdict.headline)}”</p><p>It might be a good moment to give ${name} a call.</p>`),
      );
    }
  }
  return NextResponse.json({ ok: true });
}
