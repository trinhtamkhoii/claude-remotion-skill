import { getRedis } from "@/lib/redis";

/**
 * AskFirst wallet: one per device, "d:<device id>" (no sign-in exists).
 * Two things are sold:
 *   - Part 2 of a story, a one-time unlock stored as "p2:<story>" in the wallet's unlocked set;
 *   - a small credit pack. Credits pay for "continue from where you died" (EPISODE_COST each).
 * Anything a payment gives goes through grant(), which never marks a payment as done without giving the goods.
 */
const num = (v: string | undefined, d: number) => (v && Number.isFinite(Number(v)) ? Number(v) : d); // an empty or junk value must not turn continues free
export const FREE_EPISODES = num(process.env.FREE_EPISODES, 3);
export const EPISODE_COST = num(process.env.EPISODE_COST, 10);

export type Pack = { id: string; label: string; cents: number; credits: number; bonus: number; days?: number; tag?: string; sale?: boolean; unlock?: boolean };
export const PACKS: Pack[] = [
  { id: "p2", label: "Part 2", cents: 199, credits: 0, bonus: 0, unlock: true, sale: true },
  { id: "first", label: "Starter · first purchase only", cents: 299, credits: 150, bonus: 0, tag: "One-time deal", sale: true },
  { id: "c100", label: "120 credits", cents: 499, credits: 120, bonus: 0, sale: true },
  // Not on sale any more (the shop shows at most 2 offers). Kept only so a checkout opened earlier can still be claimed.
  { id: "c200", label: "200 credits", cents: 999, credits: 200, bonus: 60, tag: "Most popular" },
  { id: "c500", label: "500 credits", cents: 1999, credits: 500, bonus: 100, tag: "Best value" },
  { id: "week", label: "Unlimited · 7 days", cents: 499, credits: 0, bonus: 0, days: 7 },
  { id: "month", label: "Unlimited · 30 days", cents: 1999, credits: 0, bonus: 0, days: 30, tag: "Binge" },
];
export const packById = (id: unknown) => PACKS.find((p) => p.id === id);

export const WALLET_RE = /^[du]:[a-zA-Z0-9-]{8,64}$/; // d: = a device (guest), u: = a signed-in account
export const DEV_RE = /^[a-zA-Z0-9-]{8,64}$/;
export const KEY_RE = /^[a-z0-9-]{1,60}:[0-9]{1,4}$/; // "c-first-date-k3j2:99" (a continue)
export const walletOf = (device: string) => "d:" + device;

const k = (w: string) => ({ bal: `wal:${w}:bal`, unl: `wal:${w}:unl`, pass: `wal:${w}:pass`, bought: `wal:${w}:bought`, sub: `wal:${w}:sub` });

/** The subscription id on this wallet, if any. Kept from production: the billing portal route still calls it. */
export async function subOf(w: string): Promise<string | null> {
  return ((await getRedis()?.get<string>(k(w).sub)) as string | null) ?? null;
}

/**
 * First sign-in: move what this device had as a guest (credits, unlocks, pass, "bought") into the account, once.
 * The "merged:<device>" mark is set inside the same script, so it is atomic and safe to call again: a device merges into one account only.
 */
const MERGE_LUA = `
if not redis.call('SET', KEYS[1], ARGV[1], 'NX') then return 0 end
local bal = tonumber(redis.call('GETDEL', KEYS[2])) or 0
if bal > 0 then redis.call('INCRBY', KEYS[6], bal) end
local m = redis.call('SMEMBERS', KEYS[3])
if #m > 0 then redis.call('SADD', KEYS[7], unpack(m)); redis.call('DEL', KEYS[3]) end
local p = tonumber(redis.call('GET', KEYS[4])) or 0
local up = tonumber(redis.call('GET', KEYS[8])) or 0
if p > up then redis.call('SET', KEYS[8], p) end
redis.call('DEL', KEYS[4])
if redis.call('EXISTS', KEYS[5]) == 1 then redis.call('SET', KEYS[9], 1) end
return 1`;
export async function mergeGuest(device: string, uid: string): Promise<boolean> {
  const r = getRedis();
  if (!r) throw new Error("storage unavailable");
  const g = k(walletOf(device)), u = k("u:" + uid);
  return (await r.eval(MERGE_LUA, [`merged:${device}`, g.bal, g.unl, g.pass, g.bought, u.bal, u.unl, u.pass, u.bought], [uid])) === 1;
}

/** Has this wallet bought a credit pack yet? (The Starter pack is for the first one only.) */
export async function hasBought(w: string): Promise<boolean> {
  const r = getRedis();
  return r ? Boolean(await r.get(k(w).bought)) : false;
}

export type WalletState = { credits: number; unlocked: string[]; passUntil: number; free: number; cost: number; firstBuy: boolean };

export async function walletState(w: string): Promise<WalletState> {
  const r = getRedis();
  const base = { free: FREE_EPISODES, cost: EPISODE_COST };
  if (!r) return { credits: 0, unlocked: [], passUntil: 0, firstBuy: true, ...base };
  const K = k(w);
  const [bal, unl, pass, bought] = await Promise.all([r.get<number>(K.bal), r.smembers(K.unl), r.get<number>(K.pass), r.get(K.bought)]);
  return { credits: Number(bal) || 0, unlocked: unl as string[], passUntil: Number(pass) || 0, firstBuy: !bought, ...base };
}

export function isFree(key: string): boolean {
  const n = Number(key.split(":")[1]);
  return n >= 1 && n <= FREE_EPISODES;
}

