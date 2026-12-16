/* Sequential updating: page logic. All numbers come from model.js (SeqModel);
   the picture is a pure function of the state below. */
(function () {
  "use strict";
  var M = window.SeqModel;
  var MAX = 8, SIGMA = 1.3;
  var PRIORS = { weak: { m: 1, s: 3 }, wrong: { m: -1, s: 0.3 } };
  var NS = [20, 100, 500];

  var q = new URLSearchParams(window.location.search);
  function num(name, def, lo, hi) {
    var v = parseFloat(q.get(name));
    return isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def;
  }
  if (q.has("embedded")) document.body.classList.add("embedded");

  var state = {
    seed: Math.round(num("seed", 1, 1, 99999)),
    truth: num("truth", 1.5, -3, 5),
    prior: q.get("prior") === "wrong" ? "wrong" : "weak",
    nNext: NS.indexOf(+q.get("n")) >= 0 ? +q.get("n") : 100,
    ns: [],
    pooled: q.get("pooled") === "1"
  };
  for (var i = 0, k0 = Math.round(num("studies", 0, 0, MAX)); i < k0; i++) state.ns.push(state.nNext);

  var $ = function (id) { return document.getElementById(id); };
  function fmt(x, d) { return x.toFixed(d === undefined ? 2 : d).replace("-", "−"); }

  /* "nice" tick positions between lo and hi */
  function ticks(lo, hi, target) {
    var raw = (hi - lo) / target, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
    var step = (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p;
    var out = [];
    for (var t = Math.ceil(lo / step - 1e-9) * step; t <= hi + 1e-9; t += step) out.push(Math.abs(t) < 1e-12 ? 0 : t);
    return { at: out, digits: Math.max(0, -Math.floor(Math.log10(step) + 1e-9)) };
  }

  function compute() {
    var prior0 = PRIORS[state.prior];
    var batches = state.ns.map(function (n, i) { return M.study(state.seed, i + 1, n, state.truth, SIGMA); });
    var posts = M.updateSequential(prior0, batches, SIGMA);
    var future = [];                       // only for a stable axis of the right panel
    for (var k = batches.length + 1; k <= MAX; k++) future.push(M.study(state.seed, k, state.nNext, state.truth, SIGMA));
    return {
      prior0: prior0, batches: batches, posts: posts,
      allPosts: M.updateSequential(prior0, batches.concat(future), SIGMA),
      allBatches: batches.concat(future),
      pooled: batches.length ? M.updatePooled(prior0, batches, SIGMA) : null
    };
  }

  /* ---- left: the three curves of the current step ---------------------- */
  function drawCurves(c) {
    var svg = $("curves"), box = svg.getBoundingClientRect();
    var W = Math.max(300, box.width), H = Math.max(160, box.height);
    var L = 14, R = 14, T = 8, B = 40, pw = W - L - R, ph = H - T - B;
    var k = c.batches.length;
    var prior = k <= 1 ? c.prior0 : c.posts[k - 2];
    var lik = k ? M.likelihood(c.batches[k - 1].ybar, c.batches[k - 1].n, SIGMA) : null;
    var post = k ? c.posts[k - 1] : null;

    var lo = prior.m - 3 * prior.s, hi = prior.m + 3 * prior.s;
    if (k) {
      lo = Math.min(lo, lik.m - 4 * lik.s, post.m - 4 * post.s);
      hi = Math.max(hi, lik.m + 4 * lik.s, post.m + 4 * post.s);
      if (hi - lo > 8) { lo = post.m - 4; hi = post.m + 4; }   // a wide prior: look at the part that matters
    }
    var ymax = M.normalPdf(prior.m, prior.m, prior.s);
    if (k) ymax = Math.max(ymax, M.normalPdf(0, 0, lik.s), M.normalPdf(0, 0, post.s));
    ymax *= 1.06;
    var X = function (x) { return L + (x - lo) / (hi - lo) * pw; };
    var Y = function (d) { return T + ph - d / ymax * ph; };

    function path(d, close) {
      var s = "", n = 240;
      for (var i = 0; i <= n; i++) {
        var x = lo + (hi - lo) * i / n;
        s += (i ? "L" : "M") + X(x).toFixed(1) + " " + Y(M.normalPdf(x, d.m, d.s)).toFixed(1);
      }
      return close ? s + "L" + X(hi).toFixed(1) + " " + Y(0) + "L" + X(lo).toFixed(1) + " " + Y(0) + "Z" : s;
    }
    var h = "";
    h += '<path class="a-prior" d="' + path(prior, true) + '"/>';
    if (k) h += '<path class="a-lik" d="' + path(lik, true) + '"/><path class="a-post" d="' + path(post, true) + '"/>';
    h += '<line class="ax" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(0) + '" y2="' + Y(0) + '"/>';
    var tk = ticks(lo, hi, 7);
    tk.at.forEach(function (t) {
      h += '<line class="ax" x1="' + X(t) + '" x2="' + X(t) + '" y1="' + Y(0) + '" y2="' + (Y(0) + 4) + '"/>' +
           '<text class="tick" text-anchor="middle" x="' + X(t) + '" y="' + (Y(0) + 16) + '">' + fmt(t, tk.digits) + '</text>';
    });
    h += '<text class="axlab" text-anchor="middle" x="' + (L + pw / 2) + '" y="' + (H - 6) + '">effect of the manipulation</text>';
    if (state.truth > lo && state.truth < hi) {
      var tx = X(state.truth), right = tx < L + pw - 80;
      h += '<line class="truth" x1="' + tx + '" x2="' + tx + '" y1="' + T + '" y2="' + Y(0) + '"/>' +
           '<text class="truthlab" text-anchor="' + (right ? "start" : "end") + '" x="' + (tx + (right ? 5 : -5)) + '" y="' + (T + 10) + '">true effect</text>';
    }
    h += '<path class="c-prior" d="' + path(prior) + '"/>';
    if (k) h += '<path class="c-lik" d="' + path(lik) + '"/><path class="c-post" d="' + path(post) + '"/>';
    if (k && state.pooled) h += '<path class="c-all" d="' + path(c.pooled) + '"/>';
    svg.setAttribute("viewBox", "0 0 " + W + " " + H);
    svg.innerHTML = h;

    $("tCurves").textContent = k === 0 ? "Before the first study: the prior"
      : k === 1 ? "Study 1: the first prior meets the data"
      : "Study " + k + ": posterior " + (k - 1) + " = prior " + k;
    var key = '<span><i style="background:var(--prior)"></i>prior</span>';
    if (k) key += '<span><i style="background:var(--lik)"></i>likelihood</span>' +
                  '<span><i style="background:var(--post)"></i>posterior</span>';
    if (k && state.pooled) key += '<span><i class="dash"></i>all at once</span>';
    $("key").innerHTML = key;
  }

  /* ---- right: one row per study ---------------------------------------- */
  function drawForest(c) {
    var svg = $("forest"), box = svg.getBoundingClientRect();
    var W = Math.max(300, box.width), H = Math.max(160, box.height);
    var L = 76, R = 132, T = 20, B = 36, pw = W - L - R;
    var k = c.batches.length, rows = MAX + 2, rh = (H - T - B) / rows;

    // axis: everything the eight studies can show, the truth, and a narrow prior
    var lo = state.truth, hi = state.truth;
    function widen(a, b) { lo = Math.min(lo, a); hi = Math.max(hi, b); }
    c.allBatches.forEach(function (b, i) {
      var own = M.likelihood(b.ybar, b.n, SIGMA);
      widen.apply(null, M.interval(own.m, own.s));
      widen.apply(null, M.interval(c.allPosts[i].m, c.allPosts[i].s));
    });
    if (c.prior0.s < 1) widen.apply(null, M.interval(c.prior0.m, c.prior0.s));
    var pad = (hi - lo) * 0.05; lo -= pad; hi += pad;
    var X = function (x) { return L + (x - lo) / (hi - lo) * pw; };
    var yOf = function (r) { return T + rh * (r + 0.5); };

    var h = "";
    // legend
    h += '<line class="f-post" x1="' + L + '" x2="' + (L + 18) + '" y1="9" y2="9"/><circle class="d-post" cx="' + (L + 9) + '" cy="9" r="3.5"/>' +
         '<text class="tick" x="' + (L + 24) + '" y="13">all studies so far (posterior)</text>' +
         '<line class="f-lik" x1="' + (L + 196) + '" x2="' + (L + 214) + '" y1="9" y2="9"/><circle class="d-lik" cx="' + (L + 205) + '" cy="9" r="2.4"/>' +
         '<text class="tick" x="' + (L + 220) + '" y="13">this study on its own</text>';
    if (k) h += '<rect class="cur" x="2" y="' + (T + rh * k + 1) + '" width="' + (W - 4) + '" height="' + (rh - 2) + '" rx="5"/>';
    // axis
    var y0 = T + rh * rows;
    h += '<line class="ax" x1="' + L + '" x2="' + (L + pw) + '" y1="' + y0 + '" y2="' + y0 + '"/>';
    var tk = ticks(lo, hi, 5);
    tk.at.forEach(function (t) {
      h += '<line class="ax" x1="' + X(t) + '" x2="' + X(t) + '" y1="' + y0 + '" y2="' + (y0 + 4) + '"/>' +
           '<text class="tick" text-anchor="middle" x="' + X(t) + '" y="' + (y0 + 16) + '">' + fmt(t, tk.digits) + '</text>';
    });
    h += '<text class="axlab" text-anchor="middle" x="' + (L + pw / 2) + '" y="' + (H - 3) + '">effect of the manipulation</text>';
    h += '<line class="truth" x1="' + X(state.truth) + '" x2="' + X(state.truth) + '" y1="' + T + '" y2="' + y0 + '"/>';

    function range(cls, a, b, y) {
      var ca = Math.max(a, lo), cb = Math.min(b, hi), s = "";
      s += '<line class="' + cls + '" x1="' + X(ca) + '" x2="' + X(cb) + '" y1="' + y + '" y2="' + y + '"/>';
      // an interval that runs out of the picture ends in an arrowhead
      if (a < lo) s += '<path class="d-prior" d="M' + (X(lo) - 7) + ' ' + y + 'l8 -4.5v9z"/>';
      if (b > hi) s += '<path class="d-prior" d="M' + (X(hi) + 7) + ' ' + y + 'l-8 -4.5v9z"/>';
      return s;
    }
    function val(d, y) {
      var ci = M.interval(d.m, d.s);
      return '<text class="rowval" x="' + (L + pw + 10) + '" y="' + (y + 4) + '">' + fmt(d.m) + ' [' + fmt(ci[0]) + ', ' + fmt(ci[1]) + ']</text>';
    }
    // row 0: the first prior
    var y = yOf(0), pci = M.interval(c.prior0.m, c.prior0.s);
    h += '<text class="rowlab" x="8" y="' + (y + 4) + '">First prior</text>' + range("f-prior", pci[0], pci[1], y);
    if (c.prior0.m > lo && c.prior0.m < hi) h += '<circle class="d-prior" cx="' + X(c.prior0.m) + '" cy="' + y + '" r="4.5"/>';
    h += val(c.prior0, y);
    // rows 1..8
    for (var i = 0; i < MAX; i++) {
      y = yOf(i + 1);
      h += '<text class="rowlab' + (i < k ? "" : " dim") + '" x="8" y="' + (y + 4) + '">Study ' + (i + 1) + '</text>';
      if (i >= k) { h += '<line class="slot" x1="' + L + '" x2="' + (L + pw) + '" y1="' + y + '" y2="' + y + '"/>'; continue; }
      var p = c.posts[i], ci = M.interval(p.m, p.s);
      var own = M.likelihood(c.batches[i].ybar, c.batches[i].n, SIGMA), oi = M.interval(own.m, own.s);
      h += range("f-lik", oi[0], oi[1], y + 5) + '<circle class="d-lik" cx="' + X(own.m) + '" cy="' + (y + 5) + '" r="2.4"/>';
      h += range("f-post", ci[0], ci[1], y - 3) + '<circle class="d-post" cx="' + X(p.m) + '" cy="' + (y - 3) + '" r="4.5"/>';
      h += val(p, y);
    }
    // last row: all data at once
    y = yOf(MAX + 1);
    if (state.pooled && k) {
      var a = c.pooled, ai = M.interval(a.m, a.s);
      h += '<text class="rowlab" x="8" y="' + (y + 4) + '">All at once</text>' + range("f-post", ai[0], ai[1], y) +
           '<circle class="d-all" cx="' + X(a.m) + '" cy="' + y + '" r="4.5"/>' + val(a, y);
    }
    svg.setAttribute("viewBox", "0 0 " + W + " " + H);
    svg.innerHTML = h;
  }

  /* ---- readouts --------------------------------------------------------- */
  function drawReadouts(c) {
    var k = c.batches.length, cur = k ? c.posts[k - 1] : c.prior0;
    var nTot = state.ns.reduce(function (a, b) { return a + b; }, 0);
    var ess = M.equivalentSampleSize(c.prior0.s, SIGMA), share = M.priorShare(c.prior0.s, nTot, SIGMA);
    $("lMean").textContent = k ? "Posterior mean" : "Prior mean";
    $("lSd").textContent = k ? "Posterior sd" : "Prior sd";
    $("rMean").textContent = fmt(cur.m); $("rSd").textContent = fmt(cur.s, cur.s < 0.1 ? 3 : 2);
    $("rMean").className = $("rSd").className = "num" + (k ? "" : " pr");
    $("shP").style.width = (share * 100) + "%"; $("shD").style.width = ((1 - share) * 100) + "%";
    var essTxt = fmt(ess, ess < 10 ? 2 : 1), note;
    if (!k) {
      note = "No data yet. The first prior counts as much as <b>" + essTxt + "</b> observations.";
    } else {
      note = "First prior <b>" + fmt(share * 100, 1) + "%</b>, data <b>" + fmt((1 - share) * 100, 1) + "%</b>. " +
             "The first prior counts as much as <b>" + essTxt + "</b> observations, the " +
             (k === 1 ? "study adds" : k + " studies add") + " <b>" + nTot + "</b>.";
      if (state.pooled) {
        note += " All " + nTot + " observations at once with the first prior: mean <b>" + fmt(c.pooled.m, 4) + "</b>, sd <b>" +
                fmt(c.pooled.s, 4) + "</b>. Step by step: mean <b>" + fmt(cur.m, 4) + "</b>, sd <b>" + fmt(cur.s, 4) + "</b>. It is the same posterior.";
      } else if (k >= 2) {
        var before = ess + nTot - state.ns[k - 1];
        note += " Going into study " + k + ", the prior (posterior " + (k - 1) + ") already counted as much as <b>" +
                fmt(before, before < 100 ? 1 : 0) + "</b> observations.";
      }
    }
    $("rNote").innerHTML = note;
  }

  function render() {
    var c = compute(), k = c.batches.length;
    drawCurves(c); drawForest(c); drawReadouts(c);
    $("run").disabled = k >= MAX;
    $("run").textContent = k >= MAX ? MAX + " studies run" : k === 0 ? "Run the first study" : "Run the next study";
    document.querySelectorAll("[data-n]").forEach(function (b) {
      var on = +b.dataset.n === state.nNext; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on);
    });
    document.querySelectorAll("[data-prior]").forEach(function (b) {
      var on = b.dataset.prior === state.prior; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on);
    });
    $("pooled").classList.toggle("on", state.pooled); $("pooled").setAttribute("aria-pressed", state.pooled);
  }

  $("run").addEventListener("click", function () { if (state.ns.length < MAX) { state.ns.push(state.nNext); render(); } });
  $("reset").addEventListener("click", function () { state.ns = []; state.seed += 1; render(); });
  document.querySelectorAll("[data-n]").forEach(function (b) {
    b.addEventListener("click", function () { state.nNext = +b.dataset.n; render(); });
  });
  document.querySelectorAll("[data-prior]").forEach(function (b) {
    b.addEventListener("click", function () { state.prior = b.dataset.prior; render(); });
  });
  $("pooled").addEventListener("click", function () { state.pooled = !state.pooled; render(); });
  $("truth").value = state.truth;
  $("truth").addEventListener("input", function () {
    var v = parseFloat($("truth").value);
    if (isFinite(v)) { state.truth = Math.min(5, Math.max(-3, v)); render(); }
  });
  window.addEventListener("resize", render);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(render);
  render();
})();
