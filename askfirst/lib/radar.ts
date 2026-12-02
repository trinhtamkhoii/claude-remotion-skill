import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { shieldRedis } from "./shield";
import { today } from "./store";

/**
 * Scam Radar: one short "scam to watch for today" plus a 5-second "spot the scam" quiz.
 * A daily reason to open AskFirst. Made once a day in English from current news (web search),
 * then translated once per language and cached, so the cost is a few cents a day in total.
 */

export const RadarSchema = z.object({
  title: z.string().describe("Short name of today's scam, max 8 words, e.g. 'Fake toll bill texts'."),
  story: z.string().describe("2-3 plain sentences: what the scammers say and what they want. For a 75-year-old."),
  sign: z.string().describe("One sentence: the tell-tale sign to look for."),
  action: z.string().describe("One sentence: exactly what to do if it happens."),
  quiz_message: z
    .string()
    .describe("A realistic short text message (max 220 characters) for a quiz. Use made-up names, numbers and fake domains ending in .example."),
  quiz_is_scam: z.boolean().describe("Whether quiz_message is a scam. Make it a scam on most days, but sometimes a real, safe message."),
  quiz_explain: z.string().describe("One or two sentences explaining the answer."),
  source: z.string().describe("Name of the organisation whose recent warning this is based on, e.g. 'FTC', 'FBI', 'AARP'. Empty if none."),
});
export type Radar = z.infer<typeof RadarSchema>;

export const RADAR_LANGS: Record<string, string> = {
  en: "English", es: "Spanish", vi: "Vietnamese", zh: "Simplified Chinese", ko: "Korean", tl: "Tagalog", hi: "Hindi",
  pt: "Portuguese", ru: "Russian", ar: "Arabic", fr: "French", ja: "Japanese",
};

export function radarLang(lang: string | null | undefined): string {
  const l = (lang ?? "en").toLowerCase();
  if (l.startsWith("fil")) return "tl";
  const base = l.split("-")[0];
  return RADAR_LANGS[base] ? base : "en";
}

const client = new Anthropic();

const WRITE_PROMPT = `You write AskFirst's daily "Scam Radar" for older adults (mostly in the US) and their families.
Search the web for a scam that official sources (FTC consumer alerts, FBI IC3, AARP Fraud Watch, state attorneys general, the USPS or IRS) warned about in the last few weeks. Prefer scams that target older people: impersonation (bank, government, delivery, toll, Medicare), grandchild/voice-clone calls, tech support, romance and investment, fake shops.
Write in plain, warm English. Short sentences. No jargon, no acronyms without explanation, never scary or shaming.
Never put a real phone number or a real website in the quiz; use .example domains and 555 numbers.
Today's date: {date}. Avoid repeating these recent topics: {recent}.`;

const TRANSLATE_PROMPT = `Translate this AskFirst Scam Radar into natural, simple {language} that an older person reads easily.
Keep the meaning exact. Keep fake web addresses and numbers unchanged. Keep "source" unchanged. Return the same fields.`;

async function parse(system: string, user: string, withSearch: boolean): Promise<Radar> {
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: user }];
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await client.beta.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 8000,
      system,
      messages,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      ...(withSearch ? { tools: [{ type: "web_search_20260209" as const, name: "web_search" as const, max_uses: 3 }] } : {}),
      output_config: { effort: withSearch ? "medium" : "low", format: betaZodOutputFormat(RadarSchema) },
    });
    if (response.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: response.content });
      continue;
    }
    if (!response.parsed_output) throw new Error(`No radar (stop_reason: ${response.stop_reason})`);
    return response.parsed_output;
  }
  throw new Error("Radar took too long");
}

/** Today's radar in this language, making it if needed. Returns null if it can't be made right now. */
export async function getRadar(langInput: string | null | undefined, opts: { create?: boolean } = {}): Promise<Radar | null> {
  const lang = radarLang(langInput);
  const r = shieldRedis();
  if (!r) return null;
  const day = today();
  const key = `radar:${day}:${lang}`;
  const cached = await r.get<Radar | string>(key);
  if (cached) return typeof cached === "string" ? (JSON.parse(cached) as Radar) : cached;
  if (opts.create === false) return null;

  // Only one request makes it; others get null and try again shortly.
  const lock = await r.set(`${key}:lock`, "1", { nx: true, ex: 180 });
  if (!lock) return null;
  try {
    let radar: Radar;
    if (lang === "en") {
      const recent = ((await r.lrange<string>("radar:recent", 0, 13)) ?? []).join("; ") || "none";
      radar = await parse(WRITE_PROMPT.replace("{date}", day).replace("{recent}", recent), "Write today's Scam Radar.", true);
      await r.lpush("radar:recent", radar.title);
      await r.ltrim("radar:recent", 0, 29);
    } else {
      const en = await getRadar("en");
      if (!en) {
        await r.del(`${key}:lock`);
        return null;
      }
      radar = await parse(TRANSLATE_PROMPT.replace("{language}", RADAR_LANGS[lang]), JSON.stringify(en), false);
    }
    await r.set(key, JSON.stringify(radar), { ex: 60 * 60 * 48 });
    return radar;
  } catch (err) {
    console.error("radar failed", err);
    await r.del(`${key}:lock`);
    return null;
  }
}
