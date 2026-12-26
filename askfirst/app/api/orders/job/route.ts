import { head } from "@vercel/blob";
import { generateClientTokenFromReadWriteToken } from "@vercel/blob/client";
import { originOf } from "@/lib/config";
import { Fail, handle, has, json, readBody, text } from "@/lib/sv";
import { heldOrder, report, standing, takeOrder } from "@/lib/svOrder";
import { ours } from "@/lib/svOurs";
import { ACCESS, writeScene } from "@/lib/svScene";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const MB = 1024 * 1024;
/** Good for this one file and ten minutes, so no key ever sits on the machine that draws. */
const pass = async (path: string) => ({
  path,
  access: ACCESS,
  token: await generateClientTokenFromReadWriteToken({ pathname: path, allowedContentTypes: ["video/mp4"], maximumSizeInBytes: 40 * MB, validUntil: Date.now() + 600000, addRandomSuffix: false, allowOverwrite: true }),
});

/** The drawing machine's side, wherever it runs (company/maker/worker.py). {do: check | take | say | upload | done | fail}. take with an id takes only that order; check changes no order and calls no AI. A film ends in final check: only we mark it ready. */
export async function POST(req: Request) {
  return handle(req, async () => {
    ours(req);
    const b = await readBody(req);
    if (b.do === "check") return json({ ...(await standing(b.id)), script: has.script, up: await pass("films/check.mp4").catch(() => null) });
    if (b.do === "take") {
      const { order: o, why } = await takeOrder(b.id);
      if (!o) return json({ job: null, why });
      const scene = await writeScene(o).catch((e: unknown) => (e instanceof Error ? e : new Error("scene")));
      if (scene instanceof Error) {
        console.error("scene", scene.message);
        await report(o, { fail: "script: " + text(scene.message, 100) });
        return json({ job: null, why: "script" });
      }
      if (!scene) {
        await report(o, { hand: "needs a person" });
        return json({ job: null, why: "hand" });
      }
      return json({ job: { id: o.id, pass: o.run?.pass, scene, idea: { title: o.idea.title, scenes: o.idea.scenes } } });
    }
    const o = await heldOrder(b.id, b.pass);
    const name = `${o.id}-${o.run?.pass}.mp4`;
    const path = `films/${name}`;
    if (b.do === "say") await report(o, { stage: b.stage });
    else if (b.do === "fail") await report(o, { fail: text(b.why, 200) || "failed", ours: b.ours === true });
    else if (b.do === "upload") return json(await pass(path));
    else if (b.do === "done") {
      const f = await head(path).catch(() => null);
      if (!f || f.size < MB / 4) throw new Fail(400, "no_film", "The film is not there.");
      await report(o, { video: `${originOf(req)}/api/orders/film/${name}` });
    } else throw new Fail(400, "bad_do", "check, take, say, upload, done or fail.");
    return json({ ok: true });
  });
}
