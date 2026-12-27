/** What we sell and what a customer has left. Money is read from Stripe (cached 5 minutes), never taken from the browser. */
import OFFER from "@/public/app/plans.json";
import { originOf } from "@/lib/config";
import { stripe } from "@/lib/stripe";
import { ENV, Fail, K, MOCK_OK, bump, day, db, has, ipHash, real } from "@/lib/sv";
import { emailHash, guestId, keepGuest, newGuest, paidPage, type User } from "@/lib/svAccount";
import { owe } from "@/lib/svTeam";

/** n videos: once, or each month. Prices in US cents. The founding price is for the first customers, the regular one after. All in public/app/plans.json. */
export const PLANS = OFFER.plans;
export type PlanId = keyof typeof PLANS;
export const FOUNDING_PLACES = OFFER.foundingPlaces;
const PAYERS = () => K("payers"); // one entry per paying email
export const founding = async () => (await db().scard(PAYERS())) < FOUNDING_PLACES;

/** A pack bought in the last days comes off the first month: once per customer, and only while that payment is untouched. */
export const CREDIT = OFFER.credit.off;
const CREDIT_TIME = OFFER.credit.days * 86400 * 1000;
const COUPON = `askfirst-pack-${CREDIT}`; // a new amount gets its own coupon
const MONTH = 30 * 86400 * 1000;
const CS = /^cs_(test|live)_[A-Za-z0-9]{10,200}$/;

type SubRec = { sub: string; n?: number; mock?: boolean; start?: number; cancel?: boolean };
/** A bought pack. It never expires; a full refund removes it. */
type Pack = { id: string; n: number; at: number; pi?: string };
/** total = every video this monthly plan has paid for so far, so unused ones roll over. */
export type Plan = { sub: string; n: number; price: number; total: number; active: boolean; end: number; cancelAtEnd: boolean; invoiceUrl?: string; waiting?: boolean };
type Wallet = { sub: Plan | null; packs: Pack[] };
type Period = { current_period_start?: number; current_period_end?: number };
type Sub = Period & {
  id: string; status: string; cancel_at_period_end?: boolean; cancel_at?: number | null; metadata?: Record<string, string> | null;
  items?: { data?: (Period & { price?: { unit_amount?: number | null } })[] };
  latest_invoice?: { status?: string | null; hosted_invoice_url?: string | null } | string | null;
};
type Session = {
  id: string; mode: string; status?: string; payment_status: string; url?: string | null; amount_total?: number | null;
  client_reference_id?: string | null; subscription?: string | null; payment_intent?: string | null;
  customer_details?: { email?: string | null } | null; metadata?: Record<string, string> | null;
};
type Payment = { id: string; status: string; amount: number; currency: string; created?: number; latest_charge?: { refunded?: boolean; amount_refunded?: number; disputed?: boolean } | null };

const getSub = (id: string) => stripe<Sub>("GET", `subscriptions/${encodeURIComponent(id)}`, { "expand[]": "latest_invoice" });
const getPayment = (id: string) => stripe<Payment>("GET", `payment_intents/${encodeURIComponent(id)}`, { "expand[]": "latest_charge" });
const getSession = (id: string) => stripe<Session>("GET", `checkout/sessions/${id}`);
const ended = (s: string) => s === "canceled" || s === "incomplete_expired";
const unpaid = (s: string) => s === "past_due" || s === "unpaid" || s === "incomplete";
/** Videos a month, for a plan that doesn't say: by its price. */
const sizeOf = (cents: number) => Object.values(PLANS).find((p) => p.monthly && (cents === p.founding || cents === p.regular))?.n ?? 10;

