import { getStore, today } from "./store";
import { config } from "./config";

export interface User {
  email: string;
  name?: string;
  created: string;
  via: string; // "google" | "email"
  customerId?: string;
  subscriptionId?: string;
  status?: string; // Stripe subscription status
  trialEnd?: number; // seconds
  plan?: string; // "month" | "year"
  tier?: string; // "solo" | "family" (missing for early subscribers)
  syncedAt?: number; // ms: last time the subscription was read from Stripe
}

const RESYNC_MS = 6 * 60 * 60 * 1000;

/** The saved user record, exactly as stored (no Stripe refresh). */
export async function getUserRaw(email: string): Promise<User | null> {
  const raw = (await getStore().hgetall("users"))[email];
  return raw ? (raw as unknown as User) : null;
}

export async function getUser(email: string): Promise<User | null> {
  const u = await getUserRaw(email);
  if (!u) return null;
  // Self-healing: re-read the subscription from Stripe every few hours, so cancellations,
  // failed payments and trial endings show up even if a webhook was missed or isn't set up.
  if (config.billing && u.subscriptionId && Date.now() - (Number(u.syncedAt) || 0) > RESYNC_MS) {
    const { refreshSubscription } = await import("./billing");
    return (await refreshSubscription(u)) ?? u;
  }
  return u;
}

export async function saveUser(u: User): Promise<void> {
  await getStore().hset("users", u.email, { ...u });
}

/** Create the user on first sign-in, and count it as a signup. */
export async function signIn(email: string, via: string, name?: string, visitorId?: string): Promise<User> {
  const store = getStore();
  let u = await getUserRaw(email);
  if (!u) {
    u = { email, via, name, created: today() };
    await saveUser(u);
    await store.incr("users:total");
  }
  const signups = await store.hgetall("signups");
  if (!signups[email]) {
    await store.hset("signups", email, { who: "account", source: via, date: today(), visitor: visitorId ?? "" });
    await store.incr("signups:total");
    await store.incr(`signups:day:${today()}`);
  }
  if (visitorId) await store.incr(`signedup:${visitorId}`);
  return u;
}

/** Can this person use AskFirst without limits? */
export function hasPlan(u: User | null): boolean {
  if (!u) return false;
  if (!config.billing) return true; // payments not set up yet: signed-in people get full access
  return u.status === "trialing" || u.status === "active";
}

export async function userByCustomer(customerId: string): Promise<User | null> {
  const ref = (await getStore().hgetall("customers"))[customerId];
  return ref ? getUserRaw(String(ref.email)) : null;
}

export async function linkCustomer(customerId: string, email: string): Promise<void> {
  await getStore().hset("customers", customerId, { email });
}
