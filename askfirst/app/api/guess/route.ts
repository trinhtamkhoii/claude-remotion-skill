// POST {url, brand}: who we think pays for this and why, to prefill the optional card. "" = no guess.
import { pageText } from "@/lib/reader";
import { handle, has, json, readBody, text } from "@/lib/sv";
import { requireUser } from "@/lib/svAccount";
import { guessAllowed } from "@/lib/svQuota";
import { guessBuyer } from "@/lib/svScript";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(req: Request) {
  return handle(req, async () => {
    const user = await requireUser();
    const b = await readBody(req);
    const url = text(b.url, 300);
    if (!has.script || !url || !(await guessAllowed(user.id))) return json({ guess: "" });
    const raw = (b.brand && typeof b.brand === "object" ? b.brand : {}) as Record<string, unknown>;
    const brand = { name: text(raw.name, 40), domain: "", headline: text(raw.headline, 120), description: text(raw.description, 220) };
    try {
      const page = await pageText(url);
      return json({ guess: page ? await guessBuyer(brand, page) : "" });
    } catch (e) {
      console.error("sv guess", e instanceof Error ? e.message : e);
      return json({ guess: "" });
    }
  });
}
