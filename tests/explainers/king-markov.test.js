// Tests for explainers/king-markov/model.js.
// Expected values come from the story itself (McElreath, 2020, chapter 9),
// from hand calculation, from a known-truth simulation with a fixed seed and
// a stated tolerance, or from invariants. None is the output of the code
// under test.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const K = require("../../explainers/king-markov/model.js");

const close = (actual, expected, tol, msg) =>
  assert.ok(Math.abs(actual - expected) <= tol,
    `${msg || "value"}: ${actual} is not within ${tol} of ${expected}`);
// a generator that hands out a fixed list of numbers
const fixed = (list) => { let i = 0; return () => list[i++]; };

/* ---------------------------------------------------------------- rng ---- */

test("mulberry32: values lie in [0, 1), are uniform, and repeat with the seed", () => {
  // Known truth: U(0, 1) has mean 1/2; n = 100,000 gives SE .0009, tolerance .005.
  const rng = K.mulberry32(1);
  const u = Array.from({ length: 100000 }, rng);
  assert.ok(u.every((x) => x >= 0 && x < 1));
  close(u.reduce((s, x) => s + x, 0) / u.length, 0.5, 0.005, "mean");
  const a = K.mulberry32(7), b = K.mulberry32(7), c = K.mulberry32(8);
  const sa = [a(), a(), a()];
  assert.deepEqual(sa, [b(), b(), b()]);
  assert.notDeepEqual(sa, [c(), c(), c()]);
  assert.throws(() => K.mulberry32(0.5), { name: "TypeError", message: "seed must be an integer" });
});

/* ----------------------------------------------------------- proposal ---- */

test("proposal: the neighbours on the ring", () => {
  // Ten islands numbered clockwise: from 5 clockwise is 6, counter-clockwise is 4.
  assert.equal(K.proposal(5, 1, 10), 6);
  assert.equal(K.proposal(5, -1, 10), 4);
  assert.equal(K.proposal(9, 1, 10), 10);
  assert.equal(K.proposal(2, -1, 10), 1);
});

test("proposal: the ring closes between island 10 and island 1", () => {
  assert.equal(K.proposal(10, 1, 10), 1);
  assert.equal(K.proposal(1, -1, 10), 10);
  // and for a ring of another size (the old deck used 7 islands)
  assert.equal(K.proposal(7, 1, 7), 1);
  assert.equal(K.proposal(1, -1, 7), 7);
});

test("proposal: malformed input is refused with a specific message", () => {
  assert.throws(() => K.proposal(0, 1, 10), { name: "RangeError", message: "current must be an integer between 1 and 10" });
  assert.throws(() => K.proposal(11, 1, 10), { name: "RangeError", message: "current must be an integer between 1 and 10" });
  assert.throws(() => K.proposal(2.5, 1, 10), { name: "RangeError", message: "current must be an integer between 1 and 10" });
  assert.throws(() => K.proposal(5, 0, 10), { name: "RangeError", message: "direction must be 1 (clockwise) or -1 (counter-clockwise)" });
  assert.throws(() => K.proposal(5, 2, 10), { name: "RangeError", message: "direction must be 1 (clockwise) or -1 (counter-clockwise)" });
  assert.throws(() => K.proposal(1, 1, 2), { name: "RangeError", message: "n must be an integer of at least 3" });
});

/* --------------------------------------------------------- acceptance ---- */

test("acceptProbability: shells divided by stones, and never more than 1", () => {
  // From the story: proposal 9, current 10: 9 shells, 10 stones, probability 9/10.
  assert.equal(K.acceptProbability(10, 9), 0.9);
  assert.equal(K.acceptProbability(10, 1), 0.1);   // from island 10 across to island 1
  assert.equal(K.acceptProbability(6, 4), 4 / 6);  // the example with 4 shells and 6 stones
  // A larger proposal is always accepted: exactly 1, not 4/3 or 10.
  assert.equal(K.acceptProbability(3, 4), 1);
  assert.equal(K.acceptProbability(1, 10), 1);
  assert.equal(K.acceptProbability(1, 2), 1);
  assert.equal(K.acceptProbability(5, 5), 1);      // boundary: equal populations
});

