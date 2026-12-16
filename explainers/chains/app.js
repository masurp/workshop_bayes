/* Did the chains converge?  DOM and SVG. All numbers come from model.js. */
(function () {
  "use strict";
  var M = window.ChainsModel;
  var NS = "http://www.w3.org/2000/svg";
  var STARTS = { together: [0, 0, 0, 0], far: [-9, -3, 3, 9] };
  var PRESETS = {
    healthy: { step: 2.4, start: "together", n: 4000, warmup: "cut", thin: 1 },
    small:   { step: 0.05, start: "together", n: 1000, warmup: "cut", thin: 1 },
    large:   { step: 40, start: "together", n: 1000, warmup: "cut", thin: 1 },
    short:   { step: 0.5, start: "far", n: 200, warmup: "cut", thin: 1 }
  };
  var STEP_MIN = 0.02, STEP_MAX = 50;          // slider is logarithmic
  var COLS = ["var(--c1)", "var(--c2)", "var(--c3)", "var(--c4)"];

  var state = { step: 2.4, start: "together", n: 4000, warmup: "cut", thin: 1, seed: 1 };

  /* ---------- address parameters ---------- */
  var q = new URLSearchParams(window.location.search);
  if (PRESETS[q.get("preset")]) Object.assign(state, PRESETS[q.get("preset")]);
  var qs = parseFloat(q.get("step"));
  if (qs >= STEP_MIN && qs <= STEP_MAX) state.step = qs;
  if (STARTS[q.get("start")]) state.start = q.get("start");
  if ([200, 1000, 4000].indexOf(+q.get("n")) >= 0) state.n = +q.get("n");
  if (q.get("warmup") === "cut" || q.get("warmup") === "keep") state.warmup = q.get("warmup");
  if ([1, 2, 4, 10].indexOf(+q.get("thin")) >= 0) state.thin = +q.get("thin");
  if (/^\d+$/.test(q.get("seed") || "")) state.seed = +q.get("seed");

  /* ---------- small helpers ---------- */
  function $(id) { return document.getElementById(id); }
  function el(name, attrs, text) {
    var e = document.createElementNS(NS, name);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function clear(svg) {
    Array.prototype.slice.call(svg.childNodes).forEach(function (c) {
      if (c.nodeName !== "desc") svg.removeChild(c);
    });
  }
  function int(v) { return Math.round(v).toLocaleString("en-US"); }
  function num(v, d) { return v.toFixed(d).replace("-", "−"); }
  function stepToSlider(s) { return Math.round(100 * Math.log(s / STEP_MIN) / Math.log(STEP_MAX / STEP_MIN)); }
  function sliderToStep(v) {
    var s = STEP_MIN * Math.pow(STEP_MAX / STEP_MIN, v / 100);
    return +s.toPrecision(2);
  }

  /* ---------- computation ---------- */
  var runs = null, runKey = "";
  function compute() {
    var key = [state.step, state.start, state.n, state.seed].join("|");
    if (key !== runKey) {
      runs = M.runChains({ n: state.n, step: state.step, starts: STARTS[state.start], seed: state.seed });
      runKey = key;
    }
    var from = state.warmup === "cut" ? state.n / 2 : 0;
    var kept = runs.map(function (r) { return M.thin(r.draws.slice(from), state.thin); });
    var out = { kept: kept, total: kept.length * kept[0].length, acceptance: M.acceptanceRate(runs),
                rhat: null, ess: null, acf: null };
    try { out.rhat = M.rhat(kept); out.ess = M.ess(kept); } catch (e) { /* no chain moved */ }
    try { out.acf = M.autocorrelation(kept[0], Math.min(30, kept[0].length - 1)); } catch (e) { /* chain 1 did not move */ }
    out.state = M.diagnose({ rhat: out.rhat, ess: out.ess, acceptance: out.acceptance });
    return out;
  }

  /* ---------- trace plot with the densities at its right ---------- */
  function drawTrace(res) {
    var svg = $("trace");
    var box = svg.getBoundingClientRect();
    var W = Math.max(320, box.width), H = Math.max(160, box.height);
    svg.setAttribute("viewBox", "0 0 " + W + " " + H);
    clear(svg);
    var dW = Math.min(110, W * 0.16);                      // width of the density strip
    var L = 34, T = 8, B = 30, R = dW + 16;
    var pw = W - L - R, ph = H - T - B, n = state.n, half = n / 2, k = state.thin;

    // y range from what is drawn, never narrower than -3.5 to 3.5
    var lo = -3.5, hi = 3.5, j, i;
    for (j = 0; j < runs.length; j++) {
      lo = Math.min(lo, STARTS[state.start][j]); hi = Math.max(hi, STARTS[state.start][j]);
      for (i = 0; i < n; i += k) { var v = runs[j].draws[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    }
    var pad = (hi - lo) * 0.04; lo -= pad; hi += pad;
    function x(it) { return L + pw * it / n; }
    function y(v) { return T + ph * (hi - v) / (hi - lo); }

    // warm-up region
    svg.appendChild(el("rect", { class: "warm", x: x(0), y: T, width: x(half) - x(0), height: ph }));
    svg.appendChild(el("text", { class: "warmlab", x: x(0) + 7, y: T + 14 },
      state.warmup === "cut" ? "Warm-up, cut" : "Warm-up, kept"));

    // axes
    svg.appendChild(el("path", { class: "ax", d: "M" + L + " " + T + "V" + (T + ph) + "H" + (L + pw) }));
    var span = hi - lo, stepY = span > 16 ? 5 : span > 9 ? 2 : 1;
    for (var t = Math.ceil(lo / stepY) * stepY; t <= hi; t += stepY) {
      svg.appendChild(el("path", { class: "ax", d: "M" + (L - 4) + " " + y(t) + "H" + L }));
      svg.appendChild(el("text", { class: "tick", x: L - 7, y: y(t) + 3.5, "text-anchor": "end" }, num(t, 0)));
    }
    [0, 0.25, 0.5, 0.75, 1].forEach(function (f) {
      svg.appendChild(el("path", { class: "ax", d: "M" + x(f * n) + " " + (T + ph) + "v4" }));
      svg.appendChild(el("text", { class: "tick", x: x(f * n), y: T + ph + 15, "text-anchor": f === 1 ? "end" : f === 0 ? "start" : "middle" }, int(f * n)));
    });
    svg.appendChild(el("text", { class: "axlab", x: L + pw / 2, y: H - 2, "text-anchor": "middle" }, "Iteration"));

    // chains: the warm-up part is faded when it is cut
    for (j = 0; j < runs.length; j++) {
      var d = runs[j].draws, a = "", b = "";
      for (i = 0; i < n; i += k) {
        var pt = x(i + 1).toFixed(1) + "," + y(d[i]).toFixed(1) + " ";
        if (i < half) a += pt; else b += pt;
        if (i < half && i + k >= half) a += x(Math.min(i + k, n - 1) + 1).toFixed(1) + "," + y(d[Math.min(i + k, n - 1)]).toFixed(1);
      }
      svg.appendChild(el("polyline", { class: "trace", points: a, stroke: COLS[j],
        opacity: state.warmup === "cut" ? 0.32 : 0.9 }));
      svg.appendChild(el("polyline", { class: "trace", points: b, stroke: COLS[j], opacity: 0.9 }));
    }

    // densities of the kept draws, sharing the y axis
    var dx = L + pw + 14, grid = [], g;
    for (g = 0; g <= 70; g++) grid.push(lo + (hi - lo) * g / 70);
    var target = grid.map(function (v) { return Math.exp(-0.5 * v * v) / Math.sqrt(2 * Math.PI); });
    var curves = res.kept.map(function (c) {
      var sd = c.length > 1 ? Math.sqrt(M.variance(c)) : 0;
      return M.kde(c, grid, Math.max(0.12, 1.06 * sd * Math.pow(c.length, -0.2)));
    });
    var top = 0.42;
    curves.forEach(function (c) { c.forEach(function (v) { if (v > top) top = v; }); });
    top = Math.min(top, 1.3);
    function path(c) {
      return c.map(function (v, idx) {
        return (idx ? "L" : "M") + (dx + (dW - 2) * Math.min(v, top) / top).toFixed(1) + " " + y(grid[idx]).toFixed(1);
      }).join("");
    }
    svg.appendChild(el("path", { class: "ax", d: "M" + dx + " " + T + "V" + (T + ph) }));
    svg.appendChild(el("path", { class: "target", d: path(target) }));
    curves.forEach(function (c, idx) { svg.appendChild(el("path", { class: "dens", d: path(c), stroke: COLS[idx] })); });
    svg.appendChild(el("text", { class: "axlab", x: dx + dW / 2, y: T + ph + 15, "text-anchor": "middle" }, "Density per chain"));
    svg.appendChild(el("text", { class: "axlab", x: dx + dW / 2, y: H - 2, "text-anchor": "middle" }, "(dashed: target)"));

    $("traceDesc").textContent = "Trace plot of four chains over " + int(n) + " iterations with step size " +
      state.step + ", and the density of the kept draws of every chain. " + $("status").textContent;
  }

  /* ---------- autocorrelation of chain 1 ---------- */
  function drawAcf(res) {
    var svg = $("acf");
    clear(svg);
    var L = 26, T = 5, R = 4, B = 24, W = 190, H = 104, pw = W - L - R, ph = H - T - B;
    var lo = -0.25, hi = 1;
    if (res.acf) res.acf.forEach(function (v) { if (v < lo) lo = v; });
    function y(v) { return T + ph * (hi - v) / (hi - lo); }
    function x(lag) { return L + pw * (lag + 0.5) / 31; }
    [0, 0.5, 1].forEach(function (t) {
      svg.appendChild(el("text", { class: "tick", x: L - 5, y: y(t) + 3.5, "text-anchor": "end" }, t === 0 ? "0" : t === 1 ? "1" : ".5"));
    });
    [0, 10, 20, 30].forEach(function (t) {
      svg.appendChild(el("text", { class: "tick", x: x(t), y: T + ph + 12, "text-anchor": "middle" }, String(t)));
    });
    svg.appendChild(el("text", { class: "axlab", x: L + pw / 2, y: H - 1, "text-anchor": "middle" }, "Lag"));
    if (res.acf) {
      res.acf.forEach(function (v, lag) {
        var y0 = y(0), y1 = y(v);
        svg.appendChild(el("rect", { class: "bar", x: x(lag) - 1.7, width: 3.4, y: Math.min(y0, y1), height: Math.max(0.6, Math.abs(y1 - y0)) }));
      });
      $("acfDesc").textContent = "Autocorrelation of chain 1 at lags 0 to " + (res.acf.length - 1) +
        ". Lag 1: " + num(res.acf[Math.min(1, res.acf.length - 1)], 2) + ", lag 10: " + (res.acf.length > 10 ? num(res.acf[10], 2) : "not available") + ".";
    } else {
      svg.appendChild(el("text", { class: "axlab", x: L + pw / 2, y: T + ph / 2, "text-anchor": "middle" }, "chain 1 did not move"));
      $("acfDesc").textContent = "Not defined: chain 1 did not move.";
    }
    svg.appendChild(el("path", { class: "zero", d: "M" + L + " " + y(0) + "H" + (W - R) }));
  }

  /* ---------- readouts and the status sentence ---------- */
  function sentence(res) {
    var r = res.rhat === null ? "" : num(res.rhat, res.rhat < 1.1 ? 3 : 2);
    var notYet = "<b>R-hat is " + r + "</b>: the chains have not yet found the same distribution. ";
    switch (res.state) {
      case "undefined":
        return "<b>No chain moved</b> among the kept draws, so R-hat cannot be computed. The step is far too large.";
      case "small":
        return notYet + "With steps this small nearly every proposal is accepted, yet each chain wanders slowly and neighbouring draws are almost identical.";
      case "large":
        return notYet + "With steps this large nearly every proposal is rejected, so the chains get stuck at one value for long stretches.";
      case "short":
        return notYet + (state.warmup === "keep" && state.start === "far"
          ? "The starting values are still part of the kept draws."
          : "They need more iterations before the estimates can be trusted.");
      case "few":
        return "<b>R-hat is " + r + "</b>, below 1.01, so the chains agree. However, the " + int(res.total) +
          " draws carry only as much information as about " + int(res.ess) + " independent ones (fewer than 400).";
      default:
        return "<b>R-hat is " + r + "</b>, below 1.01: the four chains describe the same distribution. The " + int(res.total) +
          " kept draws carry about as much information as " + int(res.ess) + " independent ones.";
    }
  }

  function render() {
    var res = compute();
    $("stepOut").textContent = String(state.step);
    $("step").value = stepToSlider(state.step);
    $("step").setAttribute("aria-valuetext", "step size " + state.step + " standard deviations of the target");
    mark("g-start", "start", state.start);
    mark("g-n", "n", String(state.n));
    mark("g-warmup", "warmup", state.warmup);
    mark("g-thin", "thin", String(state.thin));
    var active = "";
    Object.keys(PRESETS).forEach(function (p) {
      var same = Object.keys(PRESETS[p]).every(function (key) { return PRESETS[p][key] === state[key]; });
      if (same) active = p;
    });
    mark("g-preset", "preset", active);

    var rh = $("rhat");
    rh.textContent = res.rhat === null ? "not defined" : num(res.rhat, res.rhat < 1.1 ? 3 : 2);
    rh.classList.toggle("bad", res.rhat === null || res.rhat >= M.RHAT_LIMIT);
    if (res.ess === null) $("ess").textContent = "not defined";
    else {
      var share = Math.min(100, 100 * res.ess / res.total);
      $("ess").innerHTML = int(Math.min(res.ess, res.total)) + " <small>= " + (share < 10 ? share.toFixed(1) : Math.round(share)) + "% of " + int(res.total) + " draws</small>";
    }
    $("ess").classList.toggle("bad", res.ess === null || res.ess < M.ESS_LIMIT);
    $("acc").textContent = (100 * res.acceptance).toFixed(res.acceptance < 0.1 ? 1 : 0) + "%";
    $("status").innerHTML = sentence(res);
    drawTrace(res);
    drawAcf(res);
  }

  function mark(groupId, key, value) {
    Array.prototype.forEach.call($(groupId).querySelectorAll(".chip"), function (b) {
      var on = b.dataset[key] === value;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  /* ---------- events ---------- */
  function wire(groupId, key, fn) {
    $(groupId).addEventListener("click", function (ev) {
      var b = ev.target.closest(".chip");
      if (!b) return;
      fn(b.dataset[key]);
      render();
    });
  }
  wire("g-preset", "preset", function (v) { Object.assign(state, PRESETS[v]); });
  wire("g-start", "start", function (v) { state.start = v; });
  wire("g-n", "n", function (v) { state.n = +v; });
  wire("g-warmup", "warmup", function (v) { state.warmup = v; });
  wire("g-thin", "thin", function (v) { state.thin = +v; });
  $("step").addEventListener("input", function () { state.step = sliderToStep(+this.value); render(); });
  $("again").addEventListener("click", function () { state.seed += 1; render(); });
  var pending = null;
  window.addEventListener("resize", function () {
    if (pending) return;
    pending = window.requestAnimationFrame(function () { pending = null; render(); });
  });

  render();
})();
