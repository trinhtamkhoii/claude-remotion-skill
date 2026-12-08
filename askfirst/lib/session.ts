import { createHash, createHmac, timingSafeEqual } from "crypto";

const MAX_AGE = 60 * 60 * 24 * 180; // stay signed in for 6 months

function secret(): Buffer {
  // Any server-only secret works; Vercel's Upstash token is always present, so no extra setup is needed.
  const base = process.env.AUTH_SECRET || process.env.ADMIN_KEY || process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!base) throw new Error("Set AUTH_SECRET to enable sign-in.");
  return createHash("sha256").update("askfirst-session:" + base).digest();
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function makeToken(email: string): string {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE;
  const payload = Buffer.from(JSON.stringify({ e: email, x: exp })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function readToken(token: string | undefined): string | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  let expected: string;
  try {
    expected = sign(payload);
  } catch {
    return null;
  }
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const { e, x } = JSON.parse(Buffer.from(payload, "base64url").toString()) as { e: string; x: number };
    return x > Date.now() / 1000 ? e : null;
  } catch {
    return null;
  }
}
