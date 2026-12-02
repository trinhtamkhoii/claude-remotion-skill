import { createHmac, timingSafeEqual } from "crypto";

/**
 * Minimal Stripe client over the REST API (no SDK, so no new dependencies).
 * Checkout uses prices with lookup keys askfirst_monthly / askfirst_yearly when they exist, else inline prices.
 */

type Params = Record<string, string | number | boolean | undefined>;

function form(params: Params): string {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined) body.append(k, String(v));
  }
  return body.toString();
}

export async function stripe<T = Record<string, unknown>>(
  method: "GET" | "POST",
  path: string,
  params: Params = {},
): Promise<T> {
  const url = `https://api.stripe.com/v1/${path}` + (method === "GET" && Object.keys(params).length ? `?${form(params)}` : "");
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: method === "POST" ? form(params) : undefined,
  });
  const data = (await res.json()) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(`Stripe ${path}: ${data.error?.message ?? res.status}`);
  return data;
}

export interface StripeSubscription {
  id: string;
  customer: string;
  status: string;
  trial_end: number | null;
  items?: { data?: { price?: { recurring?: { interval?: string } } }[] };
  metadata?: Record<string, string>;
}

/** Verify a Stripe webhook signature (Stripe-Signature header: t=...,v1=...). */
export function verifyWebhook(rawBody: string, header: string | null, secret: string): boolean {
  if (!header) return false;
  const parts = Object.fromEntries(
    header.split(",").map((p) => {
      const i = p.indexOf("=");
      return [p.slice(0, i), p.slice(i + 1)];
    }),
  ) as Record<string, string>;
  const t = parts.t;
  if (!t || Math.abs(Date.now() / 1000 - Number(t)) > 600) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${rawBody}`).digest("hex");
  const sigs = header
    .split(",")
    .filter((p) => p.startsWith("v1="))
    .map((p) => p.slice(3));
  return sigs.some((s) => {
    const a = Buffer.from(s);
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
  });
}
