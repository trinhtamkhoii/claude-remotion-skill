import { cookies } from "next/headers";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "crypto";
import { makeToken, readToken } from "@/lib/session";
import { shieldRedis } from "@/lib/shield";

/**
 * Viewer accounts for the drama feed: email + password (no email needed to verify), or Google.
 * Signing in links this device to the account wallet, so credits and unlocks follow the person.
 * Only verified sign-ins (password, Google, email link) set the viewer cookie; unverified email sign-in never touches wallets.
 */
const COOKIE = "af_v";

export async function setViewer(email: string) {
  const jar = await cookies();
  jar.set(COOKIE, makeToken(email), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 365, path: "/" });
}
export async function getViewer(): Promise<string | null> {
  const jar = await cookies();
  return readToken(jar.get(COOKIE)?.value);
}
export async function clearViewer() {
  (await cookies()).delete(COOKIE);
}

const hash = (pw: string, salt: string) => scryptSync(pw, salt, 32).toString("hex");
export const accountWallet = (email: string) => "u:" + createHash("sha256").update(email.toLowerCase()).digest("hex").slice(0, 24);

export async function register(email: string, pw: string): Promise<"ok" | "exists" | "down"> {
  const r = shieldRedis();
  if (!r) return "down";
  const salt = randomBytes(16).toString("hex");
  const ok = await r.set(`vacct:${email}`, { salt, hash: hash(pw, salt), created: Date.now() }, { nx: true });
  if (ok) await r.incr("stat:viewer_signups");
  return ok ? "ok" : "exists";
}

export async function login(email: string, pw: string): Promise<"ok" | "bad" | "slow" | "down"> {
  const r = shieldRedis();
  if (!r) return "down";
  const tries = await r.incr(`vtries:${email}`);
  if (tries === 1) await r.expire(`vtries:${email}`, 900);
  if (tries > 10) return "slow";
  const a = await r.get<{ salt: string; hash: string }>(`vacct:${email}`);
  if (!a) return "bad";
  const got = Buffer.from(hash(pw, a.salt), "hex"), want = Buffer.from(a.hash, "hex");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return "bad";
  await r.del(`vtries:${email}`);
  return "ok";
}

/** Which wallet does this device spend from? */
export async function walletFor(device: string): Promise<string> {
  const r = shieldRedis();
  const w = r ? await r.get<string>(`dev:${device}:wal`) : null;
  return typeof w === "string" && /^u:[0-9a-f]{24}$/.test(w) ? w : "d:" + device;
}

/** Point this device at the account wallet and move any guest credits/unlocks/pass into it (once). */
export async function linkDevice(device: string, email: string): Promise<string> {
  const r = shieldRedis();
  const W = accountWallet(email);
  if (!r) return W;
  const g = `wal:d:${device}`, u = `wal:${W}`;
  const [bal, unl, pass, upass, bought] = await Promise.all([
    r.getdel<number>(`${g}:bal`), r.smembers(`${g}:unl`), r.get<number>(`${g}:pass`), r.get<number>(`${u}:pass`), r.get(`${g}:bought`),
  ]);
  if (Number(bal) > 0) await r.incrby(`${u}:bal`, Number(bal));
  if ((unl as string[]).length) { await r.sadd(`${u}:unl`, ...((unl as string[]) as [string, ...string[]])); await r.del(`${g}:unl`); }
  if (Number(pass) > Number(upass || 0)) await r.set(`${u}:pass`, Number(pass));
  if (bought) await r.set(`${u}:bought`, 1);
  await r.del(`${g}:pass`);
  await r.set(`dev:${device}:wal`, W);
  return W;
}

export async function unlinkDevice(device: string) {
  const r = shieldRedis();
  if (r) await r.del(`dev:${device}:wal`);
}
