"use client";

import { useState } from "react";

/** Per-parent settings the adult child controls: family safe word, and the parent's email for check@ forwarding. */
export default function FamilySettings({
  id,
  name,
  safeWord,
  parentEmail,
  inboundEmail,
}: {
  id: string;
  name: string;
  safeWord: string;
  parentEmail: string;
  inboundEmail: string;
}) {
  const [word, setWord] = useState(safeWord);
  const [pe, setPe] = useState(parentEmail);
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(changes: Record<string, string>, what: string) {
    setBusy(true);
    setError("");
    setSaved("");
    try {
      const res = await fetch("/api/family", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, ...changes }),
      });
      const data = await res.json();
      if (data.ok) setSaved(what);
      else setError(data.error ?? "Please try again.");
    } catch {
      setError("We couldn't connect. Please try again.");
    }
    setBusy(false);
  }

  return (
    <div className="stack settings">
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          save({ safeWord: word }, "safe word");
        }}
      >
        <label className="big" htmlFor={`sw-${id}`}>
          🔑 Family safe word
        </label>
        <p className="hint">
          Pick a word only your family knows (not a pet’s name on Facebook). {name} sees it on their AskFirst screen, and
          asks for it if a “grandchild” or “you” calls asking for money. Tell the rest of the family too.
        </p>
        <div className="row tight">
          <input id={`sw-${id}`} type="text" value={word} maxLength={40} placeholder="e.g. blue pelican" onChange={(e) => setWord(e.target.value)} />
          <button type="submit" disabled={busy}>
            Save
          </button>
        </div>
      </form>

      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          save({ parentEmail: pe }, "email");
        }}
      >
        <label className="big" htmlFor={`pe-${id}`}>
          📧 {name}’s email address
        </label>
        <p className="hint">
          {inboundEmail
            ? `Then ${name} can forward any strange email to ${inboundEmail} and get the answer back by email, in their language.`
            : `Coming soon: ${name} will be able to forward strange emails to AskFirst and get the answer by email.`}
        </p>
        <div className="row tight">
          <input id={`pe-${id}`} type="email" value={pe} placeholder="mum@example.com" onChange={(e) => setPe(e.target.value)} />
          <button type="submit" disabled={busy}>
            Save
          </button>
        </div>
      </form>
      {saved && <p className="saved">✓ Saved {saved}</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
