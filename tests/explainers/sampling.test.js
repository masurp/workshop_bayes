// Tests for explainers/sampling/model.js.
// Expected values come from hand calculation, from closed forms of the Beta
// distribution, from R (qbeta, dbeta, pbeta; noted where used), from
// known-truth simulations with a fixed seed and a stated tolerance, or from
// invariants. None is the output of the code under test.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../../explainers/sampling/model.js");

const close = (actual, expected, tol, msg) =>
  assert.ok(Math.abs(actual - expected) <= tol,
    `${msg || "value"}: ${actual} is not within ${tol} of ${expected}`);
const mean = (v) => v.reduce((s, x) => s + x, 0) / v.length;
const variance = (v) => { const m = mean(v); return v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1); };
// a generator that hands out a fixed list of numbers
const fixed = (list) => { let i = 0; return () => list[i++]; };

/* ---------------------------------------------------------------- rng ---- */

test("mulberry32: values lie in [0, 1) and are uniform", () => {
  // Known truth: U(0, 1) has mean 1/2 and P(u < .1) = .1.
  // n = 100,000: SE of the mean = sqrt(1/12)/sqrt(n) = .0009, tolerance 5 SE = .005;
  // SE of the share = sqrt(.1 * .9 / n) = .0009, tolerance .005.
  const rng = M.mulberry32(1);
  const u = Array.from({ length: 100000 }, rng);
  assert.ok(u.every((x) => x >= 0 && x < 1));
  close(mean(u), 0.5, 0.005, "mean");
  close(u.filter((x) => x < 0.1).length / u.length, 0.1, 0.005, "share below .1");
});

test("mulberry32: the same seed repeats the sequence, another seed does not", () => {
  // Invariant of a seeded generator.
  const a = M.mulberry32(42), b = M.mulberry32(42), c = M.mulberry32(43);
  const sa = [a(), a(), a()], sb = [b(), b(), b()], sc = [c(), c(), c()];
  assert.deepEqual(sa, sb);
  assert.notDeepEqual(sa, sc);
});

test("mulberry32: a seed that is not an integer is refused", () => {
  assert.throws(() => M.mulberry32(1.5), { name: "TypeError", message: "seed must be an integer" });
  assert.throws(() => M.mulberry32("7"), { name: "TypeError", message: "seed must be an integer" });
});

/* ------------------------------------------------------------- sampler ---- */

test("sampleBeta: hand-calculated draws from fixed random numbers", () => {
  // An exponential is -log(1 - u). With u = 1 - e^-1 it is 1, with u = 1 - e^-3 it is 3.
  // Beta(1, 1): X = 1, Y = 3, draw = 1 / (1 + 3) = .25
  close(M.sampleBeta(1, 1, fixed([1 - Math.exp(-1), 1 - Math.exp(-3)])), 0.25, 1e-12);
  // Beta(2, 1): X = 1 + 3 = 4, Y = 1, draw = 4 / (4 + 1) = .8
  close(M.sampleBeta(2, 1, fixed([1 - Math.exp(-1), 1 - Math.exp(-3), 1 - Math.exp(-1)])), 0.8, 1e-12);
  // Beta(1, 2): X = 1, Y = 3 + 1 = 4, draw = 1 / 5 = .2
  close(M.sampleBeta(1, 2, fixed([1 - Math.exp(-1), 1 - Math.exp(-3), 1 - Math.exp(-1)])), 0.2, 1e-12);
});

test("sampleBeta: a random number of 0 gives a finite draw", () => {
  // Boundary of the generator: u = 0 is possible. X = 0, Y = 1, draw = 0.
  assert.equal(M.sampleBeta(1, 1, fixed([0, 1 - Math.exp(-1)])), 0);
});

test("drawBeta(1, 1): the draws are uniform", () => {
  // Known truth: Beta(1, 1) = U(0, 1), mean 1/2, variance 1/12 = .08333.
  // n = 20,000: SE of the mean = .2887/sqrt(n) = .0020, tolerance .01 (about 5 SE).
  // SE of the variance is about .0005, tolerance .003.
  const d = M.drawBeta(20000, 1, 1, M.mulberry32(11));
  close(mean(d), 0.5, 0.01, "mean");
  close(variance(d), 1 / 12, 0.003, "variance");
});

