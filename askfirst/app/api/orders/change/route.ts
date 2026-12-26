import { handle, json, readBody } from "@/lib/sv";
import { requireUser } from "@/lib/svAccount";
import { changeOrder, viewOrder } from "@/lib/svOrder";

export const runtime = "nodejs";

export async function POST(req: Request) {
  return handle(req, async () => json({ order: viewOrder(await changeOrder(await requireUser(), await readBody(req))) }));
}