async function monthly(rec: SubRec): Promise<Plan | null> {
  if (rec.mock) {
    if (!MOCK_OK) return null;
    const start = rec.start || Date.now();
    const months = 1 + Math.floor((Date.now() - start) / MONTH);
    const n = rec.n || 30;
    return { sub: rec.sub, n, price: 0, total: months * n, active: true, end: start + months * MONTH, cancelAtEnd: Boolean(rec.cancel) };
  }
  const s = await getSub(rec.sub);
  if (ended(s.status)) return null;
  const active = s.status === "active" || s.status === "trialing";
  // Newer Stripe API versions keep the billing period on the subscription item, older ones on the subscription.
  const item = s.items?.data?.[0];
  const price = item?.price?.unit_amount ?? 0;
  const n = Number(s.metadata?.videos) || rec.n || sizeOf(price);
  // Each paid month adds its videos. A renewal not paid yet has added nothing, and what was paid for before stays usable.
  const { data } = await stripe<{ data: { billing_reason?: string }[] }>("GET", "invoices", { subscription: rec.sub, status: "paid", limit: 100 });
  const months = data.filter((i) => i.billing_reason === "subscription_create" || i.billing_reason === "subscription_cycle").length;
  const last = typeof s.latest_invoice === "object" ? s.latest_invoice : null;
  const invoice = last?.hosted_invoice_url;
  // Stripe keeps a renewal invoice in draft for about an hour before charging it, and the plan stays "active".
  const waiting = active && (last?.status === "draft" || last?.status === "open" || last?.status === "uncollectible");
  return {
    sub: s.id, n, price, total: months * n, active, waiting, end: (item?.current_period_end ?? s.current_period_end ?? 0) * 1000,
    cancelAtEnd: Boolean(s.cancel_at_period_end || s.cancel_at), invoiceUrl: !active && invoice?.startsWith("https://") ? invoice : undefined,
  };
}

async function packsOf(uid: string): Promise<Pack[]> {
  const all = Object.values((await db().hgetall<Record<string, Pack>>(K(`packs:${uid}`))) || {});
  const kept = await Promise.all(all.map(async (p) => (p.pi && (await getPayment(p.pi)).latest_charge?.refunded ? null : p)));
  return kept.filter((p): p is Pack => Boolean(p)).sort((a, b) => a.at - b.at);
}

async function load(uid: string): Promise<Wallet> {
  const r = db();
  // Paid but never came back (tab closed): ask Stripe about the checkout we opened. walletOf's cache limits how often.
  const openId = has.billing ? await r.get<string>(K(`open:${uid}`)) : null;
  // A failure here must not break the page: it is tried again after the cache expires.
  if (openId) await getSession(openId).then((s) => apply(s, uid)).catch(() => false);
  const rec = await r.get<SubRec>(K(`sub:${uid}`));
  const sub = rec ? await monthly(rec) : null;
  if (rec && !sub) await release(uid);
  else if (sub) await hold(planOf(sub.n), uid, sub.sub); // also covers a change we made in Stripe by hand
  return { sub, packs: await packsOf(uid) };
}

export async function walletOf(uid: string): Promise<Wallet> {
  const r = db();
  const hit = await r.get<{ w: Wallet }>(K(`wallet:${uid}`));
  if (hit) return hit.w;
  const w = await load(uid);
  // An unpaid plan is re-checked soon, so a paid invoice opens it quickly.
  await r.set(K(`wallet:${uid}`), { w }, { ex: w.sub && (!w.sub.active || w.sub.waiting) ? 30 : 300 });
  return w;
}
export const forget = (uid: string) => db().del(K(`wallet:${uid}`));

/** Where videos come from, in the order they are used: the monthly plan first (it ends with the plan), then packs. */
export async function sources(uid: string): Promise<{ plan: Plan | null; list: { key: string; left: number; total: number }[] }> {
  const w = await walletOf(uid);
  const all = [...(w.sub ? [{ id: w.sub.sub, total: w.sub.total }] : []), ...w.packs.map((p) => ({ id: p.id, total: p.n }))];
  const used = all.length ? await db().mget<(number | null)[]>(all.map((a) => K(`used:${a.id}`))) : [];
  return { plan: w.sub, list: all.map((a, i) => ({ key: K(`used:${a.id}`), total: a.total, left: Math.max(0, a.total - (Number(used[i]) || 0)) })) };
}

