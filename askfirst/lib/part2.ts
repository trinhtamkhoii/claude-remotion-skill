import stories from "@/public/feed/p2.json";

/** Part 2 stories. public/feed/p2.json is the one list (the page reads it too): id -> { title, a: { id }, b: { id }, ... }. */
type Story = { title: string; a: { id: string }; b: { id: string } };
const STORIES = stories as unknown as Record<string, Story>;

export const STORY_RE = /^[a-z0-9-]{1,40}$/;
export const BRANCH_RE = /^[a-z0-9-]{1,20}$/;

export function storyOf(id: unknown): Story | null {
  return typeof id === "string" && STORY_RE.test(id) && Object.prototype.hasOwnProperty.call(STORIES, id) ? STORIES[id] : null;
}

/** "crawl" / "run" -> itself if it is one of this story's two branches, else null. */
export function branchOf(st: Story, v: unknown): string | null {
  return v === st.a.id || v === st.b.id ? (v as string) : null;
}

/** The wallet's unlock key for a story's Part 2. */
export const unlockKey = (story: string) => `p2:${story}`;
