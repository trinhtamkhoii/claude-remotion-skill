// Safe website reader used by GET /api/read and the script writer. No dependencies beyond Node. Stores and logs nothing.
// Came from platform/reader/route.ts; dev_server.py mirrors readSite.
import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";
import { domainToASCII } from "node:url";
import { createUnzip } from "node:zlib";

const UA = "Mozilla/5.0 (compatible; LinkPreview/1.0)";
const TOTAL_MS = 6000;
const MAX_REDIRECTS = 4;
const MAX_HTML = 2_000_000, MAX_CSS = 500_000, MAX_CSS_FILES = 4, MAX_IMAGE = 3_000_000;
const MAX_DATA_CHARS = 4_300_000; // Vercel refuses responses over 4.5 MB

export class ReadError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
const blocked = () => new ReadError(400, "That address can't be read. Use a public website link.");
const badLink = () => new ReadError(400, "That doesn't look like a website link.");
const tooSlow = () => new ReadError(504, "That site took too long to answer.");

/* ---------------------------------------------------------------- address safety */
const BLOCK4 = [
  "0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16", "172.16.0.0/12",
  "192.0.0.0/24", "192.0.2.0/24", "192.88.99.0/24", "192.168.0.0/16", "198.18.0.0/15",
  "198.51.100.0/24", "203.0.113.0/24", "224.0.0.0/4", "240.0.0.0/4",
  "168.63.129.16/32", // Azure's metadata/platform address is a public-looking one
];

const v4Value = (ip: string) => ip.split(".").reduce((n, p) => n * 256 + Number(p), 0);

function publicV4(value: number): boolean {
  return !BLOCK4.some((cidr) => {
    const [net, bits] = cidr.split("/");
    const size = 2 ** (32 - Number(bits));
    return Math.floor(value / size) === Math.floor(v4Value(net) / size);
  });
}

/** IPv6 text (already accepted by isIP) to eight 16-bit groups. */
function groups6(ip: string): number[] {
  let s = ip;
  const tail = /(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (tail) {
    const v = v4Value(tail[1]);
    s = s.slice(0, -tail[1].length) + Math.floor(v / 65536).toString(16) + ":" + (v % 65536).toString(16);
  }
  const [head, rest] = s.split("::");
  const a = head ? head.split(":") : [];
  const b = rest ? rest.split(":") : [];
  const fill = rest === undefined ? [] : Array(8 - a.length - b.length).fill("0");
  return [...a, ...fill, ...b].map((g) => parseInt(g, 16));
}

function isPublic(ip: string): boolean {
  if (ip.includes("%")) return false;
  const kind = isIP(ip);
  if (kind === 4) return publicV4(v4Value(ip));
  if (kind !== 6) return false;
  const g = groups6(ip);
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return publicV4(g[6] * 65536 + g[7]);
  if (g[0] < 0x2000 || g[0] > 0x3fff) return false; // only 2000::/3 is global
  if (g[0] === 0x2001 && (g[1] < 0x200 || g[1] === 0x0db8)) return false; // 2001::/23, documentation
  if (g[0] === 0x2002) return false; // 6to4
  if (g[0] === 0x3fff && g[1] < 0x1000) return false;
  return true;
}

/** One part of a numeric host, read the way browsers do: 0x = hex, leading 0 = octal. */
function ipv4Number(part: string): number | null {
  let base = 10;
  if (part.startsWith("0x")) [part, base] = [part.slice(2), 16];
  else if (part.length > 1 && part.startsWith("0")) [part, base] = [part.slice(1), 8];
  if (part === "") return 0;
  const ok = base === 8 ? /^[0-7]+$/ : base === 16 ? /^[0-9a-f]+$/ : /^[0-9]+$/;
  return ok.test(part) ? parseInt(part, base) : null;
}

/** null if `host` is a name; dotted IPv4 if it is a number in any form; throws if malformed. */
function numericHost(host: string): string | null {
  const parts = host.split(".");
  if (!/^([0-9]+|0x[0-9a-f]*)$/.test(parts[parts.length - 1])) return null;
  const nums = parts.map((p) => (p ? ipv4Number(p) : null));
  if (nums.length > 4 || nums.some((n) => n === null)) throw badLink();
  const n = nums as number[];
  const last = n[n.length - 1];
  if (n.slice(0, -1).some((x) => x > 255) || last >= 256 ** (5 - n.length)) throw badLink();
  const value = n.slice(0, -1).reduce((sum, x, i) => sum + x * 256 ** (3 - i), last);
  return [24, 16, 8, 0].map((s) => Math.floor(value / 2 ** s) % 256).join(".");
}

const BAD_SUFFIX = [".localhost", ".local", ".internal", ".intranet", ".lan", ".home", ".home.arpa", ".corp", ".onion"];

function quote(s: string, safe: string): string {
  let out = "";
  for (const byte of Buffer.from(s, "utf8")) {
    const c = String.fromCharCode(byte);
    out += /[A-Za-z0-9_.~-]/.test(c) || safe.includes(c) ? c : "%" + byte.toString(16).toUpperCase().padStart(2, "0");
  }
  return out;
}

interface Target { scheme: "http" | "https"; host: string; path: string; url: string }

/** Validate one URL without touching the network. */
function checkUrl(raw: string): Target {
  if (raw.length > 2048 || /[\x00-\x20\x7f\\]/.test(raw)) throw badLink();
  const u = /^([a-zA-Z][a-zA-Z0-9+.-]*):(?:\/\/([^/?#]*))?([^?#]*)(?:\?([^#]*))?/.exec(raw);
  if (!u) throw badLink();
  const scheme = u[1].toLowerCase();
  if (scheme !== "http" && scheme !== "https") throw new ReadError(400, "Only http and https links can be read.");
  const netloc = u[2] ?? "";
  if (netloc.includes("@")) throw new ReadError(400, "Remove the username or password from the link.");
  const m = /^(\[[^\]]*\]|[^:[\]]*)(?::([0-9]*))?$/.exec(netloc);
  if (!m || !m[1]) throw badLink();
  let host = m[1];
  const port = m[2];
  if (port && (port.length > 5 || Number(port) !== (scheme === "https" ? 443 : 80)))
    throw new ReadError(400, "Only normal web links (no custom port) can be read.");
  let shown: string;
  if (host.startsWith("[")) {
    host = host.slice(1, -1).toLowerCase();
    if (isIP(host) !== 6) throw badLink();
    if (!isPublic(host)) throw blocked();
    shown = `[${host}]`;
  } else {
    host = host.normalize("NFKC").replace(/\u3002/g, ".").toLowerCase();
    if (host.endsWith(".")) host = host.slice(0, -1);
    if (host.includes("%")) throw badLink();
    host = domainToASCII(host).toLowerCase();
    if (!/^[a-z0-9_-]+(\.[a-z0-9_-]+)*$/.test(host)) throw badLink();
    const ip = numericHost(host);
    if (ip) {
      if (!isPublic(ip)) throw blocked();
      host = ip;
    } else if (!host.includes(".") || BAD_SUFFIX.some((s) => host.endsWith(s))) throw blocked();
    shown = host;
  }
  let path = quote(u[3] || "/", "%/:=&?~+!$,;'@()*-._");
  if (u[4]) path += "?" + quote(u[4], "%/:=&?~+!$,;'@()*-._[]");
  return { scheme, host, path, url: `${scheme}://${shown}${path}` };
}

/** Resolve, refuse if ANY answer is non-public, return the one address we will connect to. */
async function resolve(host: string, deadline: number): Promise<string> {
  if (isIP(host)) {
    if (!isPublic(host)) throw blocked();
    return host;
  }
  let timer: NodeJS.Timeout | undefined;
  let ips: string[];
  try {
    const slow = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(tooSlow()), Math.max(50, deadline - Date.now()));
    });
    ips = (await Promise.race([lookup(host, { all: true, verbatim: true }), slow])).map((a) => a.address);
  } catch (e) {
    throw e instanceof ReadError ? e : new ReadError(502, "We couldn't find that website. Check the spelling.");
  } finally {
    clearTimeout(timer);
  }
  if (!ips.length || !ips.every(isPublic)) throw blocked();
  return ips.find((ip) => isIP(ip) === 4) ?? ips[0];
}

