import { handle, json, readBody } from "@/lib/sv";
import { requireUser } from "@/lib/svAccount";
import { subscribe } from "@/lib/svPlan";

export const runtime = "nodejs";

export async function POST(req: Request) {
  return handle(req, async () => json({ url: await subscribe(req, await requireUser(), (await readBody(req)).plan) }));
}
