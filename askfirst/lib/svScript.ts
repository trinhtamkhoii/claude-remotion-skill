/** Claude directs the story: one call returns a few options. The website text is untrusted data. */
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { Fail, real } from "@/lib/sv";
import { MOODS, OPENINGS, OPTIONS, RULES, TEMPLATES, WORDS, type Mood, type Template } from "@/lib/svRules";

export type Brand = { name: string; domain: string; headline: string; description: string };
export type Script = { hook: string; line1: string; line2: string; cta: string; scene: string; caption: string };
export type Story = { template: Template; why: string; mood: Mood; mess: string; feature: string; voice: string; opening: string };
export type Option = { script: Script; story: Story };

const OPENING_IDS = Object.keys(OPENINGS) as [string, ...string[]];

/* What Claude must return (the API enforces the shape and the lists, not lengths or counts). */
const Item = z.object({
  template: z.enum(TEMPLATES), why: z.string(), mood: z.enum(MOODS), mess: z.string(), feature: z.string(),
  opening: z.enum(OPENING_IDS), voice: z.string(),
  hook: z.string(), line1: z.string(), line2: z.string(), cta: z.string(), caption: z.string(), scene: z.string(),
});
const Out = z.object({ allowed: z.boolean(), options: z.array(Item) });

/* How we read it: a missing or wrong field becomes empty (or the first choice) instead of losing the whole answer. */
const str = z.string().catch("");
const Loose = z.object({
  template: z.enum(TEMPLATES).optional().catch(undefined), mood: z.enum(MOODS).catch("worried"), opening: z.enum(OPENING_IDS).catch("button"),
  why: str, mess: str, feature: str, voice: str, hook: str, line1: str, line2: str, cta: str, caption: str, scene: str,
});
const Read = z.object({ allowed: z.boolean(), options: z.array(Loose.nullable().catch(null)).catch([]) });

const words = (s: string, n: number) => s.trim().split(/\s+/).slice(0, n).join(" ").slice(0, 120);
const count = (s: string) => (s ? s.split(/\s+/).length : 0);
const fits = (s: string, n: number) => s !== "" && count(s) <= n && s.length <= n * 14;