/* ---------------------------------------------------------------- fetching */
interface Hop { status: number; location?: string; type: string; body: Buffer; over: boolean }

/** One request, pinned to `ip`: Host header and TLS name stay the real hostname. */
function once1(t: Target, ip: string, limit: number, deadline: number, accept: string): Promise<Hop> {
  return new Promise((done, fail) => {
    const family = isIP(ip);
    const options: https.RequestOptions = {
      host: t.host,
      port: t.scheme === "https" ? 443 : 80,
      path: t.path,
      agent: false,
      headers: { "User-Agent": UA, Accept: accept, "Accept-Encoding": "gzip", "Accept-Language": "en" },
      // The only DNS answer this socket can ever get is the address that was checked.
      lookup: ((_h: string, o: { all?: boolean }, cb: (...a: unknown[]) => void) =>
        o.all ? cb(null, [{ address: ip, family }]) : cb(null, ip, family)) as never,
      ...(t.scheme === "https" && !isIP(t.host) ? { servername: t.host } : {}),
    };
    let finished = false;
    const end = (hop: Hop | null, err?: ReadError) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      req.destroy();
      if (hop) done(hop);
      else fail(err ?? new ReadError(502, "We couldn't open that website."));
    };
    const req = (t.scheme === "https" ? https : http).request(options, (res) => {
      const status = res.statusCode ?? 0;
      const location = res.headers.location;
      const type = String(res.headers["content-type"] ?? "").toLowerCase();
      if ([301, 302, 303, 307, 308].includes(status) && location)
        return end({ status, location, type, body: Buffer.alloc(0), over: false });
      const zipped = /^(x-)?gzip$|^deflate$/i.test(String(res.headers["content-encoding"] ?? ""));
      const stream: NodeJS.ReadableStream = zipped ? res.pipe(createUnzip()) : res;
      const chunks: Buffer[] = [];
      let size = 0;
      const finish = () => end({ status, type, over: size > limit, body: Buffer.concat(chunks).subarray(0, limit) });
      stream.on("data", (c: Buffer) => {
        chunks.push(c);
        size += c.length;
        if (size > limit) finish(); // also stops a gzip bomb
      });
      stream.on("end", finish);
      stream.on("error", () => (size ? finish() : end(null)));
      res.on("aborted", () => end(null));
      res.on("error", () => end(null));
    });
    const timer = setTimeout(() => end(null, tooSlow()), Math.max(1, deadline - Date.now()));
    req.on("error", () => end(null));
    req.end();
  });
}

