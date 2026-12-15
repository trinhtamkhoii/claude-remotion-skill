import { NextResponse } from "next/server";
import { getRedis } from "@/lib/redis";
import { clearSession, providers, sessionOf } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/me -> { user: { name, provider } | null, providers: ["google", ...] }  (providers = the logins that are set up). */
export async function GET(req: Request) {
  const uid = sessionOf(req);
  let user: { name: string; provider: string } | null = null;
  if (uid) {
    const rec = await getRedis()?.get<{ name?: string; p?: string }>(`user:${uid}`).catch(() => null);
    user = { name: rec?.name || "", provider: rec?.p || "" };
  }
  return NextResponse.json({ user, providers: providers() }, { headers: { "Cache-Control": "private, no-store" } });
}

/** POST /api/me -> signs out (clears the cookie). */
export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.headers.append("Set-Cookie", clearSession);
  return res;
}
