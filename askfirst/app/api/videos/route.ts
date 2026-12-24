import { pageText } from "@/lib/reader";
import { AI_STYLES, Fail, K, db, handle, json, newId, readBody, real, text } from "@/lib/sv";
import { requireUser } from "@/lib/svAccount";
import { planOf } from "@/lib/svPlan";
import { commit, countFail, mayFail, release, reserve, scriptAllowed, siteScriptAllowed } from "@/lib/svQuota";
import { readVoice, writeStories, type Brand } from "@/lib/svScript";
import { OPENINGS, STYLES, isAI, listIds, refresh, save, styleOff, view, type Style, type Video } from "@/lib/svVideo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  return handle(req, async () => {
    const user = await requireUser();
    const ids = await listIds(user.id);
    const found = ids.length ? await db().mget<(Video | null)[]>(ids.map((id) => K(`video:${id}`))) : [];
    const videos = found.filter((v): v is Video => Boolean(v && v.uid === user.id));
    let checks = 1; // move one waiting video along per request (a clip copy can take a while)
    const out: Video[] = [];
    for (const v of videos) {
      const waiting = v.status === "rendering" || v.pending;
      out.push(waiting && checks-- > 0 ? await refresh(v) : v);
    }
    return json({ videos: out.filter((v) => !v.pending).slice(0, 50).map(view) });
  });
}

function site(raw: unknown): { url: string; host: string } {
  const s = text(raw, 300);
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : "https://" + s);
    const host = u.hostname.toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) && !/^[0-9.]+$/.test(host)) return { url: u.href.slice(0, 300), host };
  } catch {
    /* fall through */
  }
  throw new Fail(400, "bad_url", "That doesn't look like a website link.");
}

export async function POST(req: Request) {
  return handle(req, async () => {
    const user = await requireUser();
    const b = await readBody(req);
    const style = STYLES.find((s) => s === b.style) as Style | undefined;
    if (!style) throw new Fail(400, "bad_style", "Pick a video style.");
    if (isAI(style) && !AI_STYLES) throw styleOff();
    const opening = !isAI(style) && typeof b.opening === "string" && Object.hasOwn(OPENINGS, b.opening) ? b.opening : undefined;
    const goal = b.goal === "organic" ? "organic" : "ad";
    const { url, host } = site(b.url);
    const raw = (b.brand && typeof b.brand === "object" ? b.brand : {}) as Record<string, unknown>;
    const brand: Brand = {
      name: text(raw.name, 40) || host, domain: host,
      headline: text(raw.headline, 120), description: text(raw.description, 220),
    };
    const ai = isAI(style);
    real("script"); // both throw "not_open" in production before anything is used up
    if (ai) real("video");
    if (!(await scriptAllowed(user.id))) throw new Fail(429, "slow_down", "That's a lot of videos for one day. Come back tomorrow.");

    // Paying customers skip the two free-user limits below; their 30 calls a day still apply.
    const plan = await planOf(user.id);
    const paying = Boolean(plan && plan.active && !plan.waiting);
    if (!paying && !(await mayFail(req, user.id))) throw new Fail(429, "slow_down", "Too many tries that didn't work today. Come back tomorrow.");

    const id = newId("v");
    await reserve(req, user.id, id, host, ai);
    const video: Video = {
      id, uid: user.id, created: Date.now(), url, style, opening, goal, brand,
      script: { hook: "", line1: "", line2: "", cta: "", scene: "", caption: "" },
      status: "failed", error: "We couldn't finish writing this one.", pending: true, renders: 0, submits: 0,
    };
    const list = K(`vids:${user.id}`);
    let called = false; // true once Claude was asked, so a refusal or failure counts
    try {
      await save(video);
      await db().lpush(list, id);
      await db().ltrim(list, 0, 99);
      // Best effort, never stored: without it the script is written from the brand text alone.
      const page = await pageText(url).catch(() => "");
      if (!paying && !(await siteScriptAllowed())) throw new Fail(429, "slow_down", "We're very busy today. You weren't charged a video. Please try again tomorrow.");
      called = true;
      // The note, captions and social text go to the writer only; none of it is saved on the video.
      const options = await writeStories(brand, style, ai, goal, page, opening, readVoice(b.voice));
      video.options = options;
      video.choice = 0;
      video.script = options[0].script;
      video.story = options[0].story;
      video.status = ai ? "script" : "ready";
      video.error = undefined;
      video.pending = false;
      await save(video);
      if (!ai) await commit(id);
    } catch (e) {
      if (called && !paying) await countFail(req, user.id).catch(() => {});
      await release(user.id, id);
      await db().del(K(`video:${id}`));
      await db().lrem(list, 0, id);
      if (e instanceof Fail) throw e;
      console.error("sv script", e instanceof Error ? e.message : e);
      throw new Fail(502, "script_failed", "We couldn't write the script. You weren't charged a video. Try again.");
    }
    return json({ video: view(video) }, 201);
  });
}
