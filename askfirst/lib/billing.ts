import { stripe, type StripeSubscription } from "./stripe";
import { getStore } from "./store";
import { getUserRaw, linkCustomer, saveUser, userByCustomer, type User } from "./users";

/** Save a Stripe subscription's state onto our user record. */
export async function applySubscription(sub: StripeSubscription, emailHint?: string) {
  let user: User | null = await userByCustomer(sub.customer);
  const email = user?.email ?? emailHint ?? sub.metadata?.email;
  if (!user && email) user = await getUserRaw(email);
  if (!user && email) user = { email, created: new Date().toISOString().slice(0, 10), via: "checkout" };
  if (!user) return;

  const wasActive = user.status === "trialing" || user.status === "active";
  user.customerId = sub.customer;
  user.subscriptionId = sub.id;
  user.status = sub.status;
  user.trialEnd = sub.trial_end ?? undefined;
  user.plan = sub.items?.data?.[0]?.price?.recurring?.interval ?? user.plan;
  user.tier = sub.metadata?.tier ?? user.tier;
  user.syncedAt = Date.now();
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

/** Re-read a user's subscription from Stripe. Returns the updated user, or null if Stripe couldn't be reached. */
export async function refreshSubscription(user: User): Promise<User | null> {
  if (!user.subscriptionId) return null;
  try {
    const sub = await stripe<StripeSubscription>("GET", `subscriptions/${user.subscriptionId}`);
    await applySubscription(sub, user.email);
  } catch (err) {
    // A subscription from the other mode (test vs live) or a deleted one no longer counts.
    if (err instanceof Error && /No such subscription/i.test(err.message)) {
      const wasActive = user.status === "trialing" || user.status === "active";
      const updated: User = { ...user, status: "canceled", syncedAt: Date.now() };
      await saveUser(updated);
      if (wasActive) await getStore().sadd("subs:ended", user.email);
      return updated;
    }
    console.error("subscription refresh failed", err);
    return null; // keep the saved status; try again next time
  }
  return getUserRaw(user.email);
}