/** For their page: null if they never bought anything that still counts. */
export async function publicPlan(uid: string) {
  const { plan: p, list } = await sources(uid);
  if (!list.length) return null;
  return {
    left: list.reduce((n, s) => n + s.left, 0),
    single: list.every((s) => s.total === 1) || undefined, // only one-more videos: no numbers reading
    sub: p ? {
      n: p.n, price: p.price || undefined, active: p.active, waiting: p.waiting, cancelAtEnd: p.cancelAtEnd, invoiceUrl: p.invoiceUrl,
      renews: new Date(p.end).toISOString(),
    } : undefined,
  };
}

/* ---- bundles with limited places (We Run It) ---- */
type Seat = { sub?: string; session?: string; until: number };
const HOLD = 31 * 60000; // Stripe checkouts live 30 minutes at least
const SEATS = (plan: PlanId) => K(`seats:${plan}`);
const placesOf = (plan: PlanId) => (PLANS[plan] as { places?: number }).places;
const limited = () => (Object.keys(PLANS) as PlanId[]).filter((p) => placesOf(p));
/** The bundle of a monthly plan, by its videos a month. */
export const planOf = (n: number) => (Object.keys(PLANS) as PlanId[]).find((p) => PLANS[p].monthly && PLANS[p].n === n);

/** Places in use, not counting this customer: plans that run, and checkouts still open. */
async function taken(plan: PlanId, uid?: string): Promise<number> {
  const r = db();
  const all = (await r.hgetall<Record<string, Seat>>(SEATS(plan))) || {};
  // Ask Stripe about running plans at most every 5 minutes: a plan that ended frees its place.
  const recheck = Boolean(await r.set(K(`seatcheck:${plan}`), 1, { nx: true, ex: 300 }));
  let n = 0;
  for (const [who, s] of Object.entries(all)) {
    if (who === uid) continue;
    let keep = true;
    if (s.sub) keep = !recheck || !real("billing") || !s.sub.startsWith("sub_") || !ended((await getSub(s.sub)).status);
    else if (Date.now() > s.until) keep = Boolean(s.session && real("billing") && (await apply(await getSession(s.session), who)));
    if (keep) n++;
    else await r.hdel(SEATS(plan), who);
  }
  return n;
}
/** Which limited bundles have no place left for this person. */
export async function fullPlans(uid?: string): Promise<PlanId[]> {
  const out: PlanId[] = [];
  for (const p of limited()) if ((await taken(p, uid)) >= (placesOf(p) as number)) out.push(p);
  return out;
}
export const places = async () => Promise.all(limited().map(async (p) => ({ name: PLANS[p].name, taken: await taken(p), of: placesOf(p) })));
const full = () => new Fail(409, "full", "All places are taken right now. Join the waiting list.");
/** Keep a place while they pay. One at a time, so two people can't get the last one. */
async function reserve(plan: PlanId, uid: string): Promise<number> {
  const r = db();
  const lock = K(`seatlock:${plan}`);
  if (!(await r.set(lock, "1", { nx: true, ex: 30 }))) throw new Fail(429, "slow_down", "One moment, then try again.");
  try {
    if ((await taken(plan, uid)) >= (placesOf(plan) as number)) throw full();
    const until = Math.ceil((Date.now() + HOLD) / 300000) * 300000; // whole 5 minutes, so a retry asks Stripe for the same thing
    const old = (await r.hgetall<Record<string, Seat>>(SEATS(plan)))?.[uid];
    await r.hset(SEATS(plan), { [uid]: { session: old?.session, until } satisfies Seat });
    return until;
  } finally {
    await r.del(lock).catch(() => {});
  }
}
const hold = async (plan: PlanId | undefined, uid: string, sub: string) => {
  if (plan && placesOf(plan)) await db().hset(SEATS(plan), { [uid]: { sub, until: 0 } satisfies Seat });
};
const release = async (uid: string) => {
  for (const p of limited()) await db().hdel(SEATS(p), uid);
};

const creditKeys = (user: { id: string; email: string }) => [K(`credit:${user.id}`), ...(user.email ? [K(`credit:mail:${emailHash(user.email.trim().toLowerCase())}`)] : [])];

