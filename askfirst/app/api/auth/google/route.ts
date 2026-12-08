import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { config, originOf, safeNext } from "@/lib/config";
import { getRedis } from "@/lib/redis";

export const runtime = "nodejs";

/** Start "Continue with Google". */
export async function GET(req: Request) {
  if (!config.googleLogin) return NextResponse.redirect(new URL("/?login=unavailable", req.url));
  const next = safeNext(new URL(req.url).searchParams.get("next"));
  const state = randomBytes(16).toString("base64url");
  await getRedis()?.set(`oauth:${state}`, next, { ex: 600 });
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: `${originOf(req)}/api/auth/google/callback`,
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  });
  return NextResponse.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
}
