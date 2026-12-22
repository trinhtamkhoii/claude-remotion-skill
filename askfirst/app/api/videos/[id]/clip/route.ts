import { get } from "@vercel/blob";
import { Fail, MOCK_OK, handle } from "@/lib/sv";
import { requireUser } from "@/lib/svAccount";
import { BLOB_ACCESS, getVideo } from "@/lib/svVideo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const gone = () => new Fail(404, "not_found", "We couldn't find that clip.");

/** The AI clip from our own origin, owner only, with Range support (iOS Safari needs 206). */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(req, async () => {
    const user = await requireUser();
    const v = await getVideo(user.id, (await ctx.params).id);
    if (!v.clip) throw gone();
    if (v.clip === "mock") {
      if (!MOCK_OK) throw gone();
      return new Response(null, { status: 302, headers: { location: "/app/mock/clip.mp4", "cache-control": "no-store" } });
    }
    const f = await get(v.clip, { access: BLOB_ACCESS });
    if (!f || f.statusCode !== 200) throw gone();
    const all = new Uint8Array(await new Response(f.stream).arrayBuffer());
    const n = all.length;
    const headers: Record<string, string> = { "content-type": "video/mp4", "accept-ranges": "bytes", "cache-control": "private, no-store" };
    let status = 200;
    let part = all;
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") || "");
    if (m && (m[1] || m[2])) {
      const start = m[1] ? Number(m[1]) : Math.max(0, n - Number(m[2]));
      const end = m[1] && m[2] ? Math.min(Number(m[2]), n - 1) : n - 1;
      if (start >= n || start > end) return new Response(null, { status: 416, headers: { "content-range": `bytes */${n}` } });
      status = 206;
      part = all.subarray(start, end + 1);
      headers["content-range"] = `bytes ${start}-${end}/${n}`;
    }
    headers["content-length"] = String(part.length);
    // A stream, because a buffered reply over 4.5 MB is refused by Vercel.
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(part);
        c.close();
      },
    });
    return new Response(stream, { status, headers });
  });
}
