/* ===========================================================================
   Prior, data, posterior for a coin: the arithmetic, without any DOM.

   The prior for theta (the probability of heads) is Beta(a, b). After
   observing `heads` and `tails` the posterior is Beta(a + heads, b + tails).
   The binomial likelihood, scaled to an area of 1 over theta, is the density
   of Beta(heads + 1, tails + 1); this is the scaling the slides use.

     lgamma(x)                       log of the gamma function
     betaPdf(x, a, b)                density
     betaCdf(x, a, b)                regularized incomplete beta function
     betaQuantile(p, a, b)           inverse of betaCdf (bisection)
     betaMean(a, b)                  a / (a + b)
     interval(a, b, level)           equal-tailed interval
     update(a, b, heads, tails)      {a, b} of the posterior
     likelihoodPdf(x, heads, tails)  normalized binomial likelihood
     priorWeight(a, b, n)            share of the prior in the posterior mean
     mulberry32(seed)                seeded random numbers in [0, 1)
     toss(n, p, rng)                 number of heads in n tosses
   =========================================================================== */
(function (root) {
  "use strict";

  /* Lanczos approximation (g = 7, 9 coefficients), accurate to about 1e-14. */
  var LG = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
            -176.61502916214059, 12.507343278686905, -0.13857109526572012,
            9.9843695780195716e-6, 1.5056327351493116e-7];
  function lgamma(x) {
    if (typeof x !== "number" || !(x > 0)) throw new RangeError("lgamma needs a positive number");
    if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
    x -= 1;
    var s = LG[0], t = x + 7.5;
    for (var i = 1; i < 9; i++) s += LG[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(s);
  }

  function shape(a, b) {
    if (typeof a !== "number" || typeof b !== "number" || !(a > 0) || !(b > 0) || !isFinite(a) || !isFinite(b))
      throw new RangeError("a and b must be positive numbers");
  }
  function lbeta(a, b) { return lgamma(a) + lgamma(b) - lgamma(a + b); }

  function betaPdf(x, a, b) {
    shape(a, b);
    if (typeof x !== "number" || Number.isNaN(x)) throw new TypeError("x must be a number");
    if (x < 0 || x > 1) return 0;
    if (x === 0) return a < 1 ? Infinity : a === 1 ? b : 0;
    if (x === 1) return b < 1 ? Infinity : b === 1 ? a : 0;
    return Math.exp((a - 1) * Math.log(x) + (b - 1) * Math.log(1 - x) - lbeta(a, b));
  }

  /* Continued fraction of the incomplete beta function (modified Lentz). */
  function betacf(x, a, b) {
    var TINY = 1e-300, qab = a + b, qap = a + 1, qam = a - 1;
    var c = 1, d = 1 - qab * x / qap;
    if (Math.abs(d) < TINY) d = TINY;
    d = 1 / d;
    var h = d;
    for (var m = 1; m <= 500; m++) {
      var m2 = 2 * m;
      var aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < TINY) d = TINY;
      c = 1 + aa / c; if (Math.abs(c) < TINY) c = TINY;
      d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < TINY) d = TINY;
      c = 1 + aa / c; if (Math.abs(c) < TINY) c = TINY;
      d = 1 / d;
      var del = d * c;
      h *= del;
      if (Math.abs(del - 1) < 1e-15) break;
    }
    return h;
  }

  function betaCdf(x, a, b) {
    shape(a, b);
    if (typeof x !== "number" || Number.isNaN(x)) throw new TypeError("x must be a number");
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    var front = Math.exp(a * Math.log(x) + b * Math.log(1 - x) - lbeta(a, b));
    if (x < (a + 1) / (a + b + 2)) return front * betacf(x, a, b) / a;
    return 1 - front * betacf(1 - x, b, a) / b;
  }

  function betaQuantile(p, a, b) {
    shape(a, b);
    if (typeof p !== "number" || Number.isNaN(p) || p < 0 || p > 1) throw new RangeError("p must be between 0 and 1");
    if (p === 0) return 0;
    if (p === 1) return 1;
    var lo = 0, hi = 1;
    for (var i = 0; i < 200 && hi - lo > 1e-13; i++) {
      var mid = (lo + hi) / 2;
      if (betaCdf(mid, a, b) < p) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  }

  function betaMean(a, b) { shape(a, b); return a / (a + b); }

  function interval(a, b, level) {
    if (level === undefined) level = 0.95;
    if (typeof level !== "number" || !(level > 0) || !(level < 1)) throw new RangeError("level must be between 0 and 1");
    var tail = (1 - level) / 2;
    return { lower: betaQuantile(tail, a, b), upper: betaQuantile(1 - tail, a, b) };
  }

  function counts(heads, tails) {
    if (!Number.isInteger(heads) || !Number.isInteger(tails) || heads < 0 || tails < 0)
      throw new RangeError("heads and tails must be non-negative integers");
  }

  function update(a, b, heads, tails) {
    shape(a, b); counts(heads, tails);
    return { a: a + heads, b: b + tails };
  }

  function likelihoodPdf(x, heads, tails) {
    counts(heads, tails);
    return betaPdf(x, heads + 1, tails + 1);
  }

  /* The posterior mean is a weighted average of the prior mean and the
     observed proportion: the prior weighs a + b, the data weigh n. */
  function priorWeight(a, b, n) {
    shape(a, b);
    if (!Number.isInteger(n) || n < 0) throw new RangeError("n must be a non-negative integer");
    return (a + b) / (a + b + n);
  }

  function mulberry32(seed) {
    if (!Number.isInteger(seed)) throw new TypeError("seed must be an integer");
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* Number of heads in n tosses of a coin that shows heads with probability p. */
  function toss(n, p, rng) {
    if (!Number.isInteger(n) || n < 0) throw new RangeError("n must be a non-negative integer");
    if (typeof p !== "number" || Number.isNaN(p) || p < 0 || p > 1) throw new RangeError("p must be between 0 and 1");
    if (typeof rng !== "function") throw new TypeError("rng must be a function");
    var heads = 0;
    for (var i = 0; i < n; i++) if (rng() < p) heads += 1;
    return heads;
  }

  var API = { lgamma: lgamma, betaPdf: betaPdf, betaCdf: betaCdf, betaQuantile: betaQuantile,
              betaMean: betaMean, interval: interval, update: update, likelihoodPdf: likelihoodPdf,
              priorWeight: priorWeight, mulberry32: mulberry32, toss: toss };
  if (typeof module !== "undefined") module.exports = API; else root.CoinUpdate = API;
})(typeof window !== "undefined" ? window : this);
