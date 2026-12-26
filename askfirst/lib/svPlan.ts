/** US$99 a month for 10 videos. The plan is read from Stripe (cached 5 minutes), never taken from the browser. */
import { originOf } from "@/lib/config";
import { stripe } from "@/lib/stripe";
import { ENV, Fail, K, MOCK_OK, db, has, real } from "@/lib/sv";
import type { User } from "@/lib/svAccount";

export const LIMIT = 10;
const CENTS = 9900;
const MONTH = 30 * 86400 * 1000;
const CS = /^cs_(test|live)_[A-Za-z0-9]{10,200}$/;

type SubRec = { sub: string; mock?: boolean; start?: number; cancel?: boolean };
/** waiting = a new month has started but its invoice isn't paid yet, so its 10 videos aren't open. */
export type Plan = { sub: string; active: boolean; start: number; end: number; cancelAtEnd: boolean; invoiceUrl?: string; waiting?: boolean };
type Period = { current_period_start?: number; current_period_end?: number };
type Sub = Period & {
  id: string; status: string; cancel_at_period_end?: boolean; cancel_at?: number | null; items?: { data?: Period[] };
  latest_invoice?: { status?: string | null; hosted_invoice_url?: string | null } | string | null;
};
type Session = {
  id: string; mode: string; status?: string; payment_status: string; url?: string | null;
  client_reference_id?: string | null; subscription?: string | null; metadata?: Record<string, string> | null;
};

const getSub = (id: string) => stripe<Sub>("GET", `subscriptions/${encodeURIComponent(id)}`, { "expand[]": "latest_invoice" });
const ended = (s: string) => s === "canceled" || s === "incomplete_expired";
const unpaid = (s: string) => s === "past_due" || s === "unpaid" || s === "incomplete";

async function fromRec(rec: SubRec): Promise<Plan | null> {
  if (rec.mock) {
    if (!MOCK_OK) return null;
    let start = rec.start || Date.now();
    while (start + MONTH < Date.now()) start += MONTH;
    return { sub: rec.sub, active: true, start, end: start + MONTH, cancelAtEnd: Boolean(rec.cancel) };
  }
  const s = await getSub(rec.sub);
  if (ended(s.status)) return null;
  const active = s.status === "active" || s.status === "trialing";
  // Newer Stripe API versions keep the billing period on the subscription item, older ones on the subscription.
  const item = s.items?.data?.[0];
  const start = item?.current_period_start ?? s.current_period_start ?? 0;
  const end = item?.current_period_end ?? s.current_period_end ?? 0;
  if (active && (!start || !end)) return null;
  const last = typeof s.latest_invoice === "object" ? s.latest_invoice : null;
  const invoice = last?.hosted_invoice_url;
  // Stripe keeps a renewal invoice in draft for about an hour before charging it, and the plan stays "active".
  const waiting = active && (last?.status === "draft" || last?.status === "open" || last?.status === "uncollectible");
  return {
    sub: s.id, active, waiting, start: start * 1000, end: end * 1000, cancelAtEnd: Boolean(s.cancel_at_period_end || s.cancel_at),
    invoiceUrl: !active && invoice?.startsWith("https://") ? invoice : undefined,
  };
}

async function load(uid: string): Promise<Plan | null> {
  const r = db();
  const rec = await r.get<SubRec>(K(`sub:${uid}`));
  const plan = rec ? await fromRec(rec) : null;
  if (plan || !has.billing) return plan;
  // Paid but never came back (tab closed): ask Stripe about the checkout we opened. planOf's cache limits how often.
  const openId = await r.get<string>(K(`open:${uid}`));
  // A failure here must not break the page: it is tried again after the cache expires.
  if (!openId || !(await getSession(openId).then((s) => apply(s, uid)).catch(() => false))) return null;
  const fresh = await r.get<SubRec>(K(`sub:${uid}`));
  return fresh ? fromRec(fresh) : null;
}

export async function planOf(uid: string): Promise<Plan | null> {
  const r = db();
  const hit = await r.get<{ p: Plan | null }>(K(`plan:${uid}`));
  if (hit) return hit.p;
  const p = await load(uid);
  // An unpaid plan is re-checked soon, so a paid invoice opens it quickly.
  await r.set(K(`plan:${uid}`), { p }, { ex: p && (!p.active || p.waiting) ? 30 : 300 });
  return p;
}
export const forget = (uid: string) => db().del(K(`plan:${uid}`));
export const usedKey = (p: Plan) => K(`used:${p.sub}:${p.start}`);

