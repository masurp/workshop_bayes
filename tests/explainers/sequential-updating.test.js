// Tests for explainers/sequential-updating/model.js
// Expected values are hand calculations (arithmetic in the comments), known
// truths of a seeded simulation with a stated tolerance, or invariants.
const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../../explainers/sequential-updating/model.js");

const close = (a, b, tol, msg) =>
  assert.ok(Math.abs(a - b) <= tol, (msg || "") + " got " + a + ", expected " + b + " +/- " + tol);

test("update: prior N(0,1), sigma 1, one observation y = 2", () => {
  // hand: precision 1/1 + 1/1 = 2; mean (0*1 + 2*1)/2 = 1; sd sqrt(1/2) = 0.70710678
  const p = M.update({ m: 0, s: 1 }, 2, 1, 1);
  close(p.m, 1, 1e-12);
  close(p.s, 0.70710678, 1e-8);
});

test("update: prior N(0,1), sigma 2, n = 4, ybar = 3", () => {
  // hand: precision 1 + 4/4 = 2; mean (0 + 3*1)/2 = 1.5; sd sqrt(1/2) = 0.7071
  const p = M.update({ m: 0, s: 1 }, 3, 4, 2);
  close(p.m, 1.5, 1e-12);
  close(p.s, 0.7071, 5e-5);
});

test("update: an unequal prior mean enters with its precision", () => {
  // hand: prior N(10, 2): precision 0.25. sigma 1, n = 1, y = 0: data precision 1.
  // mean (10*0.25 + 0*1)/1.25 = 2; sd sqrt(1/1.25) = sqrt(0.8) = 0.89442719
  const p = M.update({ m: 10, s: 2 }, 0, 1, 1);
  close(p.m, 2, 1e-12);
  close(p.s, 0.89442719, 1e-8);
});

test("update: a flat-ish prior returns ybar and sigma/sqrt(n)", () => {
  // limit of the conjugate update for s0 -> infinity; 1.3/sqrt(100) = 0.13
  const p = M.update({ m: -50, s: 1e6 }, 2.5, 100, 1.3);
  close(p.m, 2.5, 1e-6);
  close(p.s, 0.13, 1e-9);
});

test("update: n = 0 returns the prior unchanged", () => {
  // no data, no update (definition); ybar is irrelevant, even NaN
  assert.deepEqual(M.update({ m: 1, s: 3 }, NaN, 0, 1.3), { m: 1, s: 3 });
  assert.deepEqual(M.update({ m: 1, s: 3 }, 99, 0, 1.3), { m: 1, s: 3 });
});

test("update: negative or zero sd and negative n give specific errors", () => {
  assert.throws(() => M.update({ m: 0, s: -1 }, 1, 1, 1), { message: "prior sd must be a positive number" });
  assert.throws(() => M.update({ m: 0, s: 0 }, 1, 1, 1), { message: "prior sd must be a positive number" });
  assert.throws(() => M.update({ m: 0, s: 1 }, 1, 1, -2), { message: "sigma must be a positive number" });
  assert.throws(() => M.update({ m: 0, s: 1 }, 1, -1, 1), { message: "n must be a non-negative integer" });
  assert.throws(() => M.update({ m: 0, s: 1 }, 1, 2.5, 1), { message: "n must be a non-negative integer" });
  assert.throws(() => M.update({ m: 0, s: 1 }, 1, 1, "1"), { message: "sigma must be a positive number" });
});

test("updateSequential: two single observations, step by step", () => {
  // hand: prior N(0,1), sigma 1. y = 2: N(1, sqrt(1/2)) (see first test).
  // then y = 4: precision 2 + 1 = 3; mean (1*2 + 4*1)/3 = 2; sd sqrt(1/3) = 0.57735027
  const steps = M.updateSequential({ m: 0, s: 1 }, [{ ybar: 2, n: 1 }, { ybar: 4, n: 1 }], 1);
  assert.equal(steps.length, 2);
  close(steps[0].m, 1, 1e-12);
  close(steps[0].s, 0.70710678, 1e-8);
  close(steps[1].m, 2, 1e-12);
  close(steps[1].s, 0.57735027, 1e-8);
  assert.deepEqual(M.updateSequential({ m: 0, s: 1 }, [], 1), []);
});

