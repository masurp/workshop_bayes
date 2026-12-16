/* Tests for explainers/coin-update/model.js.
   Expected values come from hand calculation (closed forms of small beta
   distributions), from R (dbeta, pbeta, qbeta, lgamma; R 4.x, values pasted
   with their call), from a known-truth simulation, or are invariants. */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../../explainers/coin-update/model.js");

const close = (x, y, tol) => assert.ok(Math.abs(x - y) <= tol, `${x} is not within ${tol} of ${y}`);

test("lgamma: textbook values", () => {
  // Gamma(1) = Gamma(2) = 1 ; Gamma(5) = 4! = 24 ; Gamma(1/2) = sqrt(pi)
  close(M.lgamma(1), 0, 1e-12);
  close(M.lgamma(2), 0, 1e-12);
  close(M.lgamma(5), Math.log(24), 1e-12);
  close(M.lgamma(0.5), Math.log(Math.sqrt(Math.PI)), 1e-12);
  // reflection branch (x < 0.5): Gamma(1/4) = 3.625609908 (Abramowitz & Stegun 6.1.10)
  close(M.lgamma(0.25), Math.log(3.625609908), 1e-9);
  // R: lgamma(30.5) = 72.953471184169
  close(M.lgamma(30.5), 72.953471184169, 1e-10);
});

test("lgamma: rejects zero, negatives and non-numbers", () => {
  assert.throws(() => M.lgamma(0), { name: "RangeError", message: "lgamma needs a positive number" });
  assert.throws(() => M.lgamma(-2), { name: "RangeError", message: "lgamma needs a positive number" });
  assert.throws(() => M.lgamma("3"), { name: "RangeError", message: "lgamma needs a positive number" });
});

test("betaPdf: Beta(1, 1) is 1 everywhere", () => {
  for (const x of [0, 0.001, 0.25, 0.5, 0.9, 1]) close(M.betaPdf(x, 1, 1), 1, 1e-12);
});

test("betaPdf: closed forms of small beta distributions", () => {
  // Beta(2, 2): 6 x (1 - x) -> at .5: 6 * .25 = 1.5 ; at .2: 6 * .16 = .96
  close(M.betaPdf(0.5, 2, 2), 1.5, 1e-12);
  close(M.betaPdf(0.2, 2, 2), 0.96, 1e-12);
  // Beta(2, 1): 2 x -> at .3: .6      Beta(1, 3): 3 (1 - x)^2 -> at .5: .75
  close(M.betaPdf(0.3, 2, 1), 0.6, 1e-12);
  close(M.betaPdf(0.5, 1, 3), 0.75, 1e-12);
  // Beta(3, 2): 12 x^2 (1 - x) -> at .5: 12 * .25 * .5 = 1.5 ; at .9: 12 * .81 * .1 = .972
  close(M.betaPdf(0.9, 3, 2), 0.972, 1e-12);
});

test("betaPdf: the deck's posterior Beta(34, 36) against R", () => {
  // R: dbeta(.4, 34, 36) = 2.4191463229 ; dbeta(.4, 5, 7) = 2.759049216
  close(M.betaPdf(0.4, 34, 36), 2.4191463229, 1e-9);
  close(M.betaPdf(0.4, 5, 7), 2.759049216, 1e-9);
});

test("betaPdf: the end points", () => {
  // Beta(1, 3): 3 (1 - x)^2 -> 3 at 0, 0 at 1.   Beta(3, 1): 3 x^2 -> 0 at 0, 3 at 1
  assert.equal(M.betaPdf(0, 1, 3), 3);
  assert.equal(M.betaPdf(1, 1, 3), 0);
  assert.equal(M.betaPdf(0, 3, 1), 0);
  assert.equal(M.betaPdf(1, 3, 1), 3);
  // Beta(.5, .5) has poles at both ends
  assert.equal(M.betaPdf(0, 0.5, 0.5), Infinity);
  assert.equal(M.betaPdf(1, 0.5, 0.5), Infinity);
  // outside the unit interval there is no density
  assert.equal(M.betaPdf(-0.1, 2, 2), 0);
  assert.equal(M.betaPdf(1.1, 2, 2), 0);
});

test("betaPdf: integrates to 1 (invariant, midpoint rule)", () => {
  for (const [a, b] of [[30, 30], [34, 36], [8, 2], [5, 7], [1, 1]]) {
    let s = 0; const n = 20000;
    for (let i = 0; i < n; i++) s += M.betaPdf((i + 0.5) / n, a, b) / n;
    close(s, 1, 1e-6);
  }
});

