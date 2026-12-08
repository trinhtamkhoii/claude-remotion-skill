import { Redis } from "@upstash/redis";

/** Upstash Redis (Vercel's integration sets KV_REST_API_*; plain Upstash uses UPSTASH_REDIS_REST_*). Null if not set up. */
let client: Redis | null | undefined;
export function getRedis(): Redis | null {
  if (client === undefined) {
    const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
    const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
    client = url && token ? new Redis({ url, token }) : null;
  }
  return client;
}

/** Fire-and-forget counter for the stats. */
export async function count(key: string): Promise<void> {
  await getRedis()?.incr(key).catch(() => {});
}
