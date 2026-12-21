import concepts from "@/lib/concepts.json";
import { getRedis } from "@/lib/redis";
import { DEV_RE } from "@/lib/wallet";

/**
 * AskFirst ad studio (v1). Mock mode answers with sample outputs so the whole flow can be clicked through with no keys:
 * it is ON unless BOTH ANTHROPIC_API_KEY and FAL_KEY are set in Vercel, or when STUDIO_MOCK=1 forces it.
 */
export type Shot = { role: string; sec: number; visual: string; cap: string };
export type Concept = { id: string; name: string; hook: string; angle: string; best_for: string; vo_style: string; shots: Shot[] };
export type Script = { id: string; concept: string; concept_name: string; title: string; hook: string; vo: string; shots: Shot[] };
export type Product = { name: string; desc: string; image: string; price: string; url: string };

export const CONCEPTS = concepts as Concept[];
export const studioMock = () => process.env.STUDIO_MOCK === "1" || !(process.env.ANTHROPIC_API_KEY && process.env.FAL_KEY);

/** Placeholder plans and credit costs: a finished ad costs about $5-10 in AI fees, so plans sell credits. Founder sets the final numbers. */
export const COST = { scripts: 5, ad: 100 };
export const PLANS = [
  { id: "starter", label: "Starter", cents: 4900, credits: 600 },
  { id: "growth", label: "Growth", cents: 14900, credits: 2000 },
];
export const perAd = (p: { cents: number; credits: number }) => Math.round(((p.cents / p.credits) * COST.ad)) / 100;

export const cleanDevice = (v: unknown): string => (typeof v === "string" && DEV_RE.test(v) ? v : "");

const balKey = (d: string) => `stu:${d}:bal`;
export async function balance(d: string): Promise<number> {
  const r = getRedis();
  return r && d ? Number(await r.get(balKey(d))) || 0 : 0;
}
/** Take credits; false (and nothing taken) if the balance is too low. */
export async function spend(d: string, n: number): Promise<boolean> {
  const r = getRedis();
  if (!r || !d) return false;
  const left = Number(await r.decrby(balKey(d), n));
  if (left < 0) {
    await r.incrby(balKey(d), n);
    return false;
  }
  return true;
}
export async function refund(d: string, n: number): Promise<void> {
  await getRedis()?.incrby(balKey(d), n);
}
/** Give the plan's credits once per Stripe object (checkout session or invoice id). */
export async function grantPlan(device: string, plan: string, ref: string): Promise<void> {
  const r = getRedis();
  const p = PLANS.find((x) => x.id === plan);
  if (!r || !p || !cleanDevice(device)) throw new Error("studio grant: bad input");
  if (await r.set(`stu:paid:${ref}`, device, { nx: true })) await r.incrby(balKey(device), p.credits);
}

/** Blocks local and private addresses, so a pasted link can't make our server read our own network. */
export function safeHost(u: URL): boolean {
  const h = u.hostname.toLowerCase();
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) return false;
  if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || !h.includes(".")) return false;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h) || h.includes(":")) return false; // raw IP addresses are not product pages
  return true;
}

const clean = (s: string, n: number) => s.replace(/\s+/g, " ").trim().slice(0, n);

/** Mock: the product name comes from the link's last path piece or the name the seller typed. No page is fetched. */
export function mockProduct(url: string, name: string): Product {
  let n = clean(name, 80);
  if (!n && url) {
    try {
      const u = new URL(url);
      const slug = u.pathname.split("/").filter(Boolean).pop() || u.hostname.replace(/^www\./, "").split(".")[0];
      n = clean(decodeURIComponent(slug).replace(/[-_+]+/g, " ").replace(/\.\w+$/, ""), 80);
    } catch {
      /* fall through */
    }
  }
  return { name: n || "your product", desc: "", image: "", price: "", url };
}

/** Live: read the product page (title, description, image, price, a little text). */
export async function readProduct(url: string, name: string): Promise<Product> {
  const u = new URL(url);
  if (!safeHost(u)) throw new Error("That link can't be read.");
  const res = await fetch(u, { redirect: "manual", signal: AbortSignal.timeout(12000), headers: { "user-agent": "AskFirstStudio/1.0", accept: "text/html" } });
  if (res.status >= 300 && res.status < 400) {
    const to = res.headers.get("location");
    if (to) {
      const next = new URL(to, u);
      if (!safeHost(next)) throw new Error("That link can't be read.");
      return readProductFrom(await fetch(next, { redirect: "error", signal: AbortSignal.timeout(12000), headers: { "user-agent": "AskFirstStudio/1.0" } }), url, name);
    }
  }
  return readProductFrom(res, url, name);
}
async function readProductFrom(res: Response, url: string, name: string): Promise<Product> {
  const html = (await res.text()).slice(0, 400000);
  const meta = (k: string) => {
    const m = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${k}["'][^>]*content=["']([^"']*)["']`, "i")) || html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${k}["']`, "i"));
    return m ? m[1] : "";
  };
  const title = meta("og:title") || (html.match(/<title[^>]*>([^<]*)/i)?.[1] ?? "");
  const text = html.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ");
  const price = [meta("product:price:amount"), meta("product:price:currency")].filter(Boolean).join(" ");
  return { name: clean(name || title, 120), desc: clean(meta("og:description") || meta("description") || text, 1800), image: meta("og:image"), price, url };
}

/** Fill {p} in a template with the product name. */
export const fill = (s: string, p: string) => s.replace(/\{p\}/g, p);

/** Mock scripts: five different concepts, picked from the product name so the same product gives the same set. */
export function mockScripts(p: Product): Script[] {
  let h = 0;
  for (const ch of p.name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return [0, 1, 2, 3, 4].map((k) => {
    const c = CONCEPTS[(h + k * 4) % CONCEPTS.length];
    const shots = c.shots.map((s) => ({ ...s, visual: fill(s.visual, p.name), cap: fill(s.cap, p.name) }));
    return { id: c.id, concept: c.id, concept_name: c.name, title: `${c.name}: ${p.name}`, hook: shots[0].cap, vo: shots.map((s) => s.cap).join(" "), shots };
  });
}

/** fal.ai models. Ids are placeholders to check against fal's catalog once the key exists; each can be set in Vercel. */
export const FAL = {
  video: process.env.FAL_VIDEO_MODEL || "fal-ai/kling-video/v2.1/standard/image-to-video",
  textVideo: process.env.FAL_TEXT_VIDEO_MODEL || "fal-ai/kling-video/v2.1/master/text-to-video",
  tts: process.env.FAL_TTS_MODEL || "fal-ai/kokoro/american-english",
};
