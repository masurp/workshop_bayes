// Tests for explainers/chains/model.js
// Every expected value comes from outside the code: a hand calculation shown
// in the comment, a textbook value, a known-truth simulation with a fixed
// seed and a stated tolerance, or an invariant.
const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../../explainers/chains/model.js");

const close = (a, b, tol, msg) =>
  assert.ok(Math.abs(a - b) <= tol, `${msg || ""} got ${a}, expected ${b} +/- ${tol}`);

// rng that plays back a fixed list of uniforms
const playback = (values) => { let i = 0; return () => values[i++]; };

function iid(seed, n) {
  const rng = M.mulberry32(seed);
  return Array.from({ length: n }, () => M.normalDeviate(rng));
}

/* ---------- random numbers ---------- */

test("mulberry32: same seed same stream, other seed other stream, values in [0, 1)", () => {
  // invariants of a seeded generator
  const a = M.mulberry32(42), b = M.mulberry32(42), c = M.mulberry32(43);
  const xa = Array.from({ length: 50 }, a), xb = Array.from({ length: 50 }, b);
  const xc = Array.from({ length: 50 }, c);
  assert.deepEqual(xa, xb);
  assert.notDeepEqual(xa, xc);
  assert.ok(xa.every((u) => u >= 0 && u < 1));
});

test("mulberry32: uniform, mean 1/2 and variance 1/12", () => {
  // known truth: U(0,1) has mean .5 and variance 1/12 = .0833.
  // 20,000 draws: SE of the mean = .289 / sqrt(20000) = .002, tolerance 5 SE = .01
  const rng = M.mulberry32(1);
  const x = Array.from({ length: 20000 }, rng);
  close(M.mean(x), 0.5, 0.01);
  close(M.variance(x), 1 / 12, 0.005);
});

test("normalDeviate: Box-Muller by hand", () => {
  // u1 = exp(-1/2): sqrt(-2 * -1/2) = 1. u2 = 0: cos(0) = 1, so z = 1.
  close(M.normalDeviate(playback([Math.exp(-0.5), 0])), 1, 1e-12);
  // u2 = 1/2: cos(pi) = -1, so z = -1
  close(M.normalDeviate(playback([Math.exp(-0.5), 0.5])), -1, 1e-12);
  // u1 = exp(-2): sqrt(4) = 2, u2 = 0: z = 2
  close(M.normalDeviate(playback([Math.exp(-2), 0])), 2, 1e-12);
});

test("normalDeviate: mean 0 and SD 1 in a long run", () => {
  // known truth N(0,1); 20,000 draws: SE of mean .007, tolerance .03 (4 SE);
  // SE of the variance = sqrt(2/n) = .01, tolerance .04
  const x = iid(7, 20000);
  close(M.mean(x), 0, 0.03);
  close(M.variance(x), 1, 0.04);
});

/* ---------- sampler ---------- */

test("metropolis: three iterations traced by hand", () => {
  // Target N(0,1), start 0, step 1. rng order: u1, u2 (proposal), u (accept).
  // 1) u1 = e^-.5, u2 = 0 -> z = 1, proposal 1. log ratio = -(1 - 0)/2 = -.5.
  //    u = .5, ln .5 = -.693 < -.5 -> accept. Draw 1.
  // 2) z = 1 again, proposal 2. log ratio = -(4 - 1)/2 = -1.5.
  //    -.693 < -1.5 is false -> reject. Draw 1.
  // 3) u2 = .5 -> z = -1, proposal 0. log ratio = +.5, u = .99 -> accept. Draw 0.
  const e = Math.exp(-0.5);
  const r = M.metropolis({ n: 3, step: 1, start: 0, rng: playback([e, 0, 0.5, e, 0, 0.5, e, 0.5, 0.99]) });
  assert.equal(r.draws.length, 3);
  close(r.draws[0], 1, 1e-12);
  close(r.draws[1], 1, 1e-12);
  close(r.draws[2], 0, 1e-12);
  assert.equal(r.accepted, 2);
  assert.equal(r.n, 3);
});

test("metropolis: step scales the proposal", () => {
  // as above but step 0.5: proposal 0.5, log ratio -.125, accepted with u = .5
  const r = M.metropolis({ n: 1, step: 0.5, start: 0, rng: playback([Math.exp(-0.5), 0, 0.5]) });
  close(r.draws[0], 0.5, 1e-12);
});

