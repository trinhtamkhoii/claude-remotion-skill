/** Accounts: a guest (just an email, opened by a private link), email + password, or Google. Never merged: an email typed by a visitor proves nothing. */
import { cookies } from "next/headers";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "crypto";
import { cleanEmail } from "@/lib/config";
import { makeToken, readToken } from "@/lib/session";
import { getRedis } from "@/lib/redis";
import { ENV, Fail, K, bump, count, day, db, ipHash, newId } from "@/lib/sv";

export type User = { id: string; email: string; name: string; salt?: string; hash?: string; guest?: boolean; proved?: boolean; gen?: number; created: number };

const COOKIE = "af_sv";
const PREFIX = `sv:${ENV}:`;
const hashPw = (pw: string, salt: string) => scryptSync(pw, salt, 32);
/** What a cookie or a saved link carries. gen goes up once a guest proves the mailbox, which ends every older one. */
const stamp = (u: { id: string; gen?: number }) => (u.gen ? `${u.id}~${u.gen}` : u.id);
async function stamped(value: string): Promise<User | null> {
  const [id, gen] = value.split("~");
  const u = await db().get<User>(K(`user:${id}`));
  return u && (u.gen || 0) === Number(gen || 0) ? u : null;
}

export async function signIn(uid: string, gen?: number) {
  (await cookies()).set(COOKIE, makeToken(PREFIX + stamp({ id: uid, gen })), { httpOnly: true, sameSite: "lax", secure: true, maxAge: 60 * 60 * 24 * 180, path: "/" });
}
export async function signOut() {
  (await cookies()).delete(COOKIE);
}

export async function currentUser(): Promise<User | null> {
  const r = getRedis();
  const t = readToken((await cookies()).get(COOKIE)?.value);
  if (!r || !t || !t.startsWith(PREFIX)) return null;
  return await stamped(t.slice(PREFIX.length));
}
export async function requireUser(): Promise<User> {
  const u = await currentUser();
  if (!u) throw new Fail(401, "login", "Please log in first.");
  return u;
}

const slow = () => new Fail(429, "slow_down", "Too many tries. Wait 15 minutes and try again.");

function creds(b: Record<string, unknown>) {
  const email = cleanEmail(b.email);
  const password = typeof b.password === "string" ? b.password : "";
  if (!email) throw new Fail(400, "bad_email", "Please check your email address.");
  return { email, password };
}

async function limit(req: Request, email: string) {
  const [byIp, byEmail] = await Promise.all([bump(K(`tries:ip:${ipHash(req)}`), 900), bump(K(`tries:em:${email}`), 900)]);
  if (byIp > 30 || byEmail > 10) throw slow();
}

export async function signup(req: Request, b: Record<string, unknown>) {
  const { email, password } = creds(b);
  if (password.length < 8 || password.length > 200) throw new Fail(400, "bad_password", "Use at least 8 characters for your password.");
  await limit(req, email);
  const r = db();
  const id = newId("u");
  const salt = randomBytes(16).toString("hex");
  const user: User = { id, email, name: "", salt, hash: hashPw(password, salt).toString("hex"), created: Date.now() };
  if (await r.get(K(`email:${email}`))) throw new Fail(409, "exists", "You already have an account. Log in instead.");
  if ((await bump(K(`signups:${ipHash(req)}:${day()}`), 172800)) > 10) throw slow();
  await r.set(K(`user:${id}`), user);
  if (!(await r.set(K(`email:${email}`), id, { nx: true }))) {
    await r.del(K(`user:${id}`));
    throw new Fail(409, "exists", "You already have an account. Log in instead.");
  }
  await count("signup");
  await signIn(id);
}

