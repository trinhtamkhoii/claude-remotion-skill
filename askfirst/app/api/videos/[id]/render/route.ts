import { Fail, handle, json } from "@/lib/sv";
import { requireUser } from "@/lib/svAccount";
import { getVideo, locked, render, view } from "@/lib/svVideo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(req, async () => {
    const user = await requireUser();
    const { id } = await ctx.params;
    await getVideo(user.id, id);
    const video = await locked(id, async () => {
      const v = await getVideo(user.id, id);
      await render(req, v);
      return v;
    });
    if (!video) throw new Fail(409, "busy", "One moment, then try again.");
    return json({ video: view(video) });
  });
}