test("betaPdf: malformed input", () => {
  assert.throws(() => M.betaPdf(0.5, 0, 1), { name: "RangeError", message: "a and b must be positive numbers" });
  assert.throws(() => M.betaPdf(0.5, 2, -1), { name: "RangeError", message: "a and b must be positive numbers" });
  assert.throws(() => M.betaPdf(0.5, "2", 2), { name: "RangeError", message: "a and b must be positive numbers" });
  assert.throws(() => M.betaPdf(0.5, 2, Infinity), { name: "RangeError", message: "a and b must be positive numbers" });
  assert.throws(() => M.betaPdf(NaN, 2, 2), { name: "TypeError", message: "x must be a number" });
  assert.throws(() => M.betaPdf(undefined, 2, 2), { name: "TypeError", message: "x must be a number" });
});

test("betaCdf: closed forms", () => {
  // Beta(1, 1): x      Beta(2, 1): x^2 -> .7^2 = .49      Beta(1, 3): 1 - (1 - x)^3 -> 1 - .512 = .488
  close(M.betaCdf(0.37, 1, 1), 0.37, 1e-12);
  close(M.betaCdf(0.7, 2, 1), 0.49, 1e-12);
  close(M.betaCdf(0.2, 1, 3), 0.488, 1e-12);
  // Beta(2, 2): 3 x^2 - 2 x^3 -> at .25: .1875 - .03125 = .15625 ; at .9: 2.43 - 1.458 = .972
  close(M.betaCdf(0.25, 2, 2), 0.15625, 1e-12);
  close(M.betaCdf(0.9, 2, 2), 0.972, 1e-12);
  // Beta(.5, .5) is the arcsine law: (2 / pi) asin(sqrt(x))
  close(M.betaCdf(0.3, 0.5, 0.5), (2 / Math.PI) * Math.asin(Math.sqrt(0.3)), 1e-10);
});

test("betaCdf: against R and at the boundaries", () => {
  // R: pbeta(.4, 34, 36) = 0.0745107884704
  close(M.betaCdf(0.4, 34, 36), 0.0745107884704, 1e-10);
  assert.equal(M.betaCdf(0, 34, 36), 0);
  assert.equal(M.betaCdf(1, 34, 36), 1);
  assert.equal(M.betaCdf(-3, 2, 2), 0);
  assert.equal(M.betaCdf(3, 2, 2), 1);
  // symmetric distribution: half of the mass lies below .5
  close(M.betaCdf(0.5, 30, 30), 0.5, 1e-12);
  assert.throws(() => M.betaCdf(0.5, 0, 2), { name: "RangeError", message: "a and b must be positive numbers" });
  assert.throws(() => M.betaCdf(NaN, 2, 2), { name: "TypeError", message: "x must be a number" });
});

test("betaQuantile: the quantiles of Beta(1, 1) are the probabilities themselves", () => {
  for (const p of [0.025, 0.1, 0.5, 0.731, 0.975]) close(M.betaQuantile(p, 1, 1), p, 1e-10);
});

test("betaQuantile: closed forms and symmetry", () => {
  // Beta(2, 1): cdf x^2, so the quantile is sqrt(p) -> sqrt(.25) = .5 ; sqrt(.81) = .9
  close(M.betaQuantile(0.25, 2, 1), 0.5, 1e-10);
  close(M.betaQuantile(0.81, 2, 1), 0.9, 1e-10);
  // Beta(1, 3): 1 - (1 - p)^(1/3) -> p = .488 gives .2
  close(M.betaQuantile(0.488, 1, 3), 0.2, 1e-10);
  // the median of a symmetric beta is .5
  for (const a of [0.5, 2, 30, 500]) close(M.betaQuantile(0.5, a, a), 0.5, 1e-10);
});

test("betaQuantile: against R, and the end points", () => {
  // R: qbeta(c(.025, .5, .975), 5, 7) = 0.167488094064 0.411890409058 0.692095284988
  close(M.betaQuantile(0.025, 5, 7), 0.167488094064, 1e-9);
  close(M.betaQuantile(0.5, 5, 7), 0.411890409058, 1e-9);
  close(M.betaQuantile(0.975, 5, 7), 0.692095284988, 1e-9);
  // R: qbeta(.975, 401, 601) = 0.43070217172
  close(M.betaQuantile(0.975, 401, 601), 0.43070217172, 1e-9);
  assert.equal(M.betaQuantile(0, 5, 7), 0);
  assert.equal(M.betaQuantile(1, 5, 7), 1);
});

