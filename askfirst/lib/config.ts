/** Feature switch: payments turn on when STRIPE_SECRET_KEY is set in Vercel. */
export const config = {
  billing: Boolean(process.env.STRIPE_SECRET_KEY),
};

export function originOf(req: Request): string {
  return process.env.APP_URL?.replace(/\/$/, "") || new URL(req.url).origin;
}
