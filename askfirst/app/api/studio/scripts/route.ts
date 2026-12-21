import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { CONCEPTS, COST, cleanDevice, fill, mockProduct, mockScripts, readProduct, refund, spend, studioMock, type Script, type Shot } from "@/lib/studio";

export const runtime = "nodejs";
export const maxDuration = 120;

const SYSTEM = `You write short vertical (9:16) product ad scripts for online sellers.
Each script follows ONE proven concept from the list the user gives (structure only; never copy any brand's wording, footage, voice or face).
Rules: 15 to 25 seconds in total, 4 to 6 shots, one short on-screen caption per shot that is also the voiceover line.
Never invent customer reviews, testimonials, star ratings, statistics, awards or before/after results the page does not state; never present AI people as real customers.
Use only claims found in the product page text. If a claim is needed but missing, write a neutral line instead.
"visual" describes what the camera sees, in plain words an AI video model can follow, with no brand names, no real people and no on-screen text.`;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["scripts"],
  properties: {
    scripts: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["concept_id", "title", "shots"],
        properties: {
          concept_id: { type: "string", enum: CONCEPTS.map((c) => c.id) },
          title: { type: "string" },
          shots: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["role", "sec", "visual", "cap"],
              properties: { role: { type: "string" }, sec: { type: "integer" }, visual: { type: "string" }, cap: { type: "string" } },
            },
          },
        },
      },
    },
  },
};

/** POST /api/studio/scripts { url?, name?, device } -> { mock, product, scripts[5] } */
export async function POST(req: Request) {
  let b: { url?: unknown; name?: unknown; device?: unknown } = {};
  try {
    b = (await req.json()) ?? {};
  } catch {
    /* empty */
  }
  const url = typeof b.url === "string" ? b.url.trim().slice(0, 500) : "";
  const name = typeof b.name === "string" ? b.name.trim().slice(0, 120) : "";
  if (!url && !name) return NextResponse.json({ error: "Paste a product link or type a product name." }, { status: 400 });
  if (url && !/^https?:\/\/[^\s]+$/i.test(url)) return NextResponse.json({ error: "That doesn't look like a link." }, { status: 400 });

  if (studioMock()) {
    const product = mockProduct(url, name);
    return NextResponse.json({ mock: true, product, scripts: mockScripts(product) });
  }

  const device = cleanDevice(b.device);
  if (!device) return NextResponse.json({ error: "bad request" }, { status: 400 });
  if (!(await spend(device, COST.scripts))) return NextResponse.json({ error: "Not enough credits.", needCredits: true }, { status: 402 });
  try {
    const product = url ? await readProduct(url, name) : { name, desc: "", image: "", price: "", url: "" };
    const list = CONCEPTS.map((c) => `- ${c.id} (${c.name}): ${c.hook}. ${c.angle}. Shots: ${c.shots.map((s) => s.role).join(" > ")}. Voice: ${c.vo_style}`).join("\n");
    const client = new Anthropic();
    const params = {
      model: "claude-opus-5-5",
      max_tokens: 8000,
      thinking: { type: "adaptive" },
      output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: `Product: ${product.name}\nPrice: ${product.price || "unknown"}\nPage text: ${product.desc || "(none, only the name is known)"}\n\nConcepts:\n${list}\n\nWrite 5 scripts, each using a DIFFERENT concept that fits this product best.`,
        },
      ],
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res: any = await client.messages.create(params as any);
    if (res.stop_reason === "refusal") throw new Error("refused");
    const text = (res.content as { type: string; text?: string }[]).find((x) => x.type === "text")?.text || "";
    const out = JSON.parse(text) as { scripts: { concept_id: string; title: string; shots: Shot[] }[] };
    const scripts: Script[] = out.scripts.slice(0, 5).flatMap((s) => {
      const c = CONCEPTS.find((x) => x.id === s.concept_id);
      const shots = (s.shots || []).slice(0, 8).map((x) => ({ role: String(x.role).slice(0, 30), sec: Math.min(8, Math.max(2, Number(x.sec) || 3)), visual: fill(String(x.visual).slice(0, 400), product.name), cap: fill(String(x.cap).slice(0, 140), product.name) }));
      return c && shots.length ? [{ id: c.id, concept: c.id, concept_name: c.name, title: String(s.title).slice(0, 120), hook: shots[0].cap, vo: shots.map((x) => x.cap).join(" "), shots }] : [];
    });
    if (!scripts.length) throw new Error("no scripts");
    return NextResponse.json({ mock: false, product, scripts });
  } catch (err) {
    console.error("studio scripts", err);
    await refund(device, COST.scripts);
    return NextResponse.json({ error: "Couldn't write scripts for that link. Try again, or type the product name." }, { status: 502 });
  }
}
