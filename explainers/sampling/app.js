/* Approximating a distribution with a sample: the page (DOM and SVG).
   All numbers come from model.js; this file only draws them. */
(function () {
  "use strict";
  var M = window.SamplingModel;
  var A = 14, B = 7;            // the distribution we draw from
  var MAX = 10000;              // draws per chain; the picture does not change beyond this
  var NBINS = 25;

  var params = new URLSearchParams(window.location.search);
  if (params.has("embedded")) document.body.classList.add("embedded");
  function intParam(name, fallback) {
    var v = parseInt(params.get(name), 10);
    return Number.isFinite(v) ? v : fallback;
  }
  var seed = intParam("seed", 42);

  var exactMean = A / (A + B);
  var interval = M.betaInterval(0.95, A, B);
  var mode = (A - 1) / (A + B - 2);
  var peak = M.betaPdf(mode, A, B);

  var stage = document.querySelector(".stage");
  var svg = document.getElementById("plot");
  var runBtn = document.getElementById("run");
  var secondBtn = document.getElementById("second");
  var drawBtns = Array.prototype.slice.call(document.querySelectorAll("[data-draw]"));

  var chains, second = false, timer = null;

  function newChains() {
    chains = [
      { rng: M.mulberry32(seed), draws: [] },
      { rng: M.mulberry32(seed + 1000), draws: [] }
    ];
  }
  function n() { return chains[0].draws.length; }
  function extend(chain, upTo) {
    var need = upTo - chain.draws.length;
    if (need > 0) chain.draws = chain.draws.concat(M.drawBeta(need, A, B, chain.rng));
  }
  function draw(k) {
    var target = Math.min(MAX, n() + k);
    extend(chains[0], target);
    if (second) extend(chains[1], target);
    if (n() >= MAX) stop();
    render();
  }
  function stop() {
    if (timer) { window.clearInterval(timer); timer = null; }
    runBtn.textContent = "Run";
    runBtn.setAttribute("aria-pressed", "false");
  }
  function start() {
    if (n() >= MAX) return;
    runBtn.textContent = "Pause";
    runBtn.setAttribute("aria-pressed", "true");
    // one draw at a time at first, then in steps that grow with the sample
    timer = window.setInterval(function () { draw(Math.max(1, Math.floor(n() / 40))); }, 130);
  }

  /* ---- formatting ---- */
  function prob(x) { return x.toFixed(3).replace(/^0/, ""); }
  function pct(x) { return (x * 100).toFixed(1) + "%"; }
  function count(k) { return k.toLocaleString("en-US"); }
  function r1(x) { return Math.round(x * 10) / 10; }
  function niceStep(raw) {
    var p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
  }

  /* ---- the figure ---- */
  function render() {
    var W = stage.clientWidth, H = stage.clientHeight;
    if (!W || !H) return;
    svg.setAttribute("viewBox", "0 0 " + W + " " + H);

    var N = n(), shown = second ? [0, 1] : [0];
    var mL = 48, mT = 26, mB = 38, mR = 14, gap = 20;
    var hw = Math.max(120, Math.min(300, W * 0.24));
    var tx0 = mL, tx1 = W - mR - hw - gap, hx0 = tx1 + gap, hx1 = W - mR;
    var y0 = H - mB, y1 = mT;
    var xmax = Math.max(100, N), pad = 7;
    function Y(t) { return y0 - (y0 - y1) * t; }
    function X(i) { return tx0 + pad + (tx1 - tx0 - 2 * pad) * (i - 1) / (xmax - 1); }

    var s = "";
    // theta axis, shared by both panels
    [0, 0.25, 0.5, 0.75, 1].forEach(function (t) {
      s += '<line class="grid" x1="' + tx0 + '" x2="' + hx1 + '" y1="' + r1(Y(t)) + '" y2="' + r1(Y(t)) + '"/>';
      s += '<text class="tick" x="' + (tx0 - 8) + '" y="' + r1(Y(t) + 4) + '" text-anchor="end">' +
           (t === 0 ? "0" : t === 1 ? "1" : String(t).replace(/^0/, "")) + "</text>";
    });
    s += '<text class="atitle" x="14" y="' + r1((y0 + y1) / 2 + 4) + '" text-anchor="middle">θ</text>';

    // exact 95% interval (band) and exact mean (dashed), across both panels
    s += '<rect class="band" x="' + tx0 + '" width="' + (hx1 - tx0) + '" y="' + r1(Y(interval[1])) +
         '" height="' + r1(Y(interval[0]) - Y(interval[1])) + '"/>';
    s += '<line class="meanline" x1="' + tx0 + '" x2="' + hx1 + '" y1="' + r1(Y(exactMean)) + '" y2="' + r1(Y(exactMean)) + '"/>';

    // sampling-step axis
    s += '<line class="axis" x1="' + tx0 + '" x2="' + tx1 + '" y1="' + y0 + '" y2="' + y0 + '"/>';
    var step = niceStep(xmax / 4), ticks = [1];
    for (var t = step; t <= xmax; t += step) ticks.push(t);
    ticks.forEach(function (i) {
      s += '<text class="tick" x="' + r1(X(i)) + '" y="' + (y0 + 16) + '" text-anchor="middle">' + count(i) + "</text>";
    });
    s += '<text class="atitle" x="' + r1((tx0 + tx1) / 2) + '" y="' + (H - 6) + '" text-anchor="middle">sampling step</text>';

    // histograms (behind the density), then the traces
    var hists = shown.map(function (c) { return M.histogram(chains[c].draws, NBINS); });
    var dmax = peak * 1.12;
    hists.forEach(function (h) { h.densities.forEach(function (d) { if (d > dmax) dmax = d; }); });
    function DX(d) { return hx0 + (hx1 - hx0) * d / dmax; }
    hists.forEach(function (h, j) {
      var cls = "bar k" + (shown[j] + 1);
      for (var k = 0; k < NBINS; k++) {
        if (!h.counts[k]) continue;
        // with two chains each bin is split: chain 1 in its upper half, chain 2 in its lower half
        var top = Y(h.edges[k + 1]), bot = Y(h.edges[k]);
        if (second) { if (j === 0) bot = (top + bot) / 2; else top = (top + bot) / 2; }
        s += '<rect class="' + cls + '" opacity="0.85" x="' + hx0 + '" y="' + r1(top + 0.5) +
             '" width="' + r1(DX(h.densities[k]) - hx0) + '" height="' + r1(Math.max(1, bot - top - (second && j === 0 ? 0 : 1))) + '"/>';
      }
    });
    var path = "";
    for (var g = 0; g <= 200; g++) {
      var th = g / 200;
      path += (g ? "L" : "M") + r1(DX(M.betaPdf(th, A, B))) + " " + r1(Y(th));
    }
    s += '<path class="dens" d="' + path + '"/>';
    s += '<line class="axis" x1="' + hx0 + '" x2="' + hx0 + '" y1="' + y0 + '" y2="' + y1 + '"/>';
    s += '<text class="atitle" x="' + r1((hx0 + hx1) / 2) + '" y="' + (H - 6) + '" text-anchor="middle">density</text>';

    shown.forEach(function (c) {
      var d = chains[c].draws, k = "k" + (c + 1);
      if (!d.length) return;
      var pts = "";
      for (var i = 0; i < d.length; i++) pts += r1(X(i + 1)) + "," + r1(Y(d[i])) + " ";
      var lw = N <= 100 ? 1.3 : N <= 1000 ? 0.9 : 0.6;
      s += '<polyline class="tr ' + k + '" stroke-width="' + lw + '" opacity="' + (second ? 0.75 : 0.9) + '" points="' + pts + '"/>';
      if (N <= 100) {
        for (var p = 0; p < d.length; p++) {
          s += '<circle class="pt ' + k + '" cx="' + r1(X(p + 1)) + '" cy="' + r1(Y(d[p])) + '" r="3"/>';
        }
      }
    });

    // legend for the band and the dashed line, right-aligned above the trace
    if (tx1 - tx0 > 520) {
      var lx = tx1 - 232;
      s += '<rect class="band lg" x="' + lx + '" y="' + (mT - 19) + '" width="16" height="11"/>' +
           '<text class="atitle" x="' + (lx + 22) + '" y="' + (mT - 9) + '">exact 95% interval</text>' +
           '<line class="meanline" x1="' + (lx + 140) + '" x2="' + (lx + 160) + '" y1="' + (mT - 13) + '" y2="' + (mT - 13) + '"/>' +
           '<text class="atitle" x="' + (lx + 166) + '" y="' + (mT - 9) + '">exact mean</text>';
    }
    if (N === 0) {
      s += '<text class="hint" x="' + r1((tx0 + tx1) / 2) + '" y="' + r1(Y(0.22)) +
           '" text-anchor="middle">No draws yet. Each draw adds a point here and a block to the histogram.</text>';
    }

    // panel titles
    if (second) {
      s += '<rect class="sw k1" x="' + tx0 + '" y="' + (mT - 19) + '" width="11" height="11" rx="2"/>' +
           '<text class="ptitle" x="' + (tx0 + 16) + '" y="' + (mT - 9) + '">chain 1</text>' +
           '<rect class="sw k2" x="' + (tx0 + 76) + '" y="' + (mT - 19) + '" width="11" height="11" rx="2"/>' +
           '<text class="ptitle" x="' + (tx0 + 92) + '" y="' + (mT - 9) + '">chain 2</text>';
    } else {
      s += '<text class="ptitle" x="' + tx0 + '" y="' + (mT - 9) + '">Draws in the order they were taken</text>';
    }
    s += '<line class="dens" x1="' + hx0 + '" x2="' + (hx0 + 18) + '" y1="' + (mT - 13) + '" y2="' + (mT - 13) + '"/>' +
         '<text class="ptitle" x="' + (hx0 + 24) + '" y="' + (mT - 9) + '">exact Beta(14, 7)</text>';

    svg.innerHTML = s;
    readouts(N, shown);
  }

  function readouts(N, shown) {
    document.getElementById("r-n").textContent = count(N);
    document.getElementById("r-n-note").textContent =
      N >= MAX ? "the maximum here" : second ? "per chain" : " ";
    var meanEl = document.getElementById("r-mean"), inEl = document.getElementById("r-in");
    var label = "Draws from Beta(14, 7) in the order they were taken, and their histogram with the exact density. ";
    if (N === 0) {
      meanEl.textContent = "·"; inEl.textContent = "·";
      svg.setAttribute("aria-label", label + "No draws yet.");
    } else {
      var means = [], shares = [];
      shown.forEach(function (c) {
        var rm = M.runningMean(chains[c].draws);
        means.push('<span class="c' + (c + 1) + '">' + prob(rm[rm.length - 1]) + "</span>");
        shares.push('<span class="c' + (c + 1) + '">' + pct(M.shareInside(chains[c].draws, interval[0], interval[1])) + "</span>");
      });
      meanEl.innerHTML = means.join(" ");
      inEl.innerHTML = shares.join(" ");
      svg.setAttribute("aria-label", label + count(N) + " draws" + (second ? " per chain" : "") +
        ". Mean of the draws " + meanEl.textContent + ", exact mean " + prob(exactMean) +
        ". Share inside the exact 95% interval " + inEl.textContent + ".");
    }
    drawBtns.forEach(function (b) { b.disabled = N >= MAX; });
    runBtn.disabled = N >= MAX;
  }

  /* ---- controls ---- */
  drawBtns.forEach(function (b) {
    b.addEventListener("click", function () { draw(parseInt(b.getAttribute("data-draw"), 10)); });
  });
  runBtn.addEventListener("click", function () { if (timer) stop(); else start(); });
  document.getElementById("reset").addEventListener("click", function () {
    stop(); newChains(); render();
  });
  function setSecond(on) {
    second = on;
    secondBtn.classList.toggle("on", on);
    secondBtn.setAttribute("aria-pressed", on ? "true" : "false");
    if (on) extend(chains[1], n());
  }
  secondBtn.addEventListener("click", function () { setSecond(!second); render(); });

  /* ---- start ---- */
  newChains();
  if (params.get("chains") === "2") setSecond(true);
  var pre = Math.max(0, Math.min(MAX, intParam("draws", 0)));
  extend(chains[0], pre);
  if (second) extend(chains[1], pre);
  render();
  if (window.ResizeObserver) new ResizeObserver(render).observe(stage);
  else window.addEventListener("resize", render);
})();
