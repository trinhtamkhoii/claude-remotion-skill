/** The old instant-video address: it has moved to /api/orders. Kept because files on the branch are never deleted. */
import { json } from "@/lib/sv";

const moved = () => json({ error: "This has moved. Order your videos from your page.", code: "retired" }, 410);
export const GET = moved;
export const POST = moved;
