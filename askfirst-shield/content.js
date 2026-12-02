// AskFirst Shield: runs on each page.
// - Stops fake "your computer has a virus, call this number" pages.
// - Warns on brand-new online shops.
// - Shows warnings the background script asks for.
// - Connects to the family's plan when the parent opens askfirst.now.
(function () {
  if (window.top !== window) return;
  var API = "https://askfirst.now";
  var host = location.hostname.toLowerCase();
  var shown = false;

  function el(tag, css, text) {
    var e = document.createElement(tag);
    if (css) e.style.cssText = css;
    if (text) e.textContent = text;
    return e;
  }
  var FONT = "font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;";
  var BTN = FONT + "font-size:20px;font-weight:700;padding:14px 22px;border-radius:14px;cursor:pointer;margin:8px 8px 0 0;";

  // ---------- Pair with the family plan (on askfirst.now only) ----------
  if (host === "askfirst.now" || host === "www.askfirst.now") {
    document.documentElement.setAttribute("data-askfirst-shield", "on");
    var meta = document.querySelector('meta[name="askfirst-family"]');
    if (meta && meta.content) chrome.runtime.sendMessage({ type: "pair", fam: meta.content });
    return;
  }

  // ---------- Fake tech-support / virus warning pages ----------
  var PHONE = /(\+?1[\s.-]?)?\(?8(00|33|44|55|66|77|88)\)?[\s.-]?\d{3}[\s.-]?\d{4}/;
  var SCARY = /(virus|trojan|spyware|malware|infected|hacked|security alert|access (has been )?blocked|computer (has been )?(locked|blocked)|do not (shut ?down|restart|close)|error code|unauthori[sz]ed access|firewall|your (pc|computer|device|iphone|mac) (is|has))/i;
  var BRAND = /(microsoft|windows|apple|mac ?os|icloud|defender|norton|mcafee|geek ?squad|support|help ?desk|technician)/i;
  var CALL = /(call|contact|dial|toll[- ]free|helpline|ligue|llame|gọi|致电|전화)/i;

  function techScamScore() {
    var t = (document.body && document.body.innerText || "").slice(0, 20000);
    var title = document.title || "";
    var s = 0;
    if (PHONE.test(t)) s += 2;
    if (SCARY.test(t) || SCARY.test(title)) s += 2;
    if (BRAND.test(t) || BRAND.test(title)) s += 1;
    if (CALL.test(t)) s += 1;
    if (document.fullscreenElement) s += 2;
    return s;
  }

  function showFakeWarning() {
    if (shown) return;
    shown = true;
    try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) {}
    document.querySelectorAll("audio,video").forEach(function (m) { try { m.pause(); m.muted = true; } catch (e) {} });
    var o = el("div", "position:fixed;inset:0;z-index:2147483647;background:#fdecea;color:#1b2430;display:flex;align-items:center;justify-content:center;padding:24px;" + FONT);
    var box = el("div", "max-width:640px;background:#fff;border:4px solid #b42318;border-radius:22px;padding:30px;box-shadow:0 20px 60px rgba(0,0,0,.25)");
    box.appendChild(el("div", "font-size:20px;font-weight:800;color:#b42318", "🛡️ AskFirst Shield"));
    box.appendChild(el("h1", "font-size:34px;line-height:1.15;margin:10px 0", afT("popupTitle")));
    box.appendChild(el("p", "font-size:22px;line-height:1.5;margin:8px 0", afT("popupBody")));
    box.appendChild(el("p", "font-size:22px;line-height:1.5;margin:8px 0;font-weight:700", afT("popupDont")));
    var close = el("button", BTN + "background:#1f5f52;color:#fff;border:0", afT("popupClose"));
    close.onclick = function () { chrome.runtime.sendMessage({ type: "closeTab" }); };
    box.appendChild(close);
    o.appendChild(box);
    document.documentElement.appendChild(o);
    chrome.runtime.sendMessage({ type: "popup", host: host });
  }

  function scanTech() {
    if (!shown && techScamScore() >= 6) showFakeWarning();
  }
  document.addEventListener("fullscreenchange", scanTech);
  setTimeout(scanTech, 800);
  setTimeout(scanTech, 3000);

  // ---------- Small warning card (bottom corner) ----------
  function card(text, askLabel) {
    if (document.getElementById("askfirst-card")) return;
    var c = el("div", "position:fixed;right:18px;bottom:18px;z-index:2147483646;max-width:380px;background:#fff4dc;color:#1b2430;border:3px solid #8a5300;border-radius:18px;padding:18px 20px;box-shadow:0 10px 30px rgba(0,0,0,.2);" + FONT);
    c.id = "askfirst-card";
    c.appendChild(el("div", "font-size:16px;font-weight:800;color:#8a5300", "🛡️ AskFirst Shield"));
    c.appendChild(el("p", "font-size:19px;line-height:1.45;margin:8px 0 4px", text));
    var ask = el("button", BTN + "font-size:17px;padding:10px 16px;background:#1f5f52;color:#fff;border:0", askLabel || afT("warnAsk"));
    ask.onclick = function () {
      window.open(API + "/?text=" + encodeURIComponent("Is this website safe? " + location.origin), "_blank");
    };
    var x = el("button", BTN + "font-size:17px;padding:10px 16px;background:#fff;color:#1f5f52;border:2px solid #1f5f52", afT("close"));
    x.onclick = function () { c.remove(); };
    c.appendChild(ask);
    c.appendChild(x);
    document.documentElement.appendChild(c);
  }

  // ---------- Ask the background whether this website needs a warning ----------
  function looksLikeShop() {
    var t = (document.body && document.body.innerText || "").slice(0, 30000);
    var buy = /(add to (cart|bag|basket)|buy (it )?now|checkout|añadir al carrito|thêm vào giỏ|加入购物车|장바구니)/i.test(t);
    var price = /([$€£¥₫]\s?\d|\d\s?(USD|VND|đ)\b)/.test(t);
    return buy && price;
  }
  setTimeout(function () {
    chrome.runtime.sendMessage({ type: "pageCheck", host: host }, function (r) {
      if (chrome.runtime.lastError || !r) return;
      var young = typeof r.ageDays === "number" && r.ageDays < 180;
      if (looksLikeShop() && young) card(afT("shopNew", { days: r.ageDays }), afT("shopAsk"));
      else if (r.level === "warn" && r.why === "new" && typeof r.ageDays === "number") card(afT("shopNew", { days: r.ageDays }), afT("shopAsk"));
      else if (r.level === "warn") card(afT("warnTitle"));
    });
  }, 2000);
})();
