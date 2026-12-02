"use client";

import { useEffect, useRef, useState } from "react";
import SignupForm from "./SignupForm";

type Verdict = {
  verdict: "scam" | "suspicious" | "likely_safe" | "not_sure";
  headline: string;
  reasons: string[];
  what_to_do: string[];
  shopping_note: string;
  tell_family: boolean;
  spoken_summary: string;
};

const LABELS: Record<Verdict["verdict"], string> = {
  scam: "🛑 This is a scam",
  suspicious: "⚠️ Be careful",
  likely_safe: "✅ Looks OK",
  not_sure: "❔ Not sure yet",
};

const EXAMPLES = [
  "I got a text saying my parcel is held and I need to pay a $2 fee with a link.",
  "A man called saying he's from my bank and needs the code they just texted me.",
  "Is this online shop real? They sell garden furniture at 80% off.",
  "Someone said my grandson is in jail and needs money sent today.",
];

// Minimal typing for the browser speech recognition API (not in TS's DOM lib).
type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
};

async function resizeImage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const max = 1568;
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85);
}

export default function Checker() {
  const [text, setText] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Verdict | null>(null);
  const [needSignup, setNeedSignup] = useState(false);
  const [listening, setListening] = useState(false);
  const [canListen, setCanListen] = useState(false);
  const recRef = useRef<Recognition | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
    setCanListen(Boolean(w.SpeechRecognition || w.webkitSpeechRecognition));
    fetch("/api/visit", { method: "POST" }).catch(() => {});
  }, []);

  function toggleListening() {
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = navigator.language || "en-US";
    rec.interimResults = false;
    rec.continuous = true;
    const startText = text;
    let heard = "";
    rec.onresult = (e) => {
      heard = Array.from(e.results).map((r) => r[0].transcript).join(" ");
      setText((startText ? startText + " " : "") + heard);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recRef.current = rec;
    rec.start();
    setListening(true);
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      setImage(await resizeImage(f));
    } catch {
      setError("Sorry, we couldn't open that picture. Please try a different one.");
    }
  }

  function speak(t: string) {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(t);
    u.rate = 0.9;
    window.speechSynthesis.speak(u);
  }

  async function check() {
    setError("");
    setResult(null);
    if (!text.trim() && !image) {
      setError("Please type, say, or add a picture of what you want checked.");
      return;
    }
    recRef.current?.stop();
    setLoading(true);
    try {
      const res = await fetch("/api/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, imageBase64: image ? image.split(",")[1] : undefined }),
      });
      const data = await res.json();
      if (res.status === 402 && data.needSignup) {
        setNeedSignup(true);
      } else if (!res.ok) {
        setError(data.error ?? "Sorry, something went wrong. Please try again.");
      } else {
        setResult(data.verdict);
        setTimeout(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
      }
    } catch {
      setError("We couldn't connect. Please check your internet and try again.");
    } finally {
      setLoading(false);
    }
  }

  function shareText(v: Verdict) {
    return `I checked something with SurePause: ${LABELS[v.verdict]}. ${v.headline}`;
  }

  async function shareWithFamily(v: Verdict) {
    const msg = shareText(v);
    if (navigator.share) {
      try {
        await navigator.share({ text: msg });
        return;
      } catch {
        /* cancelled */
      }
    }
    window.location.href = `sms:?&body=${encodeURIComponent(msg)}`;
  }

  return (
    <>
      <div className="card">
        <label className="big" htmlFor="msg">
          What do you want to check?
        </label>
        <textarea
          id="msg"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Paste the message here, or tell us what the caller said…"
        />

        <div className="row">
          {canListen && (
            <button type="button" onClick={toggleListening} className={listening ? "listening" : ""} aria-pressed={listening}>
              {listening ? "⏹ Stop listening" : "🎤 Say it out loud"}
            </button>
          )}
          <button type="button" onClick={() => fileRef.current?.click()}>
            📷 Add a photo or screenshot
          </button>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={onFile} />
        </div>

        {image && (
          <div className="preview">
            <img src={image} alt="Your picture" />
            <button type="button" onClick={() => setImage(null)}>
              Remove picture
            </button>
          </div>
        )}

        <button type="button" className="primary huge" onClick={check} disabled={loading}>
          {loading ? "Checking… (this takes about 20 seconds)" : "Check it for me"}
        </button>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        {!result && (
          <>
            <p className="hint">Not sure what to type? Tap an example:</p>
            <div className="chips">
              {EXAMPLES.map((ex) => (
                <button key={ex} type="button" className="chip" onClick={() => setText(ex)}>
                  {ex}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {result && (
        <div ref={resultRef} className={`card result v-${result.verdict}`} aria-live="polite">
          <span className="badge">{LABELS[result.verdict]}</span>
          <h2>{result.headline}</h2>

          <div className="row">
            <button type="button" className="primary" onClick={() => speak(result.spoken_summary)}>
              🔊 Read it to me
            </button>
            <button type="button" onClick={() => shareWithFamily(result)}>
              👪 Send to family
            </button>
          </div>

          {result.reasons.length > 0 && (
            <>
              <h3>Why we think so</h3>
              <ul>
                {result.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </>
          )}

          {result.what_to_do.length > 0 && (
            <>
              <h3>What to do now</h3>
              <ol>
                {result.what_to_do.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ol>
            </>
          )}

          {result.shopping_note && (
            <>
              <h3>About this product</h3>
              <p>{result.shopping_note}</p>
            </>
          )}

          {result.tell_family && (
            <div className="family-alert">
              Please tell a family member or someone you trust about this today.
            </div>
          )}

          <button
            type="button"
            className="huge"
            onClick={() => {
              setResult(null);
              setText("");
              setImage(null);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            Check something else
          </button>
        </div>
      )}

      {needSignup && (
        <div className="modal-back" role="dialog" aria-modal="true" aria-labelledby="signup-title">
          <div className="modal">
            <h2 id="signup-title">Keep checking for free</h2>
            <p>Enter your email to keep using SurePause. It's free, and we'll never share your email.</p>
            <SignupForm
              source="limit"
              onDone={() => {
                setNeedSignup(false);
                check();
              }}
            />
            <button type="button" className="huge" onClick={() => setNeedSignup(false)}>
              Not now
            </button>
          </div>
        </div>
      )}
    </>
  );
}
