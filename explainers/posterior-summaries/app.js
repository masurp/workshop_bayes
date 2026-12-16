/* HDI, ROPE and probability of direction: DOM and SVG. Numbers from model.js. */
(function () {
  "use strict";
  var M = window.PosteriorModel;
  var NS = "http://www.w3.org/2000/svg";
  var X_LO = -0.6, X_HI = 1.2;                     // what the figure shows
  var GRID = M.makeGrid(-2.5, 3, 2201);            // what is computed on (step .0025)
  var ROPE_MASS = 0.95;                            // Kruschke's rule uses the 95% HDI

  var state = { shape: "symmetric", tab: "hdi", loc: 0.4, spread: 0.1, mass: 95,
                eti: false, nullValue: 0, lo: -0.1, hi: 0.1 };

  /* ---------- address parameters ---------- */
  var q = new URLSearchParams(window.location.search);
  function qnum(name, lo, hi) {
    if (!q.has(name)) return null;
    var v = parseFloat(q.get(name));
    return isFinite(v) && v >= lo && v <= hi ? v : null;
  }
  if (M.SHAPES.indexOf(q.get("shape")) >= 0) state.shape = q.get("shape");
  if (["hdi", "rope", "pd"].indexOf(q.get("tab")) >= 0) state.tab = q.get("tab");
  var v;
  if ((v = qnum("loc", -0.3, 0.8)) !== null) state.loc = v;
  if ((v = qnum("spread", 0.03, 0.3)) !== null) state.spread = v;
  if ((v = qnum("mass", 50, 99)) !== null) state.mass = Math.round(v);
  if (q.get("eti") === "1") state.eti = true;
  if ((v = qnum("null", X_LO, X_HI)) !== null) state.nullValue = v;
  if ((v = qnum("lo", X_LO, X_HI)) !== null) state.lo = v;
  if ((v = qnum("hi", X_LO, X_HI)) !== null) state.hi = v;
  if (state.lo > state.hi) { v = state.lo; state.lo = state.hi; state.hi = v; }

  /* ---------- helpers ---------- */
  function $(id) { return document.getElementById(id); }
  function el(name, attrs, text) {
    var e = document.createElementNS(NS, name);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function f2(x) { var s = (Math.round(x * 100) / 100).toFixed(2); return (s === "-0.00" ? "0.00" : s).replace("-", "−"); }
  function pct(p, d) { return (100 * p).toFixed(d === undefined ? 0 : d) + "%"; }
  function round2(x) { return Math.round(x * 100) / 100; }
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function span(iv) { return f2(iv[0]) + " to " + f2(iv[1]); }
  function spans(ivs) { return ivs.map(span).join(" and "); }

  /* ---------- geometry (set in render) ---------- */
  var geo = { L: 40, R: 14, T: 26, B: 64, W: 600, H: 300 };
  function xpx(x) { return geo.L + (geo.W - geo.L - geo.R) * (x - X_LO) / (X_HI - X_LO); }
  function xval(px) { return X_LO + (X_HI - X_LO) * (px - geo.L) / (geo.W - geo.L - geo.R); }

  /* ---------- drawing ---------- */
  function areaPath(dens, a, b, ypx, y0) {
    // area under the curve between a and b (grid points inside the figure)
    var d = "", first = true, lastX = null;
    for (var i = 0; i < GRID.length; i++) {
      var x = GRID[i];
      if (x < Math.max(a, X_LO) - 1e-9 || x > Math.min(b, X_HI) + 1e-9) continue;
      if (first) { d += "M" + xpx(x).toFixed(1) + " " + y0; first = false; }
      d += "L" + xpx(x).toFixed(1) + " " + ypx(dens[i]).toFixed(1);
      lastX = x;
    }
    return first ? "" : d + "L" + xpx(lastX).toFixed(1) + " " + y0 + "Z";
  }

  function setHandle(id, show, x, label, labelSide) {
    var g = $(id);
    while (g.firstChild) g.removeChild(g.firstChild);
    g.style.display = show ? "" : "none";
    if (!show) return;
    var px = xpx(x), top = geo.T - 6, y0 = geo.H - geo.B;
    g.appendChild(el("rect", { class: "hit", x: px - 9, y: top - 14, width: 18, height: y0 - top + 14 }));
    g.appendChild(el("path", { class: "stem", d: "M" + px + " " + top + "V" + y0 }));
    g.appendChild(el("rect", { class: "grip", x: px - 5, y: top - 6, width: 10, height: 12, rx: 3 }));
    if (label) {
      var anchor = labelSide === "left" ? "end" : labelSide === "right" ? "start" : "middle";
      var lx = labelSide === "left" ? px - 9 : labelSide === "right" ? px + 9 : px;
      g.appendChild(el("text", { x: lx, y: labelSide ? top + 4 : top - 10, "text-anchor": anchor }, label));
    }
    g.setAttribute("aria-valuemin", X_LO);
    g.setAttribute("aria-valuemax", X_HI);
    g.setAttribute("aria-valuenow", round2(x));
    g.setAttribute("aria-valuetext", f2(x));
  }

  function render() {
    var dens = M.shapeDensity(state.shape, GRID, state.loc, state.spread);
    var mass = state.tab === "rope" ? ROPE_MASS : state.mass / 100;
    var hdi = M.hdi(GRID, dens, mass);
    var eti = M.eti(GRID, dens, mass);
    var massLab = Math.round(mass * 100) + "%";

    /* controls */
    mark("g-shape", "shape", state.shape);
    mark("g-tab", "tab", state.tab, true);
    ["hdi", "rope", "pd"].forEach(function (t) { $("p-" + t).hidden = t !== state.tab; });
    $("loc").value = state.loc; $("locOut").textContent = f2(state.loc);
    $("spread").value = state.spread; $("spreadOut").textContent = f2(state.spread);
    $("mass").value = state.mass; $("massOut").textContent = state.mass + "%";
    $("eti").checked = state.eti;
    if (document.activeElement !== $("nullIn")) $("nullIn").value = round2(state.nullValue);
    if (document.activeElement !== $("loIn")) $("loIn").value = round2(state.lo);
    if (document.activeElement !== $("hiIn")) $("hiIn").value = round2(state.hi);

    /* figure */
    var svg = $("fig"), box = svg.getBoundingClientRect();
    geo.W = Math.max(320, box.width); geo.H = Math.max(180, box.height);
    svg.setAttribute("viewBox", "0 0 " + geo.W + " " + geo.H);
    var layer = $("layer");
    while (layer.firstChild) layer.removeChild(layer.firstChild);
    var y0 = geo.H - geo.B, top = 0;
    dens.forEach(function (d) { if (d > top) top = d; });
    function ypx(d) { return y0 - (y0 - geo.T - 14) * d / top; }

    if (state.tab === "rope") {
      var bx = xpx(state.lo), bw = xpx(state.hi) - bx;
      layer.appendChild(el("rect", { class: "rope-band", x: bx, y: geo.T - 6, width: Math.max(0, bw), height: y0 - geo.T + 6 }));
    }
    layer.appendChild(el("path", { class: "post-area", d: areaPath(dens, X_LO, X_HI, ypx, y0) }));
    if (state.tab === "pd") {
      var dir = M.pd(GRID, dens, 0);
      layer.appendChild(el("path", { class: "post-shade",
        d: dir.direction === "positive" ? areaPath(dens, 0, X_HI, ypx, y0) : areaPath(dens, X_LO, 0, ypx, y0) }));
      layer.appendChild(el("path", { class: "zero", d: "M" + xpx(0) + " " + (geo.T - 6) + "V" + y0 }));
    } else {
      hdi.forEach(function (iv) { layer.appendChild(el("path", { class: "post-shade", d: areaPath(dens, iv[0], iv[1], ypx, y0) })); });
    }
    var line = "";
    for (var i = 0; i < GRID.length; i++) {
      if (GRID[i] < X_LO - 1e-9 || GRID[i] > X_HI + 1e-9) continue;
      line += (line ? "L" : "M") + xpx(GRID[i]).toFixed(1) + " " + ypx(dens[i]).toFixed(1);
    }
    layer.appendChild(el("path", { class: "post-line", d: line }));

    // axis, interval rows below it
    layer.appendChild(el("path", { class: "ax", d: "M" + geo.L + " " + y0 + "H" + (geo.W - geo.R) }));
    var rows = 0;
    if (state.tab !== "pd") {
      hdi.forEach(function (iv) {
        layer.appendChild(el("path", { class: "hdi-bar", d: "M" + xpx(clamp(iv[0], X_LO, X_HI)) + " " + (y0 + 9) + "H" + xpx(clamp(iv[1], X_LO, X_HI)) }));
      });
      layer.appendChild(el("text", { class: "rowlab", x: geo.L - 6, y: y0 + 12.5, "text-anchor": "end" }, "HDI"));
      rows = 1;
      if (state.tab === "hdi" && state.eti) {
        layer.appendChild(el("path", { class: "eti-bar", d: "M" + xpx(clamp(eti[0], X_LO, X_HI)) + " " + (y0 + 20) + "H" + xpx(clamp(eti[1], X_LO, X_HI)) }));
        layer.appendChild(el("text", { class: "rowlab", x: geo.L - 6, y: y0 + 23.5, "text-anchor": "end" }, "ETI"));
        rows = 2;
      }
    }
    var ty = y0 + 28 + (rows === 2 ? 10 : 0);
    for (var t = -0.6; t <= 1.2001; t += 0.2) {
      layer.appendChild(el("path", { class: "ax", d: "M" + xpx(t) + " " + y0 + "v" + (rows ? -4 : 4) }));
      layer.appendChild(el("text", { class: "tick", x: xpx(t), y: ty + 4, "text-anchor": "middle" }, f2(t)));
    }
    layer.appendChild(el("text", { class: "axlab", x: (geo.L + geo.W - geo.R) / 2, y: geo.H - 4, "text-anchor": "middle" }, "Effect (standardized slope)"));

    // handles
    setHandle("h-null", state.tab === "hdi", state.nullValue, "null value " + f2(state.nullValue));
    var wide = xpx(state.hi) - xpx(state.lo) > 150;
    setHandle("h-lo", state.tab === "rope", state.lo, f2(state.lo), wide ? "right" : "left");
    setHandle("h-hi", state.tab === "rope", state.hi, f2(state.hi), wide ? "left" : "right");
    if (state.tab === "rope") {
      layer.appendChild(el("text", { class: "rope-lab", x: (xpx(state.lo) + xpx(state.hi)) / 2, y: geo.T - 13, "text-anchor": "middle" }, "ROPE"));
    }

    /* numbers and words */
    var side = "", status = "";
    function read(lab, num, small, cls) {
      return '<div class="read"><span class="lab">' + lab + '</span><span class="num' + (cls ? " " + cls : "") + '">' + num + "</span>" +
        (small ? "<small>" + small + "</small>" : "") + "</div>";
    }
    var hdiWidth = hdi.reduce(function (s, iv) { return s + iv[1] - iv[0]; }, 0);
    if (state.tab === "hdi") {
      var inside = M.inIntervals(hdi, state.nullValue);
      side += read(massLab + " HDI", hdi.map(span).join("<br>"), "total width " + f2(hdiWidth) +
        (hdi.length > 1 ? ", in " + hdi.length + " intervals" : ""), hdi.length > 1 ? "two" : "");
      if (state.eti) side += read(massLab + " equal-tailed interval", span(eti), "width " + f2(eti[1] - eti[0]));
      side += '<span class="note">The HDI holds the ' + massLab + " most credible values: every value inside has a higher density than any value outside." +
        (state.eti ? " The ETI cuts " + ((100 - state.mass) / 2) + "% from either tail." : "") + "</span>";
      status = "<b>" + f2(state.nullValue) + " lies " + (inside ? "inside" : "outside") + " the " + massLab + " HDI</b> (" + spans(hdi) + "). " +
        (inside ? "It is among the " + massLab + " most credible values, so we cannot reject it."
                : "It is not among the " + massLab + " most credible values, so we may reject it.") +
        (hdi.length > 1 ? " Because the posterior has two peaks, the HDI consists of two intervals." : "") +
        (state.eti && (Math.abs(eti[0] - hdi[0][0]) > 0.005 || hdi.length > 1)
          ? " The equal-tailed interval (" + span(eti) + ") differs from it." : "");
    } else if (state.tab === "rope") {
      var dec = M.ropeDecision(hdi, state.lo, state.hi);
      var sHdi = M.shareInRope(GRID, dens, hdi, state.lo, state.hi);
      var sEti = M.shareInRope(GRID, dens, [eti], state.lo, state.hi);
      var sAll = M.massBetween(GRID, dens, state.lo, state.hi);
      side += read("95% HDI inside the ROPE", pct(sHdi, 1), "HDI: " + spans(hdi));
      side += read("Full posterior inside the ROPE", pct(sAll, 1));
      side += '<span class="note">By default, <code>rope()</code> in bayestestR reports the share of the 95% equal-tailed interval inside the ROPE, here ' +
        pct(sEti, 1) + '. <code>ci_method = "HDI"</code> gives the first number, <code>ci = 1</code> the second.</span>';
      status = dec === "reject"
        ? "<b>The ROPE lies entirely outside the 95% HDI</b>: we reject the null value. None of the most credible values is practically equivalent to it."
        : dec === "accept"
          ? "<b>The 95% HDI lies entirely inside the ROPE</b>: we accept the null value for practical purposes. All of the most credible values are practically equivalent to it."
          : "<b>The 95% HDI and the ROPE overlap in part</b>: we remain undecided. Some of the most credible values are practically equivalent to the null value, others are not.";
      status += " (Kruschke, 2018)";
    } else {
      var p = M.pd(GRID, dens, 0), pv = M.pFromPd(p.pd);
      var pdTxt = p.pd > 0.9999 ? "&gt; 99.99%" : pct(p.pd, 2);
      var pTxt = pv < 0.001 ? "&lt; .001" : pv.toFixed(3).replace(/^0/, "");
      side += read("Probability of direction", pdTxt, "share of the posterior " + (p.direction === "positive" ? "above" : "below") + " 0");
      side += read("Two-sided p-value, roughly", pTxt, "p ≈ 2 × (1 − pd)");
      side += '<span class="note">The pd ranges from 50% (no direction) to 100%. It does not tell us whether the effect is large enough to matter; the ROPE does.</span>';
      status = "<b>" + (p.pd > 0.9999 ? "More than 99.99%" : pct(p.pd, 2)) + " of the posterior lies " + (p.direction === "positive" ? "above" : "below") +
        " 0</b>: the effect is " + (p.pd < 0.9 ? "about as likely positive as negative, or only somewhat more likely " + p.direction
          : "most likely " + p.direction) + ". This corresponds to a two-sided p-value of about " + pTxt.replace("&lt;", "below") + ".";
    }
    $("side").innerHTML = side;
    $("status").innerHTML = status;
    $("figDesc").textContent = "Posterior density, shape " + state.shape + ", mean " + f2(state.loc) + ", SD " + f2(state.spread) + ". " + $("status").textContent;
  }

  function mark(groupId, key, value, tabs) {
    Array.prototype.forEach.call($(groupId).querySelectorAll(".chip"), function (b) {
      var on = b.dataset[key] === value;
      b.classList.toggle("on", on);
      b.setAttribute(tabs ? "aria-selected" : "aria-pressed", on ? "true" : "false");
    });
  }

  /* ---------- state changes ---------- */
  function setValue(name, x) {
    x = round2(clamp(x, X_LO, X_HI));
    if (name === "null") state.nullValue = x;
    if (name === "lo") state.lo = Math.min(x, state.hi);
    if (name === "hi") state.hi = Math.max(x, state.lo);
    render();
  }
  function getValue(name) { return name === "null" ? state.nullValue : state[name]; }

  function wire(groupId, key, fn) {
    $(groupId).addEventListener("click", function (ev) {
      var b = ev.target.closest(".chip");
      if (!b) return;
      fn(b.dataset[key]);
      render();
    });
  }
  wire("g-shape", "shape", function (s) { state.shape = s; });
  wire("g-tab", "tab", function (t) { state.tab = t; });
  $("loc").addEventListener("input", function () { state.loc = +this.value; render(); });
  $("spread").addEventListener("input", function () { state.spread = +this.value; render(); });
  $("mass").addEventListener("input", function () { state.mass = +this.value; render(); });
  $("eti").addEventListener("change", function () { state.eti = this.checked; render(); });
  [["nullIn", "null"], ["loIn", "lo"], ["hiIn", "hi"]].forEach(function (pair) {
    $(pair[0]).addEventListener("input", function () {
      var x = parseFloat(this.value);
      if (isFinite(x)) setValue(pair[1], x);
    });
    $(pair[0]).addEventListener("blur", function () { this.value = round2(getValue(pair[1])); });
  });

  // handles: drag with the pointer, move with the arrow keys
  var dragging = null;
  [["h-null", "null"], ["h-lo", "lo"], ["h-hi", "hi"]].forEach(function (pair) {
    var g = $(pair[0]);
    g.addEventListener("pointerdown", function (ev) { dragging = pair[1]; g.focus(); ev.preventDefault(); });
    g.addEventListener("keydown", function (ev) {
      var stepSize = ev.shiftKey ? 0.1 : 0.01, x = getValue(pair[1]);
      if (ev.key === "ArrowLeft" || ev.key === "ArrowDown") x -= stepSize;
      else if (ev.key === "ArrowRight" || ev.key === "ArrowUp") x += stepSize;
      else if (ev.key === "PageDown") x -= 0.1;
      else if (ev.key === "PageUp") x += 0.1;
      else if (ev.key === "Home") x = X_LO;
      else if (ev.key === "End") x = X_HI;
      else return;
      ev.preventDefault();
      setValue(pair[1], x);
    });
  });
  window.addEventListener("pointermove", function (ev) {
    if (!dragging) return;
    setValue(dragging, xval(ev.clientX - $("fig").getBoundingClientRect().left));
  });
  window.addEventListener("pointerup", function () { dragging = null; });
  window.addEventListener("pointercancel", function () { dragging = null; });

  var pending = null;
  window.addEventListener("resize", function () {
    if (pending) return;
    pending = window.requestAnimationFrame(function () { pending = null; render(); });
  });

  render();
})();
