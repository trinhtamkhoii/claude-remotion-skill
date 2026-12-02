import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { cleanEmail, config, originOf, safeNext } from "@/lib/config";
import { emailLayout, sendEmail } from "@/lib/email";
import { getStore } from "@/lib/store";
import { setSession } from "@/lib/session";
import { signIn } from "@/lib/users";
import { getVisitorId } from "@/lib/visitor";

export const runtime = "nodejs";

/**
 * "Continue with email".
 * - With Resend set up: emails a one-tap sign-in link (no password).
 * - Without it (no domain yet): signs in straight away, unverified. Fine for the test; see CLAUDE.md.
 */
export async function POST(req: Request) {
  let body: { email?: unknown; next?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Please try again." }, { status: 400 });
  }
  const email = cleanEmail(body.email);
  if (!email) return NextResponse.json({ error: "Please check your email address." }, { status: 400 });
  const next = safeNext(body.next);

  if (!config.emailLinks) {
    await signIn(email, "email-unverified", undefined, await getVisitorId());
    await setSession(email);
    return NextResponse.json({ signedIn: true });
  }

  const token = randomBytes(24).toString("base64url");
  await getStore().setTemp(`login:${token}`, { email, next }, 60 * 30);
  const link = `${originOf(req)}/api/auth/verify?token=${token}`;
  const ok = await sendEmail(
    email,
    "Your AskFirst sign-in link",
    emailLayout(`<p>Tap the big button to sign in to AskFirst. It works for 30 minutes.</p>
<p><a href="${link}" style="display:inline-block;background:#1f5f52;color:#fff;padding:16px 26px;border-radius:12px;text-decoration:none;font-weight:bold">Sign in to AskFirst</a></p>
<p style="font-size:14px;color:#4a5563">If you didn't ask for this, you can ignore this email.</p>`),
  );
  if (!ok) return NextResponse.json({ error: "We couldn't send the email. Please try again." }, { status: 502 });
  return NextResponse.json({ sent: true });
}
