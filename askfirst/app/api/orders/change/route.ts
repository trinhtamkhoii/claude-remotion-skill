/** Closed. The free change is asked for on WhatsApp and recorded with tools/orders.py. */
export const POST = () => Response.json({ error: "Message our CEO to change something.", code: "closed" }, { status: 410 });
