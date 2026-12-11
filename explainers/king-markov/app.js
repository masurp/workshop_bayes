/* King Markov and the Metropolis algorithm: the page (DOM and SVG).
   All numbers come from model.js; this file only draws them. */
(function () {
  "use strict";
  var K = window.KingMarkovModel;
  var N = 10, START = 10;       // ten islands, the king starts on the largest
  var KEEP = 200;               // weeks shown in the route
  var DELAY = { slow: 900, fast: 60 };

  var params = new URLSearchParams(window.location.search);
  if (params.has("embedded")) document.body.classList.add("embedded");
  function intParam(name, fallback) {
    var v = parseInt(params.get(name), 10);
    return Number.isFinite(v) ? v : fallback;
  }
  var seed = intParam("seed", 2020);
  var target = K.targetProportions(N);

  var stage = document.querySelector(".stage");
  var svg = document.getElementById("plot");
  var statusEl = document.getElementById("status");
  var runBtn = document.getElementById("run");
  var speedBtns = Array.prototype.slice.call(document.querySelectorAll("[data-speed]"));

  var state, rng, recent, lastEvent, timer = null, speed = "slow";

  function reset() {
    rng = K.mulberry32(seed);
    state = K.createState(N, START);
    recent = [START];           // islands of the last KEEP weeks, the newest last
    lastEvent = null;
  }
  function remember(positions) {
    recent = recent.concat(positions);
    if (recent.length > KEEP) recent = recent.slice(recent.length - KEEP);
  }
  function week() {
    var r = K.step(state, rng);
    state = r.state; lastEvent = r.event;
    remember([r.event.to]);
    render();
  }
  function weeks(k) {
    if (k <= 0) return;
    var r = K.run(state, k, rng);
    state = r.state; lastEvent = r.lastEvent;
    remember(r.positions);
  }
  function stop() {
    if (timer) { window.clearInterval(timer); timer = null; }
    runBtn.textContent = "Run";
    runBtn.setAttribute("aria-pressed", "false");
    statusEl.setAttribute("aria-live", "polite");
  }
  function start() {
    runBtn.textContent = "Pause";
    runBtn.setAttribute("aria-pressed", "true");
    statusEl.setAttribute("aria-live", "off");   // a running commentary would drown a screen reader
    timer = window.setInterval(week, DELAY[speed]);
  }

  function count(k) { return k.toLocaleString("en-US"); }
  function r1(x) { return Math.round(x * 10) / 10; }
  function plural(k, word) { return k + " " + word + (k === 1 ? "" : "s"); }

  /* ---- the figure ---- */
  function render() {
    var W = stage.clientWidth, H = stage.clientHeight;
    if (!W || !H) return;
    svg.setAttribute("viewBox", "0 0 " + W + " " + H);
    var s = "";

    /* the ring */
    var Lw = Math.min(W * 0.4, H * 1.2);
    var cx = Lw / 2 + 8, cy = H / 2 + 6;
    var half = Math.min(Lw, H) / 2;
    var R = (half - 20) / 1.27, rmax = 0.27 * R, Rin = R - rmax - 9;
    function phi(i) { return (i - 0.5) * 2 * Math.PI / N; }       // clockwise from the top
    function px(i, rad) { return cx + rad * Math.sin(phi(i)); }
    function py(i, rad) { return cy - rad * Math.cos(phi(i)); }
    function rad(i) { return rmax * Math.sqrt(i / N); }            // area in proportion to population

    var ev = lastEvent;
    if (ev) {
      // the proposal of this week: an arc inside the ring from the island he was on
      var sweep = ev.direction === 1 ? 1 : 0, no = ev.accepted ? "" : " no";
      var a0 = phi(ev.from) + ev.direction * 0.10, a1 = phi(ev.proposal) - ev.direction * 0.16;
      var x0 = cx + Rin * Math.sin(a0), y0 = cy - Rin * Math.cos(a0);
      var x1 = cx + Rin * Math.sin(a1), y1 = cy - Rin * Math.cos(a1);
      s += '<path class="arrow' + no + '" d="M' + r1(x0) + " " + r1(y0) + " A" + r1(Rin) + " " + r1(Rin) +
           " 0 0 " + sweep + " " + r1(x1) + " " + r1(y1) + '"/>';
      // arrowhead: a triangle along the tangent at the end of the arc
      var tx = ev.direction * Math.cos(a1), ty = ev.direction * Math.sin(a1);
      var hl = 9, hw = 4.5;
      s += '<path class="ahead" d="M' + r1(x1 + tx * hl) + " " + r1(y1 + ty * hl) +
           " L" + r1(x1 - ty * hw) + " " + r1(y1 + tx * hw) +
           " L" + r1(x1 + ty * hw) + " " + r1(y1 - tx * hw) + 'Z"/>';
    }
    for (var i = 1; i <= N; i++) {
      var here = i === state.current, x = px(i, R), y = py(i, R), r = rad(i);
      s += '<circle class="island' + (here ? " here" : "") + '" cx="' + r1(x) + '" cy="' + r1(y) + '" r="' + r1(r) + '"/>';
      if (ev && i === ev.proposal) {
        s += '<circle class="prop' + (ev.accepted ? "" : " no") + '" cx="' + r1(x) + '" cy="' + r1(y) + '" r="' + r1(r + 4) + '"/>';
      }
      var fs = Math.max(10, Math.min(15, r * 0.95));
      s += '<text class="ilab' + (here ? " here" : "") + '" x="' + r1(x) + '" y="' + r1(y + fs * 0.36) +
           '" font-size="' + r1(fs) + '">' + i + "</text>";
      if (here) {
        var by = y - r - (ev && i === ev.proposal ? 7 : 3);
        s += '<path class="crown" transform="translate(' + r1(x) + " " + r1(by) + ')" d="M-9 0L-9 -10L-4.5 -5L0 -11.5L4.5 -5L9 -10L9 0Z"/>';
      }
    }
    // the centre of the ring: the week and the comparison
    s += '<text class="cweek" x="' + r1(cx) + '" y="' + r1(cy - 24) + '">WEEK</text>';
    s += '<text class="cnum" x="' + r1(cx) + '" y="' + r1(cy + 2) + '">' + count(state.weeks) + "</text>";
    if (ev) {
      s += '<text class="cnote" x="' + r1(cx) + '" y="' + r1(cy + 21) + '">' +
           plural(ev.proposal, "shell") + ", " + plural(ev.from, "stone") + "</text>";
      s += '<text class="cnote res" x="' + r1(cx) + '" y="' + r1(cy + 38) + '">' + (ev.accepted ? "he moves" : "he stays") + "</text>";
    } else {
      s += '<text class="cnote" x="' + r1(cx) + '" y="' + r1(cy + 21) + '">on island ' + state.current + "</text>";
    }

    /* right: share of weeks per island against the target */
    var rx0 = Lw + 64, rx1 = W - 24;
    var bTop = 30, tBot = H - 34;
    var inner = tBot - bTop - 58;                 // 58 px between the two charts for labels
    var bBot = bTop + inner * 0.56, tTop = bBot + 58;
    var shares = K.shares(state), ymax = 0.2;
    shares.forEach(function (v) { if (v > ymax) ymax = v; });
    ymax *= 1.1;
    function BY(v) { return bBot - (bBot - bTop) * v / ymax; }
    var ystep = ymax > 0.6 ? 0.25 : ymax > 0.3 ? 0.1 : 0.05;
    for (var v = 0; v <= ymax + 1e-9; v += ystep) {
      s += '<line class="grid" x1="' + rx0 + '" x2="' + rx1 + '" y1="' + r1(BY(v)) + '" y2="' + r1(BY(v)) + '"/>';
      s += '<text class="tick" x="' + (rx0 - 7) + '" y="' + r1(BY(v) + 4) + '" text-anchor="end">' +
           (v === 0 ? "0" : v.toFixed(2).replace(/^0/, "")) + "</text>";
    }
    var band = (rx1 - rx0) / N;
    for (var j = 1; j <= N; j++) {
      var bx = rx0 + (j - 0.5) * band, tw = band * 0.72, vw = band * 0.46;
      var sh = shares[j - 1], tg = target[j - 1];
      if (sh > 0) {
        s += '<rect class="visit" x="' + r1(bx - vw / 2) + '" y="' + r1(BY(sh)) + '" width="' + r1(vw) +
             '" height="' + r1(bBot - BY(sh)) + '"/>';
      }
      s += '<rect class="target" x="' + r1(bx - tw / 2) + '" y="' + r1(BY(tg)) + '" width="' + r1(tw) +
           '" height="' + r1(bBot - BY(tg)) + '"/>';
      s += '<text class="cnt" x="' + r1(bx) + '" y="' + r1(BY(Math.max(sh, tg)) - 4) + '">' + count(state.counts[j - 1]) + "</text>";
      s += '<text class="tick" x="' + r1(bx) + '" y="' + r1(bBot + 15) + '" text-anchor="middle">' + j + "</text>";
    }
    s += '<line class="axis" x1="' + rx0 + '" x2="' + rx1 + '" y1="' + r1(bBot) + '" y2="' + r1(bBot) + '"/>';
    s += '<text class="atitle" x="' + r1((rx0 + rx1) / 2) + '" y="' + r1(bBot + 30) + '" text-anchor="middle">island</text>';
    // legend
    s += '<rect class="visit" x="' + rx0 + '" y="7" width="11" height="11"/>' +
         '<text class="ptitle" x="' + (rx0 + 17) + '" y="17">Share of weeks on each island</text>' +
         '<rect class="target" x="' + (rx0 + 218) + '" y="7.5" width="11" height="10"/>' +
         '<text class="ptitle" x="' + (rx0 + 235) + '" y="17">' + (rx1 - rx0 < 400 ? "target" : "target: population / 55") + "</text>";

    /* right, below: the route of the last weeks */
    var wEnd = Math.max(KEEP, state.weeks), wStart = wEnd - KEEP + 1;
    function TX(w) { return rx0 + 5 + (rx1 - rx0 - 10) * (w - wStart) / (KEEP - 1); }
    function TY(isl) { return tBot - 4 - (tBot - tTop - 8) * (isl - 1) / (N - 1); }
    [1, 4, 7, 10].forEach(function (isl) {
      s += '<line class="grid" x1="' + rx0 + '" x2="' + rx1 + '" y1="' + r1(TY(isl)) + '" y2="' + r1(TY(isl)) + '"/>';
      s += '<text class="tick" x="' + (rx0 - 7) + '" y="' + r1(TY(isl) + 4) + '" text-anchor="end">' + isl + "</text>";
    });
    s += '<text class="atitle" transform="translate(' + (rx0 - 34) + " " + r1((tTop + tBot) / 2) + ') rotate(-90)" text-anchor="middle">island</text>';
    s += '<text class="atitle" transform="translate(' + (rx0 - 46) + " " + r1((bTop + bBot) / 2) + ') rotate(-90)" text-anchor="middle">share</text>';
    for (var w = Math.ceil(wStart / 50) * 50; w <= wEnd; w += 50) {
      s += '<text class="tick" x="' + r1(TX(w)) + '" y="' + (tBot + 15) + '" text-anchor="middle">' + count(w) + "</text>";
    }
    if (wStart === 1) s += '<text class="tick" x="' + r1(TX(1)) + '" y="' + (tBot + 15) + '" text-anchor="middle">1</text>';
    s += '<text class="atitle" x="' + r1((rx0 + rx1) / 2) + '" y="' + (tBot + 30) + '" text-anchor="middle">week (the last ' + KEEP + ")</text>";
    var first = state.weeks - recent.length + 1, pts = "", dots = "";
    for (var k = 0; k < recent.length; k++) {
      var qx = r1(TX(first + k)), qy = r1(TY(recent[k]));
      pts += qx + "," + qy + " ";
      dots += '<circle class="rpt" cx="' + qx + '" cy="' + qy + '" r="' + (k === recent.length - 1 ? 3.4 : 1.7) + '"/>';
    }
    if (recent.length > 1) s += '<polyline class="route" points="' + pts + '"/>';
    s += dots;

    svg.innerHTML = s;

    /* the week in words */
    if (ev) {
      statusEl.innerHTML = "<b>Week " + count(ev.week) + ".</b> " + K.describe(ev);
    } else {
      statusEl.innerHTML = "<b>Week 1.</b> The king is on island " + state.current +
        ". Each week a coin flip proposes one of the two neighbouring islands, and he compares the two populations.";
    }
    svg.setAttribute("aria-label", "Ten islands on a ring. After " + plural(state.weeks, "week") +
      " the king is on island " + state.current + ". Weeks spent on islands 1 to 10: " + state.counts.join(", ") +
      ". Target shares: 1/55 to 10/55.");
  }

  /* ---- controls ---- */
  document.getElementById("next").addEventListener("click", function () { stop(); week(); });
  runBtn.addEventListener("click", function () { if (timer) stop(); else start(); });
  document.getElementById("plus").addEventListener("click", function () { weeks(1000); render(); });
  document.getElementById("reset").addEventListener("click", function () { stop(); reset(); render(); });
  speedBtns.forEach(function (b) {
    b.addEventListener("click", function () {
      speed = b.getAttribute("data-speed");
      speedBtns.forEach(function (o) {
        var on = o === b;
        o.classList.toggle("on", on);
        o.setAttribute("aria-pressed", on ? "true" : "false");
      });
      if (timer) { window.clearInterval(timer); timer = window.setInterval(week, DELAY[speed]); }
    });
  });

  /* ---- start ---- */
  reset();
  weeks(Math.max(0, Math.min(1000000, intParam("weeks", 1) - 1)));
  render();
  if (window.ResizeObserver) new ResizeObserver(render).observe(stage);
  else window.addEventListener("resize", render);
})();
