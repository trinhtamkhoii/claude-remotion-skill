import { NextResponse } from "next/server";
import { COST, FAL, cleanDevice, refund, spend, studioMock, type Shot } from "@/lib/studio";

export const runtime = "nodejs";
export const maxDuration = 60;

const FAL_HOST = /^https:\/\/([a-z0-9-]+\.)*(fal\.run|fal\.ai|fal\.media)\//;
const auth = () => ({ Authorization: `Key ${process.env.FAL_KEY}`, "Content-Type": "application/json" });

type Job = { kind: "clip" | "vo"; i: number; status: string; resp: string };

async function submit(model: string, input: Record<string, unknown>): Promise<{ status: string; resp: string }> {
  const r = await fetch(`https://queue.fal.run/${model}`, { method: "POST", headers: auth(), body: JSON.stringify(input) });
  const j = (await r.json()) as { status_url?: string; response_url?: string };
  if (!r.ok || !j.status_url || !j.response_url) throw new Error(`fal ${model}: ${r.status}`);
  return { status: j.status_url, resp: j.response_url };
}

/**
 * POST /api/studio/shots { script:{shots,vo}, image?, device } -> { mock, jobs } : starts one clip per shot and one voiceover at fal.ai (live only).
 * Mock mode starts nothing: the page draws sample scenes itself.
 */
export async function POST(req: Request) {
  if (studioMock()) return NextResponse.json({ mock: true, jobs: [] });
  let b: { script?: { shots?: Shot[]; vo?: unknown }; image?: unknown; device?: unknown } = {};
  try {
    b = (await req.json()) ?? {};
  } catch {
    /* empty */
  }
  const device = cleanDevice(b.device);
  const raw = b.script?.shots;
  const shots: Shot[] = Array.isArray(raw) ? raw.slice(0, 8) : [];
  if (!device || !shots.length) return NextResponse.json({ error: "bad request" }, { status: 400 });
  if (!(await spend(device, COST.ad))) return NextResponse.json({ error: "Not enough credits.", needCredits: true }, { status: 402 });
  const image = typeof b.image === "string" && /^https:\/\//.test(b.image) ? b.image : "";
  try {
    const jobs: Job[] = await Promise.all([
      ...shots.map(async (s, i): Promise<Job> => {
        const prompt = `${String(s.visual).slice(0, 400)}. Vertical 9:16 product ad shot, no text, no logos.`;
        const j = image ? await submit(FAL.video, { prompt, image_url: image, duration: "5", aspect_ratio: "9:16" }) : await submit(FAL.textVideo, { prompt, duration: "5", aspect_ratio: "9:16" });
        return { kind: "clip", i, ...j };
      }),
      submit(FAL.tts, { prompt: shots.map((s) => String(s.cap)).join(" ").slice(0, 1000) }).then((j): Job => ({ kind: "vo", i: 0, ...j })),
    ]);
    return NextResponse.json({ mock: false, jobs });
  } catch (err) {
    console.error("studio shots", err);
    await refund(device, COST.ad);
    return NextResponse.json({ error: "Couldn't start the video. Your credits were returned." }, { status: 502 });
  }
}

/** GET ?status=<fal status url>&resp=<fal response url> -> { done, url } ;  GET ?media=<fal file url> -> the file (same origin, so the page can record it). */
export async function GET(req: Request) {
  if (studioMock()) return NextResponse.json({ error: "mock" }, { status: 404 });
  const q = new URL(req.url).searchParams;
  const media = q.get("media");
  if (media) {
    if (!FAL_HOST.test(media)) return NextResponse.json({ error: "bad request" }, { status: 400 });
    const r = await fetch(media);
    return new Response(r.body, { status: r.status, headers: { "content-type": r.headers.get("content-type") || "application/octet-stream", "cache-control": "private, max-age=3600" } });
  }
  const status = q.get("status") || "", resp = q.get("resp") || "";
  if (!FAL_HOST.test(status) || !FAL_HOST.test(resp)) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const s = (await (await fetch(status, { headers: auth() })).json()) as { status?: string };
  if (s.status === "COMPLETED") {
    const out = (await (await fetch(resp, { headers: auth() })).json()) as { video?: { url?: string }; audio?: { url?: string }; audio_url?: { url?: string } };
    const url = out.video?.url || out.audio?.url || out.audio_url?.url || "";
    return NextResponse.json({ done: true, url: url ? `/api/studio/shots?media=${encodeURIComponent(url)}` : "" });
  }
  return NextResponse.json({ done: false, failed: s.status === "FAILED" });
}
