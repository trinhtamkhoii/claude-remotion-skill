import { NextResponse } from "next/server";

/** Retired: the old AI ad studio. Kept as a stub so nothing public can spend money. */
export const dynamic = "force-dynamic";
const gone = () => NextResponse.json({ error: "gone" }, { status: 410 });
export const GET = gone, POST = gone, PUT = gone, PATCH = gone, DELETE = gone;