test("pool: total n and the mean of all observations", () => {
  // hand: one observation of 1 and two with mean 4: sum 1 + 8 = 9 over 3 = 3
  assert.deepEqual(M.pool([{ ybar: 1, n: 1 }, { ybar: 4, n: 2 }]), { n: 3, ybar: 3 });
  // an empty batch does not count, even if its mean is not a number
  assert.deepEqual(M.pool([{ ybar: NaN, n: 0 }, { ybar: 4, n: 2 }]), { n: 2, ybar: 4 });
});

test("invariant: sequential updating equals one pooled update", () => {
  // Bayes' rule: p(theta | y1, y2) is the same whichever way the data arrive.
  const prior = { m: 1, s: 3 };
  const batches = [{ ybar: 1.37, n: 20 }, { ybar: 1.62, n: 100 }];
  const seq = M.updateSequential(prior, batches, 1.3);
  const all = M.updatePooled(prior, batches, 1.3);
  close(seq[1].m, all.m, 1e-12);
  close(seq[1].s, all.s, 1e-12);
  // and the pooled update is tied to a hand value, so that both cannot be
  // wrong together: prior N(0,1), sigma 1, batches y = 2 and y = 4 -> N(2, sqrt(1/3))
  const hand = M.updatePooled({ m: 0, s: 1 }, [{ ybar: 2, n: 1 }, { ybar: 4, n: 1 }], 1);
  close(hand.m, 2, 1e-12);
  close(hand.s, 0.57735027, 1e-8);
});

test("end to end: eight seeded studies, step by step equals pooled, and the truth is recovered", () => {
  // invariant (as above) through the page's entry point M.study, plus a known
  // truth: 8 x 100 observations from Normal(1.5, 1.3) give a standard error of
  // 1.3/sqrt(800) = 0.046; the posterior mean must lie within 4 se = 0.18.
  const prior = { m: 1, s: 3 };
  const batches = [];
  for (let k = 1; k <= 8; k++) batches.push(M.study(7, k, 100, 1.5, 1.3));
  const seq = M.updateSequential(prior, batches, 1.3);
  const all = M.updatePooled(prior, batches, 1.3);
  close(seq[7].m, all.m, 1e-12);
  close(seq[7].s, all.s, 1e-12);
  close(seq[7].m, 1.5, 0.18);
  // the posterior sd shrinks with every study
  for (let k = 1; k < 8; k++) assert.ok(seq[k].s < seq[k - 1].s);
  // hand: precision 1/9 + 800/1.69 = 473.4839; sd = 0.045957
  close(seq[7].s, 0.045957, 1e-6);
});

test("study: reproducible, and a study does not change when others are added", () => {
  const a = M.study(3, 2, 100, 1.5, 1.3);
  const b = M.study(3, 2, 100, 1.5, 1.3);
  assert.deepEqual(a, b);
  assert.equal(a.n, 100);
  assert.notEqual(M.study(3, 1, 100, 1.5, 1.3).ybar, a.ybar);
  assert.notEqual(M.study(4, 2, 100, 1.5, 1.3).ybar, a.ybar);
  // same seed, shifted truth: the sample shifts by exactly the difference
  close(M.study(3, 2, 100, 2.5, 1.3).ybar - a.ybar, 1, 1e-9);
});

test("likelihood: a study on its own is Normal(ybar, sigma/sqrt(n))", () => {
  // hand: 1.3 / sqrt(25) = 0.26
  const l = M.likelihood(2, 25, 1.3);
  assert.equal(l.m, 2);
  close(l.s, 0.26, 1e-12);
  assert.throws(() => M.likelihood(2, 0, 1.3), { message: "a likelihood needs at least one observation" });
});

test("equivalentSampleSize: sigma^2 / s0^2", () => {
  // hand: s0 = sigma -> the prior counts as one observation
  assert.equal(M.equivalentSampleSize(1.3, 1.3), 1);
  // hand: sigma 1.3, s0 0.3 -> 1.69 / 0.09 = 18.7778
  close(M.equivalentSampleSize(0.3, 1.3), 18.7778, 5e-5);
  // hand: sigma 2, s0 4 -> 4/16 = 0.25
  assert.equal(M.equivalentSampleSize(4, 2), 0.25);
  assert.throws(() => M.equivalentSampleSize(-1, 1), { message: "prior sd must be a positive number" });
});

