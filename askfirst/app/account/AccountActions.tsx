"use client";

import { useState } from "react";

type Props =
  | { mode: "family"; canAdd: boolean; existing: { name: string; link: string }[] }
  | { mode: "footer"; hasBilling: boolean };

function LinkCard({ name, link }: { name: string; link: string }) {
  const [copied, setCopied] = useState(false);
  const msg = `Hi ${name}, I set up AskFirst for you. If you ever get a strange message, call or email, take a screenshot and tap the big button. Open this once: ${link}`;
  return (
    <div className="linkcard">
      <p>
        <strong>{name}'s link</strong>
      </p>
      <code>{link}</code>
      <div className="row">
        <button
          type="button"
          className="primary"
          onClick={async () => {
            if (navigator.share) {
              try {
                await navigator.share({ text: msg });
                return;
              } catch {
                /* cancelled */
              }
            }
            window.location.href = `sms:?&body=${encodeURIComponent(msg)}`;
          }}
        >
          💬 Send to {name}
        </button>
        <button
          type="button"
          onClick={async () => {
            await navigator.clipboard.writeText(link);
            setCopied(true);
          }}
        >
          {copied ? "Copied ✓" : "Copy link"}
        </button>
      </div>
    </div>
  );
}

export default function AccountActions(props: Props) {
  const [name, setName] = useState("Mum");
  const [made, setMade] = useState<{ name: string; link: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (props.mode === "footer") {
    return (
      <div className="row account-footer">
        {props.hasBilling && (
          <button
            type="button"
            onClick={async () => {
              const res = await fetch("/api/billing/portal", { method: "POST" });
              const data = await res.json();
              if (data.url) window.location.href = data.url;
              else alert(data.error ?? "Please try again.");
            }}
          >
            Manage or cancel plan
          </button>
        )}
        <button
          type="button"
          onClick={async () => {
            await fetch("/api/auth/logout", { method: "POST" });
            window.location.href = "/";
          }}
        >
          Sign out
        </button>
      </div>
    );
  }

  return (
    <div className="stack">
      {props.existing.map((f) => (
        <LinkCard key={f.link} name={f.name} link={f.link} />
      ))}
      {made && <LinkCard name={made.name} link={made.link} />}
      {props.canAdd && !made && (
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            setError("");
            setBusy(true);
            try {
              const res = await fetch("/api/family", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ parentName: name }),
              });
              const data = await res.json();
              if (data.link) setMade({ name: data.parentName, link: data.link });
              else setError(data.error ?? "Please try again.");
            } catch {
              setError("We couldn't connect. Please try again.");
            }
            setBusy(false);
          }}
        >
          <label htmlFor="parent-name" className="big">
            What do you call them?
          </label>
          <input id="parent-name" type="text" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} />
          <button type="submit" className="primary huge" disabled={busy}>
            {busy ? "Making link…" : "Make their link"}
          </button>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
