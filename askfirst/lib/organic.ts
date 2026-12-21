import { createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";
import { getRedis } from "@/lib/redis";
import seed from "@/lib/organic-seed.json";

/** Organic reel studio: owner gate + data. Every Redis key starts with "studio:" (never touches the drama feed's keys). */
const K = (s: string) => `studio:${s}`;
const STORE = "https://safethelive.com";
export const CREDITS_PER_REEL = 25;

export type Product = { id: string; title: string; handle: string; url: string; photo: string; price: string; cur?: string; make: boolean };
export type Ref = { id: string; type: string; url: string; account: string; views: string; hook: string; parts: string; note?: string };
export type Plan = { market: string; times: string[]; perDay: Record<string, number>; balance: number; balanceAt: number };
export type Job = {
  id: string; productId: string; product: string; link: string; market: string; day: string; time: string;
  status: "planned" | "making" | "ready" | "approved" | "fix" | "skipped" | "posted";
  hook?: string; caption?: string; hashtags?: string; videoUrl?: string; location?: string; note?: string;
  conceptId?: string; conceptName?: string; blob?: string;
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
  hashtags: GLOW_HASH, location: "Los Angeles, California", blob: "studio/glowskate-v1-us.mp4", conceptId: "pov-best", conceptName: "POV: best X finally exists", created: 1797811200000,
};

/* ---------- owner gate: one-time claim link, no password ---------- */
// SHA-256 of random 32-byte secrets. The raw values live only in ~/AskFirst/.studio_claim and .studio_api_token.
const CLAIM_HASH = "48a26438e1f421a4eabf82c0b9cfe8e1fd76c9274cdd1f607a6a7ed2eeebc263";
const API_HASH = "e127449b76ba207c464669303470ef4d54041543349c8e77e0a53f9291aab08a";
const sha = (v: string) => createHash("sha256").update(v).digest("hex");
const eq = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

export async function gateState(): Promise<"claim" | "down"> { return getRedis() ? "claim" : "down"; }
/** Cookie-signing secret: random, kept in Redis, so the hashes in the repo can never forge a session. */
async function secret(): Promise<string> {
  const r = getRedis();
  if (!r) return "";
  await r.set(K("secret"), randomBytes(32).toString("hex"), { nx: true });
  return (await r.get<string>(K("secret"))) || "";
}
const sign = (payload: string, s: string) => createHmac("sha256", createHash("sha256").update("studio-session:" + s).digest()).update(payload).digest("base64url");
export async function makeSession(): Promise<string> {
  const p = Buffer.from(JSON.stringify({ x: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 365 })).toString("base64url");
  return `${p}.${sign(p, await secret())}`;
}
export async function isOwner(cookie: string | undefined): Promise<boolean> {
  const [p, sig] = (cookie || "").split(".");
  const s = await secret();
  if (!p || !sig || !s || !eq(sig, sign(p, s))) return false;
  try { return (JSON.parse(Buffer.from(p, "base64url").toString()) as { x: number }).x > Date.now() / 1000; } catch { return false; }
}
/** Pipeline token: STUDIO_API_TOKEN if set in Vercel, else the token whose SHA-256 is API_HASH. */
export function isPipeline(req: Request): boolean {
  const h = req.headers.get("authorization") || "";
  if (!h.startsWith("Bearer ") || h.length < 24) return false;
  const t = h.slice(7), env = process.env.STUDIO_API_TOKEN;
  return (!!env && env.length >= 16 && eq(t, env)) || eq(sha(t), API_HASH);
}
/** Burns the code on use. The committed code works once; "Add device" codes work once within 15 minutes. */
export async function claim(code: string): Promise<"ok" | "bad" | "used" | "slow" | "down"> {
  const r = getRedis();
  if (!r || !/^[a-f0-9]{16,64}$/.test(code)) return r ? "bad" : "down";
  if ((Number(await r.get(K("tries"))) || 0) >= 20) return "slow";
  const h = sha(code);
  if (eq(h, CLAIM_HASH)) return (await r.set(K("claim:used"), 1, { nx: true })) ? "ok" : "used";
  if (await r.del(K("dev:" + h))) return "ok";
  await r.incr(K("tries"));
  await r.expire(K("tries"), 900); // only failed tries count, and every failure renews the 15 minutes
  return "bad";
}
export async function newDeviceCode(): Promise<string> {
  const code = randomBytes(24).toString("hex");
  await getRedis()?.set(K("dev:" + sha(code)), 1, { ex: 900 });
  return code;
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

/* ---------- paid orders (the CEO feeds these from Stripe each shift) ---------- */
export type Order = { id: string; email: string; link: string; market: string; amount: number; at: number };
export async function addOrder(o: Order): Promise<boolean> { return !!(await getRedis()?.hsetnx(K("orders"), o.id, o)); }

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
  const old = map[SEED_JOB.id]; // one-time move off the public repo file
  if (old && old.videoUrl?.startsWith("/studio/queue/")) { old.videoUrl = undefined; old.blob = old.blob || SEED_JOB.blob; await saveJob(old); }
  const jobs = Object.values(map).sort((a, b) => b.created - a.created);
  const versions = (await r.llen(K("rules:log"))) || 0;
  const orders = Object.values((await r.hgetall<Record<string, Order>>(K("orders"))) || {}).sort((a, b) => b.at - a.at).slice(0, 200);
  return { products, library, rules, plan, jobs, versions, orders };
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

/* ---------- concepts: proven organic product-reel formats ---------- */
export type Concept = { id: string; name: string; hook: string; hook_s: string; apply_s: string; show_s: string; example: string; views: string };
const IG = "https://www.instagram.com/liekickspeed/reel/";
export const CONCEPTS: Concept[] = [
  { id: "pov-best", name: "POV: best X finally exists", hook: "POV: The best {p} finally exist 😳", hook_s: "Hold the product up, mechanism already visible, hook text on top.", apply_s: "Show the one surprising move (press, flip, unfold) in a tight close-up.", show_s: "Use it in a real place, glowing or moving, product fills the frame.", example: IG + "DhA2TucIHCt/", views: "2.7M" },
  { id: "pov-gift", name: "POV: the perfect gift", hook: "POV: the perfect Christmas gift 😍🎄", hook_s: "Product held like a gift, festive lights, hook text on top.", apply_s: "Reaction-free close-up of the key feature working.", show_s: "Product in use in a cosy, giftable scene.", example: IG + "DhGSO72IMZy/", views: "13.9M" },
  { id: "didnt-know", name: "I didn't know I needed this", hook: "I didn't know I needed this until now 🤯", hook_s: "Frame 1: the product doing its most surprising thing.", apply_s: "One clear 'how it works' beat.", show_s: "Everyday use that makes the need obvious.", example: "", views: "" },
  { id: "satisfying", name: "Satisfying demo close-up", hook: "Wait for the click… 😍", hook_s: "Macro shot of the product, motion from frame 1.", apply_s: "The satisfying action in slow, tight detail.", show_s: "Pull back to show the finished result.", example: "", views: "" },
  { id: "problem-fix", name: "Problem → fix in 3 seconds", hook: "POV: you finally found the fix 😮", hook_s: "Show the annoying problem for one second.", apply_s: "The product solves it instantly.", show_s: "Before/after view of the clean result.", example: "", views: "" },
  { id: "reaction", name: "\"Everyone is buying this\" reaction", hook: "Okay, I get why everyone is buying this 😳", hook_s: "Product reveal with a surprised-style caption (no AI person claims to own it).", apply_s: "The feature that explains the hype.", show_s: "Best-looking angle of it in use.", example: "", views: "" },
  { id: "scale", name: "Size / scale surprise", hook: "POV: it's way smaller than you think 😳", hook_s: "Product next to a familiar object for scale.", apply_s: "It unfolds / expands / transforms.", show_s: "Full-size result in use.", example: "", views: "" },
  { id: "unboxing", name: "Unboxing, first try", hook: "POV: unboxing it for the first time 🎁", hook_s: "Box open, product revealed in frame 1.", apply_s: "First use, the key feature in close-up.", show_s: "Product in its real setting.", example: "", views: "" },
];

/* ---------- add a product from any link ---------- */
/** Blocks local and private addresses, so a pasted link can't make our server read our own network. */
function safeHost(u: URL): boolean {
  const h = u.hostname.toLowerCase();
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) return false;
  if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || !h.includes(".")) return false;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h) || h.includes(":")) return false;
  return true;
}
const clean = (s: string, n: number) => s.replace(/\s+/g, " ").trim().slice(0, n);
type Page = { name: string; image: string; price: string; cur: string; url: string };
/** Reads a product page's og: tags (title, image, price). One redirect is followed, and only to a safe address. */
async function readProduct(url: string): Promise<Page> {
  const u = new URL(url);
  if (!safeHost(u)) throw new Error("That link can't be read.");
  let res = await fetch(u, { redirect: "manual", signal: AbortSignal.timeout(12000), headers: { ...UA, accept: "text/html" } });
  if (res.status >= 300 && res.status < 400) {
    const to = res.headers.get("location");
    const next = to ? new URL(to, u) : null;
    if (!next || !safeHost(next)) throw new Error("That link can't be read.");
    res = await fetch(next, { redirect: "error", signal: AbortSignal.timeout(12000), headers: UA });
  }
  const html = (await res.text()).slice(0, 400000);
  const meta = (k: string) => {
    const m = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${k}["'][^>]*content=["']([^"']*)["']`, "i")) || html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${k}["']`, "i"));
    return m ? m[1] : "";
  };
  const title = meta("og:title") || (html.match(/<title[^>]*>([^<]*)/i)?.[1] ?? "");
  return { name: clean(title, 120), image: meta("og:image"), price: meta("product:price:amount") || meta("og:price:amount"), cur: (meta("product:price:currency") || meta("og:price:currency")).toUpperCase(), url };
}
type ShopJson = { product?: { handle: string; title: string; images?: { src: string }[]; variants?: { price: string }[] } };
const UA = { "user-agent": "AskFirstStudio/1.0" };
const slug = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
async function shopify(u: URL): Promise<Product | null> {
  const m = /\/products\/([^/?#]+)/.exec(u.pathname);
  if (!m) return null;
  let cur = new URL(`${u.origin}/products/${m[1].replace(/\.json$/, "")}.json`);
  for (let i = 0; i < 3; i++) {
    if (!safeHost(cur)) return null;
    const res = await fetch(cur, { redirect: "manual", signal: AbortSignal.timeout(10000), headers: { ...UA, accept: "application/json" } });
    if (res.status >= 300 && res.status < 400) { const to = res.headers.get("location"); if (!to) return null; cur = new URL(to, cur); continue; }
    if (!res.ok) return null;
    const p = ((await res.json().catch(() => null)) as ShopJson | null)?.product;
    if (!p || !p.title) return null;
    const url = `${cur.origin}/products/${p.handle}`;
    return { id: slug(cur.hostname.replace(/^www\./, "") + "-" + p.handle), handle: p.handle, title: p.title.split(/ [–-] /)[0].slice(0, 120), url, photo: p.images?.[0]?.src || "", price: p.variants?.[0]?.price || "", make: true };
  }
  return null;
}
/** Shopify store: <product>.json. Any other store: og: tags. Never reads private addresses. */
export async function productFromLink(link: string): Promise<Product> {
  let u: URL;
  try { u = new URL(link); } catch { throw new Error("That does not look like a link."); }
  if (u.protocol !== "https:" || !safeHost(u)) throw new Error("Paste a full https link to the product.");
  const sp = await shopify(u).catch(() => null);
  if (sp) return sp;
  const o = await readProduct(u.toString()).catch(() => null);
  if (!o || !o.name) throw new Error("Could not read that page. Try the product page link.");
  return { id: slug(u.hostname.replace(/^www\./, "") + u.pathname), handle: "", title: o.name.slice(0, 120), url: o.url || u.toString(), photo: /^https:\/\//.test(o.image || "") ? o.image : "", price: (o.price || "").replace(/[^\d.]/g, ""), cur: /^[A-Z]{3}$/.test(o.cur) ? o.cur : undefined, make: true };
}

/* ---------- pipeline tasks (e.g. find product-specific 1M+ reels) ---------- */
export type Task = { id: string; type: string; productId: string; product: string; url: string; note: string; done: boolean; created: number };
export async function addTask(t: Task) { await getRedis()?.hsetnx(K("tasks"), t.id, t); }
export async function openTasks(): Promise<Task[]> { return Object.values((await getRedis()?.hgetall<Record<string, Task>>(K("tasks"))) || {}).filter((t) => !t.done); }
export async function getTask(id: string): Promise<Task | null> { return (await getRedis()?.hget<Task>(K("tasks"), id)) || null; }
export async function saveTask(t: Task) { await getRedis()?.hset(K("tasks"), { [t.id]: t }); }
