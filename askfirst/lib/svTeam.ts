/** What a bundle promises besides the videos: what the customer told us, the waiting list, and what we owe them when. All in Redis, so any number of servers and helpers see the same. */
import OFFER from "@/public/app/plans.json";
import { cleanEmail } from "@/lib/config";
import { Fail, K, bump, day, db, ipHash, text } from "@/lib/sv";
import { learnOf } from "@/lib/svLearn";

export type Setup = { instagram?: string; facebook?: string; youtube?: string; competitors?: string[]; character?: "yes" | "no"; consent?: { at: number; text: string } };
type PlanId = keyof typeof OFFER.plans;

const DAY = 86400000;
export const setupOf = async (uid: string): Promise<Setup> => (await db().get<Setup>(K(`setup:${uid}`))) ?? {};
/** Account names, 3 competitors, character yes or no, and their written consent to post. We never ask for a password. */
export async function saveSetup(uid: string, b: Record<string, unknown>): Promise<Setup> {
  const list = Array.isArray(b.competitors) ? b.competitors : [];
  const s: Setup = {
    instagram: text(b.instagram, 100), facebook: text(b.facebook, 200), youtube: text(b.youtube, 200),
    competitors: list.slice(0, 3).map((x) => text(x, 200)).filter(Boolean),
    character: b.character === "yes" || b.character === "no" ? b.character : undefined,
  };
  // Consent: the words they ticked, and when. The same accounts keep the first date; every change is logged.
  const old = await setupOf(uid);
  const names = (x: Setup) => [x.instagram, x.facebook, x.youtube].join("|");
  if (b.consent) s.consent = old.consent && names(old) === names(s) ? old.consent : { at: Date.now(), text: OFFER.consent };
  if (old.consent?.at !== s.consent?.at) await db().lpush(K(`consent:${uid}`), { at: Date.now(), yes: Boolean(s.consent), accounts: names(s), text: s.consent?.text });
  await db().set(K(`setup:${uid}`), s);
  return s;
}

/* ---- the waiting list, for a bundle with limited places ---- */
export type Waiting = { email: string; plan: string; at: number };
const WAIT = () => K("wait");
export async function joinWait(req: Request, email: unknown, plan: unknown): Promise<string> {
  const id = text(plan, 10) as PlanId;
  const to = cleanEmail(email);
  const p = Object.prototype.hasOwnProperty.call(OFFER.plans, id) ? OFFER.plans[id] : null;
  if (!p || !("places" in p)) throw new Fail(400, "no_plan", "That bundle has no waiting list.");
  if (!to) throw new Fail(400, "bad_email", "Please check your email address.");
  if ((await bump(K(`waitip:${ipHash(req)}:${day()}`), 172800)) > 5) throw new Fail(429, "slow_down", "Too many tries today.");
  await db().hsetnx(WAIT(), to, { email: to, plan: id, at: Date.now() } satisfies Waiting);
  return to;
}
export const waiting = async (): Promise<Waiting[]> => Object.values((await db().hgetall<Record<string, Waiting>>(WAIT())) || {}).sort((a, b) => a.at - b.at);
export const waited = async (email: unknown) => db().hdel(WAIT(), cleanEmail(email) || "-");

/* ---- what we owe, and when: one queue ordered by due time ---- */
/** every = days between (0 = once), first = days after buying. */
const ITEMS = {
  replies: { every: 0, first: 3, what: "write ready replies for their comments" },
  review: { every: 0, first: 0, what: "Starter review: read their 10 posts, write what worked and 3 ideas" },
  character: { every: 0, first: 5, what: "build their cartoon character from their logo, they approve it once" },
  numbers: { every: 7, first: 7, what: "read their posts' numbers, write what worked" },
  ideas: { every: 30, first: 3, what: "monthly viral ideas for their niche" },
  makeover: { every: 0, first: 5, what: "profile makeover: photo, bio, cover" },
  story: { every: 30, first: 14, what: "one longer story (45-60 s)" },
  competitors: { every: 30, first: 14, what: "one page on their 3 competitors" },
  posting: { every: 1, first: 3, what: "post today's video on their accounts" },
  comments: { every: 1, first: 3, what: "answer simple comments, pass buyers to them (weekdays)" },
} as const;
type Item = keyof typeof ITEMS;
/** Jobs done on their own accounts: only with their written consent. */
const THEIRS: string[] = ["posting", "comments", "makeover"];
export type Owed = { uid: string; email: string; bundle: string; item: string; due: number; what: string; note?: string; setup: Setup };

