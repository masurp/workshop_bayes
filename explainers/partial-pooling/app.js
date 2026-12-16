/* Partial pooling: page logic. All numbers come from model.js (PoolModel);
   the picture is a pure function of the state below. */
(function () {
  "use strict";
  var M = window.PoolModel;
  var q = new URLSearchParams(window.location.search);
  if (q.has("embedded")) document.body.classList.add("embedded");
  var $ = function (id) { return document.getElementById(id); };
  function fmt(x, d) { return x.toFixed(d === undefined ? 1 : d).replace("-", "−"); }

  var TAU_MAX = 12;
  var state = {
    seed: Math.max(1, Math.round(parseFloat(q.get("seed")) || 1)),
    mode: ["complete", "none", "partial"].indexOf(q.get("mode")) >= 0 ? q.get("mode") : "partial",
    truth: q.get("truth") === "1",
    students: q.get("students") === "1",
    tau: null                                  // null: use the estimate from the data
  };
  if (q.has("tau") && isFinite(parseFloat(q.get("tau")))) state.tau = Math.min(TAU_MAX, Math.max(0, parseFloat(q.get("tau"))));

  var EXPLAIN = {
    complete: "One mean for everyone. This ignores the differences between schools.",
    none: "Each school on its own. The estimate is noisy for small schools.",
    partial: "Each school is informed by all others, in proportion to how little data it has."
  };

  function ticks(lo, hi, target) {
    var raw = (hi - lo) / target, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
    var step = (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p, out = [];
    for (var t = Math.ceil(lo / step - 1e-9) * step; t <= hi + 1e-9; t += step) out.push(t);
    return out;
  }

  var data, vars;
  function load() {
    data = M.generateSchools(M.mulberry32(state.seed));
    vars = M.estimateVariances(data);
  }

  function drawChart(e, tau) {
    var svg = $("chart"), box = svg.getBoundingClientRect();
    var W = Math.max(320, box.width), H = Math.max(200, box.height);
    var L = 118, R = 16, T = 22, B = 36, pw = W - L - R, J = data.length, rh = (H - T - B) / J;
    var mode = state.mode;

    var lo = Infinity, hi = -Infinity;
    function widen(v) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    data.forEach(function (s, j) {
      widen(e.none[j]); widen(s.trueMean);
      if (state.students) s.scores.forEach(widen);
    });
    var pad = (hi - lo) * 0.06; lo -= pad; hi += pad;
    var X = function (x) { return L + (x - lo) / (hi - lo) * pw; };
    var y0 = T + rh * J, h = "";

    ticks(lo, hi, 7).forEach(function (t) {
      h += '<line class="ax" x1="' + X(t) + '" x2="' + X(t) + '" y1="' + y0 + '" y2="' + (y0 + 4) + '"/>' +
           '<text class="tick" text-anchor="middle" x="' + X(t) + '" y="' + (y0 + 16) + '">' + t + '</text>';
    });
    h += '<line class="ax" x1="' + L + '" x2="' + (L + pw) + '" y1="' + y0 + '" y2="' + y0 + '"/>';
    h += '<text class="axlab" text-anchor="middle" x="' + (L + pw / 2) + '" y="' + (H - 3) + '">math score (simulated data set ' + state.seed + ')</text>';
    h += '<text class="axlab" x="8" y="13">Schools, smallest first</text>';

    var gx = X(e.grand);
    var gcls = "grand" + (mode === "complete" ? " strong" : mode === "none" ? " dimmed" : "");
    var rawCls = "raw" + (mode === "complete" ? " dimmed" : "");
    var parDim = mode !== "partial" ? " dimmed" : "";

    // rows: guides and students first, so that the marks lie on top
    data.forEach(function (s, j) {
      var y = T + rh * (j + 0.5);
      h += '<line class="guide" x1="' + L + '" x2="' + (L + pw) + '" y1="' + y + '" y2="' + y + '"/>';
      h += '<text class="rowlab" x="8" y="' + (y + 4) + '">School ' + s.id + '</text>' +
           '<text class="rown" text-anchor="end" x="' + (L - 12) + '" y="' + (y + 4) + '">n = ' + s.n + '</text>';
      if (state.students) {
        s.scores.forEach(function (v, i) {
          var jit = (((i + 1) * 0.618034) % 1 - 0.5) * rh * 0.6;
          h += '<circle class="stu" cx="' + X(v).toFixed(1) + '" cy="' + (y + jit).toFixed(1) + '" r="2"/>';
        });
      }
    });
    h += '<line class="' + gcls + '" x1="' + gx + '" x2="' + gx + '" y1="' + (T - 4) + '" y2="' + y0 + '"/>';
    h += '<text class="grandlab' + (mode === "none" ? " dimmed" : "") + '" text-anchor="middle" x="' + gx + '" y="13">grand mean ' + fmt(e.grand) + '</text>';

    data.forEach(function (s, j) {
      var y = T + rh * (j + 0.5), xr = X(e.none[j]), xp = X(e.partial[j]), dx = xp - xr, dir = dx >= 0 ? 1 : -1;
      // arrow from the school's own mean to the partially pooled estimate
      if (Math.abs(dx) > 1) {
        var tip = xp - dir * 5.5, from = xr + dir * 6;
        if (Math.abs(dx) > 20) {
          h += '<line class="arr' + parDim + '" x1="' + from + '" x2="' + (tip - dir * 5) + '" y1="' + y + '" y2="' + y + '"/>' +
               '<path class="arrh' + parDim + '" d="M' + tip + ' ' + y + 'l' + (-dir * 7) + ' -3.6v7.2z"/>';
        } else if (Math.abs(dx) > 11.5) {
          h += '<line class="arr' + parDim + '" x1="' + from + '" x2="' + tip + '" y1="' + y + '" y2="' + y + '"/>';
        }
      }
      if (state.truth) {
        var xt = X(s.trueMean);
        h += '<path class="tru" d="M' + xt + ' ' + (y - 7.5) + 'l4.6 7.5l-4.6 7.5l-4.6 -7.5z"/>';
      }
      h += '<circle class="' + rawCls + '" cx="' + xr + '" cy="' + y + '" r="5.5"/>';
      h += '<circle class="par' + parDim + '" cx="' + xp + '" cy="' + y + '" r="4.5"/>';
    });
    svg.setAttribute("viewBox", "0 0 " + W + " " + H);
    svg.innerHTML = h;

    var key = '<span><svg viewBox="0 0 14 14"><circle class="raw" cx="7" cy="7" r="4.5"/></svg>school mean (no pooling)</span>' +
              '<span><svg viewBox="0 0 14 14"><line class="grand" x1="7" x2="7" y1="0" y2="14"/></svg>grand mean (complete pooling)</span>' +
              '<span><svg viewBox="0 0 14 14"><circle class="par" cx="7" cy="7" r="4.5"/></svg>partial pooling</span>';
    if (state.truth) key += '<span><svg viewBox="0 0 14 14"><path class="tru" d="M7 1l4.6 6l-4.6 6l-4.6 -6z"/></svg>true mean</span>';
    if (state.students) key += '<span><svg viewBox="0 0 14 14"><circle class="stu" cx="7" cy="7" r="2.5"/></svg>student</span>';
    $("key").innerHTML = key;
  }

  function render() {
    var tauHat = Math.sqrt(vars.tau2), sigma = Math.sqrt(vars.sigma2);
    var tau = state.tau === null ? tauHat : state.tau;
    var e = M.estimates(data, tau * tau, vars.sigma2);
    drawChart(e, tau);

    document.querySelectorAll("input[name=mode]").forEach(function (r) { r.checked = r.value === state.mode; });
    $("explain").textContent = EXPLAIN[state.mode];
    $("tau").value = tau;
    $("tauv").textContent = fmt(tau, 2);
    $("tau").setAttribute("aria-valuetext", "tau " + tau.toFixed(2));
    $("sig").innerHTML = "estimate: τ = <b>" + fmt(tauHat, 2) + "</b>, σ = <b>" + fmt(sigma, 2) + "</b>";
    var J = data.length, wS = e.weights[0], wL = e.weights[J - 1], t;
    if (tau === 0) t = "With τ = 0 the schools are assumed not to differ. Every estimate is the grand mean, as in complete pooling.";
    else if (wS > 0.9) t = "With a large τ the schools are assumed to differ a lot. The estimates are almost the schools' own means, as in no pooling.";
    else t = "The smallest school (n = " + data[0].n + ") keeps <b>" + Math.round(wS * 100) + "%</b> of its own mean, the largest (n = " +
             data[J - 1].n + ") <b>" + Math.round(wL * 100) + "%</b>. The rest comes from the grand mean.";
    $("tnote").innerHTML = t;

    $("truth").classList.toggle("on", state.truth); $("truth").setAttribute("aria-pressed", state.truth);
    $("students").classList.toggle("on", state.students); $("students").setAttribute("aria-pressed", state.students);
    if (state.truth) {
      var r = M.rmseAgainstTruth(data, tau * tau, vars.sigma2);
      var rows = [["Complete pooling", r.complete], ["No pooling", r.none], ["Partial pooling", r.partial]];
      var best = Math.min(r.complete, r.none, r.partial), mx = Math.max(r.complete, r.none, r.partial), s = "";
      rows.forEach(function (p) {
        var b = p[1] === best;
        s += '<span' + (b ? ' class="best"' : '') + '>' + p[0] + (b ? ", closest" : "") + '</span>' +
             '<span class="barw"><i style="width:' + (p[1] / mx * 100).toFixed(1) + '%"></i></span><span class="v">' + fmt(p[1], 2) + '</span>';
      });
      $("rm").innerHTML = '<p class="note" style="margin-top:7px">Average distance from the truth (root mean squared error)</p><div class="rm">' + s + '</div>';
    } else {
      $("rm").innerHTML = '<p class="note" style="margin-top:7px">Because the data are simulated, we can compare the three approaches with the truth.</p>';
    }
  }

  document.querySelectorAll("input[name=mode]").forEach(function (r) {
    r.addEventListener("change", function () { if (r.checked) { state.mode = r.value; render(); } });
  });
  $("tau").addEventListener("input", function () { state.tau = parseFloat($("tau").value); render(); });
  $("est").addEventListener("click", function () { state.tau = null; render(); });
  $("truth").addEventListener("click", function () { state.truth = !state.truth; render(); });
  $("students").addEventListener("click", function () { state.students = !state.students; render(); });
  $("again").addEventListener("click", function () { state.seed += 1; load(); render(); });
  window.addEventListener("resize", render);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(render);
  load(); render();
})();
