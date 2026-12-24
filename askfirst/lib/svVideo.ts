/** Video records, the fal (PixVerse) render queue and the clip's copy on Vercel Blob. */
import { randomBytes } from "crypto";
import { put } from "@vercel/blob";
import { AI_STYLES, ENV, Fail, K, MOCK_OK, db, has, real } from "@/lib/sv";
import { commit, release, reserve } from "@/lib/svQuota";
import { OPENINGS } from "@/lib/svRules";
import type { Brand, Option, Script, Story } from "@/lib/svScript";

export const STYLES = ["2d", "3d", "cartoon", "clay", "anime", "real"] as const;
export type Style = (typeof STYLES)[number];
export const isAI = (s: Style) => s !== "2d" && s !== "3d";
export const styleOff = () => new Fail(400, "style_off", "That style isn't available yet. Pick 2D or 3D motion.");
export { OPENINGS };
const FAL_STYLE: Partial<Record<Style, string>> = { cartoon: "3d_animation", clay: "clay", anime: "anime" };
export const BLOB_ACCESS = process.env.BLOB_ACCESS === "public" ? ("public" as const) : ("private" as const);

const QUEUE = "https://queue.fal.run/";
const TIMEOUT = 10 * 60 * 1000;
const MAX_CLIP = 60 * 1024 * 1024;

type Job = { statusUrl: string; responseUrl: string; at: number };
export type Video = {
  id: string; uid: string; created: number; url: string; style: Style; opening?: string; goal: "ad" | "organic"; brand: Brand; script: Script;
  status: "script" | "rendering" | "ready" | "failed"; error?: string;
  // Missing on videos saved before story options. script/story are the chosen option, with the customer's edits.
  story?: Story; options?: Option[]; choice?: number;
  pending?: boolean; // the script is still being written
  renders: number; // renders that are running or succeeded (first + 1 redo)
  submits: number; // every render ever sent, to cap cost
  clip?: string; // Blob path, or "mock"
  job?: Job;
};

export const rendersLeft = (v: Video) => (AI_STYLES && isAI(v.style) ? Math.max(0, Math.min(2 - v.renders, 4 - v.submits)) : 0);
export const view = (v: Video) => ({
  id: v.id, created: v.created, url: v.url, style: v.style, opening: v.opening, goal: v.goal, brand: v.brand, script: v.script,
  status: v.status, error: v.error, clip: Boolean(v.clip), rendersLeft: rendersLeft(v),
  story: v.story || null, choice: v.choice || 0,
  options: (v.options || []).map((o, i) => (i === (v.choice || 0) && v.story ? { script: v.script, story: v.story } : o)),
});

export const save = (v: Video) => db().set(K(`video:${v.id}`), v);

/** The owner's video, or 404 (also for other people's). */
export async function getVideo(uid: string, id: string): Promise<Video> {
  const v = /^v_[0-9a-f]{24}$/.test(id) ? await db().get<Video>(K(`video:${id}`)) : null;
  if (!v || v.uid !== uid) throw new Fail(404, "not_found", "We couldn't find that video.");
  return v;
}

export async function listIds(uid: string): Promise<string[]> {
  return db().lrange<string>(K(`vids:${uid}`), 0, 49);
}

const UNLOCK = `if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0`;
/** One writer per video at a time (longer than a function can live). Returns null if someone else is at it. */
export async function locked<T>(id: string, fn: () => Promise<T>): Promise<T | null> {
  const r = db();
  const key = K(`lock:${id}`);
  const token = `t${randomBytes(8).toString("hex")}`;
  if (!(await r.set(key, token, { nx: true, ex: 75 }))) return null;
  try {
    return await fn();
  } finally {
    await r.eval(UNLOCK, [key], [token]).catch(() => {});
  }
}

async function failRender(v: Video, message: string) {
  v.job = undefined;
  v.renders = Math.max(0, v.renders - 1);
  v.status = v.clip ? "ready" : "failed"; // a failed redo keeps the clip they already have
  v.error = message;
  await save(v);
  if (!v.clip) await release(v.uid, v.id);
}

async function succeed(v: Video, clip: string) {
  v.clip = clip;
  v.job = undefined;
  v.status = "ready";
  v.error = undefined;
  await save(v);
  await commit(v.id);
}

const auth = () => ({ Authorization: `Key ${process.env.FAL_KEY}` });

