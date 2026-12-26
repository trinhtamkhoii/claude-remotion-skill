import { get } from "@vercel/blob";
import { ACCESS } from "@/lib/svScene";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** One finished film. The long random name is the key, as in a private share link. Passed through in pieces: iPhones ask for ranges. */
export async function GET(req: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const range = req.headers.get("range") || "";
  const f = /^o_[0-9a-f]{24}-[0-9a-f]{32}\.mp4$/.test(name)
    ? await get(`films/${name}`, { access: ACCESS, headers: /^bytes=\d*-\d*$/.test(range) ? { range } : {} }).catch(() => null)
    : null;
  if (!f?.stream) return new Response("Not found.", { status: 404 });
  const h = new Headers({ "content-type": "video/mp4", "accept-ranges": "bytes", "cache-control": "private, max-age=86400", "x-robots-tag": "noindex" });
  for (const k of ["content-range", "content-length"]) if (f.headers.get(k)) h.set(k, f.headers.get(k) as string);
  return new Response(f.stream, { status: h.has("content-range") ? 206 : 200, headers: h });
}
