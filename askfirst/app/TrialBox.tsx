"use client";

import { useState } from "react";

export type PlanInfo = { tier: "solo" | "family"; name: string; parents: number; monthly: number; yearly: number };

export default function TrialBox({
  plans,
  trialDays,
  next = "/",
  onNeedLogin,
}: {
  plans: PlanInfo[];
  trialDays: number;
  next?: string;
  onNeedLogin?: () => void;
}) {
  const [tier, setTier] = useState<PlanInfo["tier"]>("family");
  const [billing, setBilling] = useState<"year" | "month">("year");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const chosen = plans.find((p) => p.tier === tier) ?? plans[0];
  const price = billing === "year" ? `$${chosen.yearly}/year` : `$${chosen.monthly.toFixed(2)}/month`;
  const saving = Math.round((1 - chosen.yearly / (chosen.monthly * 12)) * 100);

  async function start() {
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan: billing, tier, next }),
      });
      const data = await res.json();
      if (res.status === 401 && onNeedLogin) {
        onNeedLogin();
      } else if (data.url) {
        window.location.href = data.url;
        return;
      } else {
        setError(data.error ?? "Please try again.");
      }
    } catch {
      setError("We couldn't connect. Please try again.");
    }
    setLoading(false);
  }

  return (
    <div className="stack">
      <div className="plans" role="radiogroup" aria-label="Choose a plan">
        {plans.map((p) => (
          <button
            key={p.tier}
            type="button"
            role="radio"
            aria-checked={tier === p.tier}
            className={`plan ${tier === p.tier ? "on" : ""}`}
            onClick={() => setTier(p.tier)}
          >
            <span className="plan-name">{p.name}</span>
            <b>${(p.yearly / 12).toFixed(2)}</b>
            <span>a month, paid yearly</span>
            <span className="plan-who">{p.parents === 1 ? "1 parent" : `Up to ${p.parents} parents`}</span>
            {p.tier === "family" && <em>Most popular</em>}
          </button>
        ))}
      </div>
      <div className="billing-toggle" role="radiogroup" aria-label="How often to pay">
        <button type="button" role="radio" aria-checked={billing === "year"} className={billing === "year" ? "on" : ""} onClick={() => setBilling("year")}>
          Yearly ${chosen.yearly} {saving > 0 && <small>save {saving}%</small>}
        </button>
        <button type="button" role="radio" aria-checked={billing === "month"} className={billing === "month" ? "on" : ""} onClick={() => setBilling("month")}>
          Monthly ${chosen.monthly.toFixed(2)}
        </button>
      </div>
      <button type="button" className="primary huge" onClick={start} disabled={loading}>
        {loading ? "Opening secure checkout…" : `Start my ${trialDays}-day free trial`}
      </button>
      <p className="hint center">
        $0 today. We email you before the trial ends. Then {price}. Cancel anytime in two taps. Apple Pay, Google Pay or card,
        through Stripe.
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
