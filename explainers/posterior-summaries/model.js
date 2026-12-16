/* ============================================================================
   What to do with the posterior: HDI, ROPE and probability of direction.
   Pure logic, no DOM.

   A posterior is represented by an equally spaced grid of x values and the
   density at these points. Everything else is computed from that pair.

   - hdi() uses the "water level" method: every grid point stands for a cell
     of mass density * step. The cells are taken in order of falling density
     until the requested mass is reached. Neighbouring cells that were taken
     form an interval, so a bimodal posterior can give two intervals. The
     limits are grid points, hence exact up to one grid step.
   - eti() and massBetween() use the cumulative trapezoid integral with linear
     interpolation between grid points.
   ========================================================================= */
(function (root) {
  "use strict";

  var EPS = 1e-12;

  function isNum(v) { return typeof v === "number" && isFinite(v); }

  /* ---------- grid and densities ---------- */

  function makeGrid(lo, hi, n) {
    if (!isNum(lo) || !isNum(hi) || lo >= hi) throw new Error("grid needs lo < hi");
    if (!Number.isInteger(n) || n < 2) throw new Error("grid needs at least 2 points");
    var g = new Array(n), step = (hi - lo) / (n - 1);
    for (var i = 0; i < n; i++) g[i] = lo + i * step;
    return g;
  }

  function normalPdf(x, mu, sd) {
    if (!isNum(sd) || sd <= 0) throw new Error("sd must be a positive number");
    var z = (x - mu) / sd;
    return Math.exp(-0.5 * z * z) / (sd * Math.sqrt(2 * Math.PI));
  }

  // components: [{ w, mu, sd }, ...]; the weights are used as given
  function mixturePdf(x, components) {
    var s = 0;
    for (var i = 0; i < components.length; i++) {
      s += components[i].w * normalPdf(x, components[i].mu, components[i].sd);
    }
    return s;
  }

  // Gamma with shape 3, shifted and scaled so that its mean is `mean` and its
  // standard deviation is `sd`. Shape 3 has skewness 2 / sqrt(3) = 1.15 (a
  // long right tail). scale = sd / sqrt(3), shift = mean - 3 * scale,
  // density of y = x - shift: y^2 exp(-y / scale) / (2 scale^3).
  function skewedPdf(x, mean, sd) {
    if (!isNum(sd) || sd <= 0) throw new Error("sd must be a positive number");
    var scale = sd / Math.sqrt(3);
    var y = x - (mean - 3 * scale);
    if (y <= 0) return 0;
    return y * y * Math.exp(-y / scale) / (2 * scale * scale * scale);
  }

  // The two-humped shape of the explainer: 60% of the mass in a lower and
  // 40% in an upper normal, 6.5 component SDs apart (the proportions of the
  // example in the old deck). Placed so that the mean of the mixture is
  // `mean` and its overall SD is `sd`:
  //   var = s^2 + 0.6 * 0.4 * (6.5 s)^2 = 11.14 s^2
  function bimodalComponents(mean, sd) {
    if (!isNum(sd) || sd <= 0) throw new Error("sd must be a positive number");
    var s = sd / Math.sqrt(1 + 0.24 * 6.5 * 6.5), D = 6.5 * s;
    return [{ w: 0.6, mu: mean - 0.4 * D, sd: s }, { w: 0.4, mu: mean + 0.6 * D, sd: s }];
  }

  var SHAPES = ["symmetric", "skewed", "bimodal"];

  // Density of one of the three shapes on a grid, normalised on that grid.
  function shapeDensity(shape, grid, loc, spread) {
    var f;
    if (shape === "symmetric") f = function (x) { return normalPdf(x, loc, spread); };
    else if (shape === "skewed") f = function (x) { return skewedPdf(x, loc, spread); };
    else if (shape === "bimodal") {
      var comp = bimodalComponents(loc, spread);
      f = function (x) { return mixturePdf(x, comp); };
    } else throw new Error("unknown shape: " + shape);
    return normalise(grid, grid.map(f));
  }

  function check(grid, density) {
    if (!Array.isArray(grid) || !Array.isArray(density) || grid.length < 2) {
      throw new Error("grid and density need at least 2 points");
    }
    if (grid.length !== density.length) {
      throw new Error("grid and density must have the same length");
    }
    for (var i = 0; i < density.length; i++) {
      if (!isNum(density[i]) || density[i] < 0) {
        throw new Error("density must be finite and not negative");
      }
    }
  }

  function checkMass(mass) {
    if (!isNum(mass) || mass <= 0 || mass >= 1) {
      throw new Error("mass must lie strictly between 0 and 1");
    }
  }

  // cumulative trapezoid integral: cdf[i] = integral from grid[0] to grid[i]
  function cumulative(grid, density) {
    var c = new Array(grid.length);
    c[0] = 0;
    for (var i = 1; i < grid.length; i++) {
      c[i] = c[i - 1] + 0.5 * (density[i] + density[i - 1]) * (grid[i] - grid[i - 1]);
    }
    return c;
  }

  // Divide by the trapezoid integral so that the density integrates to 1.
  function normalise(grid, density) {
    check(grid, density);
    var c = cumulative(grid, density), total = c[c.length - 1];
    if (!(total > 0)) throw new Error("density has no mass on the grid");
    return density.map(function (d) { return d / total; });
  }

  /* ---------- intervals ---------- */

  // Highest density interval(s): array of [lo, hi], ordered from left to right.
  function hdi(grid, density, mass) {
    check(grid, density);
    checkMass(mass);
    var n = grid.length, total = 0, i;
    for (i = 0; i < n; i++) total += density[i];
    if (!(total > 0)) throw new Error("density has no mass on the grid");
    var order = [];
    for (i = 0; i < n; i++) order.push(i);
    order.sort(function (a, b) { return density[b] - density[a] || a - b; });
    var taken = new Array(n).fill(false), cum = 0;
    for (i = 0; i < n; i++) {
      taken[order[i]] = true;
      cum += density[order[i]] / total;
      if (cum >= mass - EPS) break;
    }
    var out = [], start = -1;
    for (i = 0; i < n; i++) {
      if (taken[i] && start < 0) start = i;
      if (start >= 0 && (i === n - 1 || !taken[i + 1])) {
        out.push([grid[start], grid[i]]);
        start = -1;
      }
    }
    return out;
  }

  // x at which the cumulative integral reaches p (0 < p < 1)
  function quantile(grid, density, p) {
    check(grid, density);
    var c = cumulative(grid, density), total = c[c.length - 1];
    if (!(total > 0)) throw new Error("density has no mass on the grid");
    var target = p * total;
    for (var i = 1; i < grid.length; i++) {
      if (c[i] >= target) {
        var span = c[i] - c[i - 1];
        var f = span > 0 ? (target - c[i - 1]) / span : 0;
        return grid[i - 1] + f * (grid[i] - grid[i - 1]);
      }
    }
    return grid[grid.length - 1];
  }

  // Equal-tailed interval: (1 - mass) / 2 is cut off on either side.
  function eti(grid, density, mass) {
    checkMass(mass);
    var tail = (1 - mass) / 2;
    return [quantile(grid, density, tail), quantile(grid, density, 1 - tail)];
  }

  // Share of the posterior between lo and hi (0 to 1).
  function massBetween(grid, density, lo, hi) {
    check(grid, density);
    if (!isNum(lo) || !isNum(hi)) throw new Error("limits must be finite numbers");
    if (lo > hi) {
      throw new Error("limits are in the wrong order: " + lo + " is above " + hi);
    }
    var c = cumulative(grid, density), total = c[c.length - 1];
    if (!(total > 0)) throw new Error("density has no mass on the grid");
    function cdf(x) {
      if (x <= grid[0]) return 0;
      if (x >= grid[grid.length - 1]) return total;
      var step = grid[1] - grid[0];
      var i = Math.min(grid.length - 2, Math.floor((x - grid[0]) / step));
      var t = x - grid[i];
      // integral of the linearly interpolated density from grid[i] to x
      var dx = density[i] + (density[i + 1] - density[i]) * t / (grid[i + 1] - grid[i]);
      return c[i] + 0.5 * (density[i] + dx) * t;
    }
    return (cdf(hi) - cdf(lo)) / total;
  }

  function inIntervals(intervals, value) {
    for (var i = 0; i < intervals.length; i++) {
      if (value >= intervals[i][0] && value <= intervals[i][1]) return true;
    }
    return false;
  }

  /* ---------- ROPE ---------- */

  function checkRope(lo, hi) {
    if (!isNum(lo) || !isNum(hi)) throw new Error("limits must be finite numbers");
    if (lo > hi) {
      throw new Error("limits are in the wrong order: " + lo + " is above " + hi);
    }
  }

  // Share of the mass of the given intervals that lies inside [lo, hi].
  function shareInRope(grid, density, intervals, lo, hi) {
    checkRope(lo, hi);
    var inside = 0, all = 0;
    for (var i = 0; i < intervals.length; i++) {
      var a = intervals[i][0], b = intervals[i][1];
      all += massBetween(grid, density, a, b);
      var l = Math.max(a, lo), h = Math.min(b, hi);
      if (l < h) inside += massBetween(grid, density, l, h);
    }
    if (!(all > 0)) throw new Error("the intervals hold no mass");
    return inside / all;
  }

  // Decision rule of Kruschke (2018) for an HDI given as one or more intervals:
  //   "reject"     the ROPE and the HDI do not overlap
  //   "accept"     the HDI lies completely inside the ROPE
  //   "undecided"  anything else (limits that touch count as overlap)
  function ropeDecision(intervals, lo, hi) {
    checkRope(lo, hi);
    if (!Array.isArray(intervals) || intervals.length === 0) {
      throw new Error("ropeDecision needs at least one interval");
    }
    var overlap = false, inside = true;
    for (var i = 0; i < intervals.length; i++) {
      var a = intervals[i][0], b = intervals[i][1];
      if (a <= hi && b >= lo) overlap = true;
      if (a < lo || b > hi) inside = false;
    }
    if (!overlap) return "reject";
    if (inside) return "accept";
    return "undecided";
  }

  /* ---------- probability of direction ---------- */

  // Larger of the two shares on either side of the null value.
  function pd(grid, density, nullValue) {
    var x0 = nullValue === undefined ? 0 : nullValue;
    if (!isNum(x0)) throw new Error("null value must be a finite number");
    var below = massBetween(grid, density, grid[0], Math.min(Math.max(x0, grid[0]), grid[grid.length - 1]));
    var above = 1 - below;
    return above >= below ? { pd: above, direction: "positive" }
                          : { pd: below, direction: "negative" };
  }

  // Approximate two-sided p-value that corresponds to a pd: 2 * (1 - pd).
  function pFromPd(p) {
    if (!isNum(p) || p < 0.5 || p > 1) throw new Error("pd must lie between 0.5 and 1");
    return 2 * (1 - p);
  }

  var API = {
    makeGrid: makeGrid, normalPdf: normalPdf, mixturePdf: mixturePdf, skewedPdf: skewedPdf,
    bimodalComponents: bimodalComponents, shapeDensity: shapeDensity, SHAPES: SHAPES,
    normalise: normalise, cumulative: cumulative, hdi: hdi, eti: eti, quantile: quantile,
    massBetween: massBetween, inIntervals: inIntervals, shareInRope: shareInRope,
    ropeDecision: ropeDecision, pd: pd, pFromPd: pFromPd
  };
  if (typeof module !== "undefined") module.exports = API; else root.PosteriorModel = API;
})(typeof self !== "undefined" ? self : this);
