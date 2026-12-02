// AskFirst Shield: background protection.
// 1. Blocks known scam websites before they load (a daily list from askfirst.now).
// 2. Checks every new website you open: look-alike company names, brand-new domains.
// 3. Counts what it stopped, and tells your family if you're connected.
// Privacy: only the website's name (e.g. "example.com") is ever sent, never the full address or page content.
importScripts("i18n.js");

const API = "https://askfirst.now";
const LIST_RULE_START = 1000; // rule ids for the daily blocklist
const MAX_LIST_RULES = 25000; // Chrome allows 30,000 dynamic rules
const CHECK_TTL = 12 * 60 * 60 * 1000;

// Websites that are always fine (big, well-known). Saves a server call on almost every page.
const TRUSTED = new Set([
  "google.com","youtube.com","facebook.com","instagram.com","whatsapp.com","messenger.com","amazon.com","apple.com",
  "icloud.com","microsoft.com","live.com","outlook.com","office.com","bing.com","yahoo.com","wikipedia.org","netflix.com",
  "ebay.com","walmart.com","target.com","costco.com","bestbuy.com","homedepot.com","lowes.com","cvs.com","walgreens.com",
  "chase.com","bankofamerica.com","wellsfargo.com","citi.com","capitalone.com","usbank.com","pnc.com","americanexpress.com",
  "discover.com","paypal.com","venmo.com","zelle.com","usps.com","ups.com","fedex.com","dhl.com","irs.gov","ssa.gov",
  "medicare.gov","usa.gov","ftc.gov","aarp.org","weather.com","cnn.com","foxnews.com","nytimes.com","bbc.com","bbc.co.uk",
  "zoom.us","linkedin.com","x.com","twitter.com","reddit.com","pinterest.com","tiktok.com","spotify.com","etsy.com",
  "booking.com","expedia.com","airbnb.com","uber.com","lyft.com","doordash.com","instacart.com","kroger.com","att.com",
  "verizon.com","t-mobile.com","xfinity.com","spectrum.com","askfirst.now","gmail.com","duckduckgo.com","baidu.com",
  "naver.com","daum.net","zalo.me","vnexpress.net","line.me","kakao.com","wechat.com","qq.com","telegram.org"
]);

// Companies scammers pretend to be. If one of these names is in a website address
// that isn't the company's own, it's very likely a fake.
const BRANDS = {
  paypal: ["paypal.com"], amazon: ["amazon.com","amazon.co.uk","amazon.ca","amazon.com.au"], apple: ["apple.com","icloud.com"],
  icloud: ["icloud.com","apple.com"], microsoft: ["microsoft.com","live.com","office.com"], netflix: ["netflix.com"],
  usps: ["usps.com"], fedex: ["fedex.com"], ups: ["ups.com"], dhl: ["dhl.com"], chase: ["chase.com"],
  wellsfargo: ["wellsfargo.com"], bankofamerica: ["bankofamerica.com"], citibank: ["citi.com","citibank.com"],
  capitalone: ["capitalone.com"], venmo: ["venmo.com"], zelle: ["zelle.com","zellepay.com"], irs: ["irs.gov"],
  medicare: ["medicare.gov"], socialsecurity: ["ssa.gov"], walmart: ["walmart.com"], costco: ["costco.com"],
  coinbase: ["coinbase.com"], binance: ["binance.com","binance.us"], geeksquad: ["geeksquad.com","bestbuy.com"],
  norton: ["norton.com"], mcafee: ["mcafee.com"], ezpass: ["e-zpassny.com","ezpassnj.com","e-zpassiag.com","ezpassva.com","ezpassmd.com"],
  facebook: ["facebook.com"], whatsapp: ["whatsapp.com"], americanexpress: ["americanexpress.com"], docusign: ["docusign.com","docusign.net"]
};
const RISKY_TLDS = new Set(["top","xyz","click","icu","cyou","buzz","rest","sbs","cfd","bond","vip","lol","mom","quest","monster","beauty","hair","support","help","live","online","site","website","info"]);
const TWO_PART_SUFFIX = /\.(co|com|org|net|gov|ac|edu)\.[a-z]{2}$/;

