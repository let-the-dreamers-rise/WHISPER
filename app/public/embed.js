/*! Whisper embed: the crowd's expected earnings gap, live, in one script tag.
 *  <script src="https://whisper-markets.vercel.app/embed.js" data-ticker="AVGO"></script>
 *  Options: data-ticker (required), data-theme="dark|light", data-width="360".
 *  Renders in a shadow root next to the tag, reads the public Whisper feed, refreshes every 30 s.
 */
(function () {
  var me = document.currentScript;
  if (!me) return;
  var ORIGIN = new URL(me.src).origin;
  var ticker = (me.getAttribute("data-ticker") || "").toUpperCase();
  var light = me.getAttribute("data-theme") === "light";
  var width = Number(me.getAttribute("data-width")) || 360;
  var NAMES = { AVGO: "Broadcom", ORCL: "Oracle", ADBE: "Adobe", CRM: "Salesforce", MU: "Micron", NVDA: "Nvidia", MRVL: "Marvell", LULU: "Lululemon", CHWY: "Chewy", NKE: "Nike", PL: "Planet Labs", PLAY: "Dave & Buster's" };

  var host = document.createElement("div");
  host.style.cssText = "display:block;max-width:" + width + "px;width:100%";
  me.parentNode.insertBefore(host, me.nextSibling);
  var root = host.attachShadow ? host.attachShadow({ mode: "open" }) : host;

  var c = light
    ? { bg: "#ffffff", panel: "#f5f6f9", line: "rgba(10,12,20,.10)", text: "#0b0d14", muted: "#5b6070", up: "#0f9f6e", down: "#d93c3c", accent: "#6a4dff", bar: "rgba(106,77,255,.85)", hist: "rgba(10,12,20,.18)" }
    : { bg: "#07080c", panel: "#0e1018", line: "rgba(255,255,255,.09)", text: "#f2f3f7", muted: "#9aa0ae", up: "#3ee6a8", down: "#ff5f5f", accent: "#c2b2ff", bar: "rgba(194,178,255,.9)", hist: "rgba(255,255,255,.16)" };

  var css =
    ":host{all:initial}" +
    ".w{font:14px/1.4 ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif;color:" + c.text + ";background:" + c.bg + ";border:1px solid " + c.line + ";border-radius:18px;padding:16px;box-sizing:border-box;position:relative;overflow:hidden}" +
    ".w:before{content:'';position:absolute;inset:-40% -20% auto auto;width:220px;height:220px;background:radial-gradient(" + c.accent + "33,transparent 70%);pointer-events:none}" +
    ".top{display:flex;justify-content:space-between;align-items:center;gap:8px}" +
    ".tk{font:600 11px ui-monospace,Menlo,monospace;letter-spacing:.08em;padding:3px 7px;border-radius:7px;background:" + c.panel + ";border:1px solid " + c.line + "}" +
    ".nm{font-weight:600;font-size:15px;margin-left:8px}" +
    ".live{font:600 10px ui-monospace,Menlo,monospace;letter-spacing:.08em;text-transform:uppercase;color:" + c.up + ";display:flex;align-items:center;gap:6px}" +
    ".live i{width:6px;height:6px;border-radius:50%;background:" + c.up + ";box-shadow:0 0 0 0 " + c.up + ";animation:p 1.8s infinite}" +
    "@keyframes p{70%{box-shadow:0 0 0 7px transparent}100%{box-shadow:0 0 0 0 transparent}}" +
    ".nums{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:14px 0 12px}" +
    ".n{background:" + c.panel + ";border:1px solid " + c.line + ";border-radius:12px;padding:10px 12px}" +
    ".cap{font:600 10px ui-monospace,Menlo,monospace;letter-spacing:.1em;text-transform:uppercase;color:" + c.muted + "}" +
    ".big{font:700 24px ui-monospace,Menlo,monospace;letter-spacing:-.03em;margin-top:4px}" +
    ".acc{color:" + c.accent + "}" +
    ".bars{display:flex;align-items:flex-end;gap:5px;height:56px;margin:4px 0 4px}" +
    ".b{flex:1;position:relative;height:100%}" +
    ".b span{position:absolute;bottom:0;left:0;right:0;border-radius:4px 4px 2px 2px;transition:height .6s cubic-bezier(.2,.8,.2,1)}" +
    ".b .h{background:" + c.hist + "}.b .k{background:" + c.bar + ";left:25%;right:25%}" +
    ".lab{display:flex;justify-content:space-between;font:10px ui-monospace,Menlo,monospace;color:" + c.muted + "}" +
    ".leg{display:flex;gap:12px;font-size:11px;color:" + c.muted + ";margin-top:6px}.leg b{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:5px;vertical-align:-1px}" +
    ".cta{display:flex;justify-content:space-between;align-items:center;margin-top:14px;gap:10px}" +
    ".cd{font:12px ui-monospace,Menlo,monospace;color:" + c.muted + "}" +
    "a.btn{all:unset;cursor:pointer;background:" + (light ? "#0b0d14" : "#fff") + ";color:" + (light ? "#fff" : "#07080c") + ";font-weight:600;font-size:13px;padding:8px 14px;border-radius:999px;transition:transform .2s}" +
    "a.btn:hover{transform:translateY(-1px)}a.btn:active{transform:scale(.96)}" +
    ".ft{margin-top:10px;font-size:10.5px;color:" + c.muted + "}.ft a{color:inherit}";

  function pct(bps) { return bps == null ? "—" : "±" + (bps / 100).toFixed(1) + "%"; }
  function left(iso) {
    var s = Math.max(0, (Date.parse(iso) - Date.now()) / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
    return s <= 0 ? "closed" : d ? d + "d " + h + "h" : h + "h " + m + "m";
  }
  function el(html) { var t = document.createElement("div"); t.innerHTML = html; return t; }

  function render(m) {
    var name = NAMES[m.ticker] || m.ticker;
    var open = m.status === "Open" && Date.parse(m.cutoff) > Date.now();
    var maxv = Math.max.apply(null, m.buckets.map(function (b) { return Math.max(b.crowdOdds, b.historyHitRate); }).concat([0.01]));
    var bars = m.buckets.map(function (b) {
      return '<div class="b" title="' + b.label + ": crowd " + Math.round(b.crowdOdds * 100) + "%, history " + Math.round(b.historyHitRate * 100) + '%">' +
        '<span class="h" style="height:' + (b.historyHitRate / maxv) * 100 + '%"></span><span class="k" style="height:' + (b.crowdOdds / maxv) * 100 + '%"></span></div>';
    }).join("");
    var url = ORIGIN + "/m/" + m.id + "?ref=embed#hedge";
    root.innerHTML = "<style>" + css + "</style>";
    root.appendChild(el(
      '<div class="w" part="card">' +
        '<div class="top"><div><span class="tk">' + m.ticker + '</span><span class="nm">' + name + "</span></div>" +
        (open ? '<span class="live"><i></i>Live</span>' : '<span class="cap">' + m.status + "</span>") + "</div>" +
        '<div class="nums"><div class="n"><div class="cap">Crowd expects</div><div class="big acc">' + pct(m.impliedMoveBps) + "</div></div>" +
        '<div class="n"><div class="cap">History says</div><div class="big">' + pct(m.historyAvgMoveBps) + "</div></div></div>" +
        '<div class="cap" style="margin-bottom:6px">Overnight gap after earnings</div>' +
        '<div class="bars">' + bars + '</div><div class="lab"><span>falls</span><span>0</span><span>rises</span></div>' +
        '<div class="leg"><span><b style="background:' + c.bar + '"></b>crowd</span><span><b style="background:' + c.hist + '"></b>last ' + m.historyReports + " reports</span></div>" +
        '<div class="cta"><span class="cd">' + (open ? "closes in " + left(m.cutoff) : "positions closed") + "</span>" +
        '<a class="btn" href="' + url + '" target="_blank" rel="noopener">' + (open ? "Hedge the gap →" : "See result →") + "</a></div>" +
        '<div class="ft">Settled from the SEC filing and the official open on Base · <a href="' + ORIGIN + '" target="_blank" rel="noopener">Whisper</a> · test USDC, not for US persons</div>' +
      "</div>"
    ).firstChild);
  }

  function load() {
    fetch(ORIGIN + "/api/whisper").then(function (r) { return r.json(); }).then(function (j) {
      var ms = (j.data || []).filter(function (m) { return m.ticker === ticker; });
      ms.sort(function (a, b) { return (b.status === "Open") - (a.status === "Open") || Date.parse(b.cutoff) - Date.parse(a.cutoff); });
      if (ms[0]) render(ms[0]);
      else root.innerHTML = "<style>" + css + '</style><div class="w"><span class="cap">No Whisper market for ' + ticker + " yet</span></div>";
    }).catch(function () {});
  }
  load();
  setInterval(load, 30000);
})();
