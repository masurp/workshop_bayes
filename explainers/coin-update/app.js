/* Prior, data, posterior for a coin: drawing and controls. Logic is in model.js. */
(function () {
  "use strict";
  var M = window.CoinUpdate;
  var NS = "http://www.w3.org/2000/svg";
  var svg = document.getElementById("chart");
  function $(id) { return document.getElementById(id); }

  /* the example of the slides */
  var START = { a: 30, b: 30, heads: 4, tails: 6, p: 0.4 };
  var st = { a: START.a, b: START.b, heads: START.heads, tails: START.tails, p: START.p };
  var PRESETS = [
    { name: "Flat", a: 1, b: 1 },
    { name: "Fair coin", a: 30, b: 30 },
    { name: "Weakly informative", a: 2, b: 2 },
    { name: "Sceptical toward heads", a: 2, b: 8 }
  ];
  var seedArg = /[?&]seed=(\d+)/.exec(window.location.search || "");
  var rng = M.mulberry32(seedArg ? parseInt(seedArg[1], 10) : (Date.now() % 2147483647));

  var W = 780, H = 300, L = 18, R = 18, T = 14, B = 44;
  function X(v) { return L + v * (W - L - R); }

  function el(tag, attrs, text) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    svg.appendChild(e);
    return e;
  }
  function f3(x) { return x.toFixed(3); }
  function f2(x) { return x.toFixed(2); }
  function pc(x) { return Math.round(x * 100) + "%"; }
  function beta(a, b) { return "Beta(" + a + ", " + b + ")"; }
  function plural(n, w) { return n.toLocaleString("en-US") + " " + w + (n === 1 ? "" : "es"); }

  /* theta values: an even grid, plus a fine one around each curve's peak */
  function grid(curves) {
    var xs = [], i;
    for (i = 0; i <= 300; i++) xs.push(i / 300);
    curves.forEach(function (c) {
      var m = c.a / (c.a + c.b), sd = Math.sqrt(m * (1 - m) / (c.a + c.b + 1));
      for (i = -60; i <= 60; i++) { var x = m + i / 60 * 5 * sd; if (x > 0 && x < 1) xs.push(x); }
    });
    return xs.sort(function (p, q) { return p - q; });
  }

  function draw() {
    var n = st.heads + st.tails;
    var post = M.update(st.a, st.b, st.heads, st.tails);
    var ci = M.interval(post.a, post.b, 0.95);
    var mean = M.betaMean(post.a, post.b);
    var curves = [{ a: st.a, b: st.b }, { a: st.heads + 1, b: st.tails + 1 }, post];
    var xs = grid(curves);
    var ys = curves.map(function (c) { return xs.map(function (x) { return M.betaPdf(x, c.a, c.b); }); });
    var top = 1.06 * Math.max.apply(null, ys.map(function (y) { return Math.max.apply(null, y); }));
    var y0 = H - B;
    function Y(d) { return y0 - d / top * (y0 - T); }
    function path(y) { return xs.map(function (x, i) { return (i ? "L" : "M") + X(x).toFixed(1) + "," + Y(y[i]).toFixed(1); }).join(""); }

    while (svg.firstChild) svg.removeChild(svg.firstChild);
    [0, 0.25, 0.5, 0.75, 1].forEach(function (v) {
      el("line", { x1: X(v), x2: X(v), y1: T, y2: y0, "class": "grid" });
      el("text", { x: X(v), y: y0 + 17, "class": "tk" }, v === 0 ? "0" : v === 1 ? "1" : String(v));
    });
    el("text", { x: X(0.5), y: H - 5, "class": "xl" }, "θ, the probability of heads");

    /* the 95% interval under the posterior */
    var band = "M" + X(ci.lower).toFixed(1) + "," + y0;
    xs.forEach(function (x, i) { if (x >= ci.lower && x <= ci.upper) band += "L" + X(x).toFixed(1) + "," + Y(ys[2][i]).toFixed(1); });
    band += "L" + X(ci.upper).toFixed(1) + "," + y0 + "Z";
    el("path", { d: band, "class": "band" });

    el("path", { d: path(ys[0]), "class": "curve c-pr" });
    el("path", { d: path(ys[1]), "class": "curve c-lk" });
    el("path", { d: path(ys[2]), "class": "curve c-po" });
    el("line", { x1: L, x2: W - R, y1: y0, y2: y0, "class": "axis" });
    el("circle", { cx: X(mean), cy: y0, r: 4.5, "class": "mean" });

    if ($("truth").open) {
      el("line", { x1: X(st.p), x2: X(st.p), y1: T, y2: y0, "class": "truth" });
      var right = st.p < 0.85;
      el("text", { x: X(st.p) + (right ? 6 : -6), y: T + 10, "class": "truth-t", "text-anchor": right ? "start" : "end" }, "truth " + f2(st.p));
    }

    /* legend and readouts */
    $("l-pr").textContent = beta(st.a, st.b);
    $("l-lk").textContent = n ? plural(st.heads, "head").replace("heades", "heads") + " in " + plural(n, "toss") : "no tosses yet";
    $("l-po").textContent = beta(post.a, post.b);
    $("r-data").textContent = st.heads.toLocaleString("en-US") + " / " + n.toLocaleString("en-US");
    $("r-mean").textContent = f3(mean);
    $("r-ci").textContent = f2(ci.lower) + " to " + f2(ci.upper);
    $("says").textContent = sentence(n, mean);
    svg.setAttribute("aria-label", "Prior " + beta(st.a, st.b) + ", likelihood of " + st.heads + " heads in " + n + " tosses, posterior " + beta(post.a, post.b) + ".");
  }

  /* what happened, in words */
  function sentence(n, mean) {
    if (n === 0) return "No tosses yet, so the posterior is the prior. Toss the coin to add data.";
    var obs = st.heads / n, prior = M.betaMean(st.a, st.b), w = M.priorWeight(st.a, st.b, n);
    if (st.a === 1 && st.b === 1)
      return "With a flat prior the posterior has the same shape as the likelihood: the two curves lie on top of each other, and the data alone decide (" + f2(obs) + " heads observed).";
    var s = "The prior counts like " + (st.a + st.b) + " earlier tosses, the data are " + plural(n, "toss") + ". The posterior mean (" + f3(mean) +
            ") is a weighted average of the prior mean (" + f3(prior) + ", weight " + pc(w) + ") and the observed proportion (" + f3(obs) + ", weight " + pc(1 - w) + "). ";
    if (w > 0.55) return s + "With this little data the prior dominates.";
    if (w < 0.45) return s + "With this much data the likelihood dominates.";
    return s + "Prior and data weigh about the same.";
  }

  /* --------------------------------------------------------------- controls */
  var chips = PRESETS.map(function (p) {
    var c = document.createElement("button");
    c.type = "button"; c.className = "chip";
    c.textContent = p.name + " · " + beta(p.a, p.b);
    c.addEventListener("click", function () { st.a = p.a; st.b = p.b; sync(); draw(); });
    $("chips").appendChild(c);
    return c;
  });
  function sync() {
    $("a").value = st.a; $("b").value = st.b; $("p").value = st.p;
    $("a-o").textContent = st.a; $("b-o").textContent = st.b; $("p-o").textContent = f2(st.p);
    chips.forEach(function (c, i) {
      var on = PRESETS[i].a === st.a && PRESETS[i].b === st.b;
      c.classList.toggle("on", on); c.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }
  ["a", "b"].forEach(function (k) {
    $(k).addEventListener("input", function () { st[k] = parseInt($(k).value, 10); sync(); draw(); });
  });
  $("p").addEventListener("input", function () { st.p = parseFloat($("p").value); sync(); draw(); });
  $("truth").addEventListener("toggle", draw);
  Array.prototype.forEach.call(document.querySelectorAll("button.toss"), function (btn) {
    btn.addEventListener("click", function () {
      var k = parseInt(btn.getAttribute("data-n"), 10);
      var h = M.toss(k, st.p, rng);
      st.heads += h; st.tails += k - h;
      draw();
    });
  });
  $("clear").addEventListener("click", function () { st.heads = 0; st.tails = 0; draw(); });
  $("reset").addEventListener("click", function () {
    st.a = START.a; st.b = START.b; st.heads = START.heads; st.tails = START.tails; st.p = START.p;
    sync(); draw();
  });

  sync();
  draw();
})();
