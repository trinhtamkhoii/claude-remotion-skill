import { createHash, createHmac, createSign, randomBytes, timingSafeEqual } from "crypto";
import { walletOf } from "@/lib/wallet";

/**
 * Login with Google, Apple or Facebook (plain OAuth code flow, no library).
 * An account is "u:<24 hex>" = a hash of provider + the provider's id for the person. We keep no email, no password, no token.
 * The session is a signed httpOnly cookie. Each provider shows up only when its settings exist (see providers()).
 */
export type Provider = "google" | "apple" | "facebook";
export const SESSION_COOKIE = "af_s", STATE_COOKIE = "af_o";
const env = process.env;
const UID_RE = /^[0-9a-f]{24}$/;

export function providers(): Provider[] {
  if (!env.AUTH_SECRET) return [];
  const p: Provider[] = [];
  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) p.push("google");
  if (env.APPLE_SERVICES_ID && env.APPLE_TEAM_ID && env.APPLE_KEY_ID && env.APPLE_PRIVATE_KEY) p.push("apple");
  if (env.FACEBOOK_APP_ID && env.FACEBOOK_APP_SECRET) p.push("facebook");
  return p;
}
export const asProvider = (s: string): Provider | null => (providers() as string[]).includes(s) ? (s as Provider) : null;

const key = () => (env.AUTH_SECRET ? createHash("sha256").update("askfirst-auth:" + env.AUTH_SECRET).digest() : null);
const mac = (k: Buffer, p: string) => createHmac("sha256", k).update(p).digest();

export function seal(o: Record<string, unknown>, ttl: number): string {
  const k = key();
  if (!k) throw new Error("AUTH_SECRET missing");
  const p = Buffer.from(JSON.stringify({ ...o, x: Math.floor(Date.now() / 1000) + ttl })).toString("base64url");
  return `${p}.${mac(k, p).toString("base64url")}`;
}
export function unseal<T extends Record<string, unknown>>(t: string | undefined): T | null {
  const k = key();
  const [p, s] = (t || "").split(".");
  if (!k || !p || !s) return null;
  const want = mac(k, p), got = Buffer.from(s, "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const o = JSON.parse(Buffer.from(p, "base64url").toString()) as T & { x?: number };
    return typeof o.x === "number" && o.x > Date.now() / 1000 ? o : null;
  } catch {
    return null;
  }
}

