import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "crypto";
import { getRedis } from "@/lib/redis";
import seed from "@/lib/organic-seed.json";

/** Organic reel studio: owner gate + data. Every Redis key starts with "studio:" (never touches the drama feed's keys). */
const K = (s: string) => `studio:${s}`;
const STORE = "https://safethelive.com";
export const CREDITS_PER_REEL = 25;

export type Product = { id: string; title: string; handle: string; url: string; photo: string; price: string; make: boolean };
export type Ref = { id: string; type: string; url: string; account: string; views: string; hook: string; parts: string; note?: string };
export type Plan = { market: string; times: string[]; perDay: Record<string, number>; balance: number; balanceAt: number };
export type Job = {
  id: string; productId: string; product: string; link: string; market: string; day: string; time: string;
  status: "planned" | "making" | "ready" | "approved" | "fix" | "skipped" | "posted";
  hook?: string; caption?: string; hashtags?: string; videoUrl?: string; location?: string; note?: string;
  gate?: Record<string, boolean>; copyOf?: string; posts?: { ig?: string; fb?: string; yt?: string };
  stats?: { views?: number; likes?: number; comments?: number; clicks?: number; orders?: number; at?: number };
  created: number;
};
type Rules = { v: number; rules: string; gate: string[]; at: number };

const GLOW_HASH = "#rollershoes #heelys #ledshoes #giftsforher #skateshoes #fyp";
const SEED_PRODUCTS: Product[] = [{
  id: "led-roller-skate-shoes", title: "Glowskate LED Roller Shoes", handle: "led-roller-skate-shoes",
  url: `${STORE}/products/led-roller-skate-shoes`, photo: "https://cdn.shopify.com/s/files/1/1008/9352/4335/files/gs-street.jpg?v=1797729487", price: "136.23", make: true,
}];
const SEED_LIB: Ref[] = [
  { id: "r1", type: "Roller shoes", url: "https://www.instagram.com/liekickspeed/reel/DhGSO72IMZy/", account: "liekickspeed", views: "13.9M", hook: "POV: the perfect Christmas gift 😍🎄", parts: "Hook 0-3s lilac sneaker close-up + fairy lights · Apply 3-8s press heel button, wheels click out · Showcase 8-15s rolling on wood floor, lights glowing" },
  { id: "r2", type: "Roller shoes", url: "https://www.instagram.com/liekickspeed/reel/DhA2TucIHCt/", account: "liekickspeed", views: "2.7M", hook: "POV: The best shoes finally exist 😳", parts: "Hook 0-3s hands hold LED sneaker, wheels out · Apply 3-8s wearer on flat floor, LED sole · Showcase 8-15s gliding through a metro/mall concourse" },
  { id: "r3", type: "Roller shoes", url: "https://www.instagram.com/liekickspeed/reel/DhDnfQFouEX/", account: "liekickspeed", views: "666k", hook: "POV: your dream come true 🥹🎄", parts: "Hook 0-3s girl holds shoe like a gift · Apply 3-8s heel button macro, amber LED edge · Showcase 8-11s heel macro with LED glow", note: "Under 1M: kept as a pattern reference only." },
];
const SEED_JOB: Job = {
  id: "glowskate-v1-us", productId: "led-roller-skate-shoes", product: "Glowskate LED Roller Shoes", link: `${STORE}/products/led-roller-skate-shoes`, market: "US", day: "2026-12-21", time: "12:00",
  status: "ready", hook: "POV: The best shoes finally exist 😳",
  caption: "POV: The best shoes finally exist 😳\nSneakers that turn into skates with one click ✨\nComment SKATE for the link 🛼\n\nAI-generated video. Product shown is real.",
  hashtags: GLOW_HASH, location: "Los Angeles, California", videoUrl: "/studio/queue/glowskate-v1.mp4", created: 1797811200000,
};

/* ---------- owner gate ---------- */
const hashPw = (pw: string, salt: string) => scryptSync(pw, salt, 32).toString("hex");
const eq = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
type Owner = { salt: string; hash: string };

