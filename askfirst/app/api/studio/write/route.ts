import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { getRedis } from "@/lib/redis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Script writer for the daily reel job (GitHub Actions), using the site's own ANTHROPIC_API_KEY
 * so the founder never pastes a second key. The system prompt is fixed: it is read from the public
 * repo, never from the caller. Hard cap: DAILY_MAX calls per day for everyone together (~$0.30 each).
 * POST { messages: [{role, content: string}] }  ->  { text }
 * POST { task: "translate", lang, strings: {id: text} } -> { strings }   (Haiku, ~$0.002 per reel)
 */
const LANGS: Record<string, string> = {
  es: "Latin American Spanish", pt: "Brazilian Portuguese", ja: "Japanese", ko: "Korean", de: "German",
  fr: "French", th: "Thai", id: "Indonesian", vi: "Vietnamese", hi: "Hindi",
};
const TR_MAX = 200;
const TR_RULES = (lang: string) => `Translate every value of the JSON object into natural, spoken ${lang} for a dramatic 1-minute cartoon reel. Keep each key.
- Short and punchy, like a native creator would say it; same meaning and emotion, never longer than needed.
- Keep markers: *word* (highlight) and ~word~ (twist) around the matching translated word; keep "|" line breaks and emoji.
- Text in CAPITALS stays in capitals when the script has capitals. "askfirst.now" and "AskFirst" never change; "ask first dot now" becomes the natural way to say the site name aloud.
- For Japanese and Thai, put a normal space between short phrases so captions can wrap.
Reply with the JSON object only.`;
async function capped(key: string, max: number) {
  const r = getRedis();
  if (!r) return true;
  const k = `${key}:${new Date().toISOString().slice(0, 10)}`;
  const n = await r.incr(k);
  if (n === 1) await r.expire(k, 86400);
  return n <= max;
}
const RAW = "https://raw.githubusercontent.com/trinhtamkhoii/claude-remotion-skill/claude/million-daily-profit-strategy-cekpma/studio/";
const DAILY_MAX = 12;
let client: Anthropic | null = null;

export async function POST(req: Request) {
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "no key" }, { status: 503 });
  const raw = await req.text();
  if (raw.length > 80_000) return NextResponse.json({ error: "too big" }, { status: 413 });
  let msgs: { role: "user" | "assistant"; content: string }[];
  let promptUrl = RAW + "writer_prompt.txt";
  try {
    const j = JSON.parse(raw);
    if (j.side === "learn") promptUrl = RAW + "learn_prompt.txt";
    if (j.task === "translate") return translate(j);
    msgs = (j.messages || []).slice(0, 8).map((m: { role: string; content: unknown }) => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: String(m.content).slice(0, 40_000),
    }));
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  if (!msgs.length || msgs[msgs.length - 1].role !== "user") return NextResponse.json({ error: "bad messages" }, { status: 400 });

  if (!(await capped("studio", DAILY_MAX))) return NextResponse.json({ error: "daily limit" }, { status: 429 });

  const system = await fetch(promptUrl, { cache: "no-store" }).then((x) => (x.ok ? x.text() : ""));
  if (!system) return NextResponse.json({ error: "prompt missing" }, { status: 502 });

  client ??= new Anthropic();
  let msg: Anthropic.Message;
  try {
    msg = await client.messages
      .stream({ model: "claude-opus-5-5", max_tokens: 32000, system, output_config: { effort: "high" }, messages: msgs })
      .finalMessage();
  } catch (e) {
    // Report the reason (status + API message; never contains the key) so the daily job's log shows it.
    const err = e as { status?: number; message?: string };
    return NextResponse.json({ error: "claude", status: err.status ?? null, detail: String(err.message ?? e).slice(0, 500) }, { status: 502 });
  }
  if (msg.stop_reason === "refusal") return NextResponse.json({ error: "refused" }, { status: 422 });
  const text = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  return NextResponse.json({ text });
}

async function translate(j: { lang?: string; strings?: Record<string, unknown> }) {
  const lang = LANGS[String(j.lang)];
  const strings = Object.fromEntries(Object.entries(j.strings || {}).slice(0, 400).map(([k, v]) => [k.slice(0, 20), String(v).slice(0, 400)]));
  if (!lang || !Object.keys(strings).length) return NextResponse.json({ error: "bad request" }, { status: 400 });
  if (!(await capped("studio_tr", TR_MAX))) return NextResponse.json({ error: "daily limit" }, { status: 429 });
  client ??= new Anthropic();
  try {
    const msg = await client.messages.create({
      model: "claude-haiku-5-5", max_tokens: 16000, system: TR_RULES(lang),
      messages: [{ role: "user", content: JSON.stringify(strings) }],
    });
    const text = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    const m = text.match(/\{[\s\S]*\}/);
    return NextResponse.json({ strings: m ? JSON.parse(m[0]) : {} });
  } catch (e) {
    const err = e as { status?: number; message?: string };
    return NextResponse.json({ error: "claude", status: err.status ?? null, detail: String(err.message ?? e).slice(0, 500) }, { status: 502 });
  }
}