function registrable(host) {
  const h = host.replace(/^www\./, "");
  const parts = h.split(".");
  const n = TWO_PART_SUFFIX.test(h) ? 3 : 2;
  return parts.slice(-n).join(".");
}

// Fast local check: no network. Returns {level, why} or null.
function localCheck(host) {
  const reg = registrable(host);
  if (TRUSTED.has(reg)) return { level: "ok" };
  // Whole words only ("purchase.com" must not match "chase"). Digits used as letters count: "paypa1", "amaz0n".
  const words = host.replace(/0/g, "o").replace(/1/g, "l").split(/[.-]+/);
  const joined = words.slice(0, -1).join("");
  for (const [brand, owned] of Object.entries(BRANDS)) {
    if (owned.some((d) => reg === d || reg.endsWith("." + d))) continue;
    const hit = words.some((w) => w === brand || (brand.length >= 6 && (w.startsWith(brand) || w.endsWith(brand)))) ||
      (brand.length >= 7 && joined.includes(brand));
    if (hit) return { level: "block", why: "lookalike", brand };
  }
  if (host.startsWith("xn--") || host.includes(".xn--")) return { level: "warn", why: "lookalike" };
  return null;
}

async function getState() {
  const s = await chrome.storage.local.get(["fam", "blockedTotal", "blockedToday", "day", "popupsStopped", "allowed", "listUpdated"]);
  const today = new Date().toISOString().slice(0, 10);
  if (s.day !== today) {
    s.day = today;
    s.blockedToday = 0;
    await chrome.storage.local.set({ day: today, blockedToday: 0 });
  }
  return s;
}

async function report(kind, host) {
  const s = await getState();
  if (kind === "blocked") {
    await chrome.storage.local.set({ blockedTotal: (s.blockedTotal || 0) + 1, blockedToday: (s.blockedToday || 0) + 1 });
  } else if (kind === "popup") {
    await chrome.storage.local.set({ popupsStopped: (s.popupsStopped || 0) + 1 });
  }
  try {
    await fetch(API + "/api/shield/event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, host, fam: s.fam || null, lang: navigator.language }),
    });
  } catch (e) { /* offline: counted locally */ }
}

async function serverCheck(host) {
  const key = "c:" + host;
  const cached = (await chrome.storage.session.get(key))[key];
  if (cached && Date.now() - cached.at < CHECK_TTL) return cached.r;
  try {
    const res = await fetch(API + "/api/shield/check?h=" + encodeURIComponent(host));
    if (!res.ok) return null;
    const r = await res.json();
    await chrome.storage.session.set({ [key]: { at: Date.now(), r } });
    return r;
  } catch (e) {
    return null;
  }
}

function blockedUrl(host, why, extra) {
  const q = new URLSearchParams({ h: host, why: why || "list" });
  if (extra) for (const k in extra) q.set(k, String(extra[k]));
  return chrome.runtime.getURL("blocked.html") + "?" + q.toString();
}

// Daily blocklist → network rules that stop the page before it loads.
async function refreshList() {
  try {
    const res = await fetch(API + "/api/shield/list");
    if (!res.ok) return;
    const data = await res.json();
    const domains = (data.domains || []).filter((d) => typeof d === "string" && /^[a-z0-9.-]+$/.test(d)).slice(0, MAX_LIST_RULES);
    const old = await chrome.declarativeNetRequest.getDynamicRules();
    const rules = domains.map((d, i) => ({
      id: LIST_RULE_START + i,
      priority: 1,
      action: { type: "redirect", redirect: { url: blockedUrl(d, "list") } },
      condition: { requestDomains: [d], resourceTypes: ["main_frame"] },
    }));
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: old.filter((r) => r.id >= LIST_RULE_START).map((r) => r.id),
      addRules: rules,
    });
    await chrome.storage.local.set({ listUpdated: Date.now(), listSize: rules.length });
  } catch (e) { /* try again at the next alarm */ }
}