test("metropolis: recovers mean and SD of the target", () => {
  // known truth: target Normal(3, 2). 60,000 draws with step 5; the chain is
  // autocorrelated (ESS roughly a fifth), so MCSE of the mean is about
  // 2 / sqrt(12000) = .018. Tolerance .1 for the mean, .1 for the SD.
  const r = M.metropolis({ n: 60000, step: 5, start: 3, mean: 3, sd: 2, rng: M.mulberry32(11) });
  close(M.mean(r.draws), 3, 0.1);
  close(Math.sqrt(M.variance(r.draws)), 2, 0.1);
});

test("metropolis: malformed input gives specific errors", () => {
  const rng = M.mulberry32(1);
  assert.throws(() => M.metropolis({ n: 0, step: 1, start: 0, rng }), /n must be a positive integer/);
  assert.throws(() => M.metropolis({ n: 2.5, step: 1, start: 0, rng }), /n must be a positive integer/);
  assert.throws(() => M.metropolis({ n: 10, step: 0, start: 0, rng }), /step must be a positive number/);
  assert.throws(() => M.metropolis({ n: 10, step: -1, start: 0, rng }), /step must be a positive number/);
  assert.throws(() => M.metropolis({ n: 10, step: 1, start: NaN, rng }), /start must be a finite number/);
  assert.throws(() => M.metropolis({ n: 10, step: 1, start: 0 }), /rng must be a function/);
  assert.throws(() => M.metropolis({ n: 10, step: 1, start: 0, rng, sd: 0 }), /sd must be a positive number/);
});

test("acceptanceRate: pooled over runs, by hand", () => {
  // (1 + 3) accepted out of (2 + 4) proposals = 4/6
  close(M.acceptanceRate([{ accepted: 1, n: 2 }, { accepted: 3, n: 4 }]), 4 / 6, 1e-12);
  assert.equal(M.acceptanceRate([{ accepted: 0, n: 5 }]), 0);
  assert.equal(M.acceptanceRate([{ accepted: 5, n: 5 }]), 1);
  assert.throws(() => M.acceptanceRate([]), /acceptanceRate needs at least one run/);
});

test("runChains: one chain per start, reproducible, chains differ", () => {
  // invariants: length, start-independent seed streams, determinism
  const o = { n: 50, step: 1, starts: [0, 0, 0, 0], seed: 5 };
  const a = M.runChains(o), b = M.runChains(o);
  assert.equal(a.length, 4);
  assert.ok(a.every((r) => r.draws.length === 50 && r.n === 50));
  assert.deepEqual(a, b);
  assert.notDeepEqual(a[0].draws, a[1].draws);
  assert.notDeepEqual(a, M.runChains({ n: 50, step: 1, starts: [0, 0, 0, 0], seed: 6 }));
  assert.throws(() => M.runChains({ n: 50, step: 1, starts: [], seed: 1 }), /starts must be a non-empty array/);
});

test("end to end: step size decides acceptance and convergence", () => {
  // Known behaviour of random-walk Metropolis on N(0,1) (Gelman et al., BDA3,
  // section 12.2): a step near 2.4 SD is efficient with an acceptance rate
  // around .44 in one dimension; a tiny step accepts nearly everything and
  // barely moves; a huge step rejects nearly everything.
  const post = (runs) => runs.map((r) => r.draws.slice(r.n / 2));
  const good = M.runChains({ n: 4000, step: 2.4, starts: [0, 0, 0, 0], seed: 3 });
  close(M.acceptanceRate(good), 0.44, 0.04);
  assert.ok(M.rhat(post(good)) < 1.01);
  const small = M.runChains({ n: 1000, step: 0.05, starts: [0, 0, 0, 0], seed: 3 });
  assert.ok(M.acceptanceRate(small) > 0.95);
  assert.ok(M.rhat(post(small)) > 1.1);
  const large = M.runChains({ n: 1000, step: 50, starts: [0, 0, 0, 0], seed: 3 });
  assert.ok(M.acceptanceRate(large) < 0.05);
});

/* ---------- thinning ---------- */

