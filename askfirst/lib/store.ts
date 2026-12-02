import { Redis } from "@upstash/redis";
import { promises as fs } from "fs";
import path from "path";

/**
 * Tiny key-value store for the MVP test.
 * - Production: Upstash Redis (set UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN).
 * - Local dev: a JSON file in .data/ (not suitable for Vercel, whose disk is read-only).
 *
 * We never store what people submit for checking, only counts.
 */

export type Json = Record<string, unknown>;

interface Store {
  incr(key: string): Promise<number>;
  get(key: string): Promise<number>;
  sadd(key: string, member: string): Promise<void>;
  scard(key: string): Promise<number>;
  smembers(key: string): Promise<string[]>;
  hset(key: string, field: string, value: Json): Promise<void>;
  hgetall(key: string): Promise<Record<string, Json>>;
  expire(key: string, seconds: number): Promise<void>;
  /** Short-lived JSON value (login tokens, OAuth state). */
  setTemp(key: string, value: Json, seconds: number): Promise<void>;
  /** Read and delete a short-lived value. */
  take(key: string): Promise<Json | null>;
}

class RedisStore implements Store {
  private r: Redis;
  constructor() {
    // Vercel's Upstash integration sets KV_REST_API_*; plain Upstash uses UPSTASH_REDIS_REST_*.
    this.r = new Redis({
      url: (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL)!,
      token: (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN)!,
    });
  }
  async incr(key: string) {
    return this.r.incr(key);
  }
  async get(key: string) {
    return Number((await this.r.get<number>(key)) ?? 0);
  }
  async sadd(key: string, member: string) {
    await this.r.sadd(key, member);
  }
  async scard(key: string) {
    return this.r.scard(key);
  }
  async smembers(key: string) {
    return this.r.smembers(key);
  }
  async hset(key: string, field: string, value: Json) {
    await this.r.hset(key, { [field]: JSON.stringify(value) });
  }
  async hgetall(key: string) {
    const raw = (await this.r.hgetall<Record<string, unknown>>(key)) ?? {};
    const out: Record<string, Json> = {};
    for (const [k, v] of Object.entries(raw)) {
      out[k] = typeof v === "string" ? (JSON.parse(v) as Json) : (v as Json);
    }
    return out;
  }
  async expire(key: string, seconds: number) {
    await this.r.expire(key, seconds);
  }
  async setTemp(key: string, value: Json, seconds: number) {
    await this.r.set(key, JSON.stringify(value), { ex: seconds });
  }
  async take(key: string) {
    const v = await this.r.getdel<unknown>(key);
    if (v == null) return null;
    return (typeof v === "string" ? JSON.parse(v) : v) as Json;
  }
}

interface FileData {
  counters: Record<string, number>;
  sets: Record<string, string[]>;
  hashes: Record<string, Record<string, Json>>;
  temp?: Record<string, { value: Json; until: number }>;
}

class FileStore implements Store {
  private file = path.join(process.cwd(), ".data", "store.json");
  private async load(): Promise<FileData> {
    try {
      return JSON.parse(await fs.readFile(this.file, "utf8")) as FileData;
    } catch {
      return { counters: {}, sets: {}, hashes: {} };
    }
  }
  private async save(d: FileData) {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    await fs.writeFile(this.file, JSON.stringify(d, null, 2));
  }
  async incr(key: string) {
    const d = await this.load();
    d.counters[key] = (d.counters[key] ?? 0) + 1;
    await this.save(d);
    return d.counters[key];
  }
  async get(key: string) {
    return (await this.load()).counters[key] ?? 0;
  }
  async sadd(key: string, member: string) {
    const d = await this.load();
    const s = new Set(d.sets[key] ?? []);
    s.add(member);
    d.sets[key] = [...s];
    await this.save(d);
  }
  async scard(key: string) {
    return ((await this.load()).sets[key] ?? []).length;
  }
  async smembers(key: string) {
    return (await this.load()).sets[key] ?? [];
  }
  async hset(key: string, field: string, value: Json) {
    const d = await this.load();
    d.hashes[key] = { ...(d.hashes[key] ?? {}), [field]: value };
    await this.save(d);
  }
  async hgetall(key: string) {
    return (await this.load()).hashes[key] ?? {};
  }
  async expire() {
    /* not needed for local dev */
  }
  async setTemp(key: string, value: Json, seconds: number) {
    const d = await this.load();
    d.temp = { ...(d.temp ?? {}), [key]: { value, until: Date.now() + seconds * 1000 } };
    await this.save(d);
  }
  async take(key: string) {
    const d = await this.load();
    const t = d.temp?.[key];
    if (!t) return null;
    delete d.temp![key];
    await this.save(d);
    return t.until > Date.now() ? t.value : null;
  }
}

let store: Store | null = null;
export function getStore(): Store {
  if (!store) {
    store = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL ? new RedisStore() : new FileStore();
  }
  return store;
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}