chrome.runtime.onInstalled.addListener(async (details) => {
  chrome.alarms.create("refresh", { periodInMinutes: 360 });
  chrome.contextMenus.create({ id: "ask", title: afT("menuAsk"), contexts: ["selection", "link", "image", "page"] });
  await refreshList();
  if (details.reason === "install") chrome.tabs.create({ url: API + "/shield?installed=1" });
});
chrome.runtime.onStartup.addListener(refreshList);
chrome.alarms.onAlarm.addListener((a) => { if (a.name === "refresh") refreshList(); });

chrome.contextMenus.onClicked.addListener((info) => {
  const text = info.selectionText || info.linkUrl || info.srcUrl || info.pageUrl || "";
  chrome.tabs.create({ url: API + "/?text=" + encodeURIComponent(text.slice(0, 2000)) });
});

// Every page the person opens (top frame only): decide before it loads.
chrome.webNavigation.onBeforeNavigate.addListener(async (d) => {
  if (d.frameId !== 0 || !/^https?:/.test(d.url)) return;
  let host;
  try { host = new URL(d.url).hostname.toLowerCase(); } catch (e) { return; }
  const s = await getState();
  if ((s.allowed || []).includes(registrable(host))) return;

  const local = localCheck(host);
  if (local && local.level === "ok") return;
  if (local && local.level === "block") {
    chrome.tabs.update(d.tabId, { url: blockedUrl(host, local.why, { brand: local.brand }) });
    report("blocked", host);
    return;
  }
  const r = await serverCheck(host);
  if (r && r.level === "block") {
    chrome.tabs.update(d.tabId, { url: blockedUrl(host, r.why, { days: r.ageDays ?? "" }) });
    report("blocked", host);
  }
});

let allowRuleId = 1;
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  (async () => {
    if (msg.type === "pair" && typeof msg.fam === "string" && /^[A-Za-z0-9_-]{6,40}$/.test(msg.fam)) {
      await chrome.storage.local.set({ fam: msg.fam });
      reply({ ok: true });
    } else if (msg.type === "popup" && sender.tab) {
      await report("popup", msg.host);
      reply({ ok: true });
    } else if (msg.type === "closeTab" && sender.tab) {
      chrome.tabs.remove(sender.tab.id);
    } else if (msg.type === "pageCheck" && msg.host) {
      // The page asks once it has loaded: warnings (not blocks) and shop checks.
      const s = await getState();
      if ((s.allowed || []).includes(registrable(msg.host))) return reply(null);
      const local = localCheck(msg.host);
      if (local && local.level === "ok") return reply(null);
      const r = (await serverCheck(msg.host)) || {};
      if (local && local.level === "warn" && r.level !== "block") r.level = "warn";
      reply(r);
    } else if (msg.type === "allow" && msg.host) {
      const s = await getState();
      const allowed = Array.from(new Set([...(s.allowed || []), registrable(msg.host)])).slice(-200);
      await chrome.storage.local.set({ allowed });
      // Let it through the daily blocklist too (rule ids 1-999 are reserved for these).
      const id = (allowRuleId++ % 999) + 1;
      await chrome.declarativeNetRequest.updateDynamicRules({
        removeRuleIds: [id],
        addRules: [{ id, priority: 2, action: { type: "allow" }, condition: { requestDomains: [registrable(msg.host)], resourceTypes: ["main_frame"] } }],
      });
      reply({ ok: true });
    } else if (msg.type === "tellFamily") {
      const s = await getState();
      try {
        const res = await fetch(API + "/api/shield/event", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ kind: "help", host: msg.host, fam: s.fam || null, lang: navigator.language }),
        });
        reply({ ok: res.ok && Boolean(s.fam) });
      } catch (e) {
        reply({ ok: false });
      }
    } else if (msg.type === "state") {
      reply(await getState());
    }
  })();
  return true;
});
