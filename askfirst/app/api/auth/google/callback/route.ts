import { NextResponse } from "next/server";
import { originOf, safeNext } from "@/lib/config";
import { getStore } from "@/lib/store";
import { setSession } from "@/lib/session";
import { setViewer } from "@/lib/viewer";
import { signIn } from "@/lib/users";
import { getVisitorId } from "@/lib/visitor";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const origin = originOf(req);
  const fail = () => NextResponse.redirect(`${origin}/?login=failed`);

  const state = url.searchParams.get("state");
  const code = url.searchParams.get("code");
  if (!state || !code) return fail();
  const saved = await getStore().take(`oauth:${state}`);
  if (!saved) return fail();

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID!,
        client_secret: process.env.GOOGLE_CLIENT_SECRET!,
        redirect_uri: `${origin}/api/auth/google/callback`,
        grant_type: "authorization_code",
      }),
    });
    if (!tokenRes.ok) return fail();
    const { access_token } = (await tokenRes.json()) as { access_token?: string };
    if (!access_token) return fail();

    const infoRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${access_token}` },
    });
    if (!infoRes.ok) return fail();
    const info = (await infoRes.json()) as { email?: string; email_verified?: boolean; name?: string };
    if (!info.email || !info.email_verified) return fail();

    const email = info.email.toLowerCase();
    await signIn(email, "google", info.name, await getVisitorId());
    await setSession(email);
    await setViewer(email); // Google verified the address: safe to attach drama-feed wallets
    return NextResponse.redirect(`${origin}${safeNext(saved.next)}`);
  } catch (err) {
    console.error("Google sign-in failed", err);
    return fail();
  }
}