export const cookieOf = (req: Request, name: string): string | undefined => {
  for (const part of (req.headers.get("cookie") || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return undefined;
};
const MONTHS6 = 180 * 86400;
export const sessionCookie = (uid: string) => `${SESSION_COOKIE}=${seal({ u: uid }, MONTHS6)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${MONTHS6}`;
export const clearSession = `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
// SameSite=None: Apple answers with a cross-site POST, and the cookie must come along. It lives 10 minutes and only holds the login state.
export const stateCookie = (o: Record<string, unknown>) => `${STATE_COOKIE}=${seal(o, 600)}; Path=/api/login; HttpOnly; Secure; SameSite=None; Max-Age=600`;
export const clearState = `${STATE_COOKIE}=; Path=/api/login; HttpOnly; Secure; SameSite=None; Max-Age=0`;

/** The signed-in account id (24 hex) of this request, or null for a guest. */
export function sessionOf(req: Request): string | null {
  const o = unseal<{ u?: string }>(cookieOf(req, SESSION_COOKIE));
  return o && typeof o.u === "string" && UID_RE.test(o.u) ? o.u : null;
}
export const userWallet = (uid: string) => "u:" + uid;
export const uidOf = (provider: string, sub: string) => createHash("sha256").update(`${provider}:${sub}`).digest("hex").slice(0, 24);
/** Which wallet does this request spend from: the account's if signed in, else the device's. */
export const walletFor = (req: Request, device: string) => {
  const u = sessionOf(req);
  return u ? userWallet(u) : walletOf(device);
};
/** Buying needs an account, but only once at least one login is set up (so nobody is locked out of paying before the keys exist). */
export const loginRequired = () => providers().length > 0;

export const safeNext = (n: unknown) => (typeof n === "string" && /^\/(?![/\\])[^\x00-\x1f\x7f\\]{0,300}$/.test(n) ? n : "/");
export const newState = () => randomBytes(16).toString("hex");

const AUTH_URL: Record<Provider, string> = {
  google: "https://accounts.google.com/o/oauth2/v2/auth",
  apple: "https://appleid.apple.com/auth/authorize",
  facebook: "https://www.facebook.com/v19.0/dialog/oauth",
};
export function authUrl(p: Provider, redirectUri: string, state: string): string {
  const q = new URLSearchParams({
    client_id: (p === "google" ? env.GOOGLE_CLIENT_ID : p === "apple" ? env.APPLE_SERVICES_ID : env.FACEBOOK_APP_ID) || "",
    redirect_uri: redirectUri,
    response_type: "code",
    state,
    scope: p === "google" ? "openid profile" : p === "apple" ? "name" : "public_profile",
  });
  if (p === "google") q.set("prompt", "select_account");
  if (p === "apple") q.set("response_mode", "form_post");
  return `${AUTH_URL[p]}?${q}`;
}

// Apple's client secret is a short ES256 token signed with the private key (raw r||s signature, as JWT wants).
function appleSecret(): string {
  const b = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const body = `${b({ alg: "ES256", kid: env.APPLE_KEY_ID, typ: "JWT" })}.${b({ iss: env.APPLE_TEAM_ID, iat: now, exp: now + 300, aud: "https://appleid.apple.com", sub: env.APPLE_SERVICES_ID })}`;
  const pem = String(env.APPLE_PRIVATE_KEY).replace(/\\n/g, "\n");
  return `${body}.${createSign("SHA256").update(body).sign({ key: pem, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
}

const T = () => AbortSignal.timeout(8000);
const form = (o: Record<string, string>) => ({ method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(o), signal: T() });

/** Trade the one-time code for who the person is: the provider's id for them (stable) and a display name if given. */
export async function identity(p: Provider, code: string, redirectUri: string, appleUser?: string): Promise<{ sub: string; name: string } | null> {
  if (p === "google") {
    const t = (await (await fetch("https://oauth2.googleapis.com/token", form({ code, client_id: env.GOOGLE_CLIENT_ID || "", client_secret: env.GOOGLE_CLIENT_SECRET || "", redirect_uri: redirectUri, grant_type: "authorization_code" }))).json()) as { access_token?: string };
    if (!t.access_token) return null;
    const u = (await (await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { authorization: `Bearer ${t.access_token}` }, signal: T() })).json()) as { sub?: string; name?: string };
    return u.sub ? { sub: String(u.sub), name: String(u.name || "").slice(0, 60) } : null;
  }
  if (p === "facebook") {
    const q = new URLSearchParams({ client_id: env.FACEBOOK_APP_ID || "", client_secret: env.FACEBOOK_APP_SECRET || "", redirect_uri: redirectUri, code });
    const t = (await (await fetch(`https://graph.facebook.com/v19.0/oauth/access_token?${q}`, { signal: T() })).json()) as { access_token?: string };
    if (!t.access_token) return null;
    const u = (await (await fetch(`https://graph.facebook.com/v19.0/me?fields=id,name&access_token=${encodeURIComponent(t.access_token)}`, { signal: T() })).json()) as { id?: string; name?: string };
    return u.id ? { sub: String(u.id), name: String(u.name || "").slice(0, 60) } : null;
  }
  // apple: the id_token comes straight from Apple's token endpoint over TLS, so reading it without a signature check is fine here.
  const t = (await (await fetch("https://appleid.apple.com/auth/token", form({ code, client_id: env.APPLE_SERVICES_ID || "", client_secret: appleSecret(), redirect_uri: redirectUri, grant_type: "authorization_code" }))).json()) as { id_token?: string };
  const part = (t.id_token || "").split(".")[1];
  if (!part) return null;
  const c = JSON.parse(Buffer.from(part, "base64url").toString()) as { iss?: string; aud?: string; sub?: string };
  if (c.iss !== "https://appleid.apple.com" || c.aud !== env.APPLE_SERVICES_ID || !c.sub) return null;
  let name = "";
  try { // Apple sends the name only the first time, in the form field "user"
    const n = (JSON.parse(appleUser || "{}") as { name?: { firstName?: string; lastName?: string } }).name;
    name = [n?.firstName, n?.lastName].filter(Boolean).join(" ").slice(0, 60);
  } catch { /* no name */ }
  return { sub: c.sub, name };
}

/** Facebook's data-deletion request: "signed_request" = signature.payload, signed with the app secret. Returns the user id or null. */
export function facebookDeletion(signed: string): string | null {
  const [sig, payload] = signed.split(".");
  if (!sig || !payload || !env.FACEBOOK_APP_SECRET) return null;
  const want = createHmac("sha256", env.FACEBOOK_APP_SECRET).update(payload).digest(), got = Buffer.from(sig, "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const id = (JSON.parse(Buffer.from(payload, "base64url").toString()) as { user_id?: string }).user_id;
    return id ? String(id) : null;
  } catch {
    return null;
  }
}