test("acceptProbability: populations must be positive", () => {
  assert.throws(() => K.acceptProbability(0, 3), { name: "RangeError", message: "populations must be positive numbers" });
  assert.throws(() => K.acceptProbability(3, -1), { name: "RangeError", message: "populations must be positive numbers" });
  assert.throws(() => K.acceptProbability("3", 2), { name: "RangeError", message: "populations must be positive numbers" });
});

/* ------------------------------------------------------------- target ---- */

test("targetProportions: population over total population", () => {
  // 1 + 2 + ... + 10 = 55. Island 10 gets 10/55, island 1 gets 1/55, island 4 gets 4/55.
  const t = K.targetProportions(10);
  assert.equal(t.length, 10);
  close(t[9], 10 / 55, 1e-12);
  close(t[0], 1 / 55, 1e-12);
  close(t[3], 4 / 55, 1e-12);
  close(t.reduce((s, x) => s + x, 0), 1, 1e-12, "sum");
  // three islands: 1/6, 2/6, 3/6
  assert.deepEqual(K.targetProportions(3).map((x) => Math.round(x * 1e6) / 1e6), [0.166667, 0.333333, 0.5]);
  assert.throws(() => K.targetProportions(0), { name: "RangeError", message: "n must be an integer of at least 3" });
});

/* --------------------------------------------------------------- state ---- */

test("createState: week 1 is spent on the starting island", () => {
  const s = K.createState(10, 10);
  assert.deepEqual(s, { n: 10, current: 10, weeks: 1, counts: [0, 0, 0, 0, 0, 0, 0, 0, 0, 1] });
  assert.deepEqual(K.createState(3, 2).counts, [0, 1, 0]);
  assert.throws(() => K.createState(10, 11), { name: "RangeError", message: "start must be an integer between 1 and 10" });
  assert.throws(() => K.createState(10, 0), { name: "RangeError", message: "start must be an integer between 1 and 10" });
});

/* ---------------------------------------------------------------- step ---- */

test("step: heads proposes clockwise, and a small draw from the bag moves the king", () => {
  // Coin .2 (below .5: heads, clockwise): from 10 the proposal is 1, probability 1/10.
  // Bag .05 is below .1, so he moves. Week 2 is spent on island 1.
  const r = K.step(K.createState(10, 10), fixed([0.2, 0.05]));
  assert.deepEqual(r.event, { week: 2, from: 10, direction: 1, proposal: 1, probability: 0.1, accepted: true, to: 1 });
  assert.deepEqual(r.state, { n: 10, current: 1, weeks: 2, counts: [1, 0, 0, 0, 0, 0, 0, 0, 0, 1] });
});

test("step: tails proposes counter-clockwise, and a large draw from the bag keeps him put", () => {
  // Coin .7 (tails): from 10 the proposal is 9, probability 9/10. Bag .95: he stays,
  // and island 10 has now had two weeks.
  const r = K.step(K.createState(10, 10), fixed([0.7, 0.95]));
  assert.deepEqual(r.event, { week: 2, from: 10, direction: -1, proposal: 9, probability: 0.9, accepted: false, to: 10 });
  assert.deepEqual(r.state, { n: 10, current: 10, weeks: 2, counts: [0, 0, 0, 0, 0, 0, 0, 0, 0, 2] });
});

test("step: a larger island is always accepted, whatever comes out of the bag", () => {
  // From 3, heads proposes 4: probability 1. Even the largest possible draw moves him.
  const r = K.step(K.createState(10, 3), fixed([0.1, 0.9999999]));
  assert.equal(r.event.probability, 1);
  assert.equal(r.event.accepted, true);
  assert.equal(r.state.current, 4);
});

test("step: the thresholds of the coin and of the bag", () => {
  // Coin: below .5 is heads (clockwise); exactly .5 is tails (counter-clockwise).
  assert.equal(K.step(K.createState(10, 5), fixed([0.4999, 0])).event.proposal, 6);
  assert.equal(K.step(K.createState(10, 5), fixed([0.5, 0])).event.proposal, 4);
  // Bag: he moves when the draw is below the probability. From 5 to 4 the
  // probability is .8: a draw of .7999 moves him, a draw of exactly .8 does not
  // (so that the chance of moving is exactly .8 for a draw from [0, 1)).
  assert.equal(K.step(K.createState(10, 5), fixed([0.5, 0.7999])).event.accepted, true);
  assert.equal(K.step(K.createState(10, 5), fixed([0.5, 0.8])).event.accepted, false);
});

