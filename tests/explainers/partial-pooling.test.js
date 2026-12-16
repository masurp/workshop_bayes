// Tests for explainers/partial-pooling/model.js
// Expected values are hand calculations (arithmetic in the comments), known
// truths of a seeded simulation with a stated tolerance, or invariants.
const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../../explainers/partial-pooling/model.js");

const close = (a, b, tol, msg) =>
  assert.ok(Math.abs(a - b) <= tol, (msg || "") + " got " + a + ", expected " + b + " +/- " + tol);

// Two schools, written out. A: 2, 4 (mean 3). B: 6, 8, 10 (mean 8).
const TWO = [{ scores: [2, 4] }, { scores: [6, 8, 10] }];

test("shrinkWeight and partialPool: tau^2 = 4, sigma^2 = 16, n = 4", () => {
  // hand: w = 4 / (4 + 16/4) = 4/8 = 0.5; estimate 0.5*10 + 0.5*14 = 12
  close(M.shrinkWeight(4, 16, 4), 0.5, 1e-12);
  close(M.partialPool(10, 4, 14, 4, 16), 12, 1e-12);
});

test("shrinkWeight and partialPool: a single student, n = 1", () => {
  // hand: w = 4 / (4 + 16) = 0.2; estimate 0.2*10 + 0.8*14 = 13.2
  close(M.shrinkWeight(4, 16, 1), 0.2, 1e-12);
  close(M.partialPool(10, 1, 14, 4, 16), 13.2, 1e-12);
});

test("tau = 0: every partially pooled estimate equals the grand mean", () => {
  // limit of the formula: w = 0 (complete pooling); grand mean of TWO is 30/5 = 6
  const e = M.estimates(TWO, 0, 16);
  assert.deepEqual(e.partial, [6, 6]);
  assert.deepEqual(e.weights, [0, 0]);
  // also when sigma^2 is 0 as well (0/0 must not leak out as NaN)
  assert.equal(M.shrinkWeight(0, 0, 3), 0);
});

test("very large tau: partially pooled estimates equal the raw means", () => {
  // limit of the formula: w -> 1 (no pooling); raw means of TWO are 3 and 8
  const e = M.estimates(TWO, 1e12, 16);
  close(e.partial[0], 3, 1e-9);
  close(e.partial[1], 8, 1e-9);
});

test("the weight of a school's own mean increases with its size", () => {
  // property: w is strictly increasing in n and stays inside (0, 1)
  let prev = 0;
  for (let n = 1; n <= 100; n++) {
    const w = M.shrinkWeight(9, 36, n);
    assert.ok(w > prev, "not increasing at n = " + n);
    assert.ok(w < 1);
    prev = w;
  }
  // and so the smaller school is pulled further (relative to its distance)
  const e = M.estimates(TWO, 4, 16);
  assert.ok(e.weights[0] < e.weights[1]);
});

test("groupStats and grandMean: two schools by hand", () => {
  // hand: A (2 + 4)/2 = 3; B (6 + 8 + 10)/3 = 8
  assert.deepEqual(M.groupStats(TWO), [{ n: 2, mean: 3 }, { n: 3, mean: 8 }]);
  // grand mean = mean of all students = 30/5 = 6 (the mean of the school means would be 5.5)
  assert.equal(M.grandMean(TWO), 6);
});

test("estimates: the three approaches for the two schools", () => {
  // hand, with tau^2 = 4, sigma^2 = 16, grand mean 6:
  // A: w = 4/(4 + 16/2) = 1/3 -> 3/3 + 6*2/3 = 5
  // B: w = 4/(4 + 16/3) = 3/7 -> 8*3/7 + 6*4/7 = 48/7 = 6.857143
  const e = M.estimates(TWO, 4, 16);
  assert.equal(e.grand, 6);
  assert.deepEqual(e.complete, [6, 6]);
  assert.deepEqual(e.none, [3, 8]);
  close(e.partial[0], 5, 1e-12);
  close(e.partial[1], 6.857143, 1e-6);
  close(e.weights[0], 1 / 3, 1e-12);
  close(e.weights[1], 3 / 7, 1e-12);
});

