/** Orders: the idea a customer picked, drawn by our studio. The first is free per email and website, then 10 a month on the plan. */
import { randomBytes } from "crypto";
import { Fail, K, bump, count, day, db, ipHash, siteUrl, text } from "@/lib/sv";
import { emailHash, type User } from "@/lib/svAccount";
import { conceptName, readDraft, type Idea, type Style } from "@/lib/svIdeas";
import { LIMIT, planOf, usedKey } from "@/lib/svPlan";

/** step: 1 in line, 2 being made (stage says which part), 3 final check, 4 ready. hand = our team draws it, not the machine. write = the AI was not there, so we write the ideas ourselves. */
export type Order = {
  id: string; uid: string; email: string; guest?: boolean; created: number; due: number; url: string; about: string;
  style: Style | "any"; concept: string; idea: Idea; write?: boolean; note: string; change?: string; step: number; stage?: Stage; hand?: boolean; video?: string;
};
const STAGES = ["write", "voice", "draw"] as const;
export type Stage = (typeof STAGES)[number];
export const DONE = 4;
const ALL = () => K("orders");
const mine = (uid: string) => K(`orders:${uid}`);
/** Who is waiting, oldest first. Whoever draws, a person or a machine, takes from here. */
const LINE = () => K("line");
const key = (id: string) => K(`order:${id}`);
const getOrder = async (raw: unknown): Promise<Order | null> => {
  const id = text(raw, 40);
  return /^o_[0-9a-f]{24}$/.test(id) ? db().get<Order>(key(id)) : null;
};

/** What customers see of their own order. Style and format stay with us. */
export const viewOrder = (o: Order) => ({ id: o.id, created: o.created, due: o.due, url: o.url, idea: o.idea, write: o.write, change: o.change, step: o.step, stage: o.stage, hand: o.hand, video: o.video });
export const ourView = (o: Order) => ({ ...o, concept: conceptName(o.concept) || o.concept, format: o.concept });

async function read(list: string): Promise<Order[]> {
  const ids = await db().lrange(list, 0, 199);
  const found = ids.length ? await db().mget<(Order | null)[]>(ids.map(key)) : [];
  return found.filter((o): o is Order => Boolean(o));
}
/** The customer's page: their orders with the real place in line. machine = is the drawing machine awake (null: there is none, we draw by hand); minutes = the middle one of the last measured jobs. */
export async function queueOf(uid: string) {
  const r = db();
  const orders = await read(mine(uid));
  const [seen, took, ...places] = await Promise.all([r.get<number>(K("machine")), r.lrange<number>(K("took"), 0, 19), ...orders.map((o) => (o.step === 1 ? r.zrank(LINE(), o.id) : null))]);
  const sorted = took.map(Number).sort((a, b) => a - b);
  return {
    orders: orders.map((o, i) => ({ ...viewOrder(o), place: places[i] == null ? undefined : Number(places[i]) + 1 })),
    machine: seen ? Date.now() - Number(seen) < 300000 : null,
    minutes: sorted.length > 2 ? Math.ceil(sorted[sorted.length >> 1] / 60) : undefined,
  };
}
export const allOrders = () => read(ALL());
export const freeLeft = async (uid: string): Promise<0 | 1> => ((await db().exists(K(`freeorder:${uid}`))) ? 0 : 1);

// Free hosts give every app its own subdomain, so there the free one is per subdomain.
const SHARED = /(^|\.)(vercel\.app|netlify\.app|github\.io|pages\.dev|framer\.website|framer\.app|webflow\.io|lovable\.app|replit\.app|onrender\.com|web\.app|herokuapp\.com|fly\.dev|railway\.app|carrd\.co)$/;
function siteOf(url: string): string {
  const host = new URL(url).hostname.replace(/\.+$/, "").replace(/^www\./, "");
  if (SHARED.test(host)) return host;
  const p = host.split(".");
  const two = p.length >= 3 && p[p.length - 1].length === 2 && ["co", "com", "net", "org"].includes(p[p.length - 2]);
  return p.slice(two ? -3 : -2).join(".");
}

const slow = (m: string) => new Fail(429, "slow_down", m);