/** Does this wallet own this unlock key (for example "p2:thin-ice")? */
export async function owns(w: string, key: string): Promise<boolean> {
  const r = getRedis();
  return r ? Boolean(await r.sismember(k(w).unl, key)) : false;
}

/**
 * A paid session may also unlock ONE other device (the buyer came back in a different browser), so a shared link can't unlock many.
 * Returns false if the session already unlocked a different device.
 */
export async function adoptOnce(sessionId: string, w: string, key: string): Promise<boolean> {
  const r = getRedis();
  if (!r) throw new Error("storage unavailable");
  const first = await r.set(`adopt:${sessionId}`, w, { nx: true, ex: 30 * 86400 });
  if (!first && (await r.get(`adopt:${sessionId}`)) !== w) return false;
  await r.sadd(k(w).unl, key);
  return true;
}

/** Atomically spend EPISODE_COST credits (a continue). */
const UNLOCK_LUA = `
if redis.call('SISMEMBER', KEYS[2], ARGV[1]) == 1 then return {1, tonumber(redis.call('GET', KEYS[1]) or '0')} end
local pass = tonumber(redis.call('GET', KEYS[3]) or '0')
if pass > tonumber(ARGV[3]) then redis.call('SADD', KEYS[2], ARGV[1]) return {2, tonumber(redis.call('GET', KEYS[1]) or '0')} end
local bal = tonumber(redis.call('GET', KEYS[1]) or '0')
local cost = tonumber(ARGV[2])
if bal < cost then return {0, bal} end
redis.call('DECRBY', KEYS[1], cost)
redis.call('SADD', KEYS[2], ARGV[1])
return {3, bal - cost}`;

export type UnlockResult = { ok: boolean; how?: "free" | "owned" | "pass" | "paid"; credits: number };

export async function unlock(w: string, key: string): Promise<UnlockResult> {
  if (key.startsWith("p2:")) return { ok: false, credits: 0 }; // Part 2 keys are only ever written by a paid checkout
  if (isFree(key))return { ok: true, how: "free", credits: (await walletState(w)).credits };
  const r = getRedis();
  if (!r) return { ok: false, credits: 0 };
  const K = k(w);
  const [code, bal] = (await r.eval(UNLOCK_LUA, [K.bal, K.unl, K.pass], [key, String(EPISODE_COST), String(Date.now())])) as [number, number];
  const how = ({ 1: "owned", 2: "pass", 3: "paid" } as const)[code as 1 | 2 | 3];
  return { ok: code > 0, how, credits: Number(bal) || 0 };
}

/**
 * Credit packs and passes: the "paid" mark and the goods are written in ONE atomic script, so a payment is never
 * marked as paid without the credits (a failure now means nothing was written and the claim can simply be retried).
 * KEYS = [paid, balance, pass, bought, revenue], ARGV = [wallet, kind, amount, paidCents, now].
 */
const GRANT_LUA = `
if not redis.call('SET', KEYS[1], ARGV[1], 'NX') then return 0 end
if ARGV[2] == 'credits' then
  redis.call('INCRBY', KEYS[2], ARGV[3])
else
  local cur = tonumber(redis.call('GET', KEYS[3]) or '0')
  local now = tonumber(ARGV[5])
  if cur < now then cur = now end
  redis.call('SET', KEYS[3], cur + tonumber(ARGV[3]))
end
redis.call('SET', KEYS[4], 1)
redis.call('INCRBY', KEYS[5], ARGV[4])
return 1`;

/** Real sales, counted on the server (the page's own "paid" event can be faked and misses buyers who never come back). */
async function tally(pack: Pack, story: string): Promise<void> {
  try {
    const r = getRedis();
    if (!r) return;
    const key = `ev:${new Date().toISOString().slice(0, 10)}`;
    await Promise.all([r.hincrby(key, "paid_srv", 1), r.expire(key, 400 * 86400), ...(pack.unlock ? [r.hincrby(key, `p2_paidsrv:${story}:s`, 1)] : [])]);
  } catch {
    /* counters only: never let them undo a grant */
  }
}

/**
 * Give the buyer what a paid Checkout session bought, exactly once. Returns true if this call did it.
 * Throws if it cannot store anything (no database): the claim then answers 502 and Stripe's webhook 500, so both retry
 * instead of treating the payment as handled.
 * Part 2 needs no script: the unlock is written FIRST and the "paid" mark second, and both steps are safe to repeat,
 * so a failure in between only means the next claim finishes the job.
 */
export async function grant(w: string, pack: Pack, sessionId: string, paidCents: number, unlockKey?: string): Promise<boolean> {
  const r = getRedis();
  if (!r) throw new Error("storage unavailable");
  let won: boolean;
  if (pack.unlock) {
    if (!unlockKey) throw new Error("no unlock key for " + pack.id);
    await r.sadd(k(w).unl, unlockKey);
    won = Boolean(await r.set(`paid:${sessionId}`, w, { nx: true }));
    if (won) await r.incrby("stat:revenue_cents", Math.round(paidCents)); // what was actually paid (regional price), in USD cents
  } else {
    const K = k(w);
    const kind = pack.days ? "pass" : "credits";
    const amt = pack.days ? String(pack.days * 864e5) : String(pack.credits + pack.bonus);
    won = (await r.eval(GRANT_LUA, [`paid:${sessionId}`, K.bal, K.pass, K.bought, "stat:revenue_cents"], [w, kind, amt, String(Math.round(paidCents)), String(Date.now())])) === 1;
  }
  if (won && paidCents > 0) await tally(pack, unlockKey ? unlockKey.slice(3) : ""); // a free (100%-off test code) claim is not a sale
  return won;
}
