"use client";

import { useState } from "react";

export default function TrialBox({
  monthly,
  yearly,
  trialDays,
  next = "/",
  onNeedLogin,
}: {
  monthly: number;
  yearly: number;
  trialDays: number;
  next?: string;
  onNeedLogin?: () => void;
}) {
  const [plan, setPlan] = useState<"month" | "year">("month");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const saving = Math.round((1 - yearly / (monthly * 12)) * 100);

  async function start() {
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan, next }),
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
        <button
          type="button"
          role="radio"
          aria-checked={plan === "month"}
          className={`plan ${plan === "month" ? "on" : ""}`}
          onClick={() => setPlan("month")}
        >
          <b>${monthly.toFixed(2)}</b>
          <span>per month</span>
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={plan === "year"}
          className={`plan ${plan === "year" ? "on" : ""}`}
          onClick={() => setPlan("year")}
        >
          <b>${yearly}</b>
          <span>per year</span>
          {saving > 0 && <em>Save {saving}%</em>}
        </button>
      </div>
      <ul className="ticks">
        <li>Unlimited checks for you and your parents</li>
        <li>An email to you when Mum or Dad finds a scam</li>
        <li>Answers in their own language, read out loud</li>
      </ul>
      <button type="button" className="primary huge" onClick={start} disabled={loading}>
        {loading ? "Opening secure checkout…" : `Start ${trialDays}-day free trial`}
      </button>
      <p className="hint center">
        $0 today. Then ${plan === "month" ? `${monthly.toFixed(2)}/month` : `${yearly}/year`} after {trialDays} days.
        Cancel anytime in one tap. Apple Pay, Google Pay or card, through Stripe.
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
