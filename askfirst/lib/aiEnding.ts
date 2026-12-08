import Anthropic from "@anthropic-ai/sdk";
import { shieldRedis } from "@/lib/shield";

export const AI_COST = Number(process.env.AI_ENDING_COST ?? 5);
export const aiOn = () => Boolean(process.env.ANTHROPIC_API_KEY);

const SYSTEM = `You write "Your Ending" scenes for AskFirst, a 1-minute animated revenge-drama app.
The viewer gives an idea for what happens next. Write it as a punchy scene of 6 to 9 lines of dialogue, in the style of vertical short dramas: cruel villains, a calm hero who turns cold, a satisfying power reversal, and a final cliffhanger line.
Rules: 13+ friendly. No sexual content, gore, slurs, self-harm or real people. A slap is the maximum violence. If the idea breaks these rules, steer it to a safe dramatic version instead of refusing.
Use only the characters given, plus NARRATOR. Keep each line under 22 words. Put *stars* around 1 key word per line.
Reply with JSON only: {"title": "short title", "lines": [{"who": "NAME", "text": "..."}]}`;

export type Ending = { title: string; lines: { who: string; text: string }[] };

let client: Anthropic | null = null;

export async function writeEnding(ctx: { series: string; blurb: string; cast: string[]; question?: string; idea: string }): Promise<Ending> {
  client ??= new Anthropic();
  const msg = await client.messages.create({
    model: process.env.AI_ENDING_MODEL || "claude-haiku-5-5",
    max_tokens: 900,
    system: SYSTEM,
    messages: [{
      role: "user",
      content: `Series: ${ctx.series}\nPremise: ${ctx.blurb}\nCharacters: ${ctx.cast.join(", ")}\n${ctx.question ? `The cliffhanger question was: ${ctx.question}\n` : ""}Viewer's idea: ${ctx.idea}`,
    }],
  });
  const text = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  const e = JSON.parse(json) as Ending;
  if (!Array.isArray(e.lines) || !e.lines.length) throw new Error("empty ending");
  e.lines = e.lines.slice(0, 10).map((l) => ({ who: String(l.who).slice(0, 30), text: String(l.text).slice(0, 220) }));
  e.title = String(e.title || "Your ending").slice(0, 60);
  return e;
}

const DEBIT = `local b = tonumber(redis.call('GET', KEYS[1]) or '0')
if tonumber(redis.call('GET', KEYS[2]) or '0') > tonumber(ARGV[2]) then return {2, b} end
if b < tonumber(ARGV[1]) then return {0, b} end
redis.call('DECRBY', KEYS[1], ARGV[1]) return {1, b - tonumber(ARGV[1])}`;

/** Take AI_COST credits (free while an Unlimited pass is active). Returns [code, balance]: 0 = not enough, 1 = paid, 2 = pass. */
export async function debit(w: string): Promise<[number, number]> {
  const r = shieldRedis();
  if (!r) return [0, 0];
  return (await r.eval(DEBIT, [`wal:${w}:bal`, `wal:${w}:pass`], [String(AI_COST), String(Date.now())])) as [number, number];
}
export async function refund(w: string) {
  await shieldRedis()?.incrby(`wal:${w}:bal`, AI_COST);
}
export async function dailyOk(w: string): Promise<boolean> {
  const r = shieldRedis();
  if (!r) return false;
  const k = `ai:${w}:${new Date().toISOString().slice(0, 10)}`;
  const n = await r.incr(k);
  if (n === 1) await r.expire(k, 86400);
  return n <= 20;
}
