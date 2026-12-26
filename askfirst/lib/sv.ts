/** Shared bits of the SaaS video product ("sv"): environment, Redis keys, test mode, errors. */
import { createHash, randomBytes } from "crypto";
import type { Redis } from "@upstash/redis";
import { getRedis } from "@/lib/redis";

const vercel = process.env.VERCEL_ENV;
export const ENV = vercel || "dev";
/** Previews share the production database, so every key carries the environment. */
export const K = (s: string) => `sv:${ENV}:${s}`;

/** Mocks only on previews and local development. Never when VERCEL_ENV is "production". */
export const MOCK_OK = vercel === "preview" || vercel === "development" || (!vercel && process.env.NODE_ENV !== "production");

export const has = {
  script: Boolean(process.env.ANTHROPIC_API_KEY),
  video: Boolean(process.env.FAL_KEY && (process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID)),
  billing: Boolean(process.env.STRIPE_SECRET_KEY),
};

/** Cartoon, clay, anime and realistic (AI clips on fal.ai). Off at launch; set AI_STYLES=1 to open them. */
export const AI_STYLES = process.env.AI_STYLES === "1";

export class Fail extends Error {
  constructor(public status: number, public code: string, message: string, public extra: Record<string, unknown> = {}) {
    super(message);
  }
}
export const notOpen = () => new Fail(503, "not_open", "This isn't open yet. Please try again soon.");
/** True = use the real service, false = mock it. Throws where neither is allowed. */
export function real(part: keyof typeof has): boolean {
  if (has[part]) return true;
  if (MOCK_OK) return false;
  throw notOpen();
}

export function db(): Redis {
  const r = getRedis();
  if (!r) throw notOpen();
  return r;
}

export const newId = (prefix: "u" | "v") => `${prefix}_${randomBytes(12).toString("hex")}`;
export const day = () => new Date().toISOString().slice(0, 10);
export function ipHash(req: Request): string {
  const ip = req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  return createHash("sha256").update("sv:" + network(ip)).digest("hex").slice(0, 24);
}
/** One IPv6 customer holds a whole /64, so the limits count that, not each address in it. */
function network(ip: string): string {
  if (!ip.includes(":") || ip.includes(".")) return ip;
  const [head, tail] = ip.split("::").map((s) => (s ? s.split(":") : []));
  const all = tail ? [...head, ...Array<string>(Math.max(0, 8 - head.length - tail.length)).fill("0"), ...tail] : head;
  return all.slice(0, 4).map((h) => parseInt(h, 16) || 0).join(":");
}
/** Add one to a counter that empties itself; returns the new count. */
export async function bump(key: string, seconds: number): Promise<number> {
  const r = db();
  const n = await r.incr(key);
  if (n === 1) await r.expire(key, seconds);
  return n;
}

/** What the dashboard counts, per UTC day. Numbers only, and a failure never breaks the page that counted. */
export const COUNTS = ["signup", "ideas", "order"] as const;
export const countKey = (d: string) => K(`n:${d}`);
export async function count(what: (typeof COUNTS)[number]) {
  try {
    await db().hincrby(countKey(day()), what, 1);
    await db().expire(countKey(day()), 100 * 86400);
  } catch {
    /* only a counter */
  }
}

export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

/** A short, single-line string from outside; "" for anything else. */
export const text = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");

/** The address and host of a public website somebody typed. */
export function siteUrl(raw: unknown): { url: string; host: string } {
  const s = text(raw, 300);
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : "https://" + s);
    const host = u.hostname.toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) && !/^[0-9.]+$/.test(host)) return { url: u.href.slice(0, 300), host };
  } catch {
    /* fall through */
  }
  throw new Fail(400, "bad_url", "That doesn't look like a website link.");
}

export async function readBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const b: unknown = await req.json();
    return b && typeof b === "object" ? (b as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function sameOrigin(req: Request): boolean {
  try {
    const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
    return new URL(req.headers.get("origin") || "").host === host;
  } catch {
    return false;
  }
}

/** Runs a route: checks Origin on writes and turns errors into {error, code}. */
export async function handle(req: Request, fn: () => Promise<Response>): Promise<Response> {
  try {
    if (req.method !== "GET" && !sameOrigin(req)) throw new Fail(403, "bad_origin", "Please reload the page and try again.");
    return await fn();
  } catch (e) {
    if (e instanceof Fail) return json({ error: e.message, code: e.code, ...e.extra }, e.status);
    console.error("sv", e instanceof Error ? e.message : e);
    return json({ error: "Something went wrong. Please try again.", code: "error" }, 500);
  }
}