/** The pack that would come off a first month now, or null: never had a plan or this before, bought in the last 14 days, not refunded, not even in part. */
async function creditPack(user: { id: string; email: string }): Promise<{ id: string; until: number } | null> {
  const r = db();
  if (await r.get(K(`sub:${user.id}`))) return null;
  for (const k of creditKeys(user)) if (await r.get(k)) return null;
  const packs = Object.values((await r.hgetall<Record<string, Pack>>(K(`packs:${user.id}`))) || {});
  for (const p of packs.filter((x) => x.n >= PLANS.pack10.n && Date.now() - x.at < CREDIT_TIME).sort((a, b) => b.at - a.at)) {
    if (!real("billing")) return { id: p.id, until: p.at + CREDIT_TIME };
    if (!p.pi) continue;
    const pay = await getPayment(p.pi);
    const charge = pay.latest_charge;
    const until = (pay.created ? pay.created * 1000 : p.at) + CREDIT_TIME;
    if (pay.status === "succeeded" && pay.amount >= CREDIT && charge && !charge.refunded && !charge.amount_refunded && !charge.disputed && Date.now() < until) return { id: p.id, until };
  }
  return null;
}
/** For their page. */
export async function packCredit(user: { id: string; email: string }) {
  const c = await creditPack(user);
  return c ? { off: CREDIT, until: new Date(c.until).toISOString() } : null;
}
/** Used up, for good. Also written on the pack's payment, which is where a refund gets made. */
async function spendCredit(user: { id: string; email: string }, pack: string) {
  const r = db();
  for (const k of creditKeys(user)) await r.set(k, pack);
  const pi = (await r.hgetall<Record<string, Pack>>(K(`packs:${user.id}`)))?.[pack]?.pi;
  if (pi) await stripe("POST", `payment_intents/${encodeURIComponent(pi)}`, { "metadata[credited]": "US$90 came off a monthly plan. Refund this pack only together with that first month." }).catch(() => {});
}
/** For our order list: a warning on an account whose US$90 is used. */
export async function creditNote(uid: string): Promise<string | undefined> {
  const r = db();
  const pack = await r.get<string>(K(`credit:${uid}`));
  if (!pack) return undefined;
  const pi = (await r.hgetall<Record<string, Pack>>(K(`packs:${uid}`)))?.[pack]?.pi;
  const charge = pi && real("billing") ? (await getPayment(pi)).latest_charge : null;
  return charge?.refunded || charge?.amount_refunded
    ? "GOT US$90 TWICE: their pack was refunded after it came off a monthly plan. Check in Stripe."
    : "Their US$90 came off a monthly plan: refund the pack only together with that first month.";
}

/** A paying customer takes one of the founding places (once, however often they buy). */
const paying = (email: string) => (email ? db().sadd(PAYERS(), emailHash(email.trim().toLowerCase())) : null);

/** Save what a finished Checkout session of this user bought. Safe to repeat. */
async function apply(s: Session, uid: string): Promise<boolean> {
  const m = s.metadata || {};
  if (m.sv !== "1" || m.env !== ENV || m.uid !== uid || s.client_reference_id !== uid) return false;
  if (s.status !== "complete" || (s.payment_status !== "paid" && s.payment_status !== "no_payment_required")) return false;
  const r = db();
  const bought = m.plan && Object.prototype.hasOwnProperty.call(PLANS, m.plan) ? (m.plan as PlanId) : s.mode === "payment" ? "pack10" : undefined;
  if (s.mode === "payment") {
    const pi = s.payment_intent || undefined;
    // Keyed by the checkout: the return page and every repeated Stripe message write the same pack.
    await r.hset(K(`packs:${uid}`), { [s.id]: { id: s.id, n: PLANS[bought ?? "pack10"].n, at: Date.now(), pi } satisfies Pack });
    if (pi) await r.set(K(`linked:${pi}`), uid);
  } else {
    if (!s.subscription || ended((await getSub(s.subscription)).status)) return false;
    await r.set(K(`sub:${uid}`), { sub: s.subscription } satisfies SubRec);
    await r.set(K(`linked:${s.subscription}`), uid);
    if (m.credit) await spendCredit({ id: uid, email: s.customer_details?.email || "" }, m.credit);
    // So a different card used to pay a failed renewal is also the one charged the month after.
    await stripe("POST", `subscriptions/${encodeURIComponent(s.subscription)}`, { "payment_settings[save_default_payment_method]": "on_subscription" }).catch(() => {});
  }
  if (s.subscription) await hold(bought, uid, s.subscription);
  if (bought) await owe(uid, s.customer_details?.email || "", bought);
  if (bought !== "one") await paying(s.customer_details?.email || ""); // one more video doesn't take a founding place
  await paidPage(uid);
  await r.del(K(`open:${uid}`));
  await forget(uid);
  return true;
}

