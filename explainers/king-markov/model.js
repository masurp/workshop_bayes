/* ============================================================================
   King Markov and the Metropolis algorithm (McElreath, 2020, chapter 9):
   the logic, without any DOM.

   Loaded by index.html (as window.KingMarkovModel) and by Node for the tests
   (tests/explainers/king-markov.test.js).

   n islands lie on a ring and are numbered clockwise; island i has relative
   population i. A state is { n, current, weeks, counts }: the island the king
   is on, the number of weeks that have passed (the first week counts), and
   counts[i - 1] = weeks spent on island i. counts always sums to weeks.

   Everything random takes the generator as an argument: rng is a function
   that returns a number in [0, 1). One week uses two numbers: the coin
   (below .5 is heads, clockwise) and the draw from the bag (the king moves
   when it is below the acceptance probability).
   ========================================================================= */
(function (root) {
  "use strict";

  /* Seeded generator (mulberry32): same seed, same sequence, values in [0, 1). */
  function mulberry32(seed) {
    if (typeof seed !== "number" || !Number.isInteger(seed)) {
      throw new TypeError("seed must be an integer");
    }
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function checkN(n) {
    if (typeof n !== "number" || !Number.isInteger(n) || n < 3) {
      throw new RangeError("n must be an integer of at least 3");
    }
  }
  function checkIsland(i, n, name) {
    if (typeof i !== "number" || !Number.isInteger(i) || i < 1 || i > n) {
      throw new RangeError(name + " must be an integer between 1 and " + n);
    }
  }
  function checkRng(rng) {
    if (typeof rng !== "function") throw new TypeError("rng must be a function");
  }
  function checkState(state) {
    if (!state || typeof state !== "object" || !Array.isArray(state.counts)) {
      throw new TypeError("state must come from createState()");
    }
    checkN(state.n);
    checkIsland(state.current, state.n, "current");
    if (state.counts.length !== state.n) {
      throw new RangeError("counts must have one entry per island");
    }
  }

  /* The neighbour the coin nominates: direction +1 is clockwise (one island
     up, and from island n on to island 1), -1 is counter-clockwise. */
  function proposal(current, direction, n) {
    checkN(n);
    checkIsland(current, n, "current");
    if (direction !== 1 && direction !== -1) {
      throw new RangeError("direction must be 1 (clockwise) or -1 (counter-clockwise)");
    }
    var p = current + direction;
    if (p < 1) p = n;
    if (p > n) p = 1;
    return p;
  }

  /* Probability of moving: shells / stones, and certain when there are at
     least as many shells (population of the proposal) as stones (current). */
  function acceptProbability(current, proposed) {
    if (!(typeof current === "number" && current > 0) || !(typeof proposed === "number" && proposed > 0)) {
      throw new RangeError("populations must be positive numbers");
    }
    return Math.min(1, proposed / current);
  }

  /* The share of his time the king owes each island: i / (1 + 2 + ... + n). */
  function targetProportions(n) {
    checkN(n);
    var total = n * (n + 1) / 2, out = new Array(n);
    for (var i = 1; i <= n; i++) out[i - 1] = i / total;
    return out;
  }

  /* Week 1: the king is on island `start`. */
  function createState(n, start) {
    checkN(n);
    checkIsland(start, n, "start");
    var counts = new Array(n);
    for (var i = 0; i < n; i++) counts[i] = 0;
    counts[start - 1] = 1;
    return { n: n, current: start, weeks: 1, counts: counts };
  }

  /* The same step, in place. Used by step() and run() on their own copies. */
  function advance(s, rng) {
    var direction = rng() < 0.5 ? 1 : -1;
    var prop = proposal(s.current, direction, s.n);
    var prob = acceptProbability(s.current, prop);
    var accepted = rng() < prob;
    var from = s.current;
    if (accepted) s.current = prop;
    s.weeks += 1;
    s.counts[s.current - 1] += 1;
    return { week: s.weeks, from: from, direction: direction, proposal: prop,
             probability: prob, accepted: accepted, to: s.current };
  }

  function copy(state) {
    return { n: state.n, current: state.current, weeks: state.weeks, counts: state.counts.slice() };
  }

  /* One week: coin, comparison, move or stay. Returns the new state and what
     happened; the state passed in is left as it was. */
  function step(state, rng) {
    checkState(state); checkRng(rng);
    var s = copy(state);
    var event = advance(s, rng);
    return { state: s, event: event };
  }

  /* nWeeks further weeks. positions[k] is the island of the k-th new week. */
  function run(state, nWeeks, rng) {
    checkState(state); checkRng(rng);
    if (typeof nWeeks !== "number" || !Number.isInteger(nWeeks) || nWeeks < 0) {
      throw new RangeError("nWeeks must be a non-negative integer");
    }
    var s = copy(state), positions = new Array(nWeeks), last = null;
    for (var k = 0; k < nWeeks; k++) {
      last = advance(s, rng);
      positions[k] = s.current;
    }
    return { state: s, positions: positions, lastEvent: last };
  }

  /* Share of the weeks so far that the king spent on each island. */
  function shares(state) {
    checkState(state);
    return state.counts.map(function (c) { return c / state.weeks; });
  }

  function plural(k, word) { return k + " " + word + (k === 1 ? "" : "s"); }

  /* The three sub-steps of a week in words. Shells stand for the proposal
     island, stones for the current one. */
  function describe(event) {
    if (!event || typeof event !== "object" || typeof event.proposal !== "number") {
      throw new TypeError("event must come from step()");
    }
    var side = event.direction === 1 ? "clockwise" : "counter-clockwise";
    var text = "Proposal: island " + event.proposal + " (" + side + "). " +
               plural(event.proposal, "shell") + ", " + plural(event.from, "stone") + ": ";
    if (event.proposal > event.from) {
      text += "more shells than stones, so he always moves. ";
    } else {
      text += "move with probability " + event.proposal + "/" + event.from + ". ";
    }
    text += event.accepted ? "He moves." : "He stays.";
    return text;
  }

  var API = {
    mulberry32: mulberry32,
    proposal: proposal,
    acceptProbability: acceptProbability,
    targetProportions: targetProportions,
    createState: createState,
    step: step,
    run: run,
    shares: shares,
    describe: describe
  };
  if (typeof module !== "undefined") module.exports = API; else root.KingMarkovModel = API;
})(typeof self !== "undefined" ? self : this);
