/* ============================================================================
   Did the chains converge?  Pure logic, no DOM.

   A random-walk Metropolis sampler on a one-dimensional normal target and the
   diagnostics that are read off its chains.

   Which definitions are implemented
   - rhat(): split-R-hat as in Gelman et al. (2013), Bayesian Data Analysis,
     3rd ed., section 11.4. Every chain is cut into two halves, so that m
     chains of length 2n become 2m sequences of length n. Then
         B     = n / (m - 1) * sum_j (mean_j - grand mean)^2
         W     = mean of the m within-sequence variances (denominator n - 1)
         var+  = (n - 1) / n * W + B / n
         R-hat = sqrt(var+ / W)
     This is NOT the rank-normalised R-hat of Vehtari et al. (2021) that
     current Stan reports. rhat(chains, { split: false }) gives the classic
     Gelman-Rubin version without the split.
   - ess(): BDA3 section 11.5 on the split chains. rho_t = 1 - V_t / (2 var+)
     with the variogram V_t, summed up to the first odd lag T for which
     rho_(T+1) + rho_(T+2) is negative (Geyer's initial positive sequence),
     n_eff = m n / (1 + 2 * sum_(t=1..T) rho_t). As in Stan, n_eff is capped
     at m n log10(m n) so that antithetic chains cannot give a negative or
     absurd value.
   - autocorrelation(): the estimator of R's acf(), which bayesplot's
     mcmc_acf() also draws: r_k = sum_(t=1..n-k) (x_t - m)(x_(t+k) - m) /
     sum_(t=1..n) (x_t - m)^2. Both sums are divided by n, not by n - k, so
     r_k is slightly shrunk toward 0 at high lags.
   ========================================================================= */
