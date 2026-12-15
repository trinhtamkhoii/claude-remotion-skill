import { NextResponse } from "next/server";
import { originOf } from "@/lib/config";
import { getRedis } from "@/lib/redis";
import { DEV_RE, mergeGuest } from "@/lib/wallet";
import { STATE_COOKIE, asProvider, authUrl, clearState, cookieOf, identity, newState, safeNext, sessionCookie, stateCookie, uidOf, unseal } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ provider: string }> };
type St = { s?: string; p?: string; d?: string; n?: string };

/**
 * GET  /api/login/<google|apple|facebook>?device=...&next=/path   -> starts the login (redirects to the provider)
 * GET  /api/login/<google|facebook>?code=...&state=...            -> the provider's answer
 * POST /api/login/apple (form: code, state, user)                 -> Apple's answer (response_mode=form_post)
 * On success: signs the person in (cookie), merges this device's guest wallet into the account once, and goes back to `next`.
 */
export async function GET(req: Request, ctx: Ctx) {
  const p = asProvider((await ctx.params).provider);
  if (!p) return NextResponse.json({ error: "not available" }, { status: 404 });
  const u = new URL(req.url);
  if (u.searchParams.has("code") || u.searchParams.has("error")) return finish(req, p, u.searchParams.get("code"), u.searchParams.get("state"), u.searchParams.get("error"));
  const device = u.searchParams.get("device") || "", next = safeNext(u.searchParams.get("next"));
  const state = newState();
  const res = NextResponse.redirect(authUrl(p, `${originOf(req)}/api/login/${p}`, state), 302);
  res.headers.append("Set-Cookie", stateCookie({ s: state, p, d: DEV_RE.test(device) ? device : "", n: next }));
  return res;
}

export async function POST(req: Request, ctx: Ctx) {
  const p = asProvider((await ctx.params).provider);
  if (p !== "apple") return NextResponse.json({ error: "not available" }, { status: 404 });
  let f: FormData;
  try {
    f = await req.formData();
  } catch {
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  }
  const s = (k: string) => (typeof f.get(k) === "string" ? String(f.get(k)) : null);
  return finish(req, p, s("code"), s("state"), s("error"), s("user") || undefined);
}

async function finish(req: Request, p: NonNullable<ReturnType<typeof asProvider>>, code: string | null, state: string | null, error: string | null, appleUser?: string) {
  const origin = originOf(req);
  const st = unseal<St>(cookieOf(req, STATE_COOKIE));
  const back = (next: string, flag: string, cookies: string[] = []) => {
    let to = new URL(next, origin);
    if (to.origin !== new URL(origin).origin) to = new URL("/", origin); // never leave our own site
    to.searchParams.set("login", flag);
    const res = NextResponse.redirect(to, 303);
    for (const c of [clearState, ...cookies]) res.headers.append("Set-Cookie", c);
    return res;
  };
  if (!st || !st.s || st.p !== p || st.s !== state) return back("/", "fail");
  const next = safeNext(st.n);
  if (error || !code) return back(next, "cancel");
  try {
    const who = await identity(p, code, `${origin}/api/login/${p}`, appleUser);
    if (!who) return back(next, "fail");
    const uid = uidOf(p, who.sub);
    const r = getRedis();
    if (!r) return back(next, "fail"); // an account needs storage; never sign someone in to a wallet we cannot keep
    await r.set(`user:${uid}`, { name: who.name, p }, who.name ? undefined : { nx: true });
    if (st.d && DEV_RE.test(st.d)) {
      try {
        await mergeGuest(st.d, uid);
      } catch (e) {
        console.error("merge guest wallet failed", e); // the guest wallet stays where it is; the next sign-in tries again
      }
    }
    return back(next, "ok", [sessionCookie(uid)]);
  } catch (e) {
    console.error("login failed", p, e);
    return back(next, "fail");
  }
}