export async function confirm(user: User, sessionId: string): Promise<"ok" | "not_paid" | "not_yours"> {
  if (!real("billing")) {
    const plan = sessionId.split("_")[1] as PlanId;
    if (sessionId !== `mock_${plan}_${user.id}` || !(plan in PLANS)) return "not_yours";
    if (PLANS[plan].monthly) {
      if ((await fullPlans(user.id)).includes(plan)) throw full();
      await hold(plan, user.id, sessionId);
      const credit = await creditPack(user);
      if (credit) await spendCredit(user, credit.id);
      await db().set(K(`sub:${user.id}`), { sub: sessionId, n: PLANS[plan].n, mock: true, start: Date.now() } satisfies SubRec, { nx: true });
    } else await db().hset(K(`packs:${user.id}`), { [sessionId]: { id: sessionId, n: PLANS[plan].n, at: Date.now() } satisfies Pack });
    await owe(user.id, user.email, plan);
    if (plan !== "one") await paying(user.email);
    await forget(user.id);
    return "ok";
  }
  if (!CS.test(sessionId)) return "not_yours";
  const s = await getSession(sessionId);
  if (s.client_reference_id !== user.id || s.metadata?.uid !== user.id) return "not_yours";
  return (await apply(s, user.id)) ? "ok" : "not_paid";
}

const already = () => new Fail(409, "already_subscribed", "You already have a monthly plan. Message our CEO to change it.");

/** Buying before any order: Starter or Growth only. The email they type makes their page. */
const BUY_NOW = ["pack10", "m30"];
export async function buyer(req: Request, email: unknown, plan: unknown): Promise<User> {
  const id = String(plan) as PlanId;
  if (!email || !BUY_NOW.includes(id)) throw new Fail(401, "login", "Please log in first.");
  real("script"); // no account for something we can't sell
  const user = newGuest(email);
  if ((await bump(K(`buys:${ipHash(req)}:${day()}`), 172800)) > 10) throw new Fail(429, "slow_down", "Too many tries today. Message our CEO.");
  // Lost their private link and buying Growth again would be charged twice.
  const old = PLANS[id].monthly ? await guestId(user.email) : null;
  if (old && (await walletOf(old)).sub) throw new Fail(409, "already_subscribed", "That email already has a monthly plan. Open your private link, or message our CEO.");
  await keepGuest(user);
  return user;
}

