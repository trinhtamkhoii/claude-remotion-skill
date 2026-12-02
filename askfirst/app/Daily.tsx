"use client";

import { useEffect, useState } from "react";
import { t as tr, uiLang, type UIKey } from "@/lib/ui";

type Radar = {
  title: string;
  story: string;
  sign: string;
  action: string;
  quiz_message: string;
  quiz_is_scam: boolean;
  quiz_explain: string;
  source: string;
};

function useLang(initial: string) {
  const [lang, setLang] = useState(initial);
  useEffect(() => setLang(uiLang(navigator.language)), []);
  return { lang, t: (key: UIKey, vars?: Record<string, string | number>) => tr(lang, key, vars) };
}

/** Today's scam to watch for, plus a 5-second "spot the scam" quiz with a streak. A daily reason to come back. */
export function DailyRadar({ initialLang = "en", compact = false }: { initialLang?: string; compact?: boolean }) {
  const { t } = useLang(initialLang);
  const [radar, setRadar] = useState<Radar | null>(null);
  const [answer, setAnswer] = useState<boolean | null>(null);
  const [streak, setStreak] = useState(0);
  const day = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    let tries = 0;
    let stop = false;
    async function load() {
      try {
        const res = await fetch(`/api/radar?lang=${encodeURIComponent(navigator.language)}`);
        if (res.status === 200) {
          const data = (await res.json()) as { radar: Radar };
          if (!stop) setRadar(data.radar);
          return;
        }
      } catch {
        /* try again */
      }
      if (!stop && ++tries < 6) setTimeout(load, 15000);
    }
    load();
    try {
      const s = JSON.parse(localStorage.getItem("af_quiz") ?? "{}") as { day?: string; streak?: number; answer?: boolean };
      if (s.day === day && typeof s.answer === "boolean") setAnswer(s.answer);
      setStreak(s.streak ?? 0);
    } catch {
      /* ignore */
    }
    return () => {
      stop = true;
    };
  }, [day]);

  function pick(saysScam: boolean) {
    if (!radar || answer !== null) return;
    setAnswer(saysScam);
    let s: { day?: string; streak?: number } = {};
    try {
      s = JSON.parse(localStorage.getItem("af_quiz") ?? "{}");
    } catch {
      /* ignore */
    }
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    const next = s.day === yesterday ? (s.streak ?? 0) + 1 : s.day === day ? (s.streak ?? 1) : 1;
    setStreak(next);
    localStorage.setItem("af_quiz", JSON.stringify({ day, streak: next, answer: saysScam }));
  }

  function readAloud() {
    if (!radar || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(`${radar.title}. ${radar.story} ${radar.sign} ${radar.action}`);
    u.lang = navigator.language;
    u.rate = 0.9;
    window.speechSynthesis.speak(u);
  }

  if (!radar) return null;
  const right = answer !== null && answer === radar.quiz_is_scam;

  return (
    <div className="card radar">
      <p className="eyebrow">📡 {t("radarTitle")}</p>
      <h2>{radar.title}</h2>
      <p>{radar.story}</p>
      {!compact && (
        <>
          <p>
            <strong>{t("radarSign")}:</strong> {radar.sign}
          </p>
          <p>
            <strong>{t("radarDo")}:</strong> {radar.action}
          </p>
        </>
      )}
      <div className="row">
        <button type="button" onClick={readAloud}>
          {t("readIt")}
        </button>
      </div>
      {radar.source && <p className="hint">Source: {radar.source}</p>}

      <div className="quiz">
        <p className="eyebrow">🧩 {t("quizTitle")}</p>
        <div className="sms quiz-sms">{radar.quiz_message}</div>
        <p>
          <strong>{t("quizQ")}</strong>
        </p>
        {answer === null ? (
          <div className="row">
            <button type="button" className="quiz-scam" onClick={() => pick(true)}>
              🛑 {t("quizScam")}
            </button>
            <button type="button" className="quiz-real" onClick={() => pick(false)}>
              ✅ {t("quizReal")}
            </button>
          </div>
        ) : (
          <div className={`quiz-result ${right ? "right" : "wrong"}`}>
            <strong>{right ? t("quizRight") : t("quizWrong")}</strong> {radar.quiz_explain}
            {streak > 1 && <p className="streak">{t("streak", { n: streak })}</p>}
          </div>
        )}
      </div>
    </div>
  );
}

/** "Pause before I pay": tells the family to call, right now. */
export function PauseButton({ initialLang = "en" }: { initialLang?: string }) {
  const { t } = useLang(initialLang);
  const [state, setState] = useState<"idle" | "busy" | "emailed" | "call">("idle");

  async function pause() {
    setState("busy");
    try {
      const res = await fetch("/api/pause", { method: "POST" });
      const data = (await res.json()) as { emailed?: boolean };
      setState(data.emailed ? "emailed" : "call");
    } catch {
      setState("call");
    }
  }

  return (
    <div className="card pause">
      <h2>{t("pauseTitle")}</h2>
      <p>{t("pauseBody")}</p>
      {state === "idle" || state === "busy" ? (
        <button type="button" className="pause-btn huge" onClick={pause} disabled={state === "busy"}>
          {t("pauseBtn")}
        </button>
      ) : (
        <div className="pause-done" role="status">
          <p>
            <strong>{state === "emailed" ? t("pauseDone") : t("pauseNoEmail")}</strong>
          </p>
          <p>{t("pauseRules")}</p>
        </div>
      )}
    </div>
  );
}

/** The family safe word, hidden until tapped. */
export function SafeWord({ word, initialLang = "en" }: { word: string; initialLang?: string }) {
  const { t } = useLang(initialLang);
  const [show, setShow] = useState(false);
  return (
    <div className="card safeword">
      <h2>🔑 {t("safeWordTitle")}</h2>
      <p>{t("safeWordBody")}</p>
      <button type="button" className="huge" onClick={() => setShow((s) => !s)} aria-pressed={show}>
        {show ? <span className="the-word">{word}</span> : t("safeWordShow")}
      </button>
    </div>
  );
}

/** Forward suspicious emails to check@askfirst.now. */
export function EmailForward({ address, initialLang = "en" }: { address: string; initialLang?: string }) {
  const { t } = useLang(initialLang);
  return (
    <div className="card">
      <h2>📧 {t("emailTitle")}</h2>
      <p>{t("emailBody", { addr: address })}</p>
      <p className="the-word">{address}</p>
    </div>
  );
}