/** GET with every hop re-checked. */
async function get(url: string, limit: number, deadline: number, accept: string, truncate: boolean) {
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const t = checkUrl(url);
    const ip = await resolve(t.host, deadline);
    if (deadline - Date.now() <= 0) throw tooSlow();
    const res = await once1(t, ip, limit, deadline, accept);
    if (res.location) {
      try {
        url = new URL(res.location.trim(), t.url).href;
      } catch {
        throw badLink();
      }
      continue;
    }
    if (res.over && !truncate) throw new ReadError(502, "File too large.");
    return { url: t.url, host: t.host, status: res.status, type: res.type, body: res.body };
  }
  throw new ReadError(502, "That link redirects too many times.");
}

/* ---------------------------------------------------------------- HTML */
const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", ndash: "\u2013", mdash: "\u2014", hellip: "\u2026",
  rsquo: "\u2019", lsquo: "\u2018", rdquo: "\u201d", ldquo: "\u201c", middot: "\u00b7", bull: "\u2022", copy: "\u00a9",
  reg: "\u00ae", trade: "\u2122", raquo: "\u00bb", laquo: "\u00ab", times: "\u00d7", rarr: "\u2192", eacute: "\u00e9",
};

function unescapeHtml(s: string): string {
  return s.replace(/&(#[xX][0-9a-fA-F]{1,8}|#[0-9]{1,8}|[a-zA-Z]{2,8});/g, (whole, e: string) => {
    if (e[0] !== "#") return NAMED[e] ?? whole;
    const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "\ufffd";
  });
}