export async function subscribe(req: Request, user: User, planId: unknown): Promise<string> {
  const id = String(planId) as PlanId;
  if (!Object.prototype.hasOwnProperty.call(PLANS, id)) throw new Fail(400, "no_plan", "Pick one of the plans first.");
  const plan = PLANS[id];
  real("script"); // never sell what we can't deliver: throws "not_open" in production without the Claude key
  const origin = originOf(req);
  const live = real("billing");
  const r = db();
  const rec = await r.get<SubRec>(K(`sub:${user.id}`));
  if (!live) {
    if (rec && plan.monthly) throw already();
    if ((await fullPlans(user.id)).includes(id)) throw full();
    return `${origin}/my?session_id=mock_${id}_${user.id}`;
  }
  const lock = K(`buying:${user.id}`);
  if (!(await r.set(lock, "1", { nx: true, ex: 30 }))) throw new Fail(429, "slow_down", "One moment, then try again.");
  try {
    if (plan.monthly && rec && !rec.mock && !ended((await getSub(rec.sub)).status)) throw already();
    const founder = await founding();
    const cents = founder ? plan.founding : plan.regular;
    const credit = plan.monthly ? await creditPack(user) : null;
    const due = cents - (credit ? CREDIT : 0); // what they pay today
    // A limited bundle keeps a place while they pay; choosing another one gives it back.
    let until = 0;
    if (placesOf(id)) until = await reserve(id, user.id);
    else if (plan.monthly) await release(user.id);
    // One open checkout at a time, so two tabs can't pay twice.
    const openId = await r.get<string>(K(`open:${user.id}`));
    if (openId) {
      const open = await getSession(openId);
      if (open.status === "open") {
        if (open.url && open.metadata?.plan === id && open.amount_total === due) return open.url;
        await stripe("POST", `checkout/sessions/${openId}/expire`);
      } else if (open.status === "complete") {
        if (await apply(open, user.id)) throw new Fail(409, "just_paid", "Your last payment went through. Reload this page.");
        // Finished but still being paid: a second checkout could charge twice.
        const waiting = open.subscription ? !ended((await getSub(open.subscription)).status) : open.payment_status === "unpaid";
        if (waiting) throw new Fail(409, "pending", "Your last payment is still being processed.");
      }
    }
    const meta = { sv: "1", uid: user.id, env: ENV, plan: id, videos: String(plan.n), founding: founder ? "1" : "0", credit: credit?.id };
    const on = plan.monthly ? "subscription_data" : "payment_intent_data";
    const packs = Object.keys((await r.hgetall<Record<string, Pack>>(K(`packs:${user.id}`))) || {}).length;
    // A coupon that takes US$90 off one invoice. It is made the first time it is needed.
    if (credit) await stripe("GET", `coupons/${COUPON}`).catch(() => stripe("POST", "coupons", { id: COUPON, amount_off: CREDIT, currency: "usd", duration: "once", name: "Your Starter comes off" }));
    const s = await stripe<Session>("POST", "checkout/sessions", {
      expires_at: until ? until / 1000 : undefined,
      mode: plan.monthly ? "subscription" : "payment",
      "discounts[0][coupon]": credit ? COUPON : undefined,
      // Managed Payments is on for the account, and it does not allow marketing or design services.
      "managed_payments[enabled]": false,
      client_reference_id: user.id,
      customer_email: user.email || undefined,
      "line_items[0][quantity]": 1,
      "line_items[0][price_data][currency]": "usd",
      "line_items[0][price_data][unit_amount]": cents,
      "line_items[0][price_data][recurring][interval]": plan.monthly ? "month" : undefined,
      "line_items[0][price_data][product_data][name]": plan.n === 1 ? "AskFirst: one more video" : `AskFirst ${plan.name}: ${plan.n} videos${plan.monthly ? " a month" : ""}`,
      ...Object.fromEntries(Object.entries(meta).flatMap(([k, v]) => [[`metadata[${k}]`, v], [`${on}[metadata][${k}]`, v]])),
      success_url: `${origin}/my?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/my?checkout=cancel`,
    }, `sv-buy:${ENV}:${user.id}:${id}:${due}:${openId || "first"}:${packs}:${rec?.sub || ""}:${until}`);
    if (!s.url) throw new Error("checkout without url");
    await r.set(K(`open:${user.id}`), s.id, { ex: 35 * 86400 });
    if (until) await r.hset(SEATS(id), { [user.id]: { session: s.id, until } satisfies Seat });
    await forget(user.id);
    return s.url;
  } finally {
    await r.del(lock).catch(() => {});
  }
}

/** The bundles someone has now. */
export async function bundlesOf(uid: string): Promise<PlanId[]> {
  const w = await walletOf(uid);
  const monthlyPlan = w.sub ? planOf(w.sub.n) : undefined;
  return [...(monthlyPlan ? [monthlyPlan] : []), ...(w.packs.some((p) => p.n > 1) ? ["pack10" as const] : [])];
}