test("estimateVariances: two schools by hand", () => {
  // within: A (2-3)^2 + (4-3)^2 = 2; B 4 + 0 + 4 = 8; SSW = 10; N - J = 3 -> sigma^2 = 3.333333
  // between: 2*(3-6)^2 + 3*(8-6)^2 = 18 + 12 = 30; J - 1 = 1 -> MSB = 30
  // n0 = (5 - (4 + 9)/5) / 1 = 2.4
  // tau^2 = (30 - 3.333333) / 2.4 = 11.111111
  const v = M.estimateVariances(TWO);
  close(v.sigma2, 3.333333, 1e-6);
  close(v.msb, 30, 1e-12);
  close(v.n0, 2.4, 1e-12);
  close(v.tau2, 11.111111, 1e-6);
});

test("estimateVariances: the between-school variance is truncated at 0", () => {
  // A: 1, 3 (mean 2); B: 0, 2, 4 (mean 2): MSB = 0, sigma^2 = (2 + 8)/3 = 3.333333
  // raw estimate (0 - 3.333333)/2.4 = -1.388889 -> reported as 0
  const v = M.estimateVariances([{ scores: [1, 3] }, { scores: [0, 2, 4] }]);
  assert.equal(v.tau2, 0);
  close(v.tau2raw, -1.388889, 1e-6);
  close(v.sigma2, 3.333333, 1e-6);
});

test("estimateVariances: recovers tau and sigma in a large simulated data set", () => {
  // known truth: 600 schools of 20 students, tau = 3 (tau^2 = 9), sigma = 6 (sigma^2 = 36).
  // se(sigma^2) ~ 36*sqrt(2/11400) = 0.48 -> tolerance 2; se(tau^2) ~ sqrt(2/599)*(9 + 36/20) = 0.62 -> tolerance 2.5
  const sizes = Array(600).fill(20);
  const sc = M.generateSchools(M.mulberry32(11), { sizes });
  const v = M.estimateVariances(sc);
  close(v.sigma2, 36, 2);
  close(v.tau2, 9, 2.5);
});

test("rmse: hand values", () => {
  assert.equal(M.rmse([1, 2, 3], [1, 2, 3]), 0);
  // (0,0) vs (3,4): sqrt((9 + 16)/2) = sqrt(12.5) = 3.535534
  close(M.rmse([0, 0], [3, 4]), Math.sqrt(12.5), 1e-12);
  close(M.rmse([0, 0], [3, 4]), 3.535534, 1e-6);
  assert.throws(() => M.rmse([1, 2], [1]), { message: "vectors must have the same length" });
  assert.throws(() => M.rmse([], []), { message: "vectors must not be empty" });
});

test("rmseAgainstTruth: two schools by hand", () => {
  // truth 4 and 7; estimates with tau^2 = 4, sigma^2 = 16 (see above): complete 6, 6; none 3, 8; partial 5, 48/7
  // complete: sqrt((4 + 1)/2) = 1.581139; none: sqrt((1 + 1)/2) = 1
  // partial: sqrt((1 + (1/7)^2)/2) = sqrt(0.510204) = 0.714286
  const sc = [{ scores: [2, 4], trueMean: 4 }, { scores: [6, 8, 10], trueMean: 7 }];
  const r = M.rmseAgainstTruth(sc, 4, 16);
  close(r.complete, 1.581139, 1e-6);
  close(r.none, 1, 1e-12);
  close(r.partial, 0.714286, 1e-6);
});

