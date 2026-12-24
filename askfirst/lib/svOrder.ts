/** Orders: the idea a customer picked, made by our studio. The first is free per account and website, then 10 a month on the plan. */
import { randomBytes } from "crypto";
import { Fail, K, bump, count, day, db, ipHash, siteUrl, text } from "@/lib/sv";
import type { User } from "@/lib/svAccount";
import { STYLES, conceptName, readIdea, type Brief, type Idea, type Style } from "@/lib/svIdeas";
import { LIMIT, planOf, usedKey } from "@/lib/svPlan";

/** step: 1 order received, 2 animating, 3 final check, 4 ready */
export type Order = Brief & { id: string; uid: string; email: string; created: number; due: number; idea: Idea; note: string; step: number; video?: string };
export const DONE = 4;
const ALL = () => K("orders");
const mine = (uid: string) => K(`orders:${uid}`);
const key = (id: string) => K(`order:${id}`);

export function readBrief(b: Record<string, unknown>): Brief {
  const { url } = siteUrl(b.url);
  const about = text(b.about, 300);
  if (typeof b.style !== "string" || !Object.hasOwn(STYLES, b.style)) throw new Fail(400, "bad_style", "Pick a style.");
  const concept = text(b.concept, 20);
  if (!conceptName(concept)) throw new Fail(400, "bad_concept", "Pick a concept.");
  return { url, about, style: b.style as Style, concept };
}

/** What customers see of their own order. */
export const viewOrder = (o: Order) => ({
  id: o.id, created: o.created, due: o.due, url: o.url, about: o.about, style: o.style, concept: conceptName(o.concept) || "", idea: o.idea, step: o.step, video: o.video,
});

async function read(list: string): Promise<Order[]> {
  const ids = await db().lrange(list, 0, 199);
  const found = ids.length ? await db().mget<(Order | null)[]>(ids.map(key)) : [];
  return found.filter((o): o is Order => Boolean(o));
}
export const ordersOf = (uid: string) => read(mine(uid));
export const allOrders = () => read(ALL());
export const freeLeft = async (uid: string): Promise<0 | 1> => ((await db().exists(K(`freeorder:${uid}`))) ? 0 : 1);

// Free hosts give every app its own subdomain, so there the free one is per subdomain.
const SHARED = /(^|\.)(vercel\.app|netlify\.app|github\.io|pages\.dev|framer\.website|framer\.app|webflow\.io|lovable\.app|replit\.app|onrender\.com|web\.app|herokuapp\.com|fly\.dev|railway\.app|carrd\.co)$/;
function siteOf(url: string): string {
  const host = new URL(url).hostname.replace(/^www\./, "");
  if (SHARED.test(host)) return host;
  const p = host.split(".");
  const two = p.length >= 3 && p[p.length - 1].length === 2 && ["co", "com", "net", "org"].includes(p[p.length - 2]);
  return p.slice(two ? -3 : -2).join(".");
}

const slow = (m: string) => new Fail(429, "slow_down", m);

export async function placeOrder(req: Request, user: User, b: Record<string, unknown>): Promise<Order> {
  const brief = readBrief(b);
  const idea = readIdea(b.idea);
  const r = db();
  const lock = K(`ordering:${user.id}`);
  if (!(await r.set(lock, "1", { nx: true, ex: 20 }))) throw slow("One moment, then try again.");
  try {
    const id = `o_${randomBytes(12).toString("hex")}`;
    const plan = await planOf(user.id);
    if (plan?.waiting) throw new Fail(402, "need_plan", "This month's 10 videos open once the renewal payment goes through, usually within a couple of hours.");
    if (plan?.active) {
      const n = await r.incr(usedKey(plan));
      if (n === 1) await r.expire(usedKey(plan), 7776000);
      if (n > LIMIT) {
        await r.decr(usedKey(plan));
        throw new Fail(402, "need_plan", "You've used all 10 videos for this month.");
      }
    } else {
      if (!(await freeLeft(user.id))) throw new Fail(402, "need_plan", "Your free video is used. Get 10 a month to order more.");
      const site = K(`ordersite:${siteOf(brief.url)}`);
      if (!(await r.set(site, id, { nx: true }))) throw new Fail(402, "need_plan", "This website has already had its free video.");
      const full = (await bump(K(`orderip:${ipHash(req)}:${day()}`), 172800)) > 3 ? "Too many free orders from this network today. Try again tomorrow."
        : (await bump(K(`orderfree:${day()}`), 172800)) > 20 ? "Today's free videos are all taken. Try again tomorrow." : "";
      if (full) {
        await r.del(site);
        throw slow(full);
      }
      await r.set(K(`freeorder:${user.id}`), id);
    }
    const now = Date.now();
    const waiting = (await allOrders()).filter((x) => x.step < DONE).length; // we finish about 5 a day
    const due = now + (3 + Math.floor(waiting / 5)) * 86400000;
    const o: Order = { ...brief, id, uid: user.id, email: user.email, created: now, due, idea, note: text(b.note, 300), step: 1 };
    await r.set(key(id), o);
    await r.lpush(mine(user.id), id);
    await r.lpush(ALL(), id);
    await count("order");
    return o;
  } finally {
    await r.del(lock).catch(() => {});
  }
}

export async function moveOrder(b: Record<string, unknown>): Promise<Order> {
  const id = text(b.id, 40);
  const o = /^o_[0-9a-f]{24}$/.test(id) ? await db().get<Order>(key(id)) : null;
  if (!o) throw new Fail(404, "not_found", "No such order.");
  const step = Number(b.step);
  const video = text(b.video, 500) || o.video;
  if (!Number.isInteger(step) || step < 1 || step > DONE) throw new Fail(400, "bad_step", "step is 1 to 4.");
  if (video && !/^https:\/\/[^\s"'<>]+$/.test(video)) throw new Fail(400, "bad_video", "video is an https link.");
  if (step === DONE && !video) throw new Fail(400, "bad_video", "A finished order needs its video link.");
  const next: Order = { ...o, step, video };
  await db().set(key(id), next);
  return next;
}