/** Our side, for someone who paid through a link we sent in chat: put it on their account. ref = the Stripe payment (pi_) or subscription (sub_). */
export async function addPaid(uid: string, email: string, ref: string): Promise<void> {
  const r = db();
  const owner = await r.get<string>(K(`linked:${ref}`));
  if (owner && owner !== uid) throw new Fail(409, "linked", "That payment is already on another account.");
  if (/^sub_[A-Za-z0-9]{8,200}$/.test(ref)) {
    const s = await getSub(ref);
    if (ended(s.status)) throw new Fail(409, "ended", "That subscription has ended.");
    // A bundle with limited places is sold on the website only (its checkout writes the uid): a chat link would skip the limit.
    const sold = planOf(Number(s.metadata?.videos) || sizeOf(s.items?.data?.[0]?.price?.unit_amount ?? 0));
    if (sold && placesOf(sold) && !s.metadata?.uid) throw new Fail(409, "website_only", `${PLANS[sold].name} is sold on the website only. Refund this payment in Stripe and send them to askfirst.now/#price.`);
    const rec = await r.get<SubRec>(K(`sub:${uid}`));
    if (rec && rec.sub !== ref && !rec.mock && !ended((await getSub(rec.sub)).status)) throw already();
    await r.set(K(`sub:${uid}`), { sub: ref } satisfies SubRec);
    await forget(uid);
    const n = (await walletOf(uid)).sub?.n; // this also takes their place if the bundle is limited
    const bundle = n ? planOf(n) : undefined;
    if (bundle) await owe(uid, email, bundle);
  } else if (/^pi_[A-Za-z0-9]{8,200}$/.test(ref)) {
    const p = await getPayment(ref);
    const price: number[] = [PLANS.pack10.founding, PLANS.pack10.regular];
    if (p.status !== "succeeded" || p.latest_charge?.refunded || p.currency !== "usd" || !price.includes(p.amount)) {
      throw new Fail(409, "not_a_pack", "That is not a paid, unrefunded 10-video payment.");
    }
    // A pack bought on the site is already there under its checkout.
    if (!owner) await r.hset(K(`packs:${uid}`), { [ref]: { id: ref, n: PLANS.pack10.n, at: Date.now(), pi: ref } satisfies Pack });
    await owe(uid, email, "pack10");
  } else throw new Fail(400, "bad_ref", "Give the payment (pi_...) or subscription (sub_...) from Stripe.");
  await r.set(K(`linked:${ref}`), uid);
  await paying(email);
  await forget(uid);
}

export async function setCancel(user: User, resume: boolean) {
  const r = db();
  const rec = await r.get<SubRec>(K(`sub:${user.id}`));
  if (!rec) throw new Fail(404, "no_plan", "There is no monthly plan on this account.");
  // A private link can be passed on. It may cancel, but only we or a logged-in owner may start charges again.
  if (resume && user.guest) throw new Fail(403, "ask_us", "To resume your plan, message our CEO.");
  if (rec.mock) {
    real("billing");
    await r.set(K(`sub:${user.id}`), { ...rec, cancel: !resume });
  } else {
    const { status, latest_invoice: last } = await getSub(rec.sub);
    // A renewal invoice that isn't paid yet is still charged if the plan only ends with the period.
    const due = typeof last === "object" && (last?.status === "draft" || last?.status === "open");
    const path = `subscriptions/${encodeURIComponent(rec.sub)}`;
    if (resume && status !== "active" && status !== "trialing") throw new Fail(409, "no_plan", "This plan can't be resumed. Pay the open invoice or start a new plan.");
    // With a failed payment, end it now: waiting for the period end would leave Stripe retrying the open invoice.
    // Ending it now also stops Stripe collecting a renewal it has not charged yet.
    if (!resume && (unpaid(status) || (due && !ended(status)))) await stripe("DELETE", path);
    else if (!ended(status)) await stripe("POST", path, { cancel_at_period_end: !resume });
  }
  await forget(user.id);
  return publicPlan(user.id);
}

/** Webhook side. Events of another environment are ignored. */
export async function webhook(type: string, obj: Record<string, unknown>) {
  const m = (obj.metadata || {}) as Record<string, string>;
  if (m.env !== ENV || !m.uid || !(await db().get(K(`user:${m.uid}`)))) return;
  if (type.startsWith("customer.subscription.")) await forget(m.uid);
  else if ((type === "checkout.session.completed" || type === "checkout.session.async_payment_succeeded") && typeof obj.id === "string") {
    await apply(await getSession(obj.id), m.uid);
  }
}
