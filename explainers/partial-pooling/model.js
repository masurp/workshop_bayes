/* ============================================================================
   Complete pooling, no pooling, partial pooling of school means.
   Pure logic, no DOM. Loaded by the page (root.PoolModel) and by Node (tests).

   The data are SIMULATED (seeded generator below), not real:
     true school mean   mu_j ~ Normal(mu, tau)
     student score      y_ij ~ Normal(mu_j, sigma)

   Estimates of a school mean:
     complete pooling   the grand mean (mean of all students)
     no pooling         the school's own mean ybar_j
     partial pooling    w_j * ybar_j + (1 - w_j) * grand mean,
                        w_j = tau^2 / (tau^2 + sigma^2 / n_j)
   This is the estimate of a random-intercept model with known variances.

   Variances from the data (one-way ANOVA, method of moments):
     sigma^2 = SSW / (N - J)                     pooled within-school variance
     tau^2   = max(0, (MSB - sigma^2) / n0)      between-school variance
     MSB = sum n_j (ybar_j - grand)^2 / (J - 1),  n0 = (N - sum n_j^2 / N) / (J - 1)
   ========================================================================= */
(function (root) {
  "use strict";

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function normalDeviate(rng) {
    var u = 1 - rng(), v = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  /* School sizes of the default data set: very unequal, ordered by size. */
  var SIZES = [3, 4, 5, 6, 8, 10, 14, 18, 25, 35, 48, 60];
  var DEFAULTS = { mu: 13, tau: 3, sigma: 6, sizes: SIZES };

  /* Returns [{id, n, trueMean, scores}], in the order of opts.sizes. */
  function generateSchools(rng, opts) {
    opts = opts || {};
    var mu = opts.mu === undefined ? DEFAULTS.mu : opts.mu;
    var tau = opts.tau === undefined ? DEFAULTS.tau : opts.tau;
    var sigma = opts.sigma === undefined ? DEFAULTS.sigma : opts.sigma;
    var sizes = opts.sizes || DEFAULTS.sizes;
    if (tau < 0 || sigma < 0) throw new Error("standard deviations must not be negative");
    var out = [];
    for (var j = 0; j < sizes.length; j++) {
      var trueMean = mu + tau * normalDeviate(rng);
      var scores = [];
      for (var i = 0; i < sizes[j]; i++) scores.push(trueMean + sigma * normalDeviate(rng));
      out.push({ id: j + 1, n: sizes[j], trueMean: trueMean, scores: scores });
    }
    return out;
  }

  function sum(x) { var s = 0; for (var i = 0; i < x.length; i++) s += x[i]; return s; }

  /* [{n, mean}] per school; a school without students is an error. */
  function groupStats(schools) {
    if (!schools || schools.length === 0) throw new Error("no schools");
    return schools.map(function (sc, j) {
      if (!sc.scores || sc.scores.length === 0) {
        throw new Error("school " + (j + 1) + " has no students");
      }
      return { n: sc.scores.length, mean: sum(sc.scores) / sc.scores.length };
    });
  }

  /* Mean of all students (so large schools count more), not the mean of the
     school means. */
  function grandMean(schools) {
    var stats = groupStats(schools);
    var total = 0, N = 0;
    for (var j = 0; j < schools.length; j++) { total += sum(schools[j].scores); N += stats[j].n; }
    return total / N;
  }

  /* Weight of the school's own mean. */
  function shrinkWeight(tau2, sigma2, n) {
    if (!(tau2 >= 0) || !(sigma2 >= 0)) throw new Error("variances must not be negative");
    if (!(n >= 1)) throw new Error("a school needs at least one student");
    if (tau2 === 0) return 0;
    return tau2 / (tau2 + sigma2 / n);
  }

  function partialPool(schoolMean, n, grand, tau2, sigma2) {
    var w = shrinkWeight(tau2, sigma2, n);
    return w * schoolMean + (1 - w) * grand;
  }

  /* Method of moments, see the header. */
  function estimateVariances(schools) {
    var stats = groupStats(schools);
    var J = schools.length;
    var N = sum(stats.map(function (s) { return s.n; }));
    if (J < 2) throw new Error("at least two schools are needed");
    if (N - J < 1) throw new Error("at least one school needs two students");
    var grand = grandMean(schools);
    var ssw = 0, ssb = 0, sumN2 = 0;
    for (var j = 0; j < J; j++) {
      for (var i = 0; i < schools[j].scores.length; i++) {
        var d = schools[j].scores[i] - stats[j].mean;
        ssw += d * d;
      }
      ssb += stats[j].n * (stats[j].mean - grand) * (stats[j].mean - grand);
      sumN2 += stats[j].n * stats[j].n;
    }
    var sigma2 = ssw / (N - J);
    var msb = ssb / (J - 1);
    var n0 = (N - sumN2 / N) / (J - 1);
    var raw = (msb - sigma2) / n0;
    return { sigma2: sigma2, tau2: Math.max(0, raw), tau2raw: raw, msb: msb, n0: n0 };
  }

  /* The three sets of estimates, in the order of the schools. */
  function estimates(schools, tau2, sigma2) {
    var stats = groupStats(schools);
    var grand = grandMean(schools);
    return {
      grand: grand,
      complete: stats.map(function () { return grand; }),
      none: stats.map(function (s) { return s.mean; }),
      partial: stats.map(function (s) { return partialPool(s.mean, s.n, grand, tau2, sigma2); }),
      weights: stats.map(function (s) { return shrinkWeight(tau2, sigma2, s.n); })
    };
  }

  function rmse(a, b) {
    if (!a || !b || a.length !== b.length) throw new Error("vectors must have the same length");
    if (a.length === 0) throw new Error("vectors must not be empty");
    var s = 0;
    for (var i = 0; i < a.length; i++) s += (a[i] - b[i]) * (a[i] - b[i]);
    return Math.sqrt(s / a.length);
  }

  /* RMSE of each approach against the true school means. */
  function rmseAgainstTruth(schools, tau2, sigma2) {
    var e = estimates(schools, tau2, sigma2);
    var truth = schools.map(function (s) { return s.trueMean; });
    return { complete: rmse(e.complete, truth), none: rmse(e.none, truth), partial: rmse(e.partial, truth) };
  }

  var API = {
    mulberry32: mulberry32, normalDeviate: normalDeviate, SIZES: SIZES, DEFAULTS: DEFAULTS,
    generateSchools: generateSchools, groupStats: groupStats, grandMean: grandMean,
    shrinkWeight: shrinkWeight, partialPool: partialPool, estimateVariances: estimateVariances,
    estimates: estimates, rmse: rmse, rmseAgainstTruth: rmseAgainstTruth
  };
  if (typeof module !== "undefined") module.exports = API; else root.PoolModel = API;
})(typeof window !== "undefined" ? window : this);
