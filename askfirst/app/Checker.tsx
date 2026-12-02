"use client";

import { useEffect, useRef, useState } from "react";
import LoginBox from "./LoginBox";
import TrialBox from "./TrialBox";

type Verdict = {
  verdict: "scam" | "suspicious" | "likely_safe" | "not_sure";
  headline: string;
  reasons: string[];
  what_to_do: string[];
  shopping_note: string;
  tell_family: boolean;
  spoken_summary: string;
  language: string;
};

export type Me = {
  email: string | null;
  plan: boolean;
  freeLeft: number;
  family: { parentName: string } | null;
  features: {
    google: boolean;
    emailLinks: boolean;
    billing: boolean;
    trialDays: number;
    monthly: number;
    yearly: number;
  };
};

const LABELS: Record<Verdict["verdict"], string> = {
  scam: "🛑 This is a scam",
  suspicious: "⚠️ Be careful",
  likely_safe: "✅ Looks OK",
  not_sure: "❔ Not sure yet",
};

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
type SpeechWindow = { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };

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

export default function Checker({ parentMode = false }: { parentMode?: boolean }) {
  const [me, setMe] = useState<Me | null>(null);
  const [text, setText] = useState("");
  const [showType, setShowType] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Verdict | null>(null);
  const [familyAlerted, setFamilyAlerted] = useState(false);
  const [gate, setGate] = useState<"login" | "trial" | null>(null);
  const [notice, setNotice] = useState("");
  const [listening, setListening] = useState(false);
  const [canListen, setCanListen] = useState(false);
  const recRef = useRef<Recognition | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const pendingRef = useRef<{ text: string; image?: string } | null>(null);

  async function loadMe(cs?: string | null) {
    try {
      const res = await fetch(`/api/me${cs ? `?cs=${encodeURIComponent(cs)}` : ""}`);
      const data = (await res.json()) as Me;
      setMe(data);
      return data;
    } catch {
      return null;
    }
  }

  useEffect(() => {
    const w = window as unknown as SpeechWindow;
    setCanListen(Boolean(w.SpeechRecognition || w.webkitSpeechRecognition));
    fetch("/api/visit", { method: "POST" }).catch(() => {});

    const params = new URLSearchParams(window.location.search);
    const cs = params.get("cs");
    loadMe(cs).then(() => {
      if (params.get("trial") === "started") setNotice("🎉 Your free trial has started. Next: set up Mum or Dad's phone.");
      if (params.get("welcome")) setNotice("👋 Your family set up AskFirst for you. It's ready to use.");
      if (params.get("login") === "failed") setError("Sign-in didn't work. Please try again.");
      if (params.get("login") === "expired") setError("That sign-in link has expired. Please ask for a new one.");

      // Android "Share → AskFirst" sends the shared text here.
      const shared = [params.get("title"), params.get("text"), params.get("url")].filter(Boolean).join("\n");
      if (shared.trim()) {
        setText(shared);
        setShowType(true);
        runCheck(shared);
      }
      if ([...params.keys()].length) window.history.replaceState(null, "", window.location.pathname + window.location.hash);
    });
  }, []);

  function toggleListening() {
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const w = window as unknown as SpeechWindow;
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = navigator.language || "en-US";
    rec.interimResults = false;
    rec.continuous = true;
    const startText = text;
    rec.onresult = (e) => {
      const heard = Array.from(e.results)
        .map((r) => r[0].transcript)
        .join(" ");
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
    e.target.value = "";
    if (!f) return;
    try {
      const img = await resizeImage(f);
      runCheck("", img);
    } catch {
      setError("Sorry, we couldn't open that picture. Please try a different one.");
    }
  }

  function speak(v: Verdict) {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(v.spoken_summary);
    u.lang = v.language || navigator.language || "en-US";
    u.rate = 0.9;
    window.speechSynthesis.speak(u);
  }

  async function runCheck(t: string, image?: string) {
    setError("");
    setResult(null);
    setFamilyAlerted(false);
    if (!t.trim() && !image) {
      setError("Please add a screenshot, or type or say what you want checked.");
      return;
    }
    recRef.current?.stop();
    setLoading(true);
    try {
      const res = await fetch("/api/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: t, imageBase64: image ? image.split(",")[1] : undefined, lang: navigator.language }),
      });
      const data = await res.json();
      if (res.status === 401 && data.needLogin) {
        pendingRef.current = { text: t, image };
        setGate("login");
      } else if (res.status === 402 && data.needTrial) {
        pendingRef.current = { text: t, image };
        setGate("trial");
      } else if (!res.ok) {
        setError(data.error ?? "Sorry, something went wrong. Please try again.");
      } else {
        setResult(data.verdict);
        setFamilyAlerted(Boolean(data.familyAlerted));
        loadMe();
        setTimeout(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
      }
    } catch {
      setError("We couldn't connect. Please check your internet and try again.");
    } finally {
      setLoading(false);
    }
  }

  async function afterSignIn() {
    const m = await loadMe();
    const p = pendingRef.current;
    if (m?.plan && p) {
      setGate(null);
      pendingRef.current = null;
      runCheck(p.text, p.image);
    } else {
      setGate(m?.features.billing ? "trial" : null);
    }
  }

  async function shareWithFamily(v: Verdict) {
    const msg = `I checked something with AskFirst: ${LABELS[v.verdict]}. ${v.headline}`;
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

  const freeLeft = me && !me.plan && !me.family ? me.freeLeft : null;

  return (
    <>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}

      <div className="card checker" id="check">
        <button
          type="button"
          className="mega"
          onClick={() => fileRef.current?.click()}
          disabled={loading}
          aria-describedby="mega-help"
        >
          <span className="mega-icon" aria-hidden="true">
            📷
          </span>
          {loading ? "Checking… about 20 seconds" : "Check a screenshot"}
        </button>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={onFile} />
        <p id="mega-help" className="hint center">
          Take a screenshot of the strange message, then tap the big button and choose it.
        </p>

        {freeLeft !== null && freeLeft > 0 && (
          <p className="hint center">
            {freeLeft} free {freeLeft === 1 ? "check" : "checks"} left. No sign-up needed.
          </p>
        )}

        {!showType ? (
          <button type="button" className="link-btn" onClick={() => setShowType(true)}>
            Or type, paste or say it instead
          </button>
        ) : (
          <div className="typebox">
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
              <button type="button" className="primary" onClick={() => runCheck(text)} disabled={loading}>
                {loading ? "Checking…" : "Check it for me"}
              </button>
            </div>
          </div>
        )}

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>

      {result && (
        <div ref={resultRef} className={`card result v-${result.verdict}`} aria-live="polite">
          <span className="badge">{LABELS[result.verdict]}</span>
          <h2>{result.headline}</h2>

          <div className="row">
            <button type="button" className="primary" onClick={() => speak(result)}>
              🔊 Read it to me
            </button>
            <button type="button" onClick={() => shareWithFamily(result)}>
              👪 Send to family
            </button>
          </div>

          {familyAlerted && (
            <div className="family-alert">✉️ We've emailed your family so they can check in with you.</div>
          )}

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

          {result.tell_family && !familyAlerted && (
            <div className="family-alert">Please tell a family member or someone you trust about this today.</div>
          )}

          <button
            type="button"
            className="huge"
            onClick={() => {
              setResult(null);
              setText("");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            Check something else
          </button>
        </div>
      )}

      {gate && me && (
        <div className="modal-back" role="dialog" aria-modal="true" aria-labelledby="gate-title">
          <div className="modal">
            {gate === "login" ? (
              <>
                <h2 id="gate-title">You've used your free checks</h2>
                <p>
                  {parentMode
                    ? "Sign in to keep checking. It only takes a moment."
                    : `Sign in to keep checking, then try AskFirst Family free for ${me.features.trialDays} days.`}
                </p>
                <LoginBox google={me.features.google} emailLinks={me.features.emailLinks} next="/" onSignedIn={afterSignIn} />
              </>
            ) : (
              <>
                <h2 id="gate-title">Try AskFirst Family free</h2>
                <p>Keep checking without limits, and protect Mum and Dad too.</p>
                <TrialBox
                  monthly={me.features.monthly}
                  yearly={me.features.yearly}
                  trialDays={me.features.trialDays}
                  onNeedLogin={() => setGate("login")}
                />
              </>
            )}
            <button type="button" className="huge" onClick={() => setGate(null)}>
              Not now
            </button>
          </div>
        </div>
      )}
    </>
  );
}
