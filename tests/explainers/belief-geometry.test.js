/* Tests for explainers/belief-geometry/model.js.
   Every expected value is derived by hand (arithmetic in the comment) or is an
   invariant; none is taken from the code's own output. */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../../explainers/belief-geometry/model.js");

const close = (x, y, tol) => assert.ok(Math.abs(x - y) <= tol, `${x} is not within ${tol} of ${y}`);

test("bayesRule: the four areas of the rapid-test example", () => {
  // hand: .048 * .95 = .0456 ; .048 * .05 = .0024 ; .952 * .05 = .0476 ; .952 * .95 = .9044
  const r = M.bayesRule(0.048, 0.95, 0.95);
  close(r.truePos, 0.0456, 1e-12);
  close(r.falseNeg, 0.0024, 1e-12);
  close(r.falsePos, 0.0476, 1e-12);
  close(r.trueNeg, 0.9044, 1e-12);
  // hand: P(E) = .0456 + .0476 = .0932
  close(r.positive, 0.0932, 1e-12);
});

test("bayesRule: the posterior of the rapid-test example is 48.927%", () => {
  // hand: .0456 / .0932 = 456 / 932 = 114 / 233 = 0.489270...
  close(M.bayesRule(0.048, 0.95, 0.95).posterior, 114 / 233, 1e-12);
  close(M.bayesRule(0.048, 0.95, 0.95).posterior, 0.48927, 5e-6);
});

test("bayesRule: sensitivity and specificity are not interchangeable", () => {
  // hand: prev .5, sens .8, spec .6 -> TP .4, FP .5 * .4 = .2, posterior .4 / .6 = 2/3
  close(M.bayesRule(0.5, 0.8, 0.6).posterior, 2 / 3, 1e-12);
  // hand: prev .5, sens .6, spec .8 -> TP .3, FP .1, posterior .3 / .4 = 3/4
  close(M.bayesRule(0.5, 0.6, 0.8).posterior, 3 / 4, 1e-12);
});

test("bayesRule: the four areas fill the box (invariant)", () => {
  for (const [p, se, sp] of [[0.048, 0.95, 0.95], [0.3, 0.7, 0.2], [0, 1, 1], [1, 0, 0]]) {
    const r = M.bayesRule(p, se, sp);
    close(r.truePos + r.falseNeg + r.falsePos + r.trueNeg, 1, 1e-12);
    close(r.truePos + r.falseNeg, p, 1e-12);
  }
});

test("bayesRule: boundaries", () => {
  // nobody is infected: a positive test is always a false positive
  assert.equal(M.bayesRule(0, 0.95, 0.95).posterior, 0);
  // everybody is infected
  assert.equal(M.bayesRule(1, 0.95, 0.95).posterior, 1);
  // a test without false positives: every positive is a true positive
  assert.equal(M.bayesRule(0.048, 0.95, 1).posterior, 1);
  // a test that says "positive" to half of each group carries no information:
  // hand: .2 * .5 / (.2 * .5 + .8 * .5) = .1 / .5 = .2 = the prior
  close(M.bayesRule(0.2, 0.5, 0.5).posterior, 0.2, 1e-12);
});

test("bayesRule: posterior is NaN when a positive test cannot occur", () => {
  // nobody infected and no false positives: P(E) = 0
  const r = M.bayesRule(0, 0.95, 1);
  assert.equal(r.positive, 0);
  assert.ok(Number.isNaN(r.posterior));
});

test("bayesRule: malformed input", () => {
  assert.throws(() => M.bayesRule(1.2, 0.95, 0.95), { name: "RangeError", message: "prevalence must be a number between 0 and 1" });
  assert.throws(() => M.bayesRule(0.048, -0.1, 0.95), { name: "RangeError", message: "sensitivity must be a number between 0 and 1" });
  assert.throws(() => M.bayesRule(0.048, 0.95, 95), { name: "RangeError", message: "specificity must be a number between 0 and 1" });
  assert.throws(() => M.bayesRule("0.048", 0.95, 0.95), { name: "TypeError", message: "prevalence must be a number between 0 and 1" });
  assert.throws(() => M.bayesRule(0.048, NaN, 0.95), { name: "TypeError", message: "sensitivity must be a number between 0 and 1" });
  assert.throws(() => M.bayesRule(0.048, 0.95), { name: "TypeError", message: "specificity must be a number between 0 and 1" });
});

test("naturalFrequencies: the rapid-test example for 1,000 people", () => {
  // hand: exact cells 45.6, 2.4, 47.6, 904.4. Rounded down: 45 + 2 + 47 + 904 = 998.
  // Two people are left; the largest remainders are .6 (true pos.) and .6 (false pos.).
  const f = M.naturalFrequencies(0.048, 0.95, 0.95, 1000);
  assert.deepEqual(
    { tp: f.truePos, fn: f.falseNeg, fp: f.falsePos, tn: f.trueNeg },
    { tp: 46, fn: 2, fp: 48, tn: 904 });
  assert.equal(f.infected, 48);     // 46 + 2
  assert.equal(f.healthy, 952);     // 48 + 904
  assert.equal(f.positives, 94);    // 46 + 48
  assert.equal(f.n, 1000);
});

test("naturalFrequencies: n defaults to 1,000", () => {
  assert.equal(M.naturalFrequencies(0.048, 0.95, 0.95).n, 1000);
  assert.equal(M.naturalFrequencies(0.048, 0.95, 0.95).truePos, 46);
});

