/**
 * One video is reserved (atomically) before any paid call. The "hold" remembers which counters were used:
 * release() gives them back at most once, commit() keeps them for good.
 */
import { Fail, K, bump, day, db, ipHash } from "@/lib/sv";
import { LIMIT, planOf, publicPlan, usedKey } from "@/lib/svPlan";

const RESERVE = `
if redis.call('EXISTS', KEYS[6]) == 1 then return 'ok' end
if ARGV[1] == 'plan' then
  if tonumber(redis.call('GET', KEYS[5]) or '0') >= tonumber(ARGV[7]) then return 'month_used' end
  redis.call('INCR', KEYS[5]) redis.call('EXPIRE', KEYS[5], 7776000)
  redis.call('SET', KEYS[6], cjson.encode({KEYS[5]}))
  return 'ok'
end
if redis.call('EXISTS', KEYS[1]) == 1 then return 'free_used' end
if tonumber(redis.call('GET', KEYS[2]) or '0') >= tonumber(ARGV[4]) then return 'ip' end
if tonumber(redis.call('GET', KEYS[3]) or '0') >= tonumber(ARGV[5]) then return 'domain' end
if tonumber(redis.call('GET', KEYS[7]) or '0') >= tonumber(ARGV[8]) then return 'site_full' end
local ai = ARGV[3] == '1'
if ai and tonumber(redis.call('GET', KEYS[4]) or '0') >= tonumber(ARGV[6]) then return 'ai_full' end
redis.call('SET', KEYS[1], ARGV[2])
redis.call('INCR', KEYS[2]) redis.call('EXPIRE', KEYS[2], 172800)
if redis.call('INCR', KEYS[3]) == 1 then redis.call('EXPIRE', KEYS[3], 2592000) end
redis.call('INCR', KEYS[7]) redis.call('EXPIRE', KEYS[7], 172800)
local held = {KEYS[1], KEYS[2], KEYS[3], KEYS[7]}
if ai then redis.call('INCR', KEYS[4]) redis.call('EXPIRE', KEYS[4], 172800) table.insert(held, KEYS[4]) end
redis.call('SET', KEYS[6], cjson.encode(held))
return 'ok'`;

const RELEASE = `
local h = redis.call('GET', KEYS[1])
if not h then return 0 end
redis.call('DEL', KEYS[1])
for _, k in ipairs(cjson.decode(h)) do
  if string.find(k, ':free:', 1, true) then
    if redis.call('GET', k) == ARGV[1] then redis.call('DEL', k) end
  elseif tonumber(redis.call('GET', k) or '0') > 0 then redis.call('DECR', k) end
end
return 1`;

// Free hosts give every app its own subdomain, so the limit is per subdomain there.
const SHARED = /(^|\.)(vercel\.app|netlify\.app|github\.io|pages\.dev|framer\.website|framer\.app|webflow\.io|lovable\.app|replit\.app|onrender\.com|web\.app|herokuapp\.com|fly\.dev|railway\.app|carrd\.co)$/;
/** The website a free video counts against. */
function siteOf(host: string): string {
  if (SHARED.test(host)) return host;
  const p = host.split(".");
  const two = p.length >= 3 && p[p.length - 1].length === 2 && ["co", "com", "net", "org"].includes(p[p.length - 2]);
  return p.slice(two ? -3 : -2).join(".");
}

const holdKey = (vid: string) => K(`hold:${vid}`);
export const freeLeft = async (uid: string): Promise<0 | 1> => ((await db().exists(K(`free:${uid}`))) ? 0 : 1);

const needPlan = async (uid: string, message: string) =>
  new Fail(402, "need_plan", message, { plan: await publicPlan(uid), freeLeft: await freeLeft(uid) });

/** Takes one video from the month's plan, else the free one. Throws if neither is available. */
export async function reserve(req: Request, uid: string, vid: string, domain: string, ai: boolean) {
  const r = db();
  const plan = await planOf(uid);
  const active = plan && plan.active ? plan : null;
  const keys = [
    K(`free:${uid}`), K(`freeip:${ipHash(req)}:${day()}`), K(`freedom:${siteOf(domain)}`), K(`freeai:${day()}`),
    active ? usedKey(active) : K("used:none"), holdKey(vid), K(`freeall:${day()}`),
  ];
  const aiMax = Number(process.env.FREE_AI_DAILY_MAX || 40);
  const allMax = Number(process.env.FREE_DAILY_MAX || 200);
  const run = async (mode: "plan" | "free") =>
    (await r.eval(RESERVE, keys, [mode, vid, ai ? "1" : "0", "3", "3", String(aiMax), String(LIMIT), String(allMax)])) as string;
  if (active && !active.waiting && (await run("plan")) === "ok") return;
  const res = await run("free");
  if (res === "ok") return;
  if (res === "site_full") throw await needPlan(uid, "Today's free videos are all taken. Try again tomorrow, or get 10 videos a month.");
  if (res === "ai_full") throw await needPlan(uid, "Today's free AI videos are all taken. Pick 2D or 3D motion, or try again tomorrow.");
  if (active?.waiting) throw await needPlan(uid, "This month's 10 videos open once the renewal payment goes through, usually within a couple of hours.");
  if (active) throw await needPlan(uid, "You've used all 10 videos for this month.");
  if (res === "free_used") throw await needPlan(uid, "You've used your free video.");
  throw await needPlan(uid, res === "ip" ? "No more free videos from this network today." : "This website has already had its free videos.");
}

export async function release(uid: string, vid: string) {
  await db().eval(RELEASE, [holdKey(vid)], [vid]);
}
export async function commit(vid: string) {
  await db().del(holdKey(vid));
}
export const scriptAllowed = async (uid: string) => (await bump(K(`scripts:${uid}:${day()}`), 172800)) <= 30;
/** Every free Claude call on the whole site, failed ones too (a failed call gives the video back but still cost money). */
export const siteScriptAllowed = async () =>
  (await bump(K(`scripts:all:${day()}`), 172800)) <= Number(process.env.SCRIPT_DAILY_MAX || 600);

/** The buyer guess on the optional card: cheap, but still a Claude call, so capped per person and for the whole site. */
export const guessAllowed = async (uid: string) =>
  (await bump(K(`guess:${uid}:${day()}`), 172800)) <= 20 &&
  (await bump(K(`guess:all:${day()}`), 172800)) <= Number(process.env.SCRIPT_DAILY_MAX || 600);

// Free users only: a refused or failed Claude call gives the video back, so those have their own small daily limit.
const failKeys = (req: Request, uid: string) => [K(`fails:${uid}:${day()}`), K(`failip:${ipHash(req)}:${day()}`)];
export async function mayFail(req: Request, uid: string): Promise<boolean> {
  const [own, ip] = await Promise.all(failKeys(req, uid).map(async (k) => Number(await db().get(k)) || 0));
  return own < 5 && ip < 10;
}
export async function countFail(req: Request, uid: string) {
  await Promise.all(failKeys(req, uid).map((k) => bump(k, 172800)));
}
