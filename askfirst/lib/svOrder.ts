/** Orders: the idea a customer picked, drawn by our studio. The first is free per email and website, then they come from what was bought. */
import { randomBytes } from "crypto";
import { Fail, K, bump, count, day, db, ipHash, siteUrl, text } from "@/lib/sv";
import { emailHash, type User } from "@/lib/svAccount";
import { conceptName, readDraft, type Idea, type Style } from "@/lib/svIdeas";
import { sources } from "@/lib/svPlan";
import { setupOf } from "@/lib/svTeam";

/** step: 0 we could not make it (not counted), 1 in line, 2 being made (stage says which part), 3 final check, 4 ready. hand = our team draws it, not the machine. write = the AI was not there, so we write the ideas ourselves. */
export type Order = {
  id: string; uid: string; email: string; guest?: boolean; created: number; due: number; url: string; about: string;
  style: Style | "any"; concept: string; idea: Idea; write?: boolean; note: string; change?: string; step: number; stage?: Stage; hand?: boolean; video?: string; post?: string; run?: Run; paid?: string; first?: boolean; opening?: "A" | "B"; refused?: boolean; character?: boolean; ok?: number; no?: string; posted?: number; single?: boolean;
};
/** A machine has it: which try, its private pass, when it last spoke. solo = we asked for this one order by hand, so nobody's page says the machine is on. */
export type Run = { pass: string; at: number; began: number; tries: number; why?: string; solo?: boolean };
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

export async function findOrder(id: unknown): Promise<Order> {
  const o = await getOrder(id);
  if (!o) throw new Fail(404, "not_found", "No such order.");
  return o;
}

/** What customers see of their own order. Style and format stay with us. */
export const viewOrder = (o: Order) => ({ id: o.id, created: o.created, due: o.due, url: o.url, idea: o.idea, write: o.write, change: o.change, opening: o.opening, counted: Boolean(o.paid) || undefined, refused: o.refused, ok: o.ok, no: o.no, posted: o.posted, post: o.step === DONE ? o.post : undefined, step: o.step, stage: o.stage, hand: o.hand, video: !o.refused && (o.step === DONE || o.change) ? o.video : undefined }); // a film in final check stays with us
export const ourView = ({ run, ...o }: Order) => ({ ...o, tries: run?.tries, why: run?.why, concept: conceptName(o.concept) || o.concept, format: o.concept });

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
/** Their free video was delivered (a redraw of it may be running): only then is one more video sold. */
export async function hadFree(uid: string): Promise<boolean> {
  const o = await getOrder(await db().get(K(`freeorder:${uid}`)));
  return Boolean(o && (o.step === DONE || o.change));
}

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
/** Place in line: oldest first, and the 60-a-month plan ahead of everyone. */
const score = (o: Order) => (o.first ? o.created - 1e13 : o.created);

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
    // What was bought is used first. paid = the counter it came from, so a failed order can give it back.
    const { plan, list } = await sources(user.id);
    const take = async () => {
      for (const source of list.filter((x) => x.left > 0)) {
        if ((await r.incr(source.key)) <= source.total) return source.key;
        await r.decr(source.key);
      }
    };
    const paid = await take();
    if (!paid) {
      const owed = plan && (!plan.active || plan.waiting); // the next videos come with the payment
      const unpaid = plan && !plan.active ? "Your last payment did not go through. Pay the open invoice on your page."
        : "Your next videos open once the renewal payment goes through, usually within a couple of hours.";
      if (!(await freeLeft(user.id))) throw new Fail(402, "need_plan", owed ? unpaid : list.length ? "You have used all your videos for now." : "Your free video is used.");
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
    const single = list.find((x) => x.key === paid)?.total === 1 || undefined; // a one-more video: no own character
    const waiting = (await allOrders()).filter((x) => x.step > 0 && x.step < DONE).length; // we finish about 5 a day
    const due = now + (3 + Math.floor(waiting / 5)) * 86400000;
    const o: Order = {
      id, uid: user.id, email: user.email, guest: user.guest, created: now, due, url, about,
      style: picked?.style ?? "any", concept: picked?.format ?? "any",
      idea: picked ? { title: picked.title, scenes: picked.scenes } : { title: "We write your idea", scenes: [] },
      write: picked ? undefined : true, note: text(b.change, 300), step: 1, paid, single, first: (plan && plan.n >= 60) || undefined,
      // Growth and We Run It: their own cartoon character is in every video.
      character: (plan && paid && !single && plan.n >= 30 && (await setupOf(user.id)).character === "yes") || undefined,
    };
    // Two openings to test (monthly plans): a second video of the same idea, which uses one more.
    const second = b.two && plan && paid ? await take() : undefined;
    const all: Order[] = !second ? [o] : [{ ...o, opening: "A" }, {
      ...o, id: `o_${randomBytes(12).toString("hex")}`, paid: second, opening: "B", created: now + 1,
      note: `Opening B: the same idea, but a different first line and first shot. ${o.note}`.trim(),
    }];
    for (const x of all) {
      await r.set(key(x.id), x);
      await r.lpush(mine(user.id), x.id);
      await r.lpush(ALL(), x.id);
      await r.zadd(LINE(), { score: score(x), member: x.id });
      await count("order");
    }
    return all[0];
  } finally {
    await r.del(lock).catch(() => {});
  }
}

