(function () {
  var q = new URLSearchParams(location.search);
  var host = q.get("h") || "";
  var why = q.get("why") || "list";
  document.documentElement.lang = afLang();
  document.getElementById("title").textContent = afT("blockedTitle");
  document.getElementById("site").textContent = host;
  document.getElementById("why").textContent =
    why === "lookalike" ? afT("blockedLookalike") : why === "new" ? afT("blockedNew") : afT("blockedList");
  document.getElementById("safe").textContent = afT("blockedSafe");

  var back = document.getElementById("back");
  back.textContent = afT("goBack");
  back.onclick = function () {
    if (history.length > 2) history.go(-2);
    else location.href = "https://askfirst.now/";
  };

  var fam = document.getElementById("family");
  fam.textContent = afT("askFamily");
  fam.onclick = function () {
    fam.disabled = true;
    chrome.runtime.sendMessage({ type: "tellFamily", host: host }, function (r) {
      var told = document.getElementById("told");
      told.style.display = "block";
      told.textContent = r && r.ok ? afT("familyTold") : afT("notLinked");
    });
  };

  var ignore = document.getElementById("ignore");
  ignore.textContent = afT("ignore");
  ignore.onclick = function () {
    if (!confirm(afT("ignoreConfirm"))) return;
    chrome.runtime.sendMessage({ type: "allow", host: host }, function () {
      location.href = "https://" + host + "/";
    });
  };
})();
