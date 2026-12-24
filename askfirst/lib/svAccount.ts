/** Accounts: email + password, or Google (kept separate from password accounts, never merged). */
import { cookies } from "next/headers";
import { randomBytes, scryptSync, timingSafeEqual } from "crypto";
import { cleanEmail } from "@/lib/config";
import { makeToken, readToken } from "@/lib/session";
import { getRedis } from "@/lib/redis";
import { ENV, Fail, K, bump, count, day, db, ipHash, newId } from "@/lib/sv";

export type User = { id: string; email: string; name: string; salt?: string; hash?: string; created: number };

const COOKIE = "af_sv";
const PREFIX = `sv:${ENV}:`;
const hashPw = (pw: string, salt: string) => scryptSync(pw, salt, 32);

export async function signIn(uid: string) {
  (await cookies()).set(COOKIE, makeToken(PREFIX + uid), { httpOnly: true, sameSite: "lax", secure: true, maxAge: 60 * 60 * 24 * 180, path: "/" });
}
export async function signOut() {
  (await cookies()).delete(COOKIE);
}

export async function currentUser(): Promise<User | null> {
  const r = getRedis();
  const t = readToken((await cookies()).get(COOKIE)?.value);
  if (!r || !t || !t.startsWith(PREFIX)) return null;
  return await r.get<User>(K(`user:${t.slice(PREFIX.length)}`));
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
