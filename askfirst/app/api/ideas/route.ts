import { pageText } from "@/lib/reader";
import { Fail, K, bump, count, day, handle, ipHash, json, readBody, real } from "@/lib/sv";
import { writeIdeas } from "@/lib/svIdeas";
import { readBrief } from "@/lib/svOrder";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** POST {url, about, style, concept} -> three ideas. No account needed, so it is limited per network and per day. */
export async function POST(req: Request) {
  return handle(req, async () => {
    const brief = readBrief(await readBody(req));
    real("script"); // "not_open" in production without the Claude key
    if ((await bump(K(`ideas:ip:${ipHash(req)}:${day()}`), 172800)) > 8) throw new Fail(429, "slow_down", "That's all the ideas for today. Come back tomorrow, or order one you like.");
    if ((await bump(K(`ideas:all:${day()}`), 172800)) > Number(process.env.IDEAS_DAILY_MAX || 200)) throw new Fail(429, "slow_down", "We're very busy today. Please try again tomorrow.");
    const page = await pageText(brief.url).catch(() => ""); // without it the ideas use what they typed
    try {
      const ideas = await writeIdeas(brief, page);
      await count("ideas");
      return json({ ideas, read: Boolean(page) });
    } catch (e) {
      if (e instanceof Fail) throw e;
      console.error("sv ideas", e instanceof Error ? e.message : e);
      throw new Fail(502, "ideas_failed", "We couldn't write your ideas just now. Please try again.");
    }
  });
}
