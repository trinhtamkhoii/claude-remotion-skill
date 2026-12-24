import { NextResponse } from "next/server";

/** Closed: no page uses it, and a made-up device id could make unlimited Claude calls. lib/aiEnding.ts is kept. */
export async function POST() {
  return NextResponse.json({ error: "Not found." }, { status: 404 });
}
