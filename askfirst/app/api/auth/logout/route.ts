import { signOut } from "@/lib/svAccount";
import { handle, json } from "@/lib/sv";

export const runtime = "nodejs";

export async function POST(req: Request) {
  return handle(req, async () => {
    await signOut();
    return json({ ok: true });
  });
}