test("step: the state passed in is left as it was", () => {
  const s = K.createState(10, 10);
  K.step(s, fixed([0.7, 0.1]));
  assert.deepEqual(s, { n: 10, current: 10, weeks: 1, counts: [0, 0, 0, 0, 0, 0, 0, 0, 0, 1] });
});

test("step and run: malformed input is refused with a specific message", () => {
  const s = K.createState(10, 10);
  assert.throws(() => K.step(null, K.mulberry32(1)), { name: "TypeError", message: "state must come from createState()" });
  assert.throws(() => K.step({ n: 10, current: 10 }, K.mulberry32(1)), { name: "TypeError", message: "state must come from createState()" });
  assert.throws(() => K.step({ n: 10, current: 12, weeks: 1, counts: s.counts }, K.mulberry32(1)),
    { name: "RangeError", message: "current must be an integer between 1 and 10" });
  assert.throws(() => K.step({ n: 10, current: 2, weeks: 1, counts: [1, 0] }, K.mulberry32(1)),
    { name: "RangeError", message: "counts must have one entry per island" });
  assert.throws(() => K.step(s), { name: "TypeError", message: "rng must be a function" });
  assert.throws(() => K.run(s, -1, K.mulberry32(1)), { name: "RangeError", message: "nWeeks must be a non-negative integer" });
  assert.throws(() => K.run(s, 1.5, K.mulberry32(1)), { name: "RangeError", message: "nWeeks must be a non-negative integer" });
  assert.throws(() => K.run(s, 10), { name: "TypeError", message: "rng must be a function" });
});

/* ----------------------------------------------------------------- run ---- */

test("run: a hand-traced route of three weeks", () => {
  // Start on 10 (week 1).
  // Week 2: coin .7 tails -> proposal 9, p = .9, bag .5 < .9 -> moves to 9.
  // Week 3: coin .7 tails -> proposal 8, p = 8/9 = .889, bag .9 -> stays on 9.
  // Week 4: coin .2 heads -> proposal 10, p = 1, bag .99 -> moves to 10.
  const r = K.run(K.createState(10, 10), 3, fixed([0.7, 0.5, 0.7, 0.9, 0.2, 0.99]));
  assert.deepEqual(r.positions, [9, 9, 10]);
  assert.deepEqual(r.state, { n: 10, current: 10, weeks: 4, counts: [0, 0, 0, 0, 0, 0, 0, 0, 2, 2] });
  assert.deepEqual(r.lastEvent, { week: 4, from: 9, direction: 1, proposal: 10, probability: 1, accepted: true, to: 10 });
});

test("run: zero weeks changes nothing", () => {
  const s = K.createState(10, 10);
  const r = K.run(s, 0, K.mulberry32(1));
  assert.deepEqual(r.state, s);
  assert.deepEqual(r.positions, []);
  assert.equal(r.lastEvent, null);
  assert.notEqual(r.state.counts, s.counts);   // a copy, not the same array
});

test("run: every week the king moves one step on the ring or not at all", () => {
  // Invariant of the algorithm, checked on 20,000 weeks. On a ring of 10 the
  // distance between consecutive islands is 0, 1, or 9 (between 10 and 1).
  const r = K.run(K.createState(10, 10), 20000, K.mulberry32(3));
  let prev = 10, moved = 0, crossed = 0;
  for (const p of r.positions) {
    const d = Math.abs(p - prev);
    assert.ok(d === 0 || d === 1 || d === 9, `jump from ${prev} to ${p}`);
    assert.ok(p >= 1 && p <= 10);
    if (d > 0) moved++;
    if (d === 9) crossed++;
    prev = p;
  }
  assert.ok(moved > 0 && crossed > 0);         // he does travel, and does cross between 10 and 1
});