const clean = (s: string) =>
  s.replace(/[\x00-\x1f\x7f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, " ").replace(/\s+/g, " ").trim();

function trim(s: string, size: number): string {
  s = clean(s);
  if (s.length <= size) return s;
  let cut = s.slice(0, size - 1);
  if (cut.slice(Math.floor(size / 2)).includes(" ")) cut = cut.slice(0, cut.lastIndexOf(" "));
  return cut.replace(/[ ,.;:-]+$/, "") + "\u2026";
}

/** Animated or responsive headlines often repeat the same sentence twice. */
function onlyOnce(s: string): string {
  s = clean(s);
  const n = Math.floor(s.length / 2);
  return n >= 8 && s.slice(0, n).trim() === s.slice(s.length - n).trim() ? s.slice(0, n).trim() : s;
}

type Attrs = Record<string, string>;
interface Page { meta: Attrs; links: Attrs[]; title: string; h1: string; styles: string[] }

/** Small forward-only scanner (linear on hostile input). */
function parseHtml(doc: string): Page {
  const out: Page = { meta: Object.create(null), links: [], title: "", h1: "", styles: [] };
  const TAG = /(\/?)([a-zA-Z][^\s/>]*)/y;
  const SPACE = /[\s/]*/y;
  const ATTR = /([^\s/>"'=<]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s>]+))?/y;
  const at = (re: RegExp, pos: number) => ((re.lastIndex = pos), re.exec(doc));
  const n = doc.length;
  let i = 0, h1: string[] | null = null, h1Done = false;
  while (i < n) {
    const lt = doc.indexOf("<", i);
    if (h1) h1.push(doc.slice(i, lt < 0 ? n : lt));
    if (lt < 0) break;
    if (doc.startsWith("<!--", lt)) {
      const end = doc.indexOf("-->", lt + 4);
      i = end < 0 ? n : end + 3;
      continue;
    }
    const m = at(TAG, lt + 1);
    if (!m) {
      i = lt + 1;
      continue;
    }
    const closing = m[1] === "/", name = m[2].toLowerCase();
    let pos = lt + 1 + m[0].length;
    const attrs: Attrs = Object.create(null);
    while (pos < n) {
      pos += at(SPACE, pos)![0].length;
      if (pos >= n || doc[pos] === ">") break;
      const a = at(ATTR, pos);
      if (!a) {
        if (doc[pos] === "<") break;
        pos += 1;
        continue;
      }
      let v = a[2] ?? "";
      if (v[0] === '"' || v[0] === "'") v = v.length > 1 && v.endsWith(v[0]) ? v.slice(1, -1) : v.slice(1);
      const key = a[1].toLowerCase();
      if (!(key in attrs)) attrs[key] = unescapeHtml(v.slice(0, 4000));
      pos += a[0].length;
    }
    i = pos < n && doc[pos] === ">" ? pos + 1 : pos;
    if (closing) {
      if (name === "h1" && h1) {
        out.h1 = clean(h1.join(""));
        h1 = null;
        h1Done = !!out.h1;
      }
      continue;
    }
    if ("style" in attrs) out.styles.push(attrs.style);
    if (name === "meta") {
      const key = (attrs.property || attrs.name || "").toLowerCase();
      if (key && attrs.content && !(key in out.meta)) out.meta[key] = attrs.content;
    } else if (name === "link") out.links.push(attrs);
    else if (["script", "style", "title", "textarea", "svg"].includes(name)) {
      if (name === "svg" && doc.slice(lt, i).endsWith("/>")) continue;
      const re = new RegExp(`</${name}(?=[\\s/>])`, "gi");
      re.lastIndex = i;
      const end = re.exec(doc);
      const stop = end ? end.index : n;
      if (name === "style") out.styles.push(doc.slice(i, stop));
      else if (name === "title" && !out.title) out.title = clean(unescapeHtml(doc.slice(i, stop)));
      i = stop;
    } else if (name === "h1" && !h1Done && !h1) {
      const label = clean(attrs["aria-label"] ?? "");
      if (label) [out.h1, h1Done] = [label, true];
      else h1 = [];
    } else if (h1 && ["br", "div", "p", "li"].includes(name)) h1.push(" ");
  }
  if (h1 && !out.h1) out.h1 = clean(h1.join("").slice(0, 400));
  out.h1 = unescapeHtml(out.h1);
  return out;
}

function baseDomain(host: string): string {
  if (host.includes(":") || /^[0-9.]+$/.test(host)) return host;
  const p = host.split(".");
  const two = p.length >= 3 && p[p.length - 1].length === 2 &&
    ["co", "com", "net", "org", "gov", "edu", "ac"].includes(p[p.length - 2]);
  return p.slice(two ? -3 : -2).join(".");
}

/** Same registrable domain, or the brand's own CDN (stripe.com -> stripecdn.com, slack.com -> slack-edge.com). */
function sameSite(sheetHost: string, host: string): boolean {
  if (baseDomain(sheetHost) === baseDomain(host)) return true;
  const label = baseDomain(host).split(".")[0];
  const other = baseDomain(sheetHost).split(".")[0];
  return label.length >= 4 && other.startsWith(label) && /^-?(cdn|static|assets|edge)$/.test(other.slice(label.length));
}

function brandName(page: Page, host: string): string {
  for (const key of ["og:site_name", "application-name"]) {
    let v = clean(page.meta[key] ?? "");
    if (v.toLowerCase() === baseDomain(host)) v = v.slice(0, v.lastIndexOf("."));
    if (v && v.length <= 40) return v;
  }
  const label = baseDomain(host).split(".")[0];
  const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const key = squash(label);
  const title = page.title || clean(page.meta["og:title"] ?? "");
  const parts = title.split(/\s+[-\u2013\u2014\u00b7\u2022\u00bb:]\s+|\s*\|\s*|:\s+/).filter(Boolean);
  for (const p of parts) if (squash(p) === key) return p.slice(0, 40);
  for (const p of parts) {
    const k = squash(p);
    if (k.length >= 3 && p.length <= 24 && (k.includes(key) || key.includes(k))) return p;
  }
  if (parts.length) {
    const best = parts.reduce((a, b) => (b.length < a.length ? b : a));
    if (best.length <= 24 && best.split(/\s+/).length <= (parts.length > 1 ? 3 : 2)) return best;
  }
  return (label.slice(0, 1).toUpperCase() + label.slice(1)).slice(0, 40);
}

/* ---------------------------------------------------------------- colours */
const HEX = /#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g;
const FUNC = /\b(rgba?|hsla?|oklch)\(([^()]{0,80})\)/gi;
const VAR_DEF = /(?<![\w-])(--[\w-]{1,80})\s*:\s*([^;{}]{1,120})/g;
const VAR_USE = /var\(\s*(--[\w-]{1,80})/g;
const BROWSER_BLUES = new Set(["#0000ee", "#0000ff", "#0000cc", "#005fcc", "#551a8b"]);

function num(token: string, scale: number): number {
  let t = token.trim().toLowerCase();
  if (t === "none") return 0;
  const percent = t.endsWith("%");
  if (percent) t = t.slice(0, -1);
  else if (t.endsWith("deg")) t = t.slice(0, -3);
  const v = t === "" ? NaN : Number(t);
  if (!Number.isFinite(v)) throw new Error("not a number");
  return percent ? (v / 100) * scale : v;
}

function hsl(h: number, s: number, l: number): number[] {
  return [0, 8, 4].map((o) => {
    const k = (((o + h / 30) % 12) + 12) % 12;
    return (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255;
  });
}

function oklch(L: number, C: number, h: number): number[] {
  const a = C * Math.cos((h * Math.PI) / 180), b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((x) => {
    x = Math.max(0, Math.min(1, x));
    return 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
  });
}

/** One colour token -> '#rrggbb', or null (also null when mostly transparent). */
function toHex(kind: string, body: string): string | null {
  try {
    if (kind === "#") {
      let h = body.toLowerCase();
      if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join("");
      if (h.length === 8 && parseInt(h.slice(6), 16) < 128) return null;
      return "#" + h.slice(0, 6);
    }
    const p = body.trim().split(/[\s,/]+/).filter(Boolean);
    if (p.length < 3 || (p.length > 3 && num(p[3], 1) < 0.5)) return null;
    let rgb: number[];
    if (kind.startsWith("rgb")) rgb = p.slice(0, 3).map((x) => num(x, 255));
    else if (kind.startsWith("hsl")) rgb = hsl(num(p[0], 360), Math.min(1, num(p[1], 1)), Math.min(1, num(p[2], 1)));
    else rgb = oklch(Math.min(1, num(p[0], 1)), Math.min(1, num(p[1], 0.4)), num(p[2], 360));
    return "#" + rgb.map((x) => Math.max(0, Math.min(255, Math.floor(x + 0.5))).toString(16).padStart(2, "0")).join("");
  } catch {
    return null;
  }
}

function parseColour(value: string): string | null {
  const v = value.trim();
  let m = new RegExp("^" + HEX.source).exec(v);
  if (m) return toHex("#", m[1]);
  m = new RegExp("^" + FUNC.source, "i").exec(v);
  if (m) return toHex(m[1].toLowerCase(), m[2]);
  m = /^(-?[\d.]+)(?:deg)?[ ,]+([\d.]+)%[ ,]+([\d.]+)%$/.exec(v.split("!")[0].trim()); // "220 90% 56%" variables
  return m ? toHex("hsl", `${m[1]} ${m[2]}% ${m[3]}%`) : null;
}

const channels = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));

function isBrandish(c: string): boolean {
  if (BROWSER_BLUES.has(c)) return false;
  const rgb = channels(c);
  const hi = Math.max(...rgb), lo = Math.min(...rgb), light = (hi + lo) / 510;
  return hi - lo >= 48 && light >= 0.12 && light <= 0.9;
}

function pickColours(theme: string, css: string): string[] {
  const score = new Map<string, number>();
  const add = (c: string | null, points: number) => {
    if (c && isBrandish(c)) score.set(c, (score.get(c) ?? 0) + points);
  };
  add(parseColour(theme), 60);
  const defs = new Map<string, string>();
  for (const [, name, value] of css.matchAll(VAR_DEF)) if (!defs.has(name)) defs.set(name, value.trim());
  const uses = new Map<string, number>();
  for (const [, name] of css.matchAll(VAR_USE)) uses.set(name, (uses.get(name) ?? 0) + 1);
  const refAtStart = new RegExp("^" + VAR_USE.source);
  for (const [name, first] of defs) {
    let value = first;
    for (let i = 0; i < 3; i++) {
      const ref = refAtStart.exec(value);
      if (!ref) break;
      value = defs.get(ref[1]) ?? "";
    }
    const named = /brand|primary|accent|cta/i.test(name);
    add(parseColour(value), Math.min(uses.get(name) ?? 0, 40) + (named ? 20 : 0));
  }
  const literal = css.replace(VAR_DEF, " "); // palettes declared but never used shouldn't win
  for (const m of literal.matchAll(HEX)) add(toHex("#", m[1]), 1);
  for (const m of literal.matchAll(FUNC)) add(toHex(m[1].toLowerCase(), m[2]), 1);
  const chosen: string[] = [];
  const ranked = [...score].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  for (const [c, points] of ranked) {
    const rgb = channels(c);
    if (points > 0 && chosen.every((o) => channels(o).reduce((s, v, i) => s + Math.abs(v - rgb[i]), 0) > 60)) chosen.push(c);
    if (chosen.length === 4) break;
  }
  return chosen;
}

/* ---------------------------------------------------------------- images */
const SVG_TAGS = new Set(("svg g path rect circle ellipse line polyline polygon defs lineargradient radialgradient stop " +
  "clippath mask use symbol title desc style text tspan pattern filter fegaussianblur feoffset femerge femergenode " +
  "fecolormatrix feflood feblend fecomposite fedropshadow").split(" "));
const SVG_TAG = /<(\/?)([A-Za-z][\w:.-]*)((?:\s+[A-Za-z_:][\w:.-]*\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*\/?>/y;
const SVG_ATTR = /([A-Za-z_:][\w:.-]*)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/g;

const squashValue = (v: string) => unescapeHtml(v).replace(/[\x00-\x20]+/g, "").toLowerCase();

function cssSafe(raw: string): boolean {
  const v = squashValue(raw);
  if (["\\", "@import", "javascript:", "data:", "//", "expression(", "image-set", "/*"].some((x) => v.includes(x)))
    return false;
  return [...v.matchAll(/url\(/g)].every((m) => v.slice(m.index! + 4).replace(/^["']+/, "").startsWith("#"));
}

/** Allow-list check: anything unfamiliar means no. */
function safeSvg(data: Buffer): boolean {
  let s: string;
  try {
    s = new TextDecoder("utf-8", { fatal: true }).decode(data).trim();
  } catch {
    return false;
  }
  s = s.replace(/^<\?xml\s[^<>]*\?>/, "");
  if (/<\?|<!(?!--)/.test(s)) return false;
  const kept: string[] = [];
  for (let i = 0; ; ) { // drop comments in one pass
    const start = s.indexOf("<!--", i);
    if (start < 0) {
      kept.push(s.slice(i));
      break;
    }
    const end = s.indexOf("-->", start + 4);
    if (end < 0) return false;
    kept.push(s.slice(i, start));
    i = end + 3;
  }
  s = kept.join("").trim();
  if (!/^<svg[\s/>]/.test(s)) return false;
  let pos = 0;
  for (;;) {
    const lt = s.indexOf("<", pos);
    if (lt < 0) return true;
    SVG_TAG.lastIndex = lt;
    const m = SVG_TAG.exec(s);
    if (!m || !SVG_TAGS.has(m[2].toLowerCase())) return false;
    pos = lt + m[0].length;
    for (const a of m[3].matchAll(SVG_ATTR)) {
      const name = a[1].toLowerCase(), value = a[2] ?? a[3];
      if (name === "xmlns" || name.startsWith("xmlns:")) continue;
      const local = name.split(":").pop()!;
      if (local.startsWith("on") || name === "xml:base") return false;
      if ((local === "href" || local === "src") && !squashValue(value).startsWith("#")) return false;
      if (!cssSafe(value)) return false;
    }
    if (m[2].toLowerCase() === "style" && !m[1]) {
      const end = s.indexOf("<", pos); // CSS must run straight to </style>: no child elements
      if (end < 0 || !s.startsWith("</style", end) || !cssSafe(s.slice(pos, end))) return false;
    }
  }
}

/** Type from the bytes themselves; the server's Content-Type is ignored. */
function sniff(d: Buffer): string | null {
  const text = d.toString("latin1", 0, 12);
  if (text.startsWith("\x89PNG\r\n\x1a\n")) return "image/png";
  if (text.startsWith("\xff\xd8\xff")) return "image/jpeg";
  if (text.startsWith("GIF87a") || text.startsWith("GIF89a")) return "image/gif";
  if (text.startsWith("RIFF") && text.slice(8, 12) === "WEBP") return "image/webp";
  if (text.slice(4, 8) === "ftyp" && ["avif", "avis"].includes(text.slice(8, 12))) return "image/avif";
  if (text.startsWith("\x00\x00\x01\x00")) return "image/x-icon";
  return safeSvg(d) ? "image/svg+xml" : null;
}

async function getImage(candidates: string[], deadline: number): Promise<string | null> {
  for (const url of candidates) {
    if (Date.now() >= deadline) break;
    try {
      const res = await get(url, MAX_IMAGE, deadline, "image/*", false);
      const kind = res.status === 200 ? sniff(res.body) : null;
      if (kind) return `data:${kind};base64,${res.body.toString("base64")}`;
    } catch {
      // try the next candidate
    }
  }
  return null;
}

function absolute(base: string, hrefs: string[]): string[] {
  const out: string[] = [];
  for (const h of hrefs) {
    try {
      const u = new URL(h.trim(), base).href;
      if (/^https?:\/\//i.test(u) && !out.includes(u)) out.push(u);
    } catch {
      // skip unusable links
    }
  }
  return out;
}

function logoCandidates(links: Attrs[], base: string): string[] {
  type Found = [number, string];
  const touch: Found[] = [], big: Found[] = [], svg: Found[] = [], rest: Found[] = [];
  for (const a of links) {
    const rel = (a.rel ?? "").toLowerCase().split(/\s+/), href = (a.href ?? "").trim();
    if (!href || href.toLowerCase().startsWith("data:")) continue;
    const size = Math.max(0, ...[...(a.sizes ?? "").toLowerCase().matchAll(/(\d{1,4})x\d{1,4}/g)].map((m) => Number(m[1])));
    if (rel.some((r) => r.startsWith("apple-touch-icon"))) touch.push([size || 180, href]);
    else if (rel.includes("icon")) {
      if ((a.type ?? "").toLowerCase().includes("svg") || href.split("?")[0].toLowerCase().endsWith(".svg")) svg.push([size, href]);
      else (size >= 96 ? big : rest).push([size, href]);
    }
  }
  const top = (g: Found[], k: number) => [...g].sort((a, b) => b[0] - a[0]).slice(0, k).map((x) => x[1]);
  const ordered = [...top(touch, 2), ...top(big, 2), ...top(svg, 2), "/apple-touch-icon.png", ...top(rest, 1), "/favicon.ico"];
  return absolute(base, ordered).slice(0, 5);
}

/* ---------------------------------------------------------------- the read */
function decode(data: Buffer, type: string): string {
  const m = /charset=["']?([\w-]+)/.exec(type) ?? /<meta[^>]{0,200}?charset=["']?([\w-]+)/i.exec(data.toString("latin1", 0, 4096));
  let name = m ? m[1].toLowerCase() : "utf-8";
  if (!["utf-8", "iso-8859-1", "windows-1252", "shift_jis", "euc-jp", "gbk", "gb2312", "big5", "euc-kr"].includes(name)) name = "utf-8";
  try {
    return new TextDecoder(name).decode(data);
  } catch {
    return data.toString("utf8");
  }
}

export async function readSite(raw: string) {
  const deadline = Date.now() + TOTAL_MS;
  raw = raw.trim();
  if (!raw) throw new ReadError(400, "Paste your app link first.");
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:(?![0-9])/.test(raw)) raw = "https://" + raw.replace(/^\/+/, "");
  const res = await get(raw, MAX_HTML, deadline, "text/html,application/xhtml+xml", true);
  if (res.status !== 200) throw new ReadError(502, `That site wouldn't let us read it (error ${res.status}).`);
  if (!res.type.includes("html")) throw new ReadError(422, "That link isn't a web page.");
  const page = parseHtml(decode(res.body, res.type));
  const { meta } = page, { host, url: final } = res;

  const sheets = absolute(final, page.links.filter((a) => (a.rel ?? "").toLowerCase().split(/\s+/).includes("stylesheet"))
    .map((a) => a.href ?? "").filter(Boolean))
    .filter((u) => sameSite(new URL(u).hostname, host))
    .slice(0, MAX_CSS_FILES);

  const getCss = async (url: string) => {
    try {
      const r = await get(url, MAX_CSS, Math.min(deadline, Date.now() + 3500), "text/css", true);
      return r.status === 200 && !r.type.includes("html") ? r.body.toString("utf8") : "";
    } catch {
      return "";
    }
  };

  const og = ["og:image", "og:image:url", "og:image:secure_url", "twitter:image"].map((k) => meta[k] ?? "").filter(Boolean);
  let [logo, image, css] = await Promise.all([
    getImage(logoCandidates(page.links, final), deadline),
    getImage(absolute(final, og).slice(0, 2), deadline),
    Promise.all(sheets.map(getCss)),
  ]);
  if (image && image.length + (logo?.length ?? 0) > MAX_DATA_CHARS) image = null;
  if (logo && logo.length > MAX_DATA_CHARS) logo = null;

  return {
    url: final,
    domain: host.startsWith("www.") ? host.slice(4) : host,
    name: brandName(page, host),
    headline: trim(onlyOnce(page.h1) || meta["og:title"] || page.title, 120),
    description: trim(meta.description || meta["og:description"] || "", 220),
    colors: pickColours(meta["theme-color"] ?? "", [...page.styles, ...css].join("\n").slice(0, 3_000_000)),
    logo,
    image,
  };
}

/* ---------------------------------------------------------------- page text (for the script writer) */
const SKIP_ALL = new Set(["script", "style", "svg", "noscript", "template", "textarea", "select", "iframe", "title"]);
const TEXT_TAGS = new Set(["h1", "h2", "h3", "p", "li", "button"]);
const BREAKS = new Set([...TEXT_TAGS, "br", "div", "ul", "ol", "section", "article", "main", "header", "body"]);
const BOXES = new Set(["div", "section", "aside", "dialog", "form"]);

/** The visible words of headings, paragraphs, lists and buttons. Forward-only, so hostile pages stay cheap. */
function visibleText(doc: string): string {
  // Bounded and unable to cross a "<", so a page full of broken tags can't stall it.
  const TAG = /<(\/?)([a-zA-Z][^\s/<>]{0,40})((?:[^<>"']|"[^"]{0,4000}"|'[^']{0,4000}'){0,4000})>/y;
  const page = parseHtml(doc);
  const seen = new Set<string>();
  const lines: string[] = [];
  let total = 0, buf = "", depth = 0, skip = "", skipDepth = 0;
  const add = (raw: string) => {
    const line = clean(unescapeHtml(raw)).slice(0, 500);
    const key = line.toLowerCase();
    if (line.length < 3 || seen.has(key) || total >= 6000 || /\bcookies?\b/i.test(line)) return;
    seen.add(key);
    lines.push(line);
    total += line.length + 1;
  };
  add(page.title);
  add(page.meta.description || page.meta["og:description"] || "");
  const n = doc.length;
  let i = 0;
  while (i < n && total < 6000) {
    const lt = doc.indexOf("<", i);
    if (depth > 0 && !skip && buf.length < 2000) buf += doc.slice(i, lt < 0 ? n : lt);
    if (lt < 0) break;
    if (doc.startsWith("<!--", lt)) {
      const end = doc.indexOf("-->", lt + 4);
      i = end < 0 ? n : end + 3;
      continue;
    }
    TAG.lastIndex = lt;
    const m = TAG.exec(doc);
    if (!m) {
      i = lt + 1;
      continue;
    }
    i = lt + m[0].length;
    const closing = m[1] === "/", name = m[2].toLowerCase();
    if (!closing && SKIP_ALL.has(name)) {
      if (m[3].endsWith("/")) continue;
      const re = new RegExp(`</${name.replace(/[^a-z]/g, "")}(?=[\\s/>])`, "gi");
      re.lastIndex = i;
      const end = re.exec(doc);
      i = end ? end.index : n;
      continue;
    }
    if (skip) {
      if (name === skip) skipDepth += closing ? -1 : 1;
      if (skipDepth === 0) skip = "";
      continue;
    }
    if (!closing && (name === "nav" || name === "footer" || (BOXES.has(name) && /(id|class)\s*=\s*["'][^"']*(cookie|consent|gdpr)/i.test(m[3])))) {
      skip = name;
      skipDepth = 1;
      continue;
    }
    if (BREAKS.has(name)) {
      add(buf);
      buf = "";
      if (TEXT_TAGS.has(name)) depth = Math.max(0, depth + (closing ? -1 : 1));
      else if (closing && (name === "ul" || name === "ol" || name === "body")) depth = 0;
    } else if (depth > 0) buf += " ";
  }
  add(buf);
  return lines.join("\n").slice(0, 6000);
}

/** Visible text of a public web page, with the same address checks and limits as readSite. At most 6 seconds. */
export async function pageText(raw: string): Promise<string> {
  const res = await get(raw, MAX_HTML, Date.now() + 6000, "text/html,application/xhtml+xml", true);
  if (res.status !== 200 || !res.type.includes("html")) return "";
  return visibleText(decode(res.body, res.type));
}

/* ---------------------------------------------------------------- social links (optional, for the script writer) */
/** Name, hosts and, where the platform has one, its public oEmbed for a single post. */
const SOCIAL: [string, RegExp, string?][] = [
  ["YouTube", /(^|\.)(youtube\.com|youtu\.be)$/, "https://www.youtube.com/oembed?format=json&url="],
  ["TikTok", /(^|\.)tiktok\.com$/, "https://www.tiktok.com/oembed?url="],
  ["X", /(^|\.)(x|twitter)\.com$/, "https://publish.x.com/oembed?omit_script=1&url="],
  ["Instagram", /(^|\.)instagram\.com$/],
  ["LinkedIn", /(^|\.)linkedin\.com$/],
  ["Facebook", /(^|\.)(facebook\.com|fb\.com|fb\.watch)$/],
];
const POST = /\/\/youtu\.be\/|\/(watch\?|shorts\/|video\/|status\/)/;
/** Page titles a login or robot wall sends instead of the page. */
const WALL = /^(instagram|facebook|x|twitter|tiktok\b.*|linkedin|youtube|log ?in\b.*|sign ?(in|up)\b.*|just a moment.*|access denied|.*before you continue.*|attention required.*)$/i;

export type Link = { url: string; site: string; ok: boolean; text: string };

async function readLink(raw: string, deadline: number): Promise<Link> {
  let url = raw.trim().slice(0, 300);
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:(?![0-9])/.test(url)) url = "https://" + url.replace(/^\/+/, "");
  let site = "that page";
  try {
    if (!/.\../.test(raw)) throw new ReadError(400, "That doesn't look like a link. Paste the full address of your page.");
    const t = checkUrl(url);
    const known = SOCIAL.find(([, hosts]) => hosts.test(t.host));
    site = known ? known[0] : t.host.replace(/^www\./, "");
    const refused: Link = { url, site, ok: false, text: `We can't read ${site} from here. Paste one of your best captions instead.` };
    let text = "";
    if (known?.[2] && POST.test(t.url)) {
      const r = await get(known[2] + encodeURIComponent(t.url), 100_000, deadline, "application/json", false);
      if (r.status !== 200) return refused;
      const j = JSON.parse(r.body.toString("utf8")) as Record<string, unknown>;
      const post = /<p\b[^>]*>([\s\S]*?)<\/p>/.exec(String(j.html ?? ""))?.[1].replace(/<[^>]*>/g, " ") ?? "";
      const said = clean(unescapeHtml(`${j.title ?? ""} ${post}`));
      if (said) text = `${j.author_name ?? ""}: ${said}`;
    } else {
      const r = await get(t.url, MAX_HTML, deadline, "text/html,application/xhtml+xml", true);
      if (r.status !== 200 || !r.type.includes("html") || /\/(login|signup|authwall|accounts)\b/i.test(r.url)) return refused;
      const doc = decode(r.body, r.type);
      const { meta, title } = parseHtml(doc);
      const name = clean(meta["og:title"] || title);
      const about = [meta["og:description"], meta.description].map((d) => clean(d ?? "")).sort((a, b) => b.length - a.length)[0];
      // A platform must say something about this account; any other page may just have words on it.
      const words = known ? about : `${about} ${visibleText(doc).replace(/\n/g, " ")}`.trim();
      if (words && !(known && WALL.test(name))) text = `${name}. ${words}`;
    }
    return text ? { url, site, ok: true, text: trim(text, 600) } : refused;
  } catch (e) {
    // Address problems are said as they are; anything else is the other site not answering.
    const why = e instanceof ReadError && e.status === 400 ? e.message : `We can't read ${site} from here. Paste one of your best captions instead.`;
    return { url, site, ok: false, text: why };
  }
}

/** Up to 3 public pages, read side by side within 6 seconds. One failing never fails the others. */
export function readLinks(links: string[]): Promise<Link[]> {
  const deadline = Date.now() + TOTAL_MS;
  return Promise.all(links.slice(0, 3).map((l) => readLink(l, deadline)));
}
