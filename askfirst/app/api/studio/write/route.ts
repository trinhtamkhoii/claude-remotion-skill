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
 */
const PROMPT_URL =
  "https://raw.githubusercontent.com/trinhtamkhoii/claude-remotion-skill/claude/million-daily-profit-strategy-cekpma/studio/writer_prompt.txt";
const DAILY_MAX = 12;
let client: Anthropic | null = null;

export async function POST(req: Request) {
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "no key" }, { status: 503 });
  const raw = await req.text();
  if (raw.length > 80_000) return NextResponse.json({ error: "too big" }, { status: 413 });
  let msgs: { role: "user" | "assistant"; content: string }[];
  try {
    const j = JSON.parse(raw);
    msgs = (j.messages || []).slice(0, 8).map((m: { role: string; content: unknown }) => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: String(m.content).slice(0, 40_000),
    }));
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  if (!msgs.length || msgs[msgs.length - 1].role !== "user") return NextResponse.json({ error: "bad messages" }, { status: 400 });

  const r = getRedis();
  if (r) {
    const k = `studio:${new Date().toISOString().slice(0, 10)}`;
    const n = await r.incr(k);
    if (n === 1) await r.expire(k, 86400);
    if (n > DAILY_MAX) return NextResponse.json({ error: "daily limit" }, { status: 429 });
  }

  const system = await fetch(PROMPT_URL, { cache: "no-store" }).then((x) => (x.ok ? x.text() : ""));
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
