import { signup } from "@/lib/svAccount";
import { handle, json, readBody } from "@/lib/sv";

export const runtime = "nodejs";

export async function POST(req: Request) {
  return handle(req, async () => {
    await signup(req, await readBody(req));
    return json({ ok: true });
  });
}
