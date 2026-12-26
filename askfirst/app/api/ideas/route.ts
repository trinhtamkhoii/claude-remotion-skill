import { pageText } from "@/lib/reader";
import { Fail, K, bump, count, day, handle, ipHash, json, readBody, real, siteUrl, text } from "@/lib/sv";
import { currentUser } from "@/lib/svAccount";
import { readDraft, saveDraft, writeIdeas } from "@/lib/svIdeas";
import { sources } from "@/lib/svPlan";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** POST {url, about?, change?, prev?} -> {id, ideas}. No account needed, so it is limited per network (per account for buyers) and per day. */
export async function POST(req: Request) {
  return handle(req, async () => {
    const b = await readBody(req);
    const { url } = siteUrl(b.url);
    const about = text(b.about, 300);
    real("script"); // "not_open" in production without the Claude key
    const user = await currentUser();
    const own = user ? await sources(user.id).catch(() => null) : null;
    const buyer = Boolean(own && (own.plan?.active || own.list.some((x) => x.left > 0)));
    const [who, max] = buyer ? [`user:${user!.id}`, 30] : [`ip:${ipHash(req)}`, 8];
    if ((await bump(K(`ideas:${who}:${day()}`), 172800)) > max) throw new Fail(429, "slow_down", "That's all the ideas for today.");
    const change = text(b.change, 200);
    const before = change ? ((await readDraft(b.prev))?.ideas ?? []) : [];
    const page = await pageText(url).catch(() => "");
    if (!page && !about) throw new Fail(422, "cant_read", "We couldn't open that website. Tell us in one line what your product does.");
    // counted only when the AI is about to be asked; buyers have their own limit and are never shut out by visitors
    if (!buyer && (await bump(K(`ideas:all:${day()}`), 172800)) > Number(process.env.IDEAS_DAILY_MAX || 200)) throw new Fail(429, "slow_down", "We're very busy today.");
    try {
      const ideas = await writeIdeas(url, about, page, change, before);
      await count("ideas");
      return json({ id: await saveDraft({ url, about, ideas }), ideas: ideas.map(({ title, scenes }) => ({ title, scenes })) });
    } catch (e) {
      if (e instanceof Fail) throw e;
      console.error("sv ideas", e instanceof Error ? e.message : e);
      throw new Fail(502, "ideas_failed", "We couldn't write your ideas just now.");
    }
  });
}