export async function gateState(): Promise<"setup" | "login" | "down"> {
  if (process.env.STUDIO_OWNER_KEY) return "login";
  const r = getRedis();
  if (!r) return "down";
  return (await r.get(K("owner"))) ? "login" : "setup";
}
async function secret(): Promise<string> {
  if (process.env.STUDIO_OWNER_KEY) return "env:" + process.env.STUDIO_OWNER_KEY;
  const o = await getRedis()?.get<Owner>(K("owner"));
  return o ? "db:" + o.hash : "";
}
const sign = (payload: string, s: string) => createHmac("sha256", createHash("sha256").update("studio-session:" + s).digest()).update(payload).digest("base64url");
export async function makeSession(): Promise<string> {
  const p = Buffer.from(JSON.stringify({ x: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 90 })).toString("base64url");
  return `${p}.${sign(p, await secret())}`;
}
export async function isOwner(cookie: string | undefined): Promise<boolean> {
  const [p, sig] = (cookie || "").split(".");
  const s = await secret();
  if (!p || !sig || !s || !eq(sig, sign(p, s))) return false;
  try { return (JSON.parse(Buffer.from(p, "base64url").toString()) as { x: number }).x > Date.now() / 1000; } catch { return false; }
}
/** Pipeline token from Vercel env STUDIO_API_TOKEN. */
export function isPipeline(req: Request): boolean {
  const t = process.env.STUDIO_API_TOKEN;
  const h = req.headers.get("authorization") || "";
  return !!t && t.length >= 16 && h.startsWith("Bearer ") && eq(h.slice(7), t);
}
/** First visit sets the password (stored hashed); later visits sign in. Env STUDIO_OWNER_KEY overrides. */
export async function signIn(pw: string): Promise<"ok" | "bad" | "short" | "slow" | "down"> {
  const r = getRedis();
  if (!r) return "down";
  const tries = await r.incr(K("tries"));
  if (tries === 1) await r.expire(K("tries"), 900);
  if (tries > 10) return "slow";
  if (process.env.STUDIO_OWNER_KEY) return eq(pw, process.env.STUDIO_OWNER_KEY) ? "ok" : "bad";
  const o = await r.get<Owner>(K("owner"));
  if (!o) {
    if (pw.length < 10) return "short";
    const salt = randomBytes(16).toString("hex");
    return (await r.set(K("owner"), { salt, hash: hashPw(pw, salt) }, { nx: true })) ? "ok" : "bad";
  }
  return eq(hashPw(pw, o.salt), o.hash) ? "ok" : "bad";
}

/* ---------- data ---------- */
async function get<T>(k: string, dflt: T): Promise<T> {
  const r = getRedis();
  const v = r ? await r.get<T>(K(k)) : null;
  if (v) return v;
  if (r) await r.set(K(k), dflt, { nx: true });
  return dflt;
}
export const put = (k: string, v: unknown) => getRedis()?.set(K(k), v);

export async function loadAll() {
  const r = getRedis();
  if (!r) throw new Error("no database");
  const [products, library, rules, plan] = await Promise.all([
    get<Product[]>("products", SEED_PRODUCTS),
    get<Ref[]>("library", SEED_LIB),
    get<Rules>("rules", { v: 1, rules: seed.rules, gate: seed.gate, at: Date.now() }),
    get<Plan>("plan", { market: "US", times: ["12:00", "18:00"], perDay: {}, balance: 0, balanceAt: 0 }),
  ]);
  await r.hsetnx(K("jobs"), SEED_JOB.id, SEED_JOB);
  const map = (await r.hgetall<Record<string, Job>>(K("jobs"))) || {};
  const jobs = Object.values(map).sort((a, b) => b.created - a.created);
  const versions = (await r.llen(K("rules:log"))) || 0;
  return { products, library, rules, plan, jobs, versions };
}
export async function getJob(id: string): Promise<Job | null> {
  return (await getRedis()?.hget<Job>(K("jobs"), id)) || null;
}
export async function saveJob(j: Job) { await getRedis()?.hset(K("jobs"), { [j.id]: j }); }
export async function saveRules(rules: string, gate: string[], prev: Rules) {
  const r = getRedis();
  if (!r) return prev;
  await r.rpush(K("rules:log"), prev);
  const next: Rules = { v: prev.v + 1, rules: rules.slice(0, 8000), gate: gate.map((g) => g.slice(0, 300)).slice(0, 60), at: Date.now() };
  await put("rules", next);
  return next;
}

/** Public Shopify catalog of the store (read-only, fixed host). */
export async function syncStore(existing: Product[]): Promise<Product[]> {
  const res = await fetch(`${STORE}/products.json?limit=50`, { cache: "no-store", signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error("store " + res.status);
  const j = (await res.json()) as { products?: { handle: string; title: string; images?: { src: string }[]; variants?: { price: string }[] }[] };
  const old = new Map(existing.map((p) => [p.id, p]));
  return (j.products || []).map((p) => ({
    id: p.handle, handle: p.handle, title: p.title.split(/ [–-] /)[0].slice(0, 120), url: `${STORE}/products/${p.handle}`,
    photo: p.images?.[0]?.src || "", price: p.variants?.[0]?.price || "", make: old.get(p.handle)?.make ?? false,
  }));
}

export const today = () => new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10); // US Eastern, no DST handling needed in Dec
export const newId = () => randomBytes(6).toString("hex");