export async function publicPlan(uid: string) {
  const p = await planOf(uid);
  if (!p) return null;
  // While waiting for the payment: nothing left, and the next 10 are due from the day the month started.
  const used = p.waiting ? LIMIT : Number(await db().get(usedKey(p))) || 0;
  return {
    active: p.active, used: Math.min(used, LIMIT), limit: LIMIT, renews: new Date(p.waiting ? p.start : p.end).toISOString(),
    cancelAtEnd: p.cancelAtEnd,
    invoiceUrl: p.invoiceUrl,
  };
}

/** Save the subscription from a finished Checkout session of this user. Safe to repeat. */
async function apply(s: Session, uid: string): Promise<boolean> {
  const m = s.metadata || {};
  if (s.mode !== "subscription" || m.sv !== "1" || m.env !== ENV || m.uid !== uid || s.client_reference_id !== uid) return false;
  if (s.status !== "complete" || (s.payment_status !== "paid" && s.payment_status !== "no_payment_required") || !s.subscription) return false;
  if (ended((await getSub(s.subscription)).status)) return false;
  await db().set(K(`sub:${uid}`), { sub: s.subscription } satisfies SubRec);
  // So a different card used to pay a failed renewal is also the one charged the month after.
  await stripe("POST", `subscriptions/${encodeURIComponent(s.subscription)}`, { "payment_settings[save_default_payment_method]": "on_subscription" }).catch(() => {});
  await forget(uid);
  return true;
}
const getSession = (id: string) => stripe<Session>("GET", `checkout/sessions/${id}`);

export async function confirm(user: User, sessionId: string): Promise<"ok" | "not_paid" | "not_yours"> {
  if (!real("billing")) {
    if (sessionId !== `mock_${user.id}`) return "not_yours";
    await db().set(K(`sub:${user.id}`), { sub: `mock_${user.id}`, mock: true, start: Date.now() } satisfies SubRec, { nx: true });
    await forget(user.id);
    return "ok";
  }
  if (!CS.test(sessionId)) return "not_yours";
  const s = await getSession(sessionId);
  if (s.client_reference_id !== user.id || s.metadata?.uid !== user.id) return "not_yours";
  return (await apply(s, user.id)) ? "ok" : "not_paid";
}

const already = () => new Fail(409, "already_subscribed", "You already have a plan. Message our CEO if something looks wrong.");

export async function subscribe(req: Request, user: User): Promise<string> {
  real("script"); // never sell a plan we can't deliver: throws "not_open" in production without the Claude key
  const origin = originOf(req);
  const live = real("billing");
  const r = db();
  const rec = await r.get<SubRec>(K(`sub:${user.id}`));
  if (!live) {
    if (rec) throw already();
    return `${origin}/my?session_id=mock_${user.id}`;
  }
  const lock = K(`buying:${user.id}`);
  if (!(await r.set(lock, "1", { nx: true, ex: 30 }))) throw new Fail(429, "slow_down", "One moment, then try again.");
  try {
    if (rec && !rec.mock && !ended((await getSub(rec.sub)).status)) throw already();
    // Hand out the checkout that is still open, so two tabs can't pay twice.
    const openId = await r.get<string>(K(`open:${user.id}`));
    if (openId) {
      const open = await getSession(openId);
      if (open.status === "open" && open.url) return open.url;
      if (await apply(open, user.id)) throw already();
      // Finished but still being paid: a second checkout could charge twice.
      if (open.status === "complete" && open.subscription && !ended((await getSub(open.subscription)).status)) throw already();
    }
    const s = await stripe<Session>("POST", "checkout/sessions", {
      mode: "subscription",
      // Managed Payments is on for the account, and it does not allow marketing or design services.
      "managed_payments[enabled]": false,
      client_reference_id: user.id,
      customer_email: user.email || undefined,
      "line_items[0][quantity]": 1,
      "line_items[0][price_data][currency]": "usd",
      "line_items[0][price_data][unit_amount]": CENTS,
      "line_items[0][price_data][recurring][interval]": "month",
      "line_items[0][price_data][product_data][name]": "AskFirst: 10 videos a month",
      "metadata[sv]": "1",
      "metadata[uid]": user.id,
      "metadata[env]": ENV,
      "subscription_data[metadata][sv]": "1",
      "subscription_data[metadata][uid]": user.id,
      "subscription_data[metadata][env]": ENV,
      success_url: `${origin}/my?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/my?checkout=cancel`,
    }, `sv-sub2:${ENV}:${user.id}:${rec?.sub || "new"}:${openId || "first"}`);
    if (!s.url) throw new Error("checkout without url");
    await r.set(K(`open:${user.id}`), s.id, { ex: 35 * 86400 });
    await forget(user.id);
    return s.url;
  } finally {
    await r.del(lock).catch(() => {});
  }
}

export async function setCancel(user: User, resume: boolean) {
  const r = db();
  const rec = await r.get<SubRec>(K(`sub:${user.id}`));
  if (!rec) throw new Fail(404, "no_plan", "There is no plan on this account.");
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
