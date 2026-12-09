import { getRedis } from "@/lib/redis";

/**
 * AskFirst credits.
 * - The first FREE_EPISODES episodes of every series are free.
 * - Each later episode costs EPISODE_COST credits to unlock, once, forever.
 * - An Unlimited pass (7 or 30 days, paid once, never auto-renews) unlocks everything while it lasts.
 * - A subscription (weekly / monthly, auto-renews, 30% cheaper than the passes) extends the same pass to each paid period's end.
 * Wallet IDs are "d:<device id>" (guest) for now; signed-in accounts can merge into "u:<user id>" later.
 */
export const FREE_EPISODES = Number(process.env.FREE_EPISODES ?? 3);
export const EPISODE_COST = Number(process.env.EPISODE_COST ?? 10);

export type Pack = { id: string; label: string; cents: number; credits: number; bonus: number; days?: number; tag?: string };
export const PACKS: Pack[] = [
  { id: "first", label: "Starter · first purchase only", cents: 299, credits: 150, bonus: 0, tag: "One-time deal" },
  { id: "c100", label: "120 credits", cents: 499, credits: 120, bonus: 0 },
  { id: "c200", label: "200 credits", cents: 999, credits: 200, bonus: 60, tag: "Most popular" },
  { id: "c500", label: "500 credits", cents: 1999, credits: 500, bonus: 100, tag: "Best value" },
  { id: "week", label: "Unlimited · 7 days", cents: 699, credits: 0, bonus: 0, days: 7 },
  { id: "month", label: "Unlimited · 30 days", cents: 1999, credits: 0, bonus: 0, days: 30, tag: "Binge" },
];
export const packById = (id: unknown) => PACKS.find((p) => p.id === id);

export type Sub = { id: string; label: string; cents: number; interval: "week" | "month"; save: number; tag?: string };
export const SUBS: Sub[] = [
  { id: "sub_week", label: "Weekly", cents: 489, interval: "week", save: 30 },
  { id: "sub_month", label: "Monthly", cents: 1399, interval: "month", save: 30, tag: "Best value" },
];
export const subById = (id: unknown) => SUBS.find((s) => s.id === id);
export const WALLET_RE = /^(u:[0-9a-f]{24}|d:[a-zA-Z0-9-]{8,64})$/;

/** Has this wallet bought anything yet? (The Starter pack is for first purchases only.) */
export async function hasBought(w: string): Promise<boolean> {
  const r = getRedis();
  return r ? Boolean(await r.get(k(w).bought)) : false;
}

export const DEV_RE = /^[a-zA-Z0-9-]{8,64}$/;
export const KEY_RE = /^[a-z0-9-]{1,60}:[0-9]{1,4}$/; // "silent-wife:4"

const k = (w: string) => ({ bal: `wal:${w}:bal`, unl: `wal:${w}:unl`, pass: `wal:${w}:pass`, bought: `wal:${w}:bought`, sub: `wal:${w}:sub` });

export type WalletState = { credits: number; unlocked: string[]; passUntil: number; free: number; cost: number; firstBuy: boolean; subActive: boolean };

export async function walletState(w: string): Promise<WalletState> {
  const r = getRedis();
  const base = { free: FREE_EPISODES, cost: EPISODE_COST };
  if (!r) return { credits: 0, unlocked: [], passUntil: 0, firstBuy: true, subActive: false, ...base };
  const K = k(w);
  const [bal, unl, pass, bought, sub] = await Promise.all([r.get<number>(K.bal), r.smembers(K.unl), r.get<number>(K.pass), r.get(K.bought), r.get(K.sub)]);
  const passUntil = Number(pass) || 0;
  return { credits: Number(bal) || 0, unlocked: unl as string[], passUntil, firstBuy: !bought, subActive: Boolean(sub) && passUntil > Date.now(), ...base };
}

export function isFree(key: string): boolean {
  const n = Number(key.split(":")[1]);
  return n >= 1 && n <= FREE_EPISODES;
}

export async function canWatch(w: string, key: string): Promise<boolean> {
  if (isFree(key)) return true;
  const r = getRedis();
  if (!r) return false;
  const K = k(w);
  const [pass, has] = await Promise.all([r.get<number>(K.pass), r.sismember(K.unl, key)]);
  return (Number(pass) || 0) > Date.now() || Boolean(has);
}

/** Atomically spend EPISODE_COST credits to unlock one episode. */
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
  if (isFree(key)) return { ok: true, how: "free", credits: (await walletState(w)).credits };
  const r = getRedis();
  if (!r) return { ok: false, credits: 0 };
  const K = k(w);
  const [code, bal] = (await r.eval(UNLOCK_LUA, [K.bal, K.unl, K.pass], [key, String(EPISODE_COST), String(Date.now())])) as [number, number];
  const how = ({ 1: "owned", 2: "pass", 3: "paid" } as const)[code as 1 | 2 | 3];
  return { ok: code > 0, how, credits: Number(bal) || 0 };
}

/** Credit a paid Checkout session exactly once. */
export async function grant(w: string, pack: Pack, sessionId: string, paidCents = pack.cents): Promise<boolean> {
  const r = getRedis();
  if (!r) return false;
  const first = await r.set(`paid:${sessionId}`, w, { nx: true });
  if (!first) return false;
  const K = k(w);
  if (pack.days) {
    const now = Date.now();
    const cur = Number(await r.get<number>(K.pass)) || 0;
    await r.set(K.pass, Math.max(cur, now) + pack.days * 864e5);
  } else {
    await r.incrby(K.bal, pack.credits + pack.bonus);
  }
  await r.set(K.bought, 1);
  await r.incrby(`stat:revenue_cents`, paidCents); // what was actually paid (regional price), in USD cents
  return true;
}

/** A subscription period was paid: unlock everything until `endMs` (never shortens a longer pass) and remember the sub. */
export async function extendSub(w: string, subId: string, endMs: number): Promise<void> {
  const r = getRedis();
  if (!r) return;
  const K = k(w);
  const cur = Number(await r.get<number>(K.pass)) || 0;
  if (endMs > cur) await r.set(K.pass, endMs);
  await Promise.all([r.set(K.sub, subId), r.set(K.bought, 1)]);
}

/** The subscription id on this wallet, if any (for the billing portal). */
export async function subOf(w: string): Promise<string | null> {
  return ((await getRedis()?.get<string>(k(w).sub)) as string | null) ?? null;
}

/** Subscription ended: forget it (the period already paid for stays unlocked). */
export async function endSub(w: string, subId: string): Promise<void> {
  const r = getRedis();
  if (r && (await r.get(k(w).sub)) === subId) await r.del(k(w).sub);
}

/** Free credits (sign-up bonus, invited friends, daily check-in). */
export async function addCredits(w: string, n: number): Promise<void> {
  if (n > 0) await getRedis()?.incrby(k(w).bal, n);
}