test("betaQuantile: malformed input", () => {
  assert.throws(() => M.betaQuantile(1.5, 2, 2), { name: "RangeError", message: "p must be between 0 and 1" });
  assert.throws(() => M.betaQuantile(-0.01, 2, 2), { name: "RangeError", message: "p must be between 0 and 1" });
  assert.throws(() => M.betaQuantile(NaN, 2, 2), { name: "RangeError", message: "p must be between 0 and 1" });
  assert.throws(() => M.betaQuantile(0.5, 2, 0), { name: "RangeError", message: "a and b must be positive numbers" });
});

test("betaMean: a / (a + b)", () => {
  assert.equal(M.betaMean(34, 36), 34 / 70);
  assert.equal(M.betaMean(8, 2), 0.8);     // 8 / 10, not 2 / 10
  assert.equal(M.betaMean(1, 1), 0.5);
  assert.throws(() => M.betaMean(0, 1), { name: "RangeError", message: "a and b must be positive numbers" });
});

test("interval: the deck's posterior Beta(34, 36), 95%, against R", () => {
  // R: qbeta(c(.025, .975), 34, 36) = 0.37020721842 0.60199504991
  const ci = M.interval(34, 36);
  close(ci.lower, 0.37020721842, 1e-9);
  close(ci.upper, 0.60199504991, 1e-9);
});

test("interval: equal tails for other levels, and malformed levels", () => {
  // Beta(1, 1): an 80% interval leaves 10% on each side
  const ci = M.interval(1, 1, 0.8);
  close(ci.lower, 0.1, 1e-10);
  close(ci.upper, 0.9, 1e-10);
  assert.throws(() => M.interval(1, 1, 1), { name: "RangeError", message: "level must be between 0 and 1" });
  assert.throws(() => M.interval(1, 1, 0), { name: "RangeError", message: "level must be between 0 and 1" });
  assert.throws(() => M.interval(1, 1, 95), { name: "RangeError", message: "level must be between 0 and 1" });
});

test("update: Beta(30, 30) and 4 heads in 10 tosses give Beta(34, 36)", () => {
  // the deck: Beta(4 + 30, 10 - 4 + 30)
  assert.deepEqual(M.update(30, 30, 4, 6), { a: 34, b: 36 });
  // heads go to a, tails go to b
  assert.deepEqual(M.update(1, 1, 3, 0), { a: 4, b: 1 });
  // no data: the posterior is the prior
  assert.deepEqual(M.update(2.5, 7, 0, 0), { a: 2.5, b: 7 });
});

test("update: malformed counts", () => {
  const msg = { name: "RangeError", message: "heads and tails must be non-negative integers" };
  assert.throws(() => M.update(1, 1, -1, 3), msg);
  assert.throws(() => M.update(1, 1, 2, 1.5), msg);
  assert.throws(() => M.update(1, 1, "2", 1), msg);
  assert.throws(() => M.update(1, 1, 2), msg);
  assert.throws(() => M.update(0, 1, 2, 1), { name: "RangeError", message: "a and b must be positive numbers" });
});

test("likelihoodPdf: the binomial likelihood scaled to area 1", () => {
  // 1 head, 1 tail: theta (1 - theta), integral 1/6 -> 6 theta (1 - theta); at .5: 1.5
  close(M.likelihoodPdf(0.5, 1, 1), 1.5, 1e-12);
  // 2 heads, 0 tails: theta^2, integral 1/3 -> 3 theta^2; at .5: .75 ; at 1: 3
  close(M.likelihoodPdf(0.5, 2, 0), 0.75, 1e-12);
  close(M.likelihoodPdf(1, 2, 0), 3, 1e-12);
  // no data: every theta is equally plausible
  close(M.likelihoodPdf(0.123, 0, 0), 1, 1e-12);
  assert.throws(() => M.likelihoodPdf(0.5, -1, 0), { name: "RangeError", message: "heads and tails must be non-negative integers" });
});

test("a flat prior gives posterior = likelihood (invariant)", () => {
  const post = M.update(1, 1, 4, 6);
  for (const x of [0.05, 0.3, 0.4, 0.77]) {
    close(M.betaPdf(x, post.a, post.b), M.likelihoodPdf(x, 4, 6), 1e-12);
  }
  // with an informative prior they differ: at .4 the likelihood of 4 in 10 is
  // R: dbeta(.4, 5, 7) = 2.759, the posterior Beta(34, 36) is 2.419
  const p2 = M.update(30, 30, 4, 6);
  assert.ok(Math.abs(M.betaPdf(0.4, p2.a, p2.b) - M.likelihoodPdf(0.4, 4, 6)) > 0.3);
});