(function (root) {
  "use strict";

  /* ---------- random numbers ---------- */

  // mulberry32: small seeded generator, uniform on [0, 1)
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

  // One standard normal deviate by Box-Muller. Takes two uniforms from rng:
  // z = sqrt(-2 ln u1) * cos(2 pi u2).
  function normalDeviate(rng) {
    var u1 = rng();
    var u2 = rng();
    if (u1 <= 0) u1 = 1e-300;                 // ln(0) guard
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  }

  /* ---------- helpers ---------- */

  function isNum(v) { return typeof v === "number" && isFinite(v); }

  function mean(x) {
    var s = 0;
    for (var i = 0; i < x.length; i++) s += x[i];
    return s / x.length;
  }

  // sample variance, denominator n - 1
  function variance(x) {
    var m = mean(x), s = 0;
    for (var i = 0; i < x.length; i++) s += (x[i] - m) * (x[i] - m);
    return s / (x.length - 1);
  }

  function checkChains(chains, what) {
    if (!Array.isArray(chains) || chains.length === 0) {
      throw new Error(what + " needs at least one chain");
    }
    var n = chains[0].length;
    for (var j = 0; j < chains.length; j++) {
      if (!Array.isArray(chains[j]) || chains[j].length !== n) {
        throw new Error(what + " needs chains of equal length");
      }
      for (var i = 0; i < n; i++) {
        if (!isNum(chains[j][i])) throw new Error(what + " needs finite numbers");
      }
    }
    if (n < 4) throw new Error(what + " needs at least 4 draws per chain");
    return n;
  }

  // Cut every chain into a first and a second half. With an odd length the
  // middle draw is dropped.
  function splitChains(chains) {
    var out = [];
    for (var j = 0; j < chains.length; j++) {
      var n = chains[j].length, h = Math.floor(n / 2);
      out.push(chains[j].slice(0, h));
      out.push(chains[j].slice(n - h));
    }
    return out;
  }

  // B, W and var+ of a set of sequences (BDA3, eq. 11.1 to 11.3)
  function variances(seqs) {
    var m = seqs.length, n = seqs[0].length;
    var means = seqs.map(mean);
    var grand = mean(means);
    var b = 0, w = 0;
    for (var j = 0; j < m; j++) {
      b += (means[j] - grand) * (means[j] - grand);
      w += variance(seqs[j]);
    }
    var B = m > 1 ? n / (m - 1) * b : 0;
    var W = w / m;
    return { B: B, W: W, varPlus: (n - 1) / n * W + B / n, m: m, n: n };
  }

  /* ---------- the sampler ---------- */

  // Random-walk Metropolis on Normal(mean, sd). Every iteration uses the rng
  // three times, in this order: two uniforms for the proposal (Box-Muller),
  // one uniform for the accept/reject decision.
  function metropolis(opts) {
    opts = opts || {};
    var n = opts.n, step = opts.step, start = opts.start, rng = opts.rng;
    var mu = opts.mean === undefined ? 0 : opts.mean;
    var sd = opts.sd === undefined ? 1 : opts.sd;
    if (!Number.isInteger(n) || n < 1) throw new Error("n must be a positive integer");
    if (!isNum(step) || step <= 0) throw new Error("step must be a positive number");
    if (!isNum(start)) throw new Error("start must be a finite number");
    if (typeof rng !== "function") throw new Error("rng must be a function");
    if (!isNum(sd) || sd <= 0) throw new Error("sd must be a positive number");
    function logDens(x) { return -((x - mu) * (x - mu)) / (2 * sd * sd); }
    var draws = new Array(n), accepted = 0, cur = start, curLd = logDens(start);
    for (var i = 0; i < n; i++) {
      var prop = cur + step * normalDeviate(rng);
      var propLd = logDens(prop);
      if (Math.log(rng()) < propLd - curLd) { cur = prop; curLd = propLd; accepted++; }
      draws[i] = cur;
    }
    return { draws: draws, accepted: accepted, n: n };
  }

  // Several chains with their own random streams derived from one seed.
  function runChains(opts) {
    opts = opts || {};
    if (!Array.isArray(opts.starts) || opts.starts.length === 0) {
      throw new Error("starts must be a non-empty array");
    }
    return opts.starts.map(function (s, j) {
      return metropolis({
        n: opts.n, step: opts.step, start: s, mean: opts.mean, sd: opts.sd,
        rng: mulberry32((opts.seed >>> 0) + 7919 * (j + 1))
      });
    });
  }

  // Share of accepted proposals over all runs.
  function acceptanceRate(runs) {
    if (!Array.isArray(runs) || runs.length === 0) {
      throw new Error("acceptanceRate needs at least one run");
    }
    var acc = 0, tot = 0;
    for (var j = 0; j < runs.length; j++) { acc += runs[j].accepted; tot += runs[j].n; }
    return acc / tot;
  }

  /* ---------- what is done with the draws ---------- */

  // Keep every k-th draw, starting with the first.
  function thin(x, k) {
    if (!Number.isInteger(k) || k < 1) throw new Error("k must be a positive integer");
    var out = [];
    for (var i = 0; i < x.length; i += k) out.push(x[i]);
    return out;
  }

  function autocorrelation(x, maxLag) {
    if (!Array.isArray(x) || x.length < 2) {
      throw new Error("autocorrelation needs at least two values");
    }
    var n = x.length;
    if (!Number.isInteger(maxLag) || maxLag < 0 || maxLag > n - 1) {
      throw new Error("maxLag must be an integer between 0 and n - 1");
    }
    var m = mean(x), c0 = 0, i;
    for (i = 0; i < n; i++) c0 += (x[i] - m) * (x[i] - m);
    if (c0 === 0) throw new Error("autocorrelation is not defined for a constant series");
    var out = [];
    for (var k = 0; k <= maxLag; k++) {
      var c = 0;
      for (i = 0; i < n - k; i++) c += (x[i] - m) * (x[i + k] - m);
      out.push(c / c0);
    }
    return out;
  }

  function rhat(chains, opts) {
    checkChains(chains, "rhat");
    var split = !(opts && opts.split === false);
    var v = variances(split ? splitChains(chains) : chains);
    if (v.W === 0) throw new Error("rhat is not defined: no variance within the chains");
    return Math.sqrt(v.varPlus / v.W);
  }

  function ess(chains) {
    checkChains(chains, "ess");
    var seqs = splitChains(chains);
    var v = variances(seqs), m = v.m, n = v.n;
    if (v.varPlus === 0) throw new Error("ess is not defined: the draws do not vary");
    var cache = {};
    function rho(t) {
      if (cache[t] !== undefined) return cache[t];
      var s = 0;
      for (var j = 0; j < m; j++) {
        var c = seqs[j];
        for (var i = t; i < n; i++) s += (c[i] - c[i - t]) * (c[i] - c[i - t]);
      }
      var Vt = s / (m * (n - t));
      return (cache[t] = 1 - Vt / (2 * v.varPlus));
    }
    var T = 1;
    while (T + 2 <= n - 1 && rho(T + 1) + rho(T + 2) >= 0) T += 2;
    var sum = 0;
    for (var t = 1; t <= Math.min(T, n - 1); t++) sum += rho(t);
    var total = m * n;
    var tau = 1 + 2 * sum;
    var cap = total * Math.log10(total);
    if (tau <= 0 || total / tau > cap) return cap;
    return total / tau;
  }

  // Gaussian kernel density of the draws x, evaluated at the grid points.
  function kde(x, grid, bw) {
    if (!Array.isArray(x) || x.length === 0) throw new Error("kde needs at least one value");
    if (!isNum(bw) || bw <= 0) throw new Error("bw must be a positive number");
    var c = 1 / (x.length * bw * Math.sqrt(2 * Math.PI));
    return grid.map(function (g) {
      var s = 0;
      for (var i = 0; i < x.length; i++) {
        var z = (g - x[i]) / bw;
        s += Math.exp(-0.5 * z * z);
      }
      return s * c;
    });
  }

  /* ---------- the verdict ---------- */

  var RHAT_LIMIT = 1.01;   // Vehtari et al. (2021)
  var ESS_LIMIT = 400;     // Vehtari et al. (2021): 100 per chain with 4 chains

  // Turns the numbers into one of five states. rhat may be null when it is
  // not defined (no chain moved).
  //   undefined  no chain moved, nothing can be computed
  //   small      chains disagree and nearly every proposal is accepted
  //   large      chains disagree and nearly every proposal is rejected
  //   short      chains disagree for another reason: not enough iterations
  //   few        chains agree, but there are fewer than 400 effective draws
  //   healthy    chains agree and there are enough effective draws
  function diagnose(d) {
    if (!d || !isNum(d.acceptance) || d.acceptance < 0 || d.acceptance > 1) {
      throw new Error("acceptance must be a number between 0 and 1");
    }
    if (d.rhat === null || d.rhat === undefined) return "undefined";
    if (!isNum(d.rhat) || !isNum(d.ess)) throw new Error("rhat and ess must be numbers");
    if (d.rhat >= RHAT_LIMIT) {
      if (d.acceptance > 0.90) return "small";
      if (d.acceptance < 0.10) return "large";
      return "short";
    }
    return d.ess < ESS_LIMIT ? "few" : "healthy";
  }

  var API = {
    mulberry32: mulberry32, normalDeviate: normalDeviate,
    metropolis: metropolis, runChains: runChains, acceptanceRate: acceptanceRate,
    thin: thin, autocorrelation: autocorrelation, splitChains: splitChains,
    rhat: rhat, ess: ess, kde: kde, diagnose: diagnose,
    mean: mean, variance: variance,
    RHAT_LIMIT: RHAT_LIMIT, ESS_LIMIT: ESS_LIMIT
  };
  if (typeof module !== "undefined") module.exports = API; else root.ChainsModel = API;
})(typeof self !== "undefined" ? self : this);