/** An order we could not make gives back what it used: a bought video, or the free one. Once per order. */
async function giveBack(o: Order) {
  const r = db();
  if (!(await r.set(K(`back:${o.id}`), "1", { nx: true }))) return;
  if (o.paid) {
    if (Number(await r.get(o.paid)) > 0) await r.decr(o.paid);
    return;
  }
  if ((await r.get(K(`freeorder:${o.uid}`))) !== o.id) return;
  await r.del(K(`freeorder:${o.uid}`));
  for (const k of [K(`freemail:${emailHash(o.email)}`), K(`ordersite:${siteOf(o.url)}`)]) if ((await r.get(k)) === o.id) await r.del(k);
}

/** Our side: {id, fail: why} when we fail or refuse it, {id, refused: why} when they still don't like it after the redraw (a bought video is given back), {id, step, stage?, video?}, or {id, change} for the one free change they asked for on WhatsApp. ready = it just became ready, so the customer should hear about it. */
export async function moveOrder(b: Record<string, unknown>): Promise<{ order: Order; ready: boolean }> {
  const o = await getOrder(b.id);
  if (!o) throw new Fail(404, "not_found", "No such order.");
  if (o.step === 0) throw new Fail(409, "given_back", "This order was already given back.");
  if (b.posted) {
    // Nothing goes on their accounts without their written consent and their yes to this video.
    if (o.step !== DONE || !o.ok || !(await setupOf(o.uid)).consent) throw new Fail(409, "no_yes", "They have not said yes to this video, or given consent. Do not post it.");
    const order: Order = { ...o, posted: Date.now() };
    await db().set(key(o.id), order);
    return { order, ready: false };
  }
  const fail = text(b.fail, 300);
  if (fail) {
    if (o.step === DONE || o.change) throw new Fail(409, "delivered", "They already have this video. Refund instead.");
    const order: Order = { ...o, step: 0, stage: undefined, video: undefined, run: { pass: "", at: 0, began: 0, tries: o.run?.tries ?? 0, why: fail } };
    await db().set(key(o.id), order);
    await db().zrem(LINE(), o.id);
    await giveBack(o);
    return { order, ready: false };
  }
  const refused = text(b.refused, 300);
  if (refused) {
    if (o.step !== DONE || !o.change) throw new Fail(409, "no_redraw", "Only after their free redraw was delivered.");
    if (!o.paid) throw new Fail(409, "free", "That was the free video: there is nothing to give back.");
    const order: Order = { ...o, step: 0, refused: true, run: { pass: "", at: 0, began: 0, tries: o.run?.tries ?? 0, why: refused } };
    await db().set(key(o.id), order);
    await giveBack(order);
    return { order, ready: false };
  }
  const change = text(b.change, 300);
  if (change) {
    if (o.step !== DONE) throw new Fail(409, "not_ready", "This video is not ready yet.");
    if (o.change) throw new Fail(409, "used", "The free change for this video is used.");
    const order: Order = { ...o, change, step: 2, stage: undefined, hand: true, due: Date.now() + 2 * 86400000, ok: undefined };
    await db().set(key(o.id), order);
    return { order, ready: false };
  }
  if (b.step === undefined && typeof b.post === "string") {
    const words = b.post.trim().slice(0, 2000);
    const order: Order = { ...o, post: words, ok: words === o.post ? o.ok : undefined };
    await db().set(key(o.id), order);
    return { order, ready: false };
  }
  const step = Number(b.step);
  const video = text(b.video, 500) || o.video;
  const post = typeof b.post === "string" ? b.post.trim().slice(0, 2000) : o.post; // the words to post with it
  if (!Number.isInteger(step) || step < 1 || step > DONE) throw new Fail(400, "bad_step", "step is 1 to 4.");
  if (video && !/^https:\/\/[^\s"'<>]+$/.test(video)) throw new Fail(400, "bad_video", "video is an https link.");
  if (step === DONE && !video) throw new Fail(400, "bad_video", "A finished order needs its video link.");
  const same = step === DONE && video === o.video && post === o.post;
  const order: Order = { ...o, step, stage: undefined, hand: step === 1 ? undefined : step === 2 || o.hand, video, post, run: undefined, ok: same ? o.ok : undefined, no: same ? o.no : undefined };
  await db().set(key(o.id), order);
  await (step > 1 ? db().zrem(LINE(), o.id) : db().zadd(LINE(), { score: score(o), member: o.id }));
  return { order, ready: step === DONE && o.step !== DONE };
}

/** We Run It, on their page: {id, yes, video} = post it. {id, change} = change it: the free redraw, or once that is used, do not post. */
export async function answerOrder(uid: string, b: Record<string, unknown>): Promise<Order> {
  const o = await getOrder(b.id);
  if (!o || o.uid !== uid) throw new Fail(404, "not_found", "No such order.");
  if (o.step !== DONE) throw new Fail(409, "not_ready", "This video is not ready yet.");
  if (o.posted) throw new Fail(409, "posted", "We already posted this one. Message our CEO.");
  const change = text(b.change, 300);
  if (change && !o.change) return (await moveOrder({ id: o.id, change })).order;
  if (!change && (!b.yes || b.video !== o.video || b.post !== (o.post ?? ""))) throw new Fail(409, "changed", "This video changed. Reload the page and look again.");
  const order: Order = change ? { ...o, ok: undefined, no: change } : { ...o, ok: Date.now(), no: undefined };
  await db().set(key(o.id), order);
  return order;
}
/** What the customer said about their ready videos that are not posted yet, oldest first. */
export async function saidOf(uid: string): Promise<{ yes: string[]; no: string[] }> {
  const open = (await read(mine(uid))).filter((o) => o.step === DONE && !o.posted).reverse();
  return { yes: open.filter((o) => o.ok).map((o) => o.id), no: open.filter((o) => o.no).map((o) => o.id) };
}

/* ---- the drawing machine ---- */
const CAP = Number(process.env.SV_DAILY_CAP) || 20; // films a day, all machines together
const HELD = () => K("held"); // the orders machines have now, however many machines there are
async function held(): Promise<Order[]> {
  const ids = await db().smembers(HELD());
  return ids.length ? (await db().mget<(Order | null)[]>(ids.map(key))).filter((o): o is Order => Boolean(o)) : [];
}
const QUIET = 15 * 60000; // no word for this long: the machine is gone
const save = (o: Order) => db().set(key(o.id), o);
/** One more try, then a person draws it. ours = not the film's fault (battery, computer off), so it costs no try. */
async function back(o: Order, why: string, ours = false): Promise<Order> {
  const tries = (o.run?.tries ?? 1) - (ours ? 1 : 0);
  const hand = tries > 1 || undefined;
  const next: Order = { ...o, step: hand ? 2 : 1, stage: undefined, hand, run: { pass: "", at: 0, began: 0, tries, why } };
  await save(next);
  if (!hand) await db().zadd(LINE(), { score: score(o), member: o.id });
  return next;
}
const byHand = (o: Order, why: string) => save({ ...o, step: 2, stage: undefined, hand: true, run: { pass: "", at: 0, began: 0, tries: o.run?.tries ?? 0, why } });
const made = async () => Number((await db().get<number>(K(`made:${day()}`))) ?? 0);
/** Where one order stands. Changes nothing. */
export async function standing(id: unknown) {
  const o = await getOrder(id);
  if (!o) throw new Fail(404, "not_found", "No such order.");
  const place = o.step === 1 ? await db().zrank(LINE(), o.id) : null;
  return { step: o.step, hand: o.hand, write: o.write, tries: o.run?.tries ?? 0, why: o.run?.why, place: place == null ? undefined : Number(place) + 1, left: CAP - (await made()) };
}
/** The next order for a machine, already marked as being written, or why there is none. With an id: that order or none, and no other order is touched. */
export async function takeOrder(id?: unknown): Promise<{ order?: Order; why?: string }> {
  const r = db();
  const one = id === undefined ? null : await getOrder(id);
  if (id !== undefined && !one) return { why: "no such order" };
  if (!one) await r.set(K("machine"), Date.now(), { ex: 7 * 86400 });
  for (const o of one ? [one] : await held()) {
    if (o.step !== 2 || !o.run?.pass) await r.srem(HELD(), o.id);
    else if (Date.now() - o.run.at > QUIET) await back(o, "the machine went quiet");
  }
  for (;;) {
    if ((await made()) >= CAP) return { why: "daily cap" };
    const next = one ? one.id : (await r.zrange<string[]>(LINE(), 0, 0))[0];
    if (!next) return { why: "empty" };
    if (!(await r.zrem(LINE(), next))) {
      if (one) return { why: "not in line" };
      continue; // another machine was faster
    }
    const o = await db().get<Order>(key(next));
    if (!o || o.step !== 1) continue;
    if (o.write || o.character) {
      await byHand(o, o.write ? "no idea was picked" : "draw it with their own character");
      continue;
    }
    await bump(K(`made:${day()}`), 172800); // every try counts: each one can cost a Claude call
    const now = Date.now();
    const order: Order = { ...o, step: 2, stage: "write", run: { pass: randomBytes(16).toString("hex"), at: now, began: now, tries: (o.run?.tries ?? 0) + 1, why: o.run?.why, solo: Boolean(one) } };
    await save(order);
    await r.sadd(HELD(), order.id);
    return { order };
  }
}
/** The order this machine holds. A machine that was away too long lost it and gets 409. */
export async function heldOrder(id: unknown, pass: unknown): Promise<Order> {
  const o = await getOrder(id);
  if (!o || o.step !== 2 || !o.run?.pass || o.run.pass !== pass) throw new Fail(409, "not_yours", "This order is not with you any more.");
  return o;
}
export async function report(o: Order, b: { stage?: unknown; fail?: string; ours?: boolean; hand?: string; video?: string }): Promise<void> {
  const r = db();
  const now = Date.now();
  if (!o.run?.solo) await r.set(K("machine"), now, { ex: 7 * 86400 });
  if (b.hand) return void (await byHand(o, b.hand));
  if (b.fail) return void (await back(o, b.fail, b.ours));
  const run = { ...(o.run as Run), at: now };
  if (!b.video) return void (await save({ ...o, stage: STAGES.find((x) => x === b.stage) ?? o.stage, run }));
  await save({ ...o, step: 3, stage: undefined, video: b.video, run: { ...run, pass: "" } });
  await r.lpush(K("took"), Math.round((now - run.began) / 1000));
  await r.ltrim(K("took"), 0, 19);
}
