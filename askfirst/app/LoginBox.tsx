"use client";

import { useState } from "react";

export default function LoginBox({
  google,
  emailLinks,
  next = "/",
  onSignedIn,
}: {
  google: boolean;
  emailLinks: boolean;
  next?: string;
  onSignedIn?: () => void;
}) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setState("sending");
    try {
      const res = await fetch("/api/auth/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, next }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Please try again.");
        setState("idle");
      } else if (data.signedIn) {
        if (onSignedIn) onSignedIn();
        else window.location.href = next;
      } else {
        setState("sent");
      }
    } catch {
      setError("We couldn't connect. Please try again.");
      setState("idle");
    }
  }

  if (state === "sent") {
    return (
      <p role="status" className="big-note">
        📬 <strong>Check your email.</strong> We sent a sign-in link to {email}. Tap the button in that email.
      </p>
    );
  }

  return (
    <div className="stack">
      {google && (
        <a className="btn huge google" href={`/api/auth/google?next=${encodeURIComponent(next)}`}>
          <svg width="26" height="26" viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.4-.4-3.5z" />
            <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
            <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
            <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
          </svg>
          Continue with Google
        </a>
      )}
      <form onSubmit={submit} className="stack">
        <label htmlFor="login-email" className="big">
          {google ? "Or use your email" : "Your email"}
        </label>
        <input
          id="login-email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="name@example.com"
        />
        <button type="submit" className="primary huge" disabled={state === "sending"}>
          {state === "sending" ? "One moment…" : emailLinks ? "Email me a sign-in link" : "Continue"}
        </button>
        <p className="hint">No password needed. Free to sign up.</p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </form>
    </div>
  );
}