/** Numbers written in a text ("1,000" and "1000" are the same). 2D, 3D, B2B and hashtags are not claims. */
function numbers(s: string): string[] {
  const found = s.replace(/#[a-z]\w*/gi, " ").replace(/\b(2D|3D|B2B|B2C)\b/gi, " ").match(/\d(?:[\d,.]*\d)?/g);
  return found ? found.map((n) => n.replace(/,/g, "")) : [];
}

/** Claude's text if it is short enough and invents no number; else the fallback. Never cut in half. */
function pick(raw: string, n: number, source: Set<string>, fallback: string): string {
  const s = raw.replace(/\s+/g, " ").trim();
  return fits(s, n) && numbers(s).every((x) => source.has(x)) ? s : fallback;
}

/** The first whole clause of the site's own words that fits, else the last choice. */
function own(n: number, last: string, ...texts: string[]): string {
  for (const t of texts) {
    const clause = t.split(/[.!?;:|]|\s[–—-]\s|,\s/)[0].trim();
    if (count(clause) >= 2 && fits(clause, n)) return clause;
  }
  return last;
}

function finish(o: z.infer<typeof Loose>, i: number, brand: Brand, source: Set<string>, ai: boolean): Option {
  const hook = pick(o.hook, WORDS.hook, source, own(WORDS.hook, "Still doing this by hand?", brand.headline));
  const line1 = pick(o.line1, WORDS.line1, source, fits(`Meet ${brand.name}`, WORDS.line1) ? `Meet ${brand.name}` : "There is an easier way");
  const line2 = pick(o.line2, WORDS.line2, source, own(WORDS.line2, brand.domain, brand.description, brand.headline));
  const cta = pick(o.cta, WORDS.cta, source, fits(`Try ${brand.name}`, WORDS.cta) ? `Try ${brand.name}` : "Try it today");
  const caption = o.caption.trim().slice(0, 600);
  return {
    script: {
      hook, line1, line2, cta,
      scene: ai ? o.scene.trim().slice(0, 900) : "",
      caption: caption && numbers(caption).every((x) => source.has(x)) ? caption : `${hook}\n${line1}: ${brand.domain}\n#saas #software #startup`,
    },
    story: {
      template: o.template || TEMPLATES[i % TEMPLATES.length],
      why: pick(o.why, WORDS.why, source, ""),
      mood: o.mood,
      mess: pick(o.mess, WORDS.mess, source, "the busywork"),
      feature: pick(o.feature, WORDS.feature, source, brand.name.slice(0, 40)),
      voice: pick(o.voice, WORDS.voice, source, `${hook} ${line1}.`),
      opening: o.opening,
    },
  };
}

/** The customer's own edits: their words, only held to the lengths the videos are drawn for. */
export function cleanScript(s: Script): Script {
  return {
    hook: words(s.hook, 7), line1: words(s.line1, 7), line2: words(s.line2, 10), cta: words(s.cta, 5),
    scene: s.scene.trim().slice(0, 900), caption: s.caption.trim().slice(0, 600),
  };
}

/** Test mode (previews and local runs without a key): fixed words, clearly not written by AI. */
function mock(brand: Brand, ai: boolean): Option[] {
  const hooks = ["Still doing this by hand?", "Not this again", "Watch it do the work"];
  return TEMPLATES.map((template, i) =>
    finish(
      {
        template, mood: MOODS[i], opening: "button", why: "Test story, not written by AI.", mess: "the busywork", feature: brand.name,
        voice: `${hooks[i]} Meet ${brand.name}.`, hook: hooks[i], line1: `Meet ${brand.name}`, line2: "Test words, not written by AI",
        cta: "Try it today", caption: `Test caption for ${brand.name}.\n#saas #startup #software`,
        scene: "A tired cartoon worker at a messy desk suddenly smiles as the papers tidy themselves.",
      },
      i, brand, new Set<string>(), ai,
    ),
  );
}

let client: Anthropic | null = null;

/** One Claude call. ai = the style has an AI clip, so each option also needs its scene. */
export async function writeStories(
  brand: Brand, style: string, ai: boolean, goal: "ad" | "organic", pageText: string, opening?: string,
): Promise<Option[]> {
  if (!real("script")) return mock(brand, ai).map((o) => (opening ? { ...o, story: { ...o.story, opening } } : o));
  client ??= new Anthropic();
  const model = process.env.SCRIPT_MODEL || "claude-opus-5-6";
  const fallback = /^claude-(opus-5|sonnet-5-[56]|fable-5-[12])/.test(model);
  const purpose = goal === "ad" ? "a paid ad that gets sign-ups" : "an organic social post that teaches one useful thing and mentions the product once";
  const site = JSON.stringify({ ...brand, pageText }).replace(/</g, "\\u003c");
  const clip = ai
    ? " This style opens with a 5-second AI video clip: give each option a scene (one visual joke or small disaster showing the pain, visible in the first second, one location, one camera move, one named sound, invented characters or objects only, no text, logos, screens, real people, brands or the product's name, at most 900 characters)."
    : "";
  const chosen = opening ? ` The customer picked this 3D opening, so every hook must fit it: ${OPENINGS[opening]}.` : "";
  // No prompt caching: a cache lives 5 minutes, and at launch traffic most calls would pay to write it and never read it.
  const started = Date.now();
  const msg = await client.beta.messages.create(
    {
      model,
      max_tokens: 6000,
      system: RULES,
      messages: [{ role: "user", content: `Direct ${purpose}. Visual style: ${style}.${clip}${chosen}\n<site>\n${site}\n</site>` }],
      output_config: { effort: "low", format: zodOutputFormat(Out) },
      betas: fallback ? ["server-side-fallback-2026-07-01"] : undefined,
      fallbacks: fallback ? "default" : undefined,
    },
    { timeout: 45_000, maxRetries: 0 },
  );
  console.log("script call", msg.model, `${Date.now() - started}ms`, `in=${msg.usage.input_tokens}`, `out=${msg.usage.output_tokens}`); // cost and speed, no customer data
  const refused = () => new Fail(422, "refused", "We can't make a video for this website.");
  if (msg.stop_reason === "refusal") throw refused();
  if (msg.stop_reason !== "end_turn") throw new Error(`script stopped: ${msg.stop_reason}`);
  let text = "";
  for (const block of msg.content) if (block.type === "text") text = block.text;
  const out = Read.parse(JSON.parse(text));
  if (!out.allowed) throw refused();

  const source = new Set(numbers([brand.name, brand.domain, brand.headline, brand.description, pageText].join(" ")));
  const options: Option[] = [];
  const seen = new Set<string>();
  for (const item of out.options) {
    if (!item || (!item.hook.trim() && !item.line1.trim())) continue;
    const option = finish(item, options.length, brand, source, ai);
    if (opening) option.story.opening = opening; // the customer's pick always wins
    const key = `${option.story.template} ${option.script.hook.toLowerCase()}`;
    if (seen.has(key) || (ai && !option.script.scene)) continue;
    seen.add(key);
    options.push(option);
    if (options.length === OPTIONS) break;
  }
  if (!options.length) throw new Error("empty script");
  return options;
}
