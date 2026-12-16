/* ============================================================================
   Approximating a distribution with a sample: the logic, without any DOM.

   Loaded by index.html (as window.SamplingModel) and by Node for the tests
   (tests/explainers/sampling.test.js).

   Everything random takes the generator as an argument, so that a run can be
   repeated exactly: rng is a function that returns a number in [0, 1).
   The Beta functions are written for positive integer shapes, which is all
   the explainer needs (Beta(14, 7)), and they say so when given anything else.
   ========================================================================= */
(function (root) {
  "use strict";

  /* Seeded generator (mulberry32): same seed, same sequence, values in [0, 1). */
  function mulberry32(seed) {
    if (typeof seed !== "number" || !Number.isInteger(seed)) {
      throw new TypeError("seed must be an integer");
    }
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function checkShape(v, name) {
    if (typeof v !== "number" || !Number.isInteger(v) || v < 1) {
      throw new RangeError(name + " must be a positive integer");
    }
  }
  function checkRng(rng) {
    if (typeof rng !== "function") throw new TypeError("rng must be a function");
  }
  function checkValues(values) {
    if (!Array.isArray(values)) throw new TypeError("values must be an array");
    for (var i = 0; i < values.length; i++) {
      if (typeof values[i] !== "number" || !Number.isFinite(values[i])) {
        throw new TypeError("values must be finite numbers");
      }
    }
  }

  /* Gamma(k, 1) for integer k: the sum of k standard exponentials.
     An exponential is -log(1 - u); 1 - u is in (0, 1], so the log is finite. */
  function sampleGammaInt(k, rng) {
    var s = 0;
    for (var i = 0; i < k; i++) s -= Math.log(1 - rng());
    return s;
  }

  /* One draw from Beta(a, b): X / (X + Y) with X ~ Gamma(a), Y ~ Gamma(b). */
  function sampleBeta(a, b, rng) {
    checkShape(a, "a"); checkShape(b, "b"); checkRng(rng);
    var x = sampleGammaInt(a, rng);
    var y = sampleGammaInt(b, rng);
    return x / (x + y);
  }

  /* n draws from Beta(a, b), in the order they were taken. */
  function drawBeta(n, a, b, rng) {
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0) {
      throw new RangeError("n must be a non-negative integer");
    }
    checkShape(a, "a"); checkShape(b, "b"); checkRng(rng);
    var out = new Array(n);
    for (var i = 0; i < n; i++) out[i] = sampleBeta(a, b, rng);
    return out;
  }

  /* Density of Beta(a, b) at x. Zero outside [0, 1].
     The constant is (a + b - 1)! / ((a - 1)! (b - 1)!), built up as a product
     of ratios so that it does not overflow. */
  function betaPdf(x, a, b) {
    checkShape(a, "a"); checkShape(b, "b");
    if (typeof x !== "number" || Number.isNaN(x)) throw new TypeError("x must be a number");
    if (x < 0 || x > 1) return 0;
    var c = a + b - 1;                       // (a+b-1) * C(a+b-2, a-1)
    for (var i = 1; i <= a - 1; i++) c *= (b - 1 + i) / i;
    return c * Math.pow(x, a - 1) * Math.pow(1 - x, b - 1);
  }

  /* P(theta <= x) for Beta(a, b) with integer shapes: the probability of at
     least a successes in a + b - 1 trials with success probability x. */
  function betaCdf(x, a, b) {
    checkShape(a, "a"); checkShape(b, "b");
    if (typeof x !== "number" || Number.isNaN(x)) throw new TypeError("x must be a number");
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    var n = a + b - 1, sum = 0, coef = 1;    // coef = C(n, j)
    for (var j = 0; j <= n; j++) {
      if (j >= a) sum += coef * Math.pow(x, j) * Math.pow(1 - x, n - j);
      coef = coef * (n - j) / (j + 1);
    }
    return Math.min(1, sum);
  }

  /* The value below which a share p of Beta(a, b) lies (bisection on the cdf). */
  function betaQuantile(p, a, b) {
    checkShape(a, "a"); checkShape(b, "b");
    if (typeof p !== "number" || !(p >= 0 && p <= 1)) {
      throw new RangeError("p must be between 0 and 1");
    }
    if (p === 0) return 0;
    if (p === 1) return 1;
    var lo = 0, hi = 1;
    for (var i = 0; i < 80; i++) {
      var mid = (lo + hi) / 2;
      if (betaCdf(mid, a, b) < p) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  }

  /* The central interval that holds a share `level` of Beta(a, b). */
  function betaInterval(level, a, b) {
    if (typeof level !== "number" || !(level > 0 && level < 1)) {
      throw new RangeError("level must be between 0 and 1 (exclusive)");
    }
    var tail = (1 - level) / 2;
    return [betaQuantile(tail, a, b), betaQuantile(1 - tail, a, b)];
  }

  /* Histogram on [0, 1] with nBins bins of equal width.
     Bin k holds edges[k] <= v < edges[k + 1]; a value exactly on an edge
     therefore belongs to the bin above it, and 1 belongs to the last bin.
     densities are counts / (n * width), so the bars have a total area of 1. */
  function histogram(values, nBins) {
    checkValues(values);
    if (typeof nBins !== "number" || !Number.isInteger(nBins) || nBins < 1) {
      throw new RangeError("nBins must be a positive integer");
    }
    var edges = new Array(nBins + 1), counts = new Array(nBins), k;
    for (k = 0; k <= nBins; k++) edges[k] = k / nBins;
    for (k = 0; k < nBins; k++) counts[k] = 0;
    for (var i = 0; i < values.length; i++) {
      var v = values[i];
      if (v < 0 || v > 1) throw new RangeError("values must lie between 0 and 1");
      k = Math.min(nBins - 1, Math.floor(v * nBins));
      // v * nBins can be off by one ulp: settle the bin against the edges themselves
      while (k < nBins - 1 && v >= edges[k + 1]) k++;
      while (k > 0 && v < edges[k]) k--;
      counts[k]++;
    }
    var width = 1 / nBins, n = values.length;
    var densities = counts.map(function (c) { return n === 0 ? 0 : c / (n * width); });
    return { edges: edges, counts: counts, densities: densities, width: width };
  }

  /* Mean of the first 1, 2, ..., n values. */
  function runningMean(values) {
    checkValues(values);
    var out = new Array(values.length), s = 0;
    for (var i = 0; i < values.length; i++) { s += values[i]; out[i] = s / (i + 1); }
    return out;
  }

  /* Share of the values inside [lo, hi], both bounds included. */
  function shareInside(values, lo, hi) {
    checkValues(values);
    if (values.length === 0) throw new RangeError("values must not be empty");
    if (!(lo <= hi)) throw new RangeError("lo must not be larger than hi");
    var k = 0;
    for (var i = 0; i < values.length; i++) if (values[i] >= lo && values[i] <= hi) k++;
    return k / values.length;
  }

  var API = {
    mulberry32: mulberry32,
    sampleBeta: sampleBeta,
    drawBeta: drawBeta,
    betaPdf: betaPdf,
    betaCdf: betaCdf,
    betaQuantile: betaQuantile,
    betaInterval: betaInterval,
    histogram: histogram,
    runningMean: runningMean,
    shareInside: shareInside
  };
  if (typeof module !== "undefined") module.exports = API; else root.SamplingModel = API;
})(typeof self !== "undefined" ? self : this);