const DUE = () => K("due"); // member = uid|item
const done = (uid: string) => K(`done:${uid}`);
const every = (plan: PlanId, item: Item) => (item === "numbers" ? (OFFER.plans[plan] as { numbersEvery?: number }).numbersEvery ?? 7 : ITEMS[item].every);

/** Called when they buy. Safe to repeat: what is already waiting keeps its date, and what was done once stays done. */
export async function owe(uid: string, email: string, plan: PlanId) {
  const r = db();
  if (email) await r.set(K(`buyer:${uid}`), { email });
  const did = (await r.hgetall<Record<string, number>>(done(uid))) || {};
  for (const item of OFFER.plans[plan].owes as Item[]) {
    if (ITEMS[item].every === 0 && did[item]) continue;
    const first = item === "numbers" ? every(plan, item) : ITEMS[item].first;
    await r.zadd(DUE(), { nx: true }, { score: Date.now() + first * DAY, member: `${uid}|${item}` });
  }
}

/** We did it. A repeating job comes back; a once-only job is gone. held = the bundles they have now. */
export async function markDone(uid: string, item: unknown, held: string[]): Promise<void> {
  const id = text(item, 20) as Item;
  if (!Object.prototype.hasOwnProperty.call(ITEMS, id)) throw new Fail(400, "bad_item", "One of: " + Object.keys(ITEMS).join(", ") + ".");
  const r = db();
  await r.hset(done(uid), { [id]: Date.now() });
  const plan = (held.find((p) => (OFFER.plans[p as PlanId].owes as string[]).includes(id)) ?? "") as PlanId;
  const days = plan ? every(plan, id) : 0;
  if (!days) return void (await r.zrem(DUE(), `${uid}|${id}`));
  let next = Date.now() + days * DAY;
  while (id === "comments" && [0, 6].includes(new Date(next + 7 * 3600000).getUTCDay())) next += DAY; // weekdays, Vietnam time
  await r.zadd(DUE(), { score: next, member: `${uid}|${id}` });
}

/** The next 200 jobs, the most overdue first. bundles = what a customer has now; what has ended drops off. said = their yes or no on ready videos. */
export async function owed(bundles: (uid: string) => Promise<string[]>, said: (uid: string) => Promise<{ yes: string[]; no: string[] }>): Promise<Owed[]> {
  const r = db();
  const members = await r.zrange<string[]>(DUE(), 0, 199);
  const out: Owed[] = [];
  const seen: Record<string, { email: string; held: string[]; setup: Setup; posts: number }> = {};
  for (const member of members) {
    const [uid, item] = member.split("|") as [string, Item];
    seen[uid] ??= {
      email: (await r.get<{ email: string }>(K(`buyer:${uid}`)))?.email ?? "", held: await bundles(uid),
      setup: await setupOf(uid), posts: (await learnOf(uid)).posts.length,
    };
    const c = seen[uid];
    const plan = c.held.find((p) => (OFFER.plans[p as PlanId].owes as string[]).includes(item)) as PlanId | undefined;
    // A monthly plan reads numbers all the time, so the once-only Starter review is covered.
    if (!plan || (item === "review" && c.held.length > 1) || (item === "character" && c.setup.character === "no")) {
      await r.zrem(DUE(), member);
      continue;
    }
    const note = item === "review" && c.posts < 10 ? `waiting for 10 posts (${c.posts} of 10)`
      : item === "character" && !c.setup.character ? "they have not said yes or no yet"
      : THEIRS.includes(item) && !c.setup.consent ? "no written consent yet: touch nothing on their accounts"
      : THEIRS.includes(item) && !(c.setup.instagram || c.setup.facebook || c.setup.youtube) ? "they have not given their accounts yet"
      : item === "posting" ? await said(uid).then((v) => (v.yes.length ? `post only these, they said yes: ${v.yes.join(" ")}` : "no video has their yes: post nothing") + (v.no.length ? ` | said no after the redraw: ${v.no.join(" ")}` : ""))
      : item === "competitors" && !c.setup.competitors?.length ? "they have not named competitors yet" : undefined;
    const score = await r.zscore(DUE(), member);
    out.push({ uid, email: c.email, bundle: OFFER.plans[plan].name, item, due: Number(score), what: ITEMS[item].what, note, setup: c.setup });
  }
  return out;
}