test("naturalFrequencies: exact cells stay exact", () => {
  // hand: 10 people, prev .5, sens .8, spec .6 -> 4, 1, 2, 3
  const f = M.naturalFrequencies(0.5, 0.8, 0.6, 10);
  assert.deepEqual([f.truePos, f.falseNeg, f.falsePos, f.trueNeg], [4, 1, 2, 3]);
  // hand: 1000 * .1 * .5 = 50 exactly, although .1 * .5 * 1000 is not exact in floating point
  const g = M.naturalFrequencies(0.1, 0.5, 0.5, 1000);
  assert.deepEqual([g.truePos, g.falseNeg, g.falsePos, g.trueNeg], [50, 50, 450, 450]);
});

test("naturalFrequencies: the leftover goes to the largest remainder, not to the first cell", () => {
  // hand: 10 people, prev .5, sens .5, spec .86 -> exact 2.5, 2.5, 0.7, 4.3
  // rounded down 2 + 2 + 0 + 4 = 8, two left: .7 (false pos.) first, then the tie
  // .5 / .5 goes to the true positives by the stated order -> 3, 2, 1, 4
  const f = M.naturalFrequencies(0.5, 0.5, 0.86, 10);
  assert.deepEqual([f.truePos, f.falseNeg, f.falsePos, f.trueNeg], [3, 2, 1, 4]);
});

test("naturalFrequencies: a tie between the false positives and the false negatives goes to the false positives", () => {
  // hand: 10 people, prev .05, sens .25, spec .75
  // exact cells: TP .05*.25*10 = .125 ; FN .05*.75*10 = .375 ; FP .95*.25*10 = 2.375 ; TN .95*.75*10 = 7.125
  // rounded down 0 + 0 + 2 + 7 = 9, one person left; remainders .125, .375, .375, .125.
  // FP and FN tie at .375; the stated order (true pos., false pos., false neg., true neg.)
  // gives the person to the false positives -> TP 0, FN 0, FP 3, TN 7.
  // In floating point FN = .37500000000000006 and FP = .375 differ by noise, so this
  // also checks that the cells are rounded before the remainders are compared.
  const f = M.naturalFrequencies(0.05, 0.25, 0.75, 10);
  assert.deepEqual([f.truePos, f.falseNeg, f.falsePos, f.trueNeg], [0, 0, 3, 7]);
});

test("naturalFrequencies: counts are whole, non-negative and add up to n (invariant)", () => {
  const grid = [0, 0.001, 0.048, 0.137, 1 / 3, 0.5, 0.777, 0.999, 1];
  for (const n of [1, 7, 10, 1000]) for (const p of grid) for (const se of grid) for (const sp of grid) {
    const f = M.naturalFrequencies(p, se, sp, n);
    const cells = [f.truePos, f.falseNeg, f.falsePos, f.trueNeg];
    assert.ok(cells.every((c) => Number.isInteger(c) && c >= 0), `cells ${cells}`);
    assert.equal(cells.reduce((s, c) => s + c, 0), n, `p=${p} se=${se} sp=${sp} n=${n}`);
    // no cell is more than one person away from its exact value
    const r = M.bayesRule(p, se, sp);
    assert.ok(Math.abs(f.truePos - r.truePos * n) < 1 + 1e-9);
    assert.ok(Math.abs(f.trueNeg - r.trueNeg * n) < 1 + 1e-9);
  }
});

test("naturalFrequencies: malformed n", () => {
  assert.throws(() => M.naturalFrequencies(0.048, 0.95, 0.95, 0), { name: "RangeError", message: "n must be a positive integer" });
  assert.throws(() => M.naturalFrequencies(0.048, 0.95, 0.95, 99.5), { name: "RangeError", message: "n must be a positive integer" });
  assert.throws(() => M.naturalFrequencies(0.048, 0.95, 0.95, "1000"), { name: "RangeError", message: "n must be a positive integer" });
  assert.throws(() => M.naturalFrequencies(2, 0.95, 0.95, 1000), { name: "RangeError", message: "prevalence must be a number between 0 and 1" });
});

test("repeatTest: two positive tests in a row, checked with odds", () => {
  // independent route: posterior odds = prior odds * likelihood ratio.
  // prior .5 -> odds 1; LR = .9 / .1 = 9; odds 9 -> 9/10; odds 81 -> 81/82
  const s = M.repeatTest(0.5, 0.9, 0.9, 2);
  assert.equal(s.length, 3);
  assert.equal(s[0], 0.5);
  close(s[1], 9 / 10, 1e-12);
  close(s[2], 81 / 82, 1e-12);
});

test("repeatTest: the rapid-test example, second positive test", () => {
  // odds route: .048 / .952 = 6/119 ; LR = .95 / .05 = 19
  // after one test: odds 114/119 -> 114/233 = .48927
  // after two tests: odds 2166/119 -> 2166/2285 = .94792
  const s = M.repeatTest(0.048, 0.95, 0.95, 2);
  close(s[1], 114 / 233, 1e-12);
  close(s[2], 2166 / 2285, 1e-12);
});

test("repeatTest: k = 0 returns only the prior", () => {
  assert.deepEqual(M.repeatTest(0.048, 0.95, 0.95, 0), [0.048]);
});

test("repeatTest: malformed input", () => {
  assert.throws(() => M.repeatTest(0.048, 0.95, 0.95, -1), { name: "RangeError", message: "k must be a non-negative integer" });
  assert.throws(() => M.repeatTest(0.048, 0.95, 0.95, 1.5), { name: "RangeError", message: "k must be a non-negative integer" });
  assert.throws(() => M.repeatTest(0.048, 0.95, 0.95), { name: "RangeError", message: "k must be a non-negative integer" });
  assert.throws(() => M.repeatTest(-0.1, 0.95, 0.95, 0), { name: "RangeError", message: "prevalence must be a number between 0 and 1" });
});
