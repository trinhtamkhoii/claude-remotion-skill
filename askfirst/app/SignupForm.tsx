"use client";

import { useState } from "react";

export default function SignupForm({ source, onDone }: { source: string; onDone?: () => void }) {
  const [email, setEmail] = useState("");
  const [who, setWho] = useState("parent");
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setState("sending");
    try {
      const res = await fetch("/api/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, who, source }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Please try again.");
        setState("idle");
        return;
      }
      setState("done");
      onDone?.();
    } catch {
      setError("We couldn't connect. Please try again.");
      setState("idle");
    }
  }

  if (state === "done" && !onDone) {
    return <p role="status"><strong>Thank you! You're on the list.</strong> We'll email you when the app is ready.</p>;
  }

  return (
    <form onSubmit={submit} className="stack">
      <label htmlFor={`email-${source}`} className="big">Your email</label>
      <input
        id={`email-${source}`}
        type="email"
        required
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="name@example.com"
      />
      <label htmlFor={`who-${source}`} className="big">Who is this for?</label>
      <select id={`who-${source}`} value={who} onChange={(e) => setWho(e.target.value)}>
        <option value="parent">My parent or grandparent</option>
        <option value="myself">Myself</option>
        <option value="other">Someone else</option>
      </select>
      <button type="submit" className="primary huge" disabled={state === "sending"}>
        {state === "sending" ? "Saving…" : "Join for free"}
      </button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}