test("drawBeta(14, 7): mean and variance of the distribution are recovered", () => {
  // Known truth: mean = a/(a+b) = 14/21 = .66667;
  // variance = ab / ((a+b)^2 (a+b+1)) = 98 / (441 * 22) = .010101.
  // n = 20,000: SE of the mean = sqrt(.010101/n) = .00071, tolerance .003 (about 4 SE).
  // SE of the variance is about .0001, tolerance .0005.
  const d = M.drawBeta(20000, 14, 7, M.mulberry32(42));
  close(mean(d), 14 / 21, 0.003, "mean");
  close(variance(d), 98 / (441 * 22), 0.0005, "variance");
});

test("drawBeta(2, 5): an asymmetric distribution is not mirrored", () => {
  // Known truth: mean = 2/7 = .28571 (the mirror image Beta(5, 2) has .71429);
  // variance = 10 / (49 * 8) = .02551, sd = .1597, SE of the mean at n = 20,000 = .0011.
  const d = M.drawBeta(20000, 2, 5, M.mulberry32(5));
  close(mean(d), 2 / 7, 0.005, "mean");
  close(variance(d), 10 / (49 * 8), 0.0015, "variance");
});

test("drawBeta(2, 1): a quarter of the draws lies below .5", () => {
  // Known truth: the cdf of Beta(2, 1) is x^2, so P(theta < .5) = .25.
  // n = 20,000: SE = sqrt(.25 * .75 / n) = .0031, tolerance .0125 (4 SE).
  const d = M.drawBeta(20000, 2, 1, M.mulberry32(3));
  close(d.filter((x) => x < 0.5).length / d.length, 0.25, 0.0125, "share below .5");
});

test("drawBeta: length, range, and no draws at all", () => {
  // Invariants: n values, each inside (0, 1); zero draws is an empty array.
  const d = M.drawBeta(500, 14, 7, M.mulberry32(9));
  assert.equal(d.length, 500);
  assert.ok(d.every((x) => x > 0 && x < 1));
  assert.deepEqual(M.drawBeta(0, 14, 7, M.mulberry32(9)), []);
});

test("drawBeta and sampleBeta: malformed input is refused with a specific message", () => {
  const rng = M.mulberry32(1);
  assert.throws(() => M.drawBeta(-1, 14, 7, rng), { name: "RangeError", message: "n must be a non-negative integer" });
  assert.throws(() => M.drawBeta(2.5, 14, 7, rng), { name: "RangeError", message: "n must be a non-negative integer" });
  assert.throws(() => M.drawBeta(10, 0, 7, rng), { name: "RangeError", message: "a must be a positive integer" });
  assert.throws(() => M.drawBeta(10, 14, 1.5, rng), { name: "RangeError", message: "b must be a positive integer" });
  assert.throws(() => M.sampleBeta(14, -7, rng), { name: "RangeError", message: "b must be a positive integer" });
  assert.throws(() => M.sampleBeta(14, 7), { name: "TypeError", message: "rng must be a function" });
});

/* ------------------------------------------------------------- density ---- */

test("betaPdf: closed forms for small shapes", () => {
  // Beta(1, 1) is flat at 1. Beta(2, 1) is 2x. Beta(1, 2) is 2(1 - x). Beta(2, 2) is 6x(1 - x).
  assert.equal(M.betaPdf(0.3, 1, 1), 1);
  close(M.betaPdf(0.25, 2, 1), 0.5, 1e-12);       // 2 * .25
  close(M.betaPdf(0.25, 1, 2), 1.5, 1e-12);       // 2 * .75
  close(M.betaPdf(0.5, 2, 2), 1.5, 1e-12);        // 6 * .5 * .5
  close(M.betaPdf(0.2, 3, 2), 0.384, 1e-12);      // 12 x^2 (1 - x) = 12 * .04 * .8
});

