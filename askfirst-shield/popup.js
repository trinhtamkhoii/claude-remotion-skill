(function () {
  document.documentElement.lang = afLang();
  document.getElementById("on").textContent = "✓ " + afT("on");
  document.getElementById("lToday").textContent = afT("blockedToday");
  document.getElementById("lTotal").textContent = afT("blockedTotal");
  document.getElementById("lPopups").textContent = afT("popupsStopped");
  var btn = document.getElementById("check");
  btn.textContent = afT("checkSomething");
  btn.onclick = function () { chrome.tabs.create({ url: "https://askfirst.now/" }); };
  chrome.runtime.sendMessage({ type: "state" }, function (s) {
    s = s || {};
    document.getElementById("today").textContent = s.blockedToday || 0;
    document.getElementById("total").textContent = s.blockedTotal || 0;
    document.getElementById("popups").textContent = s.popupsStopped || 0;
    document.getElementById("fam").textContent = s.fam ? afT("linked") : afT("notLinked");
  });
  chrome.storage.local.get(["listUpdated"], function (r) {
    if (r.listUpdated) document.getElementById("updated").textContent = afT("offline", { when: new Date(r.listUpdated).toLocaleString() });
  });
})();
