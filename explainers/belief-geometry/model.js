/* ===========================================================================
   The geometry of changing beliefs: the arithmetic, without any DOM.

   A population is a box with sides of length 1. The prevalence splits it
   into two columns (infected, not infected). Within the infected column the
   sensitivity cuts off the true positives, within the other column
   1 - specificity cuts off the false positives. The posterior is the share
   of the true positives among all positives.

     bayesRule(prevalence, sensitivity, specificity)   the four areas + posterior
     naturalFrequencies(prev, sens, spec, n)           whole people that add up to n
     repeatTest(prior, sens, spec, k)                  k positive tests in a row
   =========================================================================== */
(function (root) {
  "use strict";

  function prob(x, name) {
    if (typeof x !== "number" || Number.isNaN(x)) throw new TypeError(name + " must be a number between 0 and 1");
    if (x < 0 || x > 1) throw new RangeError(name + " must be a number between 0 and 1");
    return x;
  }

  /* Areas of the four rectangles and the posterior P(infected | positive).
     When a positive test cannot occur at all (positive === 0) the posterior
     is not defined and is returned as NaN. */
  function bayesRule(prevalence, sensitivity, specificity) {
    prob(prevalence, "prevalence"); prob(sensitivity, "sensitivity"); prob(specificity, "specificity");
    var truePos = prevalence * sensitivity;
    var falseNeg = prevalence * (1 - sensitivity);
    var falsePos = (1 - prevalence) * (1 - specificity);
    var trueNeg = (1 - prevalence) * specificity;
    var positive = truePos + falsePos;
    return {
      prevalence: prevalence, sensitivity: sensitivity, specificity: specificity,
      truePos: truePos, falseNeg: falseNeg, falsePos: falsePos, trueNeg: trueNeg,
      positive: positive,
      posterior: positive > 0 ? truePos / positive : NaN
    };
  }

  /* The four areas as whole people out of n. Each cell is rounded down and
     the people left over go to the cells with the largest remainders (ties in
     the order true positive, false positive, false negative, true negative),
     so the four counts always add up to n. */
  function naturalFrequencies(prevalence, sensitivity, specificity, n) {
    if (n === undefined) n = 1000;
    if (typeof n !== "number" || !Number.isInteger(n) || n < 1) throw new RangeError("n must be a positive integer");
    var r = bayesRule(prevalence, sensitivity, specificity);
    var keys = ["truePos", "falsePos", "falseNeg", "trueNeg"];
    var cells = keys.map(function (k, i) {
      var exact = Math.round(r[k] * n * 1e9) / 1e9;      /* 45.599999999999994 -> 45.6 */
      var whole = Math.floor(exact);
      return { key: k, order: i, whole: whole, rest: exact - whole };
    });
    var left = n - cells.reduce(function (s, c) { return s + c.whole; }, 0);
    cells.slice().sort(function (p, q) { return q.rest - p.rest || p.order - q.order; })
      .slice(0, left).forEach(function (c) { c.whole += 1; });
    var out = { n: n };
    cells.forEach(function (c) { out[c.key] = c.whole; });
    out.infected = out.truePos + out.falseNeg;
    out.healthy = out.falsePos + out.trueNeg;
    out.positives = out.truePos + out.falsePos;
    return out;
  }

  /* k positive tests in a row: the posterior of one test is the prior of the
     next. Returns k + 1 values, the first is the prior itself. */
  function repeatTest(prior, sensitivity, specificity, k) {
    if (typeof k !== "number" || !Number.isInteger(k) || k < 0) throw new RangeError("k must be a non-negative integer");
    prob(prior, "prevalence");
    var out = [prior], p = prior;
    for (var i = 0; i < k; i++) {
      p = bayesRule(p, sensitivity, specificity).posterior;
      out.push(p);
    }
    return out;
  }

  var API = { bayesRule: bayesRule, naturalFrequencies: naturalFrequencies, repeatTest: repeatTest };
  if (typeof module !== "undefined") module.exports = API; else root.BeliefGeometry = API;
})(typeof window !== "undefined" ? window : this);
