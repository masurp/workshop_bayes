/* ============================================================================
   Sequential updating of a normal mean with known standard deviation.
   Pure logic, no DOM. Loaded by the page (root.SeqModel) and by Node (tests).

   Model:   y_i ~ Normal(theta, sigma),  sigma known
   Prior:   theta ~ Normal(m0, s0)
   After n observations with mean ybar the posterior is Normal(m1, s1) with
     precision   1/s1^2 = 1/s0^2 + n/sigma^2
     mean        m1     = (m0/s0^2 + n*ybar/sigma^2) / (1/s0^2 + n/sigma^2)
   ========================================================================= */
(function (root) {
  "use strict";

  /* Seeded random numbers in [0, 1): mulberry32. */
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

  /* One standard normal deviate (Box-Muller, cosine branch). */
  function normalDeviate(rng) {
    var u = 1 - rng();            // (0, 1], so that log(u) is finite
    var v = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  function checkSd(sd, name) {
    if (!(typeof sd === "number") || !(sd > 0) || !isFinite(sd)) {
      throw new Error(name + " must be a positive number");
    }
  }
  function checkN(n) {
    if (!(typeof n === "number") || !(n >= 0) || Math.floor(n) !== n) {
      throw new Error("n must be a non-negative integer");
    }
  }

  /* n draws from Normal(mu, sigma). */
  function drawSample(rng, n, mu, sigma) {
    checkN(n); checkSd(sigma, "sigma");
    var out = [];
    for (var i = 0; i < n; i++) out.push(mu + sigma * normalDeviate(rng));
    return out;
  }

  function mean(x) {
    if (!x || x.length === 0) throw new Error("mean of an empty sample is not defined");
    var s = 0;
    for (var i = 0; i < x.length; i++) s += x[i];
    return s / x.length;
  }

  /* Conjugate update. prior = {m, s}; returns the posterior {m, s}. */
  function update(prior, ybar, n, sigma) {
    checkSd(prior.s, "prior sd"); checkSd(sigma, "sigma"); checkN(n);
    if (n === 0) return { m: prior.m, s: prior.s };
    var precPrior = 1 / (prior.s * prior.s);
    var precData = n / (sigma * sigma);
    var prec = precPrior + precData;
    return { m: (prior.m * precPrior + ybar * precData) / prec, s: Math.sqrt(1 / prec) };
  }

  /* batches = [{ybar, n}, ...]. Returns the posterior after each batch, where
     the posterior of one batch is the prior of the next. */
  function updateSequential(prior, batches, sigma) {
    var out = [], cur = prior;
    for (var i = 0; i < batches.length; i++) {
      cur = update(cur, batches[i].ybar, batches[i].n, sigma);
      out.push(cur);
    }
    return out;
  }

  /* All batches thrown together: total n and the mean of all observations. */
  function pool(batches) {
    var n = 0, sum = 0;
    for (var i = 0; i < batches.length; i++) {
      checkN(batches[i].n);
      if (batches[i].n > 0) { n += batches[i].n; sum += batches[i].n * batches[i].ybar; }
    }
    return { n: n, ybar: n > 0 ? sum / n : NaN };
  }

  /* One update of the first prior with the pooled data. */
  function updatePooled(prior, batches, sigma) {
    var p = pool(batches);
    return update(prior, p.ybar, p.n, sigma);
  }

  /* What one study says on its own: Normal(ybar, sigma/sqrt(n)). */
  function likelihood(ybar, n, sigma) {
    checkSd(sigma, "sigma"); checkN(n);
    if (n === 0) throw new Error("a likelihood needs at least one observation");
    return { m: ybar, s: sigma / Math.sqrt(n) };
  }

  /* The prior carries as much information as this many observations. */
  function equivalentSampleSize(s0, sigma) {
    checkSd(s0, "prior sd"); checkSd(sigma, "sigma");
    return (sigma * sigma) / (s0 * s0);
  }

  /* Share of the posterior precision that the prior contributes, given the
     prior sd and n observations in total. */
  function priorShare(s0, n, sigma) {
    checkN(n);
    var k = equivalentSampleSize(s0, sigma);
    return k / (k + n);
  }

  function interval(m, s) {
    checkSd(s, "sd");
    return [m - 1.96 * s, m + 1.96 * s];
  }

  function normalPdf(x, m, s) {
    var z = (x - m) / s;
    return Math.exp(-0.5 * z * z) / (s * Math.sqrt(2 * Math.PI));
  }

  /* The data of study k (1-based) for a given seed: its own stream, so that a
     study does not change when others are added. */
  function study(seed, k, n, truth, sigma) {
    var y = drawSample(mulberry32(seed * 1000 + k), n, truth, sigma);
    return { n: n, ybar: mean(y) };
  }

  var API = {
    mulberry32: mulberry32, normalDeviate: normalDeviate, drawSample: drawSample,
    mean: mean, update: update, updateSequential: updateSequential, pool: pool,
    updatePooled: updatePooled, likelihood: likelihood,
    equivalentSampleSize: equivalentSampleSize, priorShare: priorShare,
    interval: interval, normalPdf: normalPdf, study: study
  };
  if (typeof module !== "undefined") module.exports = API; else root.SeqModel = API;
})(typeof window !== "undefined" ? window : this);