export async function login(req: Request, b: Record<string, unknown>) {
  const { email, password } = creds(b);
  await limit(req, email);
  const r = db();
  const id = await r.get<string>(K(`email:${email}`));
  const u = id ? await r.get<User>(K(`user:${id}`)) : null;
  // Unknown emails do the same hashing work as known ones.
  const got = hashPw(password.slice(0, 200), u?.salt || "no-such-account");
  const want = u?.hash ? Buffer.from(u.hash, "hex") : null;
  if (!u || !want || want.length !== got.length || !timingSafeEqual(got, want)) throw new Fail(401, "bad_login", "Wrong email or password.");
  await r.del(K(`tries:em:${email}`));
  await signIn(u.id);
}

/** Sign in the account that belongs to this Google id, creating it the first time. */
export async function googleSignIn(sub: string, email: string, name: string) {
  const r = db();
  let id = await r.get<string>(K(`google:${sub}`));
  if (!id) {
    const fresh = newId("u");
    await r.set(K(`user:${fresh}`), { id: fresh, email, name: name.slice(0, 60), created: Date.now() } satisfies User);
    if (await r.set(K(`google:${sub}`), fresh, { nx: true })) {
      id = fresh;
      await count("signup");
    } else id = await r.get<string>(K(`google:${sub}`));
  }
  if (id) await signIn(id);
}

export const emailHash = (email: string) => createHash("sha256").update(email).digest("hex").slice(0, 32);

/* ---------- guests: the first order needs only an email ---------- */
const LINK = `svl:${ENV}:`;
export function newGuest(raw: unknown): User {
  const email = cleanEmail(raw);
  if (!email) throw new Fail(400, "bad_email", "Please check your email address.");
  return { id: newId("u"), email, name: "", guest: true, created: Date.now() };
}
/** Saved only once the order went through, then signed in on this browser. */
export async function keepGuest(u: User) {
  const r = db();
  await r.set(K(`user:${u.id}`), u);
  // An email someone typed never takes over from a page that paid: "send my link" keeps finding that one.
  const old = await guestId(u.email);
  if (!old || !(await r.exists(K(`sub:${old}`), K(`packs:${old}`)))) await r.set(K(`guest:${emailHash(u.email)}`), u.id);
  await count("signup");
  await signIn(u.id);
}
export const guestId = (email: string) => db().get<string>(K(`guest:${emailHash(email)}`));
/** After a payment, "send my link" finds the page that paid. */
export async function paidPage(uid: string) {
  const u = await db().get<User>(K(`user:${uid}`));
  if (u?.guest) await db().set(K(`guest:${emailHash(u.email)}`), uid);
}

/**
 * The private page: a signed key that signs that guest in. Nothing is stored and it lasts 6 months.
 * Two kinds: the one this browser is given (LINK), and the one that only ever goes to the mailbox (MAIL).
 * Anyone can type someone else's email, so the first time a MAIL key is opened every LINK key and cookie made before stops working.
 */
const MAIL = `svm:${ENV}:`;
export const linkKey = (u: User) => makeToken(LINK + stamp(u));
export const pageLink = (origin: string, uid: string, guest?: boolean) => (guest ? `${origin}/my#${makeToken(MAIL + uid)}` : `${origin}/login`);
/** "other" = this browser is signed in as someone else and was not told to switch. */
export async function enter(key: unknown, swap: boolean): Promise<"ok" | "bad" | { other: string }> {
  const t = typeof key === "string" ? readToken(key) : null;
  const mailed = Boolean(t?.startsWith(MAIL));
  if (!t || (!mailed && !t.startsWith(LINK))) return "bad";
  const u = mailed ? await db().get<User>(K(`user:${t.slice(MAIL.length)}`)) : await stamped(t.slice(LINK.length));
  if (!u?.guest) return "bad";
  const now = await currentUser();
  if (now && now.id !== u.id && !swap) return { other: now.email };
  if (mailed && !u.proved) {
    u.proved = true;
    u.gen = (u.gen || 0) + 1;
    await db().set(K(`user:${u.id}`), u);
  }
  await signIn(u.id, u.gen);
  return "ok";
}
