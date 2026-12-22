/** US$99 a month for 10 videos. The plan is read from Stripe (cached 5 minutes), never taken from the browser. */
import { originOf } from "@/lib/config";
import { stripe } from "@/lib/stripe";
import { ENV, Fail, K, MOCK_OK, db, real } from "@/lib/sv";
import type { User } from "@/lib/svAccount";

export const LIMIT = 10;
const CENTS = 9900;
const MONTH = 30 * 86400 * 1000;
const CS = /^cs_(test|live)_[A-Za-z0-9]{10,200}$/;

type SubRec = { sub: string; mock?: boolean; start?: number; cancel?: boolean };
export type Plan = { sub: string; active: boolean; start: number; end: number; cancelAtEnd: boolean };
type Period = { current_period_start?: number; current_period_end?: number };
type Sub = Period & { id: string; status: string; cancel_at_period_end?: boolean; cancel_at?: number | null; items?: { data?: Period[] } };
type Session = {
  id: string; mode: string; status?: string; payment_status: string; url?: string | null;
  client_reference_id?: string | null; subscription?: string | null; metadata?: Record<string, string> | null;
};

const getSub = (id: string) => stripe<Sub>("GET", `subscriptions/${encodeURIComponent(id)}`);
const ended = (s: string) => s === "canceled" || s === "incomplete_expired";

async function load(uid: string): Promise<Plan | null> {
  const rec = await db().get<SubRec>(K(`sub:${uid}`));
  if (!rec) return null;
  if (rec.mock) {
    if (!MOCK_OK) return null;
    let start = rec.start || Date.now();
    while (start + MONTH < Date.now()) start += MONTH;
    return { sub: rec.sub, active: true, start, end: start + MONTH, cancelAtEnd: Boolean(rec.cancel) };
  }
  const s = await getSub(rec.sub);
  if (ended(s.status)) return null;
  // Newer Stripe API versions keep the billing period on the subscription item, older ones on the subscription.
  const item = s.items?.data?.[0];
  const start = item?.current_period_start ?? s.current_period_start;
  const end = item?.current_period_end ?? s.current_period_end;
  if (!start || !end) return null;
  return {
    sub: s.id, active: s.status === "active" || s.status === "trialing", start: start * 1000, end: end * 1000,
    cancelAtEnd: Boolean(s.cancel_at_period_end || s.cancel_at),
  };
}

export async function planOf(uid: string): Promise<Plan | null> {
  const r = db();
  const hit = await r.get<{ p: Plan | null }>(K(`plan:${uid}`));
  if (hit) return hit.p;
  const p = await load(uid);
  await r.set(K(`plan:${uid}`), { p }, { ex: 300 });
  return p;
}
export const forget = (uid: string) => db().del(K(`plan:${uid}`));
export const usedKey = (p: Plan) => K(`used:${p.sub}:${p.start}`);

export async function publicPlan(uid: string) {
  const p = await planOf(uid);
  if (!p) return null;
  const used = Number(await db().get(usedKey(p))) || 0;
  return { active: p.active, used: Math.min(used, LIMIT), limit: LIMIT, renews: new Date(p.end).toISOString(), cancelAtEnd: p.cancelAtEnd };
}

/** Save the subscription from a finished Checkout session of this user. Safe to repeat. */
async function apply(s: Session, uid: string): Promise<boolean> {
  const m = s.metadata || {};
  if (s.mode !== "subscription" || m.sv !== "1" || m.env !== ENV || m.uid !== uid || s.client_reference_id !== uid) return false;
  if (s.status !== "complete" || (s.payment_status !== "paid" && s.payment_status !== "no_payment_required") || !s.subscription) return false;
  if (ended((await getSub(s.subscription)).status)) return false;
  await db().set(K(`sub:${uid}`), { sub: s.subscription } satisfies SubRec);
  await forget(uid);
  return true;
}
const getSession = (id: string) => stripe<Session>("GET", `checkout/sessions/${id}`);

export async function confirm(user: User, sessionId: string): Promise<boolean> {
  if (!real("billing")) {
    if (sessionId !== `mock_${user.id}`) return false;
    await db().set(K(`sub:${user.id}`), { sub: `mock_${user.id}`, mock: true, start: Date.now() } satisfies SubRec, { nx: true });
    await forget(user.id);
    return true;
  }
  if (!CS.test(sessionId)) return false;
  return apply(await getSession(sessionId), user.id);
}

const already = () => new Fail(409, "already_subscribed", "You already have a plan. Email askfirsthelp@gmail.com if something looks wrong.");

export async function subscribe(req: Request, user: User): Promise<string> {
  const origin = originOf(req);
  const live = real("billing");
  const r = db();
  const rec = await r.get<SubRec>(K(`sub:${user.id}`));
  if (!live) {
    if (rec) throw already();
    return `${origin}/create?session_id=mock_${user.id}`;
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
    }
    const s = await stripe<Session>("POST", "checkout/sessions", {
      mode: "subscription",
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
      success_url: `${origin}/create?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/create?checkout=cancel`,
    }, `sv-sub:${ENV}:${user.id}:${rec?.sub || "new"}:${openId || "first"}`);
    if (!s.url) throw new Error("checkout without url");
    await r.set(K(`open:${user.id}`), s.id, { ex: 86400 });
    return s.url;
  } finally {
    await r.del(lock).catch(() => {});
  }
}

export async function setCancel(user: User, resume: boolean) {
  const r = db();
  const rec = await r.get<SubRec>(K(`sub:${user.id}`));
  if (!rec) throw new Fail(404, "no_plan", "There is no plan on this account.");
  if (rec.mock) {
    real("billing");
    await r.set(K(`sub:${user.id}`), { ...rec, cancel: !resume });
  } else {
    await stripe("POST", `subscriptions/${encodeURIComponent(rec.sub)}`, { cancel_at_period_end: !resume });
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