test("priorWeight: share of the prior in the posterior mean", () => {
  // Beta(30, 30) counts like 60 tosses; with 10 real tosses: 60 / 70 = 6/7
  close(M.priorWeight(30, 30, 10), 6 / 7, 1e-12);
  // flat prior counts like 2 tosses; with 98 real tosses: 2 / 100
  close(M.priorWeight(1, 1, 98), 0.02, 1e-12);
  assert.equal(M.priorWeight(8, 2, 0), 1);
  // the weights reproduce the posterior mean: 6/7 * .5 + 1/7 * .4 = 3.4/7 = 34/70
  const w = M.priorWeight(30, 30, 10);
  close(w * 0.5 + (1 - w) * 0.4, M.betaMean(34, 36), 1e-12);
  assert.throws(() => M.priorWeight(1, 1, -1), { name: "RangeError", message: "n must be a non-negative integer" });
  assert.throws(() => M.priorWeight(1, 1, 2.5), { name: "RangeError", message: "n must be a non-negative integer" });
});

test("toss: counts the draws that fall below p", () => {
  // stub rng: .1 (< .4 heads), .5 (tails), .39 (heads), .4 (not below .4: tails), .9 (tails)
  const seq = [0.1, 0.5, 0.39, 0.4, 0.9];
  let i = 0;
  assert.equal(M.toss(5, 0.4, () => seq[i++]), 2);
  assert.equal(i, 5);                         // exactly n draws are taken
  // boundaries: p = 0 never gives heads, even when the rng returns 0; p = 1 always does
  assert.equal(M.toss(20, 0, () => 0), 0);
  assert.equal(M.toss(20, 1, () => 0.999999), 20);
  assert.equal(M.toss(0, 0.4, () => 0.1), 0);
});

test("toss: known-truth simulation with a fixed seed", () => {
  // 20,000 tosses with p = .4: SE = sqrt(.4 * .6 / 20000) = .00346; tolerance 4 SE = .014
  const heads = M.toss(20000, 0.4, M.mulberry32(2024));
  close(heads / 20000, 0.4, 0.014);
  // and with p = .9: SE = .0021, tolerance 4 SE = .0085
  close(M.toss(20000, 0.9, M.mulberry32(7)) / 20000, 0.9, 0.0085);
});

test("toss: malformed input", () => {
  const rng = M.mulberry32(1);
  assert.throws(() => M.toss(-1, 0.4, rng), { name: "RangeError", message: "n must be a non-negative integer" });
  assert.throws(() => M.toss(2.5, 0.4, rng), { name: "RangeError", message: "n must be a non-negative integer" });
  assert.throws(() => M.toss(10, 1.4, rng), { name: "RangeError", message: "p must be between 0 and 1" });
  assert.throws(() => M.toss(10, NaN, rng), { name: "RangeError", message: "p must be between 0 and 1" });
  assert.throws(() => M.toss(10, 0.4), { name: "TypeError", message: "rng must be a function" });
});

test("mulberry32: reproducible, seed-dependent, uniform on [0, 1)", () => {
  const a = M.mulberry32(42), b = M.mulberry32(42), c = M.mulberry32(43);
  const xa = Array.from({ length: 5 }, a), xb = Array.from({ length: 5 }, b), xc = Array.from({ length: 5 }, c);
  assert.deepEqual(xa, xb);
  assert.notDeepEqual(xa, xc);
  // uniform: mean 1/2 (SE = sqrt(1/12/50000) = .0013, tolerance 4 SE), all in [0, 1)
  const r = M.mulberry32(99); let s = 0, lo = 1, hi = 0;
  for (let i = 0; i < 50000; i++) { const u = r(); s += u; lo = Math.min(lo, u); hi = Math.max(hi, u); }
  close(s / 50000, 0.5, 0.0052);
  assert.ok(lo >= 0 && hi < 1);
  // the deciles are evenly filled: each holds 5000 +- 4 * sqrt(50000 * .1 * .9) = 268
  const r2 = M.mulberry32(5), bins = new Array(10).fill(0);
  for (let i = 0; i < 50000; i++) bins[Math.floor(r2() * 10)]++;
  assert.ok(bins.every((k) => Math.abs(k - 5000) < 268), `bins ${bins}`);
  assert.throws(() => M.mulberry32(1.5), { name: "TypeError", message: "seed must be an integer" });
  assert.throws(() => M.mulberry32(), { name: "TypeError", message: "seed must be an integer" });
});
