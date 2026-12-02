import { Redis } from "@upstash/redis";

/**
 * AskFirst Shield: website checks for the browser extension.
 * - Known scam sites: PhishDestroy "destroylist" (MIT licence), refreshed daily into Redis.
 * - Look-alike company names (paypal-secure-login.com).
 * - Brand-new domains (registration date via RDAP, the free public WHOIS replacement).
 * We only ever receive a website's name, never full addresses or page content.
 */

const FEED_URL = "https://raw.githubusercontent.com/phishdestroy/destroylist/main/rootlist/online_root_domains.txt";
const BAD = "shield:bad";

let redis: Redis | null | undefined;
export function shieldRedis(): Redis | null {
  if (redis === undefined) {
    const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
    const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
    redis = url && token ? new Redis({ url, token }) : null;
  }
  return redis;
}

export const HOST_RE = /^(?=.{3,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/;
const TWO_PART_SUFFIX = /\.(co|com|org|net|gov|ac|edu)\.[a-z]{2}$/;

export function registrable(host: string): string {
  const h = host.replace(/^www\./, "");
  const parts = h.split(".");
  return parts.slice(-(TWO_PART_SUFFIX.test(h) ? 3 : 2)).join(".");
}

const TRUSTED = new Set([
  "google.com", "youtube.com", "facebook.com", "instagram.com", "whatsapp.com", "amazon.com", "apple.com", "icloud.com",
  "microsoft.com", "live.com", "outlook.com", "yahoo.com", "wikipedia.org", "netflix.com", "ebay.com", "walmart.com",
  "target.com", "costco.com", "chase.com", "bankofamerica.com", "wellsfargo.com", "paypal.com", "usps.com", "ups.com",
  "fedex.com", "irs.gov", "ssa.gov", "medicare.gov", "askfirst.now",
]);

const BRANDS: Record<string, string[]> = {
  paypal: ["paypal.com"], amazon: ["amazon.com", "amazon.co.uk", "amazon.ca", "amazon.com.au"], apple: ["apple.com", "icloud.com"],
  icloud: ["icloud.com", "apple.com"], microsoft: ["microsoft.com", "live.com", "office.com"], netflix: ["netflix.com"],
  usps: ["usps.com"], fedex: ["fedex.com"], ups: ["ups.com"], dhl: ["dhl.com"], chase: ["chase.com"],
  wellsfargo: ["wellsfargo.com"], bankofamerica: ["bankofamerica.com"], citibank: ["citi.com", "citibank.com"],
  capitalone: ["capitalone.com"], venmo: ["venmo.com"], zelle: ["zelle.com", "zellepay.com"], irs: ["irs.gov"],
  medicare: ["medicare.gov"], socialsecurity: ["ssa.gov"], walmart: ["walmart.com"], costco: ["costco.com"],
  coinbase: ["coinbase.com"], binance: ["binance.com", "binance.us"], geeksquad: ["geeksquad.com", "bestbuy.com"],
  norton: ["norton.com"], mcafee: ["mcafee.com"], facebook: ["facebook.com"], whatsapp: ["whatsapp.com"],
  americanexpress: ["americanexpress.com"], docusign: ["docusign.com", "docusign.net"],
};
const RISKY_TLDS = new Set(["top", "xyz", "click", "icu", "cyou", "buzz", "rest", "sbs", "cfd", "bond", "vip", "lol", "mom", "quest", "monster", "support", "help", "live", "online", "site", "website", "info", "shop", "store"]);

/** A company name used in an address that isn't that company's own. */
export function lookalike(host: string): string | null {
  const reg = registrable(host);
  if (TRUSTED.has(reg)) return null;
  const words = host.replace(/0/g, "o").replace(/1/g, "l").split(/[.-]+/);
  const joined = words.slice(0, -1).join("");
  for (const [brand, owned] of Object.entries(BRANDS)) {
    if (owned.some((d) => reg === d || reg.endsWith("." + d))) continue;
    const hit =
      words.some((w) => w === brand || (brand.length >= 6 && (w.startsWith(brand) || w.endsWith(brand)))) ||
      (brand.length >= 7 && joined.includes(brand));
    if (hit) return brand;
  }
  return null;
}

/** Days since the domain was registered, or null if unknown. Cached for 30 days. */
export async function domainAgeDays(reg: string): Promise<number | null> {
  const r = shieldRedis();
  const key = `shield:age:${reg}`;
  if (r) {
    const cached = await r.get<string>(key);
    if (cached !== null && cached !== undefined) {
      const born = Number(cached);
      return born > 0 ? Math.floor((Date.now() - born) / 86_400_000) : null;
    }
  }
  let born = 0;
  try {
    const res = await fetch(`https://rdap.org/domain/${encodeURIComponent(reg)}`, {
      signal: AbortSignal.timeout(4000),
      headers: { Accept: "application/rdap+json" },
    });
    if (res.ok) {
      const data = (await res.json()) as { events?: { eventAction?: string; eventDate?: string }[] };
      const ev = data.events?.find((e) => e.eventAction === "registration");
      if (ev?.eventDate) born = Date.parse(ev.eventDate) || 0;
    }
  } catch {
    /* unknown */
  }
  if (r) await r.set(key, String(born), { ex: born ? 60 * 60 * 24 * 30 : 60 * 60 * 24 });
  return born ? Math.floor((Date.now() - born) / 86_400_000) : null;
}

export async function isKnownBad(host: string): Promise<boolean> {
  const r = shieldRedis();
  if (!r) return false;
  const reg = registrable(host);
  const [a, b] = await Promise.all([r.sismember(BAD, reg), host === reg ? Promise.resolve(0) : r.sismember(BAD, host)]);
  return Boolean(a) || Boolean(b);
}

export type ShieldResult = { level: "block" | "warn" | "ok"; why?: "list" | "lookalike" | "new"; ageDays?: number | null; brand?: string };

export async function checkHost(host: string): Promise<ShieldResult> {
  const reg = registrable(host);
  if (TRUSTED.has(reg)) return { level: "ok" };
  if (await isKnownBad(host)) return { level: "block", why: "list" };
  const brand = lookalike(host);
  if (brand) return { level: "block", why: "lookalike", brand };
  const ageDays = await domainAgeDays(reg);
  const tld = reg.split(".").pop() ?? "";
  if (ageDays !== null && ageDays < 14 && RISKY_TLDS.has(tld)) return { level: "block", why: "new", ageDays };
  if (ageDays !== null && ageDays < 60) return { level: "warn", why: "new", ageDays };
  return { level: "ok", ageDays };
}

/** Daily: load the latest list of live scam domains into Redis. */
export async function refreshFeed(): Promise<number> {
  const r = shieldRedis();
  if (!r) return 0;
  const res = await fetch(FEED_URL, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`feed ${res.status}`);
  const domains = (await res.text())
    .split("\n")
    .map((l) => l.trim().toLowerCase())
    .filter((d) => d && !d.startsWith("#") && HOST_RE.test(d) && !TRUSTED.has(registrable(d)));
  if (domains.length < 1000) throw new Error(`feed too small: ${domains.length}`);
  const tmp = `${BAD}:new`;
  await r.del(tmp);
  for (let i = 0; i < domains.length; i += 5000) {
    const chunk = domains.slice(i, i + 5000);
    await r.sadd(tmp, chunk[0], ...chunk.slice(1));
  }
  await r.rename(tmp, BAD);
  await r.set("shield:feed:updated", Date.now());
  return domains.length;
}

/** A sample of the list for the extension's offline blocking rules. */
export async function listSample(n: number): Promise<string[]> {
  const r = shieldRedis();
  if (!r) return [];
  return ((await r.srandmember<string[]>(BAD, n)) ?? []) as string[];
}
