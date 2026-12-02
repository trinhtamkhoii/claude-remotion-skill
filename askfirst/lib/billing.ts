import { stripe, type StripeSubscription } from "./stripe";
import { getStore } from "./store";
import { getUser, linkCustomer, saveUser, userByCustomer, type User } from "./users";

/** Save a Stripe subscription's state onto our user record. */
export async function applySubscription(sub: StripeSubscription, emailHint?: string) {
  let user: User | null = await userByCustomer(sub.customer);
  const email = user?.email ?? emailHint ?? sub.metadata?.email;
  if (!user && email) user = await getUser(email);
  if (!user && email) user = { email, created: new Date().toISOString().slice(0, 10), via: "checkout" };
  if (!user) return;

  const wasActive = user.status === "trialing" || user.status === "active";
  user.customerId = sub.customer;
  user.subscriptionId = sub.id;
  user.status = sub.status;
  user.trialEnd = sub.trial_end ?? undefined;
  user.plan = sub.items?.data?.[0]?.price?.recurring?.interval ?? user.plan;
  await saveUser(user);
  await linkCustomer(sub.customer, user.email);

  const store = getStore();
  const isActive = sub.status === "trialing" || sub.status === "active";
  if (isActive) await store.sadd("subs:active", user.email);
  if (sub.status === "trialing" && !wasActive) await store.sadd("subs:trials", user.email);
  if (sub.status === "active") await store.sadd("subs:paid", user.email);
  if (!isActive && wasActive) await store.sadd("subs:ended", user.email);
}

/** Right after Checkout, sync without waiting for the webhook. */
export async function syncCheckoutSession(sessionId: string, email: string): Promise<void> {
  const cs = await stripe<{ subscription?: string; client_reference_id?: string }>("GET", `checkout/sessions/${sessionId}`);
  if (!cs.subscription || cs.client_reference_id !== email) return;
  const sub = await stripe<StripeSubscription>("GET", `subscriptions/${cs.subscription}`);
  await applySubscription(sub, email);
}