test("errors: a school without students, negative variances, too little data", () => {
  assert.throws(() => M.groupStats([{ scores: [1, 2] }, { scores: [] }]), { message: "school 2 has no students" });
  assert.throws(() => M.grandMean([{ scores: [] }]), { message: "school 1 has no students" });
  assert.throws(() => M.groupStats([]), { message: "no schools" });
  assert.throws(() => M.shrinkWeight(-1, 16, 4), { message: "variances must not be negative" });
  assert.throws(() => M.shrinkWeight(4, -16, 4), { message: "variances must not be negative" });
  assert.throws(() => M.shrinkWeight(4, 16, 0), { message: "a school needs at least one student" });
  assert.throws(() => M.estimateVariances([{ scores: [1, 2] }]), { message: "at least two schools are needed" });
  assert.throws(() => M.estimateVariances([{ scores: [1] }, { scores: [2] }]), { message: "at least one school needs two students" });
  assert.throws(() => M.generateSchools(M.mulberry32(1), { tau: -1 }), { message: "standard deviations must not be negative" });
});

test("generateSchools: the default data set has the stated shape and is reproducible", () => {
  const a = M.generateSchools(M.mulberry32(1));
  const b = M.generateSchools(M.mulberry32(1));
  const c = M.generateSchools(M.mulberry32(2));
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.map((s) => s.trueMean), c.map((s) => s.trueMean));
  // specification: 12 schools, from 3 to 60 students, ordered by size
  assert.equal(a.length, 12);
  assert.deepEqual(a.map((s) => s.scores.length), [3, 4, 5, 6, 8, 10, 14, 18, 25, 35, 48, 60]);
  assert.deepEqual(a.map((s) => s.n), a.map((s) => s.scores.length));
  assert.deepEqual(a.map((s) => s.id), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
});

test("generateSchools: known-truth simulation of the three parameters", () => {
  // 2000 schools of 10: true means ~ Normal(13, 3), scores around them with sd 6.
  // se(mean of true means) = 3/sqrt(2000) = 0.067 -> tolerance 0.3; sd of the true means: se 0.047 -> tolerance 0.2
  // within-school deviations: 20000 values, sd 6, se 0.03 -> tolerance 0.15
  const sc = M.generateSchools(M.mulberry32(99), { sizes: Array(2000).fill(10) });
  const tm = sc.map((s) => s.trueMean);
  const m = tm.reduce((a, v) => a + v, 0) / tm.length;
  const sd = Math.sqrt(tm.reduce((a, v) => a + (v - m) ** 2, 0) / (tm.length - 1));
  close(m, 13, 0.3);
  close(sd, 3, 0.2);
  let ss = 0, k = 0;
  for (const s of sc) for (const y of s.scores) { ss += (y - s.trueMean) ** 2; k++; }
  close(Math.sqrt(ss / k), 6, 0.15);
  // options are honoured: tau = 0 puts every true mean on mu
  const flat = M.generateSchools(M.mulberry32(3), { mu: 10, tau: 0, sizes: [2, 2] });
  assert.deepEqual(flat.map((s) => s.trueMean), [10, 10]);
});

test("known truth: partial pooling is closest on average over 200 data sets", () => {
  // Theory for the default design (tau^2 = 9, sigma^2 = 36, sizes 3..60), mean squared error per school:
  //   complete pooling about tau^2 = 9                              -> RMSE about 3
  //   no pooling       sigma^2/n_j, mean over the 12 sizes = 4.22   -> RMSE about 2.05
  //   partial pooling  tau^2*(1 - w_j), mean = 2.6                  -> RMSE about 1.6
  // The averages over 200 seeded data sets must show this order, with generous tolerances.
  let c = 0, n = 0, p = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const sc = M.generateSchools(M.mulberry32(seed));
    const r = M.rmseAgainstTruth(sc, 9, 36);
    c += r.complete; n += r.none; p += r.partial;
  }
  c /= 200; n /= 200; p /= 200;
  assert.ok(p < n, "partial " + p + " should be below none " + n);
  assert.ok(p < c, "partial " + p + " should be below complete " + c);
  close(c, 3, 0.4);
  close(n, 2.05, 0.3);
  close(p, 1.6, 0.3);
});