test("betaPdf: Beta(14, 7) agrees with R", () => {
  // R: dbeta(c(.65, .3), 14, 7) = 3.6880237276786, 0.0101783259716
  close(M.betaPdf(0.65, 14, 7), 3.6880237276786, 1e-9);
  close(M.betaPdf(0.3, 14, 7), 0.0101783259716, 1e-11);
});

test("betaPdf: the density integrates to 1", () => {
  // Invariant of any density. Midpoint rule with 2,000 strips; its error for
  // this smooth curve is far below the tolerance of 1e-5.
  let area = 0;
  for (let i = 0; i < 2000; i++) area += M.betaPdf((i + 0.5) / 2000, 14, 7) / 2000;
  close(area, 1, 1e-5, "area");
});

test("betaPdf: the ends of the scale and beyond", () => {
  // Beta(2, 2) = 6x(1 - x) is 0 at both ends; Beta(1, 1) is 1 at both ends;
  // Beta(1, 2) = 2(1 - x) is 2 at 0 and 0 at 1. Outside [0, 1] there is no density.
  assert.equal(M.betaPdf(0, 2, 2), 0);
  assert.equal(M.betaPdf(1, 2, 2), 0);
  assert.equal(M.betaPdf(0, 1, 1), 1);
  assert.equal(M.betaPdf(1, 1, 1), 1);
  assert.equal(M.betaPdf(0, 1, 2), 2);
  assert.equal(M.betaPdf(1, 1, 2), 0);
  assert.equal(M.betaPdf(-0.1, 14, 7), 0);
  assert.equal(M.betaPdf(1.1, 14, 7), 0);
  assert.throws(() => M.betaPdf(0.5, 0, 7), { name: "RangeError", message: "a must be a positive integer" });
  assert.throws(() => M.betaPdf(NaN, 14, 7), { name: "TypeError", message: "x must be a number" });
});

test("betaCdf: closed forms, R, and the ends", () => {
  // Beta(1, 1): x. Beta(2, 1): x^2. Beta(1, 2): 1 - (1 - x)^2. Beta(2, 2): 3x^2 - 2x^3.
  close(M.betaCdf(0.3, 1, 1), 0.3, 1e-12);
  close(M.betaCdf(0.5, 2, 1), 0.25, 1e-12);
  close(M.betaCdf(0.5, 1, 2), 0.75, 1e-12);
  close(M.betaCdf(0.25, 2, 2), 0.15625, 1e-12);   // 3/16 - 2/64
  // R: pbeta(.6, 14, 7) = 0.250010671938
  close(M.betaCdf(0.6, 14, 7), 0.250010671938, 1e-10);
  assert.equal(M.betaCdf(0, 14, 7), 0);
  assert.equal(M.betaCdf(1, 14, 7), 1);
  assert.equal(M.betaCdf(-2, 14, 7), 0);
  assert.equal(M.betaCdf(3, 14, 7), 1);
});

test("betaCdf: never exceeds 1, even deep in the upper tail", () => {
  // Invariant of a cdf. Beta(30, 30) at x = .999: all but a rounding error of
  // the mass lies below, and the term-by-term sum in floating point comes out
  // as 1.0000000000000002 without the clamp.
  for (const x of [0.999, 0.99999, 0.9999999999]) assert.ok(M.betaCdf(x, 30, 30) <= 1, `x = ${x}`);
  close(M.betaCdf(0.999, 30, 30), 1, 1e-12);
});

test("betaQuantile: closed forms, R, and the ends", () => {
  // Beta(1, 1): p. Beta(2, 1): sqrt(p), so .25 gives .5 and .81 gives .9.
  close(M.betaQuantile(0.3, 1, 1), 0.3, 1e-9);
  close(M.betaQuantile(0.25, 2, 1), 0.5, 1e-9);
  close(M.betaQuantile(0.81, 2, 1), 0.9, 1e-9);
  // R: qbeta(.5, 3, 2) = 0.614272431868
  close(M.betaQuantile(0.5, 3, 2), 0.614272431868, 1e-9);
  assert.equal(M.betaQuantile(0, 14, 7), 0);
  assert.equal(M.betaQuantile(1, 14, 7), 1);
  assert.throws(() => M.betaQuantile(1.2, 14, 7), { name: "RangeError", message: "p must be between 0 and 1" });
  assert.throws(() => M.betaQuantile(-0.1, 14, 7), { name: "RangeError", message: "p must be between 0 and 1" });
});

