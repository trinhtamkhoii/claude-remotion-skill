import { NextResponse } from "next/server";

/** Retired: the queue now lives in /api/studio/s (signed-in owner only). */
export const dynamic = "force-dynamic";
export const GET = () => NextResponse.json({ error: "moved" }, { status: 410 });
export const POST = GET;
