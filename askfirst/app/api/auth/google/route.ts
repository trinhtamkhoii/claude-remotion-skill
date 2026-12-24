import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { config, originOf, safeNext } from "@/lib/config";
import { getRedis } from "@/lib/redis";
import { K } from "@/lib/sv";

export const runtime = "nodejs";

/** Start "Continue with Google". */
export async function GET(req: Request) {
  if (!config.googleLogin) return NextResponse.redirect(new URL("/create?login=unavailable", req.url));
  const next = safeNext(new URL(req.url).searchParams.get("next"));
  const state = randomBytes(16).toString("base64url");
  // ?next=/create or /login signs in to the video product; anything else keeps the old viewer sign-in.
  const video = /^\/(create|login)(\?|$)/.test(next);
  await getRedis()?.set(video ? K(`oauth:${state}`) : `oauth:${state}`, next, { ex: 600 });
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: `${originOf(req)}/api/auth/google/callback`,
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  });
  const res = NextResponse.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
  // Ties the sign-in to the browser that started it.
  if (video) res.cookies.set("af_sv_o", state, { httpOnly: true, sameSite: "lax", secure: true, maxAge: 600, path: "/" });
  return res;
}