test("betaInterval: the central 95% interval of Beta(14, 7) agrees with R", () => {
  // R: qbeta(c(.025, .975), 14, 7) = 0.457210817724, 0.846090795215
  const [lo, hi] = M.betaInterval(0.95, 14, 7);
  close(lo, 0.457210817724, 1e-9, "lower");
  close(hi, 0.846090795215, 1e-9, "upper");
  // Beta(1, 1): the central 80% interval is [.1, .9]
  const [l1, h1] = M.betaInterval(0.8, 1, 1);
  close(l1, 0.1, 1e-9); close(h1, 0.9, 1e-9);
  assert.throws(() => M.betaInterval(1, 14, 7), { name: "RangeError", message: "level must be between 0 and 1 (exclusive)" });
  assert.throws(() => M.betaInterval(0, 14, 7), { name: "RangeError", message: "level must be between 0 and 1 (exclusive)" });
});

/* ----------------------------------------------------------- histogram ---- */

test("histogram: a hand-counted example", () => {
  // Four bins [0, .25), [.25, .5), [.5, .75), [.75, 1].
  // .1 and .2 fall in the first, .3 in the second, none in the third, .8 and .9 in the fourth.
  const h = M.histogram([0.1, 0.8, 0.3, 0.2, 0.9], 4);
  assert.deepEqual(h.edges, [0, 0.25, 0.5, 0.75, 1]);
  assert.deepEqual(h.counts, [2, 1, 0, 2]);
  assert.equal(h.width, 0.25);
  // density = count / (n * width): 2 / (5 * .25) = 1.6, 1 / 1.25 = .8
  assert.deepEqual(h.densities.map((d) => Math.round(d * 1e9) / 1e9), [1.6, 0.8, 0, 1.6]);
});

test("histogram: values on an edge go to the bin above, 0 to the first and 1 to the last bin", () => {
  // Rule: bin k holds edges[k] <= v < edges[k + 1]; the last bin also holds 1.
  assert.deepEqual(M.histogram([0, 0.25, 0.5, 0.75, 1], 4).counts, [1, 1, 1, 2]);
  assert.deepEqual(M.histogram([0.5], 2).counts, [0, 1]);
  assert.deepEqual(M.histogram([1], 1).counts, [1]);
  // .29 * 100 is 28.999999999999996 in floating point, yet .29 is the edge
  // 29/100 itself and belongs to bin 29, not bin 28.
  const h = M.histogram([0.29], 100);
  assert.equal(h.counts[29], 1);
  assert.equal(h.counts[28], 0);
  // just below an edge stays below
  assert.deepEqual(M.histogram([0.4999999], 2).counts, [1, 0]);
  // 0.8999999999999999 is the double just below the edge 9/10 = 0.9, so it is a
  // value below the edge and belongs to bin 8, although floor(v * 10) = 9 in
  // floating point (v * 10 rounds up to exactly 9).
  const g = M.histogram([0.8999999999999999], 10);
  assert.equal(g.counts[8], 1);
  assert.equal(g.counts[9], 0);
});

test("histogram: counts sum to n and the bars have area 1", () => {
  // Invariants, checked on 3,000 draws.
  const d = M.drawBeta(3000, 14, 7, M.mulberry32(2));
  const h = M.histogram(d, 40);
  assert.equal(h.counts.length, 40);
  assert.equal(h.edges.length, 41);
  assert.equal(h.counts.reduce((s, c) => s + c, 0), 3000);
  close(h.densities.reduce((s, x) => s + x * h.width, 0), 1, 1e-9, "area");
});

