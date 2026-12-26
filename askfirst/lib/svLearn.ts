/** What a monthly customer's own posts did: they paste the links, our team reads the public numbers and writes what worked. No account access, no scraper. */
import { Fail, K, db, text } from "@/lib/sv";

export type Post = { url: string; views?: number; likes?: number; comments?: number; at?: number };
export type Learn = { posts: Post[]; note?: string };

const key = (uid: string) => K(`learn:${uid}`);
export const learnOf = async (uid: string): Promise<Learn> => (await db().get<Learn>(key(uid))) ?? { posts: [] };

function postUrl(raw: unknown): string {
  const s = text(raw, 500);
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : "https://" + s);
    if (u.hostname.includes(".") && u.pathname.length > 1 && !u.username) return u.href;
  } catch {
    /* fall through */
  }
  throw new Fail(400, "bad_url", "Paste the full link of your post.");
}

/** The customer's paste (no numbers), or our reading of it. */
export async function setPost(uid: string, raw: unknown, read?: Record<string, unknown>): Promise<Learn> {
  const url = postUrl(raw);
  const l = await learnOf(uid);
  let post = l.posts.find((p) => p.url === url);
  if (!post) {
    if (l.posts.length >= 200) throw new Fail(429, "slow_down", "That's a lot of posts. Message our CEO.");
    post = { url };
    l.posts.unshift(post);
  }
  if (read) {
    const n = (v: unknown) => (Number.isInteger(Number(v)) && Number(v) >= 0 ? Number(v) : undefined);
    Object.assign(post, { views: n(read.views), likes: n(read.likes), comments: n(read.comments), at: Date.now() });
  }
  await db().set(key(uid), l);
  return l;
}

/** "What worked, what we change next". Shown on their page and given to the writer of their next scripts. */
export async function setNote(uid: string, raw: string): Promise<Learn> {
  const l = { ...(await learnOf(uid)), note: raw.trim().slice(0, 1500) };
  await db().set(key(uid), l);
  return l;
}
