import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { K } from "@/lib/sv";
import { googleSignIn } from "@/lib/svAccount";
import { originOf, safeNext } from "@/lib/config";
import { getRedis } from "@/lib/redis";
import { setViewer } from "@/lib/viewer";

export const runtime = "nodejs";

/** Google sends the viewer back here. Google verified the email, so we sign them in to their credits account. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const origin = originOf(req);
  const fail = () => NextResponse.redirect(`${origin}/create?login=failed`);

  const state = url.searchParams.get("state");
  const code = url.searchParams.get("code");
  if (!state || !code) return fail();
  const mine = (await cookies()).get("af_sv_o")?.value === state;
  const videoNext = mine ? await getRedis()?.getdel<string>(K(`oauth:${state}`)) : null;
  const next = videoNext || (await getRedis()?.getdel<string>(`oauth:${state}`));
  if (!next) return fail();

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
    const info = (await infoRes.json()) as { sub?: string; name?: string; email?: string; email_verified?: boolean };
    if (!info.email || !info.email_verified) return fail();

    if (videoNext) {
      if (!info.sub) return fail();
      await googleSignIn(String(info.sub), info.email.toLowerCase(), String(info.name || ""));
    } else await setViewer(info.email.toLowerCase());
    return NextResponse.redirect(`${origin}${safeNext(next)}`);
  } catch (err) {
    console.error("Google sign-in failed", err);
    return fail();
  }
}
