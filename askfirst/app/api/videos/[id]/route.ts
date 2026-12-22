import { Fail, handle, json, readBody } from "@/lib/sv";
import { requireUser } from "@/lib/svAccount";
import { cleanScript, type Script } from "@/lib/svScript";
import { getVideo, locked, refresh, save, view } from "@/lib/svVideo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Ctx = { params: Promise<{ id: string }> };
const FIELDS = ["hook", "line1", "line2", "cta", "scene", "caption"] as const;

export async function GET(req: Request, ctx: Ctx) {
  return handle(req, async () => {
    const user = await requireUser();
    const video = await refresh(await getVideo(user.id, (await ctx.params).id));
    return json({ video: view(video) });
  });
}

export async function PATCH(req: Request, ctx: Ctx) {
  return handle(req, async () => {
    const user = await requireUser();
    const { id } = await ctx.params;
    await getVideo(user.id, id);
    const body = await readBody(req);
    const edits = (body.script && typeof body.script === "object" ? body.script : {}) as Record<string, unknown>;
    const busy = () => new Fail(409, "busy", "This video is being made. Edit it when it's done.");
    const video = await locked(id, async () => {
      const v = await getVideo(user.id, id);
      if (v.pending || v.status === "rendering") throw busy();
      const next: Script = { ...v.script };
      for (const k of FIELDS) {
        const value = edits[k];
        if (typeof value === "string") next[k] = value.slice(0, 900);
      }
      v.script = cleanScript(next);
      await save(v);
      return v;
    });
    if (!video) throw busy();
    return json({ video: view(video) });
  });
}