test("run: the visit counts add up to the weeks and match the route", () => {
  // Invariants: counts sum to weeks; counts equal a tally of the positions
  // plus the first week on the starting island.
  const r = K.run(K.createState(10, 10), 5000, K.mulberry32(8));
  assert.equal(r.state.weeks, 5001);
  assert.equal(r.state.counts.reduce((s, c) => s + c, 0), 5001);
  const tally = new Array(10).fill(0);
  tally[9] = 1;
  for (const p of r.positions) tally[p - 1]++;
  assert.deepEqual(r.state.counts, tally);
  assert.equal(r.state.current, r.positions[r.positions.length - 1]);
});

test("run: the same seed gives the same route, in one go or week by week", () => {
  // Invariant: run() is the same as repeated step().
  const whole = K.run(K.createState(10, 10), 300, K.mulberry32(21));
  let s = K.createState(10, 10);
  const rng = K.mulberry32(21), route = [];
  for (let i = 0; i < 300; i++) { const r = K.step(s, rng); s = r.state; route.push(r.event.to); }
  assert.deepEqual(route, whole.positions);
  assert.deepEqual(s, whole.state);
});

test("known truth: after 200,000 weeks each island has its share of i/55", () => {
  // The Metropolis algorithm visits island i in proportion to its population.
  // Tolerance .01 on every share, as set in the specification of the explainer.
  const r = K.run(K.createState(10, 10), 200000, K.mulberry32(2020));
  const shares = K.shares(r.state);
  for (let i = 1; i <= 10; i++) close(shares[i - 1], i / 55, 0.01, "island " + i);
  // the largest island is visited about ten times as often as the smallest
  close(shares[9] / shares[0], 10, 1.5, "ratio of island 10 to island 1");
});

test("known truth: the same holds for a ring of 7 islands started on island 4", () => {
  // The version in the old deck: 7 islands, start on 4, target i/28.
  const r = K.run(K.createState(7, 4), 200000, K.mulberry32(7));
  const shares = K.shares(r.state);
  for (let i = 1; i <= 7; i++) close(shares[i - 1], i / 28, 0.01, "island " + i);
});

test("shares: counts divided by weeks", () => {
  // 1 week on island 1, 3 weeks on island 3, 4 weeks in all: 1/4, 0, 3/4.
  assert.deepEqual(K.shares({ n: 3, current: 3, weeks: 4, counts: [1, 0, 3] }), [0.25, 0, 0.75]);
  assert.deepEqual(K.shares(K.createState(4, 2)), [0, 1, 0, 0]);
  assert.throws(() => K.shares(undefined), { name: "TypeError", message: "state must come from createState()" });
});

/* ------------------------------------------------------------ describe ---- */

test("describe: the week in words", () => {
  // Written out by hand from the story: shells for the proposal, stones for the current island.
  assert.equal(
    K.describe({ week: 2, from: 10, direction: -1, proposal: 9, probability: 0.9, accepted: true, to: 9 }),
    "Proposal: island 9 (counter-clockwise). 9 shells, 10 stones: move with probability 9/10. He moves.");
  assert.equal(
    K.describe({ week: 2, from: 10, direction: 1, proposal: 1, probability: 0.1, accepted: false, to: 10 }),
    "Proposal: island 1 (clockwise). 1 shell, 10 stones: move with probability 1/10. He stays.");
  assert.equal(
    K.describe({ week: 9, from: 3, direction: 1, proposal: 4, probability: 1, accepted: true, to: 4 }),
    "Proposal: island 4 (clockwise). 4 shells, 3 stones: more shells than stones, so he always moves. He moves.");
  assert.equal(
    K.describe({ week: 5, from: 1, direction: 1, proposal: 2, probability: 1, accepted: true, to: 2 }),
    "Proposal: island 2 (clockwise). 2 shells, 1 stone: more shells than stones, so he always moves. He moves.");
  assert.throws(() => K.describe(null), { name: "TypeError", message: "event must come from step()" });
});

test("describe: works on what step() returns", () => {
  // End to end: one week from island 10 with a tails coin and a draw of .5.
  const r = K.step(K.createState(10, 10), fixed([0.9, 0.5]));
  assert.equal(K.describe(r.event),
    "Proposal: island 9 (counter-clockwise). 9 shells, 10 stones: move with probability 9/10. He moves.");
});