/** b: {brief, pick, change} from the ideas, or {url, about} when we are to write them. */
export async function placeOrder(req: Request, user: User, b: Record<string, unknown>): Promise<Order> {
  const draft = b.brief ? await readDraft(b.brief) : null;
  if (b.brief && !draft) throw new Fail(410, "stale", "Those ideas are too old. Ask for new ones.");
  const picked = draft ? draft.ideas[Number(b.pick)] : null;
  if (draft && !picked) throw new Fail(400, "no_idea", "Pick one of the ideas first.");
  const url = draft ? draft.url : siteUrl(b.url).url;
  const about = draft ? draft.about : text(b.about, 300);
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
      if (!(await freeLeft(user.id))) throw new Fail(402, "need_plan", "Your free video is used.");
      const site = K(`ordersite:${siteOf(url)}`);
      const mail = K(`freemail:${emailHash(user.email)}`);
      if (!(await r.set(site, id, { nx: true }))) throw new Fail(402, "need_plan", "This website already had its free video.");
      if (!(await r.set(mail, id, { nx: true }))) {
        await r.del(site);
        throw new Fail(402, "need_plan", "This email already had its free video.");
      }
      const full = (await bump(K(`orderip:${ipHash(req)}:${day()}`), 172800)) > 3 ? "Too many free orders from this network today."
        : (await bump(K(`orderfree:${day()}`), 172800)) > 20 ? "Today's free videos are all taken." : "";
      if (full) {
        await r.del(site);
        await r.del(mail);
        throw slow(full);
      }
      await r.set(K(`freeorder:${user.id}`), id);
    }
    const now = Date.now();
    const waiting = (await allOrders()).filter((x) => x.step < DONE).length; // we finish about 5 a day
    const due = now + (3 + Math.floor(waiting / 5)) * 86400000;
    const o: Order = {
      id, uid: user.id, email: user.email, guest: user.guest, created: now, due, url, about,
      style: picked?.style ?? "any", concept: picked?.format ?? "any",
      idea: picked ? { title: picked.title, scenes: picked.scenes } : { title: "We write your idea", scenes: [] },
      write: picked ? undefined : true, note: text(b.change, 300), step: 1,
    };
    await r.set(key(id), o);
    await r.lpush(mine(user.id), id);
    await r.lpush(ALL(), id);
    await r.zadd(LINE(), { score: now, member: id });
    await count("order");
    return o;
  } finally {
    await r.del(lock).catch(() => {});
  }
}

/** Our side: {id, step, stage?, video?}, or {id, change} for the one free change they asked for on WhatsApp. ready = it just became ready, so the customer should hear about it. */
export async function moveOrder(b: Record<string, unknown>): Promise<{ order: Order; ready: boolean }> {
  const o = await getOrder(b.id);
  if (!o) throw new Fail(404, "not_found", "No such order.");
  const change = text(b.change, 300);
  if (change) {
    if (o.step !== DONE) throw new Fail(409, "not_ready", "This video is not ready yet.");
    if (o.change) throw new Fail(409, "used", "The free change for this video is used.");
    const order: Order = { ...o, change, step: 2, stage: undefined, hand: true, due: Date.now() + 2 * 86400000 };
    await db().set(key(o.id), order);
    return { order, ready: false };
  }
  const step = Number(b.step);
  const video = text(b.video, 500) || o.video;
  if (!Number.isInteger(step) || step < 1 || step > DONE) throw new Fail(400, "bad_step", "step is 1 to 4.");
  if (video && !/^https:\/\/[^\s"'<>]+$/.test(video)) throw new Fail(400, "bad_video", "video is an https link.");
  if (step === DONE && !video) throw new Fail(400, "bad_video", "A finished order needs its video link.");
  const order: Order = { ...o, step, stage: step === 2 ? STAGES.find((x) => x === b.stage) : undefined, video };
  await db().set(key(o.id), order);
  await (step > 1 ? db().zrem(LINE(), o.id) : db().zadd(LINE(), { score: o.created, member: o.id }));
  return { order, ready: step === DONE && o.step !== DONE };
}