test("priorShare: the prior's part of the posterior precision", () => {
  // hand: s0 = sigma counts as 1 observation; with 3 observations: 1/(1+3) = 0.25
  close(M.priorShare(1, 3, 1), 0.25, 1e-12);
  // no data: everything comes from the prior
  assert.equal(M.priorShare(1, 0, 1), 1);
  // hand: prior N(., 0.3), sigma 1.3, n = 100: 18.7778/118.7778 = 0.15809
  close(M.priorShare(0.3, 100, 1.3), 0.15809, 5e-6);
  // independent check against the update itself: share = (1/s0^2) / (1/s1^2)
  const post = M.update({ m: 0, s: 0.3 }, 1, 100, 1.3);
  close(M.priorShare(0.3, 100, 1.3), (post.s * post.s) / 0.09, 1e-12);
});

test("interval: m +/- 1.96 s", () => {
  // hand: 1 +/- 1.96*0.5 = [0.02, 1.98]
  const ci = M.interval(1, 0.5);
  close(ci[0], 0.02, 1e-12);
  close(ci[1], 1.98, 1e-12);
  assert.throws(() => M.interval(1, -0.5), { message: "sd must be a positive number" });
});

test("normalPdf: textbook values of the normal density", () => {
  // standard normal table: phi(0) = 0.39894228, phi(1) = 0.24197072
  close(M.normalPdf(0, 0, 1), 0.39894228, 1e-8);
  close(M.normalPdf(1, 0, 1), 0.24197072, 1e-8);
  // scale: density at the mean of N(5, 2) is phi(0)/2 = 0.19947114
  close(M.normalPdf(5, 5, 2), 0.19947114, 1e-8);
  // phi(2)/2 at one unit... x = 9 is 2 sd above: 0.05399097/2 = 0.02699548
  close(M.normalPdf(9, 5, 2), 0.02699548, 1e-8);
});

test("mean: hand value and the empty sample", () => {
  assert.equal(M.mean([1, 2, 6]), 3);      // 9/3
  assert.equal(M.mean([4]), 4);
  assert.throws(() => M.mean([]), { message: "mean of an empty sample is not defined" });
});

test("mulberry32: reproducible, uniform on [0, 1)", () => {
  const a = M.mulberry32(42), b = M.mulberry32(42), c = M.mulberry32(43);
  const xa = [], xb = [], xc = [];
  for (let i = 0; i < 5; i++) { xa.push(a()); xb.push(b()); xc.push(c()); }
  assert.deepEqual(xa, xb);
  assert.notDeepEqual(xa, xc);
  // known truth: uniform(0,1) has mean 1/2 and variance 1/12 = 0.08333.
  // 20000 draws: se of the mean 0.002, tolerance 0.01 (5 se)
  const r = M.mulberry32(1);
  let s = 0, s2 = 0;
  for (let i = 0; i < 20000; i++) {
    const u = r();
    assert.ok(u >= 0 && u < 1);
    s += u; s2 += u * u;
  }
  close(s / 20000, 0.5, 0.01);
  close(s2 / 20000 - (s / 20000) ** 2, 1 / 12, 0.004);
});

test("normalDeviate and drawSample: known-truth simulation", () => {
  // standard normal: mean 0, sd 1, P(|z| < 1.96) = 0.95.
  // 20000 draws: se of the mean 0.007 (tolerance 0.03), se of the share 0.0015 (tolerance 0.008)
  const r = M.mulberry32(2024);
  let s = 0, s2 = 0, inside = 0;
  for (let i = 0; i < 20000; i++) {
    const z = M.normalDeviate(r);
    s += z; s2 += z * z;
    if (Math.abs(z) < 1.96) inside++;
  }
  close(s / 20000, 0, 0.03);
  close(Math.sqrt(s2 / 20000 - (s / 20000) ** 2), 1, 0.03);
  close(inside / 20000, 0.95, 0.008);
  // drawSample: 4000 draws from Normal(1.5, 1.3): se of the mean 0.0206, tolerance 0.08
  const y = M.drawSample(M.mulberry32(5), 4000, 1.5, 1.3);
  assert.equal(y.length, 4000);
  const m = M.mean(y);
  close(m, 1.5, 0.08);
  const sd = Math.sqrt(y.reduce((a, v) => a + (v - m) ** 2, 0) / 3999);
  close(sd, 1.3, 0.06);
  assert.deepEqual(M.drawSample(M.mulberry32(5), 0, 1.5, 1.3), []);
  assert.throws(() => M.drawSample(M.mulberry32(5), -3, 1.5, 1.3), { message: "n must be a non-negative integer" });
  assert.throws(() => M.drawSample(M.mulberry32(5), 3, 1.5, 0), { message: "sigma must be a positive number" });
});