test("thin: every k-th draw starting with the first", () => {
  // by hand: positions 1, 4, 7, 10 of 1..10
  assert.deepEqual(M.thin([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 3), [1, 4, 7, 10]);
  assert.deepEqual(M.thin([1, 2, 3], 1), [1, 2, 3]);
  assert.deepEqual(M.thin([1, 2, 3], 5), [1]);
  assert.deepEqual(M.thin([], 2), []);
});

test("thin: k must be a positive integer", () => {
  assert.throws(() => M.thin([1, 2, 3], 0), /k must be a positive integer/);
  assert.throws(() => M.thin([1, 2, 3], 1.5), /k must be a positive integer/);
  assert.throws(() => M.thin([1, 2, 3], -2), /k must be a positive integer/);
});

/* ---------- autocorrelation ---------- */

test("autocorrelation: lag 0 is 1", () => {
  const r = M.autocorrelation([3, 1, 4, 1, 5, 9, 2, 6], 3);
  assert.equal(r.length, 4);
  assert.equal(r[0], 1);
});

test("autocorrelation: alternating series by hand", () => {
  // x = 1, -1, 1, -1, 1, -1 (n = 6), mean 0, sum of squares 6.
  // lag 1: five neighbouring products, each -1: -5. The estimator divides
  //        both sums by n (as R's acf), so r1 = -5/6, not -1. With n - lag in
  //        the numerator it would be exactly -1; -5/6 tends to -1 as n grows.
  // lag 2: four products, each +1: r2 = 4/6.
  const r = M.autocorrelation([1, -1, 1, -1, 1, -1], 2);
  close(r[1], -5 / 6, 1e-12);
  close(r[2], 4 / 6, 1e-12);
});

test("autocorrelation: 1, 2, 3 by hand", () => {
  // mean 2, deviations -1, 0, 1, sum of squares 2.
  // lag 1: (-1)(0) + (0)(1) = 0 -> 0.   lag 2: (-1)(1) = -1 -> -1/2.
  const r = M.autocorrelation([1, 2, 3], 2);
  close(r[1], 0, 1e-12);
  close(r[2], -0.5, 1e-12);
});

test("autocorrelation: unhappy paths", () => {
  assert.throws(() => M.autocorrelation([5, 5, 5, 5], 1), /autocorrelation is not defined for a constant series/);
  assert.throws(() => M.autocorrelation([], 0), /autocorrelation needs at least two values/);
  assert.throws(() => M.autocorrelation([1], 0), /autocorrelation needs at least two values/);
  assert.throws(() => M.autocorrelation([1, 2, 3], 3), /maxLag must be an integer between 0 and n - 1/);
  assert.throws(() => M.autocorrelation([1, 2, 3], -1), /maxLag must be an integer between 0 and n - 1/);
  assert.throws(() => M.autocorrelation([1, 2, 3], 1.5), /maxLag must be an integer between 0 and n - 1/);
  assert.equal(M.autocorrelation([1, 2, 3], 2).length, 3);   // boundary: n - 1 is allowed
});

/* ---------- R-hat ---------- */

test("rhat (split): identical chains with level halves, by hand", () => {
  // Two chains 1, 3, 3, 1. Split: (1,3) (3,1) (1,3) (3,1), so m = 4, n = 2.
  // Every half has mean 2 -> B = 0. Every half has variance
  // ((1-2)^2 + (3-2)^2) / (2-1) = 2 -> W = 2.
  // var+ = (n-1)/n * W + B/n = 1/2 * 2 + 0 = 1.  R-hat = sqrt(1/2) = .7071
  close(M.rhat([[1, 3, 3, 1], [1, 3, 3, 1]]), Math.SQRT1_2, 1e-12);
});

test("rhat (classic, no split): identical chains, by hand", () => {
  // Two chains 1, 2, 3, 4: m = 2, n = 4, both means 2.5 -> B = 0.
  // W = (2.25 + .25 + .25 + 2.25) / 3 = 5/3. var+ = 3/4 * 5/3 = 5/4.
  // R-hat = sqrt((5/4) / (5/3)) = sqrt(3/4) = .8660
  close(M.rhat([[1, 2, 3, 4], [1, 2, 3, 4]], { split: false }), Math.sqrt(0.75), 1e-12);
});

test("rhat (split): a trend within identical chains is caught, by hand", () => {
  // Same chains 1, 2, 3, 4, now split: (1,2) (3,4) (1,2) (3,4), m = 4, n = 2.
  // Means 1.5, 3.5, 1.5, 3.5, grand mean 2.5:
  // B = n/(m-1) * sum = 2/3 * (4 * 1) = 8/3. W = .5 (each half: .25 + .25).
  // var+ = 1/2 * .5 + (8/3)/2 = 19/12. R-hat = sqrt((19/12) / .5) = sqrt(19/6) = 1.7795
  close(M.rhat([[1, 2, 3, 4], [1, 2, 3, 4]]), Math.sqrt(19 / 6), 1e-12);
});

test("rhat (split): chains with different means, by hand", () => {
  // Chains 0, 1, 0, 1 and 10, 11, 10, 11. Split: (0,1) (0,1) (10,11) (10,11).
  // Means .5, .5, 10.5, 10.5, grand mean 5.5, squared distances 4 * 25 = 100.
  // B = 2/3 * 100 = 200/3. W = .5. var+ = .25 + 100/3 = 403/12.
  // R-hat = sqrt((403/12) / .5) = sqrt(403/6) = 8.1955
  const r = M.rhat([[0, 1, 0, 1], [10, 11, 10, 11]]);
  close(r, Math.sqrt(403 / 6), 1e-12);
  assert.ok(r > 8);
});

test("rhat: an odd length drops the middle draw", () => {
  // 1, 3, (99), 3, 1 must give the same as 1, 3, 3, 1: sqrt(1/2)
  close(M.rhat([[1, 3, 99, 3, 1], [1, 3, 99, 3, 1]]), Math.SQRT1_2, 1e-12);
});

test("rhat and ess: independent draws look converged", () => {
  // known truth: 4 x 2,000 iid N(0,1) draws. R-hat within .01 of 1,
  // ESS within 15% of the 8,000 draws.
  const chains = [101, 102, 103, 104].map((s) => iid(s, 2000));
  close(M.rhat(chains), 1, 0.01);
  close(M.ess(chains), 8000, 0.15 * 8000);
});

test("rhat: unhappy paths", () => {
  assert.throws(() => M.rhat([]), /rhat needs at least one chain/);
  assert.throws(() => M.rhat("x"), /rhat needs at least one chain/);
  assert.throws(() => M.rhat([[1, 2, 3, 4], [1, 2, 3]]), /rhat needs chains of equal length/);
  assert.throws(() => M.rhat([[1, 2, NaN, 4], [1, 2, 3, 4]]), /rhat needs finite numbers/);
  assert.throws(() => M.rhat([[1, 2, 3], [1, 2, 3]]), /rhat needs at least 4 draws per chain/);
  assert.throws(() => M.rhat([[2, 2, 2, 2], [5, 5, 5, 5]]), /rhat is not defined: no variance within the chains/);
});

/* ---------- effective sample size ---------- */

test("ess: AR(1) with coefficient .9 has about 5% effective draws", () => {
  // known truth: for x_t = .9 x_(t-1) + e_t the ESS ratio is
  // (1 - .9) / (1 + .9) = .0526. 4 x 10,000 draws started in the stationary
  // distribution; tolerance 25% of the theoretical value (the estimate rests
  // on about 2,100 effective draws and a truncated sum).
  const phi = 0.9;
  const chains = [21, 22, 23, 24].map((s) => {
    const rng = M.mulberry32(s);
    const x = [M.normalDeviate(rng) / Math.sqrt(1 - phi * phi)];
    for (let i = 1; i < 10000; i++) x.push(phi * x[i - 1] + M.normalDeviate(rng));
    return x;
  });
  const ratio = M.ess(chains) / 40000;
  close(ratio, 0.1 / 1.9, 0.25 * 0.1 / 1.9);
});

test("ess: a small case worked out by hand with exact fractions", () => {
  // One chain 0,0,0,0,0,0,1,2 splits into (0,0,0,0) and (0,0,1,2): m = 2, n = 4.
  // Means 0 and 3/4, grand mean 3/8: B = n/(m-1) * 2 * (3/8)^2 = 4 * 18/64 = 9/8.
  // Within variances 0 and (2 * .75^2 + .25^2 + 1.25^2) / 3 = 2.75/3 = 11/12, so W = 11/24.
  // var+ = 3/4 * 11/24 + (9/8)/4 = 11/32 + 9/32 = 5/8.
  // Variogram V_t = sum of squared lag-t differences / (m (n - t)); only the second
  // sequence has any: V_1 = (0 + 1 + 1) / 6 = 1/3, V_2 = (1 + 4) / 4 = 5/4, V_3 = 4 / 2 = 2.
  // rho_t = 1 - V_t / (2 var+) = 1 - V_t / (5/4): rho_1 = 11/15, rho_2 = 0, rho_3 = -3/5.
  // Geyer: rho_2 + rho_3 = -3/5 < 0, so the sum stops at T = 1.
  // tau = 1 + 2 * 11/15 = 37/15, n_eff = m n / tau = 8 * 15/37 = 120/37 = 3.2432
  // (cap 8 log10 8 = 7.22 does not apply).
  close(M.ess([[0, 0, 0, 0, 0, 0, 1, 2]]), 120 / 37, 1e-9);
});

test("ess: does not depend on location and scale of the draws", () => {
  // invariant: n_eff is a function of correlations only
  const chains = [31, 32].map((s) => iid(s, 400));
  const moved = chains.map((c) => c.map((v) => 100 + 7 * v));
  close(M.ess(moved), M.ess(chains), 1e-6 * M.ess(chains));
});

test("ess: capped at N log10(N) for antithetic chains", () => {
  // Alternating chains have rho_1 near -1, so 1 + 2 * rho_1 is negative.
  // The documented cap (as in Stan) applies: N = 2 * 8 = 16, 16 * log10(16) = 19.27
  const alt = [1, -1, 1, -1, 1, -1, 1, -1];
  close(M.ess([alt, alt]), 16 * Math.log10(16), 1e-9);
});

test("ess: unhappy paths", () => {
  assert.throws(() => M.ess([]), /ess needs at least one chain/);
  assert.throws(() => M.ess([[1, 2, 3, 4], [1, 2]]), /ess needs chains of equal length/);
  assert.throws(() => M.ess([[1, 2, 3]]), /ess needs at least 4 draws per chain/);
  assert.throws(() => M.ess([[1, Infinity, 3, 4]]), /ess needs finite numbers/);
  assert.throws(() => M.ess([[3, 3, 3, 3], [3, 3, 3, 3]]), /ess is not defined: the draws do not vary/);
});

/* ---------- kernel density ---------- */

test("kde: one or two points give the normal density", () => {
  // textbook: standard normal density at 0 is .39894, at 1 it is .24197
  close(M.kde([0], [0], 1)[0], 0.39894, 1e-5);
  close(M.kde([-1, 1], [0], 1)[0], 0.24197, 1e-5);
  // bandwidth 2: density of N(0, 2) at 0 = .39894 / 2
  close(M.kde([0], [0], 2)[0], 0.19947, 1e-5);
  assert.throws(() => M.kde([], [0], 1), /kde needs at least one value/);
  assert.throws(() => M.kde([0], [0], 0), /bw must be a positive number/);
});

/* ---------- verdict ---------- */

test("diagnose: thresholds 1.01 for R-hat and 400 for ESS", () => {
  // thresholds from Vehtari et al. (2021): R-hat < 1.01, ESS >= 400
  assert.equal(M.diagnose({ rhat: 1.0099, ess: 400, acceptance: 0.4 }), "healthy");
  assert.equal(M.diagnose({ rhat: 1.01, ess: 5000, acceptance: 0.4 }), "short");
  assert.equal(M.diagnose({ rhat: 1.0099, ess: 399.9, acceptance: 0.4 }), "few");
  assert.equal(M.RHAT_LIMIT, 1.01);
  assert.equal(M.ESS_LIMIT, 400);
});

test("diagnose: the cause follows the acceptance rate", () => {
  assert.equal(M.diagnose({ rhat: 1.3, ess: 20, acceptance: 0.97 }), "small");
  assert.equal(M.diagnose({ rhat: 1.3, ess: 20, acceptance: 0.03 }), "large");
  assert.equal(M.diagnose({ rhat: 1.3, ess: 20, acceptance: 0.5 }), "short");
  assert.equal(M.diagnose({ rhat: 1.3, ess: 20, acceptance: 0.9 }), "short");   // boundary
  assert.equal(M.diagnose({ rhat: 1.3, ess: 20, acceptance: 0.1 }), "short");   // boundary
  // a converged sampler is not blamed for its acceptance rate
  assert.equal(M.diagnose({ rhat: 1.0, ess: 900, acceptance: 0.97 }), "healthy");
});

test("diagnose: undefined R-hat and malformed input", () => {
  assert.equal(M.diagnose({ rhat: null, ess: null, acceptance: 0 }), "undefined");
  assert.throws(() => M.diagnose({ rhat: 1, ess: 10, acceptance: 1.2 }), /acceptance must be a number between 0 and 1/);
  assert.throws(() => M.diagnose(), /acceptance must be a number between 0 and 1/);
  assert.throws(() => M.diagnose({ rhat: 1, ess: NaN, acceptance: 0.5 }), /rhat and ess must be numbers/);
});