/** Send one render. Call inside locked(). */
export async function render(req: Request, v: Video) {
  if (!isAI(v.style)) throw new Fail(400, "no_render", "This style doesn't need a render.");
  if (!AI_STYLES) throw styleOff();
  if (v.status === "rendering") return;
  if (v.pending) throw new Fail(409, "busy", "The script is still being written.");
  if (!v.script.scene) throw new Fail(409, "no_script", "This one has no script. Start a new video.");
  if (rendersLeft(v) < 1) throw new Fail(409, "no_renders", "No more renders for this video.");
  const live = real("video");
  // A first render that failed gave the video back, so take one again (does nothing while it is still held).
  if (!v.clip) await reserve(req, v.uid, v.id, v.brand.domain, true);
  v.renders++;
  v.submits++;
  v.status = "rendering";
  v.error = undefined;
  v.job = { statusUrl: "", responseUrl: "", at: Date.now() };
  await save(v);
  if (!live) return;
  try {
    let prompt = `${v.script.scene}\nNo text, no captions, no logos, no user interface.`;
    while (Buffer.byteLength(prompt) > 2000) prompt = prompt.slice(0, -50);
    const res = await fetch(QUEUE + (process.env.FAL_VIDEO_MODEL || "fal-ai/pixverse/v6/text-to-video"), {
      method: "POST",
      headers: { ...auth(), "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt, aspect_ratio: "9:16", resolution: "720p", duration: 5, style: FAL_STYLE[v.style],
        generate_audio_switch: true, enable_safety_checker: true,
        negative_prompt: "text, captions, letters, watermark, logo, user interface, nudity, gore",
      }),
      redirect: "error",
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`fal submit ${res.status}`);
    const d = (await res.json()) as { status_url?: string; response_url?: string };
    if (!d.status_url?.startsWith(QUEUE) || !d.response_url?.startsWith(QUEUE)) throw new Error("fal: unexpected reply");
    v.job = { statusUrl: d.status_url, responseUrl: d.response_url, at: Date.now() };
    await save(v);
  } catch (e) {
    console.error("sv render", e instanceof Error ? e.message : e);
    await failRender(v, "The video maker didn't answer. You weren't charged a video. Try again.");
  }
}

/** Only fal's own file hosts, so a reply can never point us at another address. */
function falFile(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" || u.port || u.username) return false;
    return u.hostname === "fal.media" || u.hostname.endsWith(".fal.media") || (u.hostname === "storage.googleapis.com" && u.pathname.startsWith("/falserverless/"));
  } catch {
    return false;
  }
}

const FAILED = "The AI clip didn't work. You weren't charged a video. Change the scene and try again.";

async function poll(v: Video, job: Job) {
  if (!has.video) {
    if (!MOCK_OK) return await failRender(v, FAILED); // no key: give the video back rather than break the list
    if (Date.now() - job.at > 4000) await succeed(v, "mock");
    return;
  }
  const stale = Date.now() - job.at > TIMEOUT;
  try {
    if (!job.statusUrl) {
      if (Date.now() - job.at > 90_000) await failRender(v, FAILED); // the submit never finished
      return;
    }
    const s = await fetch(job.statusUrl, { headers: auth(), redirect: "error", cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!s.ok) throw new Error(`fal status ${s.status}`);
    const st = (await s.json()) as { status?: string; error?: unknown };
    if (st.status !== "COMPLETED") {
      if (stale) await failRender(v, FAILED);
      return;
    }
    if (st.error) return await failRender(v, FAILED);
    const res = await fetch(job.responseUrl, { headers: auth(), redirect: "error", cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (res.status >= 400 && res.status < 500) return await failRender(v, FAILED);
    if (!res.ok) throw new Error(`fal result ${res.status}`);
    const out = (await res.json()) as { video?: { url?: string } };
    const src = out.video?.url || "";
    if (!falFile(src)) {
      console.error("sv: unexpected clip host");
      return await failRender(v, FAILED);
    }
    const file = await fetch(src, { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(30_000) });
    if (!file.ok || Number(file.headers.get("content-length") || 0) > MAX_CLIP) throw new Error(`clip ${file.status}`);
    const buf = Buffer.from(await file.arrayBuffer());
    if (buf.length > MAX_CLIP || buf.subarray(4, 8).toString() !== "ftyp") throw new Error("clip is not an MP4");
    const blob = await put(`sv/${ENV}/${v.id}-${v.submits}.mp4`, buf, { access: BLOB_ACCESS, contentType: "video/mp4", allowOverwrite: true });
    await succeed(v, blob.pathname);
  } catch (e) {
    console.error("sv poll", e instanceof Error ? e.message : e);
    if (stale) await failRender(v, FAILED);
  }
}

const due = (v: Video) => v.status === "rendering" || (v.pending === true && Date.now() - v.created > 180_000);

/** Move a video along if it needs it. Parallel calls do the work once. */
export async function refresh(v: Video): Promise<Video> {
  if (!due(v)) return v;
  const next = await locked(v.id, async () => {
    const cur = await getVideo(v.uid, v.id);
    if (!due(cur)) return cur;
    if (cur.pending) {
      cur.pending = false; // the writer died: give the video back
      await save(cur);
      await release(cur.uid, cur.id);
    } else if (cur.job) await poll(cur, cur.job);
    return cur;
  });
  return next || v;
}