test("histogram: no values, and malformed input", () => {
  const h = M.histogram([], 3);
  assert.deepEqual(h.counts, [0, 0, 0]);
  assert.deepEqual(h.densities, [0, 0, 0]);       // not NaN from 0 / 0
  assert.throws(() => M.histogram([0.2, 1.01], 4), { name: "RangeError", message: "values must lie between 0 and 1" });
  assert.throws(() => M.histogram([-0.01], 4), { name: "RangeError", message: "values must lie between 0 and 1" });
  assert.throws(() => M.histogram([0.2, NaN], 4), { name: "TypeError", message: "values must be finite numbers" });
  assert.throws(() => M.histogram("0.2", 4), { name: "TypeError", message: "values must be an array" });
  assert.throws(() => M.histogram([0.2], 0), { name: "RangeError", message: "nBins must be a positive integer" });
  assert.throws(() => M.histogram([0.2], 2.5), { name: "RangeError", message: "nBins must be a positive integer" });
});

/* ------------------------------------------------------------ summaries ---- */

test("runningMean: a hand-calculated example", () => {
  // 1 -> 1; (1 + 2)/2 = 1.5; (1 + 2 + 6)/3 = 3; (1 + 2 + 6 + 3)/4 = 3
  assert.deepEqual(M.runningMean([1, 2, 6, 3]), [1, 1.5, 3, 3]);
  assert.deepEqual(M.runningMean([0.4]), [0.4]);
  assert.deepEqual(M.runningMean([]), []);
  assert.throws(() => M.runningMean([1, undefined]), { name: "TypeError", message: "values must be finite numbers" });
  assert.throws(() => M.runningMean(null), { name: "TypeError", message: "values must be an array" });
});

test("runningMean: the input is left untouched", () => {
  const v = [3, 1, 2];
  M.runningMean(v);
  assert.deepEqual(v, [3, 1, 2]);
});

test("shareInside: a hand-counted example, bounds included", () => {
  // Of .1, .4, .5, .8, .9 the values .4, .5 and .8 lie in [.4, .8]: 3 of 5.
  assert.equal(M.shareInside([0.1, 0.4, 0.5, 0.8, 0.9], 0.4, 0.8), 0.6);
  assert.equal(M.shareInside([0.2], 0.3, 0.9), 0);
  assert.equal(M.shareInside([0.5], 0.5, 0.5), 1);
  assert.throws(() => M.shareInside([], 0.4, 0.8), { name: "RangeError", message: "values must not be empty" });
  assert.throws(() => M.shareInside([0.5], 0.8, 0.4), { name: "RangeError", message: "lo must not be larger than hi" });
});

/* ---------------------------------------------------------- end to end ---- */

test("end to end: 20,000 draws from Beta(14, 7) reproduce the distribution", () => {
  // What the page does: draw, bin, summarise. Known truth for each part.
  const d = M.drawBeta(20000, 14, 7, M.mulberry32(42));
  // (1) 95% of the draws lie inside the exact 95% interval.
  //     SE = sqrt(.95 * .05 / 20000) = .0015, tolerance .008 (about 5 SE).
  const [lo, hi] = M.betaInterval(0.95, 14, 7);
  close(M.shareInside(d, lo, hi), 0.95, 0.008, "share inside the interval");
  // (2) The running mean ends at 14/21 (tolerance as in the test of the mean).
  const rm = M.runningMean(d);
  close(rm[rm.length - 1], 14 / 21, 0.003, "last running mean");
  // (3) Each bar is close to the exact density at the middle of its bin.
  //     At the peak (density 3.9, 20 bins) a bar holds about 3,900 draws,
  //     SE of its density = sqrt(3900) / (20000 * .05) = .06; the bias from
  //     the curvature inside a bin is about .04. Tolerance .35 for all bins.
  const h = M.histogram(d, 20);
  h.densities.forEach((dens, k) => {
    close(dens, M.betaPdf((h.edges[k] + h.edges[k + 1]) / 2, 14, 7), 0.35, "bin " + k);
  });
});
