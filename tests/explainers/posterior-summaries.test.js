// Tests for explainers/posterior-summaries/model.js
// Expected values: textbook values of the normal distribution, hand
// calculations on tiny grids (arithmetic in the comments), and invariants.
const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../../explainers/posterior-summaries/model.js");

const close = (a, b, tol, msg) =>
  assert.ok(Math.abs(a - b) <= tol, `${msg || ""} got ${a}, expected ${b} +/- ${tol}`);

// standard normal on a grid with step .001; interval limits are grid points,
// so they are exact up to one step: tolerance .002
const G = M.makeGrid(-8, 8, 16001);
const STEP_TOL = 0.002;
const normal = (mu, sd) => M.normalise(G, G.map((x) => M.normalPdf(x, mu, sd)));
const Z = normal(0, 1);

// numeric mean and SD of a density on the grid (plain Riemann sum, written
// here independently of the model's own integration)
function moments(grid, dens) {
  const h = grid[1] - grid[0];
  let m0 = 0, m1 = 0, m2 = 0;
  grid.forEach((x, i) => { m0 += dens[i] * h; m1 += x * dens[i] * h; m2 += x * x * dens[i] * h; });
  const mean = m1 / m0;
  return { mean, sd: Math.sqrt(m2 / m0 - mean * mean) };
}

/* ---------- grid and densities ---------- */

test("makeGrid: equally spaced, ends included", () => {
  // by hand: 0 to 1 in 5 points -> step .25
  assert.deepEqual(M.makeGrid(0, 1, 5), [0, 0.25, 0.5, 0.75, 1]);
  assert.throws(() => M.makeGrid(1, 1, 5), /grid needs lo < hi/);
  assert.throws(() => M.makeGrid(2, 1, 5), /grid needs lo < hi/);
  assert.throws(() => M.makeGrid(0, 1, 1), /grid needs at least 2 points/);
});

test("normalPdf: textbook values", () => {
  // phi(0) = .39894, phi(1) = .24197; N(2, .5) at its mean: .39894 / .5 = .79788
  close(M.normalPdf(0, 0, 1), 0.39894, 1e-5);
  close(M.normalPdf(1, 0, 1), 0.24197, 1e-5);
  close(M.normalPdf(2, 2, 0.5), 0.79788, 1e-5);
  assert.throws(() => M.normalPdf(0, 0, 0), /sd must be a positive number/);
});

test("normalise: divides by the trapezoid integral", () => {
  // density 1, 1, 1 on 0, 1, 2: integral 2 -> .5 each
  assert.deepEqual(M.normalise([0, 1, 2], [1, 1, 1]), [0.5, 0.5, 0.5]);
  // triangle 0, 2, 0 on 0, 1, 2: integral 1 + 1 = 2 -> 0, 1, 0
  assert.deepEqual(M.normalise([0, 1, 2], [0, 2, 0]), [0, 1, 0]);
});

test("normalise: unhappy paths", () => {
  assert.throws(() => M.normalise([0, 1, 2], [0, 0, 0]), /density has no mass on the grid/);
  assert.throws(() => M.normalise([0, 1, 2], [1, 1]), /grid and density must have the same length/);
  assert.throws(() => M.normalise([0, 1, 2], [1, -1, 1]), /density must be finite and not negative/);
  assert.throws(() => M.normalise([0, 1, 2], [1, NaN, 1]), /density must be finite and not negative/);
  assert.throws(() => M.normalise([0], [1]), /grid and density need at least 2 points/);
});

test("mixturePdf: weighted sum of normals", () => {
  // .5 * phi(0) + .5 * phi(2) = .5 * .39894 + .5 * .05399 = .22647 (textbook phi values)
  close(M.mixturePdf(0, [{ w: 0.5, mu: 0, sd: 1 }, { w: 0.5, mu: 2, sd: 1 }]), 0.22647, 1e-5);
});

test("skewedPdf: mean, SD and mode of the shifted gamma", () => {
  // specification: mean = loc, SD = spread. Gamma(shape 3) has its mode at
  // 2 * scale and its mean at 3 * scale, so the mode lies one scale
  // (= SD / sqrt(3)) below the mean: 0.4 - 0.2 / 1.7321 = 0.2845
  const d = G.map((x) => M.skewedPdf(x, 0.4, 0.2));
  const m = moments(G, d);
  close(m.mean, 0.4, 1e-3);
  close(m.sd, 0.2, 1e-3);
  let best = 0;
  d.forEach((v, i) => { if (v > d[best]) best = i; });
  close(G[best], 0.2845, 0.0015);
  assert.equal(M.skewedPdf(-5, 0.4, 0.2), 0);   // below the shift there is no mass
  assert.throws(() => M.skewedPdf(0, 0, -1), /sd must be a positive number/);
});

test("bimodal shape: mean and SD as requested, 60% of the mass in the lower hump", () => {
  // specification: mixture mean = loc, overall SD = spread, weights .6 / .4
  const comp = M.bimodalComponents(0.4, 0.1);
  const d = G.map((x) => M.mixturePdf(x, comp));
  const m = moments(G, d);
  close(m.mean, 0.4, 1e-3);
  close(m.sd, 0.1, 1e-3);
  assert.ok(comp[0].mu < 0.4 && comp[1].mu > 0.4);
  // the humps are 6.5 component SDs apart
  close((comp[1].mu - comp[0].mu) / comp[0].sd, 6.5, 1e-9);
  // Mass below the midpoint between the humps, 3.25 SDs from either one,
  // with the textbook value Phi(3.25) = .99942:
  // .6 * .99942 + .4 * (1 - .99942) = .59965 + .00023 = .59988
  const mid = (comp[0].mu + comp[1].mu) / 2;
  close(M.massBetween(G, M.normalise(G, d), -8, mid), 0.59988, 2e-4);
  assert.throws(() => M.bimodalComponents(0, 0), /sd must be a positive number/);
});

test("shapeDensity: three shapes, each integrating to 1, unknown shape rejected", () => {
  for (const s of M.SHAPES) {
    const d = M.shapeDensity(s, G, 0.4, 0.1);
    close(M.massBetween(G, d, -8, 8), 1, 1e-9, s);
    close(moments(G, d).mean, 0.4, 1e-3, s);
  }
  assert.throws(() => M.shapeDensity("round", G, 0, 1), /unknown shape: round/);
});

test("shapeDensity: the returned density itself integrates to 1 (not only its shares)", () => {
  // Invariant: "normalised on that grid". A plain Riemann sum of density * step
  // (step .001) must give 1; massBetween divides by the total, so it could not
  // reveal an unnormalised density.
  const h = G[1] - G[0];
  for (const s of M.SHAPES) {
    const d = M.shapeDensity(s, G, 0.4, 0.1);
    close(d.reduce((acc, v) => acc + v * h, 0), 1, 1e-6, s);
  }
});

/* ---------- HDI ---------- */

test("hdi: water level on a 5-point grid, by hand", () => {
  // grid 0..4, density 3, 1, 0.5, 1.5, 4 (sum 10) -> cell masses
  // .30, .10, .05, .15, .40. Taken in order of height: x=4 (.40), x=0 (.70),
  // x=3 (.85), x=1 (.95), x=2 (1.00).
  const g = [0, 1, 2, 3, 4], d = [3, 1, 0.5, 1.5, 4];
  // 80%: .40 + .30 = .70 is not enough, + .15 = .85 -> cells 0, 3, 4
  assert.deepEqual(M.hdi(g, d, 0.8), [[0, 0], [3, 4]]);
  // 70%: reached exactly by cells 4 and 0 (boundary)
  assert.deepEqual(M.hdi(g, d, 0.7), [[0, 0], [4, 4]]);
  // 40%: the highest cell alone
  assert.deepEqual(M.hdi(g, d, 0.4), [[4, 4]]);
  // 90%: .85 is not enough, + .10 = .95 -> cells 0, 1, 3, 4
  assert.deepEqual(M.hdi(g, d, 0.9), [[0, 1], [3, 4]]);
  // 96%: every cell -> one interval
  assert.deepEqual(M.hdi(g, d, 0.96), [[0, 4]]);
});

test("hdi: standard normal, 95% is +/- 1.960 and equals the ETI", () => {
  // textbook: z(.975) = 1.960
  const h = M.hdi(G, Z, 0.95);
  assert.equal(h.length, 1);
  close(h[0][0], -1.96, STEP_TOL);
  close(h[0][1], 1.96, STEP_TOL);
  const e = M.eti(G, Z, 0.95);
  close(e[0], h[0][0], STEP_TOL);
  close(e[1], h[0][1], STEP_TOL);
});

test("hdi: standard normal, 50% is +/- 0.674", () => {
  // textbook: z(.75) = 0.6745
  const h = M.hdi(G, Z, 0.5);
  assert.equal(h.length, 1);
  close(h[0][0], -0.6745, STEP_TOL);
  close(h[0][1], 0.6745, STEP_TOL);
});

test("hdi: follows location and scale", () => {
  // N(0.4, 0.1): 0.4 +/- 1.96 * 0.1 = 0.204 to 0.596
  const h = M.hdi(G, normal(0.4, 0.1), 0.95);
  close(h[0][0], 0.204, STEP_TOL);
  close(h[0][1], 0.596, STEP_TOL);
});

test("hdi: two separated humps give two intervals", () => {
  // .5 N(-3, 1) + .5 N(3, 1). The humps do not overlap to any relevant
  // degree (the other hump contributes less than .0001 beyond 4 SD), so each
  // interval is the 95% interval of its own hump: -3 +/- 1.96 and 3 +/- 1.96.
  const d = M.normalise(G, G.map((x) => M.mixturePdf(x, [{ w: 0.5, mu: -3, sd: 1 }, { w: 0.5, mu: 3, sd: 1 }])));
  const h = M.hdi(G, d, 0.95);
  assert.equal(h.length, 2);
  close(h[0][0], -4.96, 0.01);
  close(h[0][1], -1.04, 0.01);
  close(h[1][0], 1.04, 0.01);
  close(h[1][1], 4.96, 0.01);
  // symmetry
  close(h[0][0], -h[1][1], STEP_TOL);
  // the ETI is one interval and covers the empty valley
  const e = M.eti(G, d, 0.95);
  assert.ok(e[0] < -1.04 && e[1] > 1.04);
});

test("hdi: the bimodal shape of the explainer splits at 95%", () => {
  const h = M.hdi(G, M.shapeDensity("bimodal", G, 0.4, 0.1), 0.95);
  assert.equal(h.length, 2);
  assert.ok(h[0][1] < 0.4 && h[1][0] > 0.4);
});

test("hdi: for a right-skewed posterior it sits left of the ETI and is narrower", () => {
  // property of the HDI: it is the narrowest region with the given mass, and
  // with a long right tail it reaches further into the steep left side
  const d = M.shapeDensity("skewed", G, 0.4, 0.2);
  const h = M.hdi(G, d, 0.95), e = M.eti(G, d, 0.95);
  assert.equal(h.length, 1);
  assert.ok(h[0][0] < e[0] - 0.01);
  assert.ok(h[0][1] < e[1] - 0.01);
  assert.ok(h[0][1] - h[0][0] < e[1] - e[0]);
  close(M.massBetween(G, d, h[0][0], h[0][1]), 0.95, 0.002);
});

test("hdi and eti: mass outside (0, 1) and malformed input", () => {
  for (const m of [0, 1, 1.2, -0.1, NaN]) {
    assert.throws(() => M.hdi(G, Z, m), /mass must lie strictly between 0 and 1/);
    assert.throws(() => M.eti(G, Z, m), /mass must lie strictly between 0 and 1/);
  }
  assert.throws(() => M.hdi([0, 1], [1], 0.5), /grid and density must have the same length/);
  assert.throws(() => M.hdi([0, 1, 2], [0, 0, 0], 0.5), /density has no mass on the grid/);
  assert.throws(() => M.eti([0, 1, 2], [0, 0, 0], 0.5), /density has no mass on the grid/);
});

/* ---------- ETI ---------- */

test("eti: uniform density by hand", () => {
  // flat density on 0..1: the 95% ETI cuts 2.5% on either side: .025 to .975;
  // 50%: .25 to .75
  const g = M.makeGrid(0, 1, 11), d = g.map(() => 1);
  const e = M.eti(g, d, 0.95);
  close(e[0], 0.025, 1e-9);
  close(e[1], 0.975, 1e-9);
  const e2 = M.eti(g, d, 0.5);
  close(e2[0], 0.25, 1e-9);
  close(e2[1], 0.75, 1e-9);
});

test("quantile: inverse of the cumulative integral, smallest x with F(x) >= p", () => {
  // grid 0..3, density 1, 0, 0, 1: trapezoid cells .5, 0, .5, so F = 0, .5, .5, 1 (total 1).
  // F(x) reaches .5 first at x = 1, the left end of the empty gap (definition: inf{x: F(x) >= p}).
  const g = [0, 1, 2, 3], d = [1, 0, 0, 1];
  close(M.quantile(g, d, 0.5), 1, 1e-12);
  // inside a cell F is interpolated linearly between its grid values (the documented rule;
  // the exact trapezoid inverse would give .5 here, the difference is O(step)):
  // F(0) = 0, F(1) = .5, so F = .375 lies 3/4 of the way -> x = .75
  close(M.quantile(g, d, 0.375), 0.75, 1e-12);
  // flat density: F(x) = x / 3 on 0..3 -> quantile(.9) = 2.7
  close(M.quantile([0, 1, 2, 3], [1, 1, 1, 1], 0.9), 2.7, 1e-12);
});

/* ---------- mass ---------- */

test("massBetween: textbook areas of the standard normal", () => {
  close(M.massBetween(G, Z, -1, 1), 0.6827, 1e-4);
  close(M.massBetween(G, Z, -1.96, 1.96), 0.95, 1e-4);
  close(M.massBetween(G, Z, -8, 0), 0.5, 1e-6);
  close(M.massBetween(G, Z, -8, 8), 1, 1e-12);
  assert.equal(M.massBetween(G, Z, 0.3, 0.3), 0);            // boundary: empty range
  close(M.massBetween(G, Z, -100, 100), 1, 1e-12);           // beyond the grid
});

test("massBetween: between grid points, by hand", () => {
  // flat density .5 on 0, 1, 2: mass from .25 to 1.5 = 1.25 * .5 = .625
  close(M.massBetween([0, 1, 2], [0.5, 0.5, 0.5], 0.25, 1.5), 0.625, 1e-12);
  // triangle 0, 1, 0 on 0, 1, 2: area up to .5 is .5 * .5 * .5 = .125
  close(M.massBetween([0, 1, 2], [0, 1, 0], 0, 0.5), 0.125, 1e-12);
});

test("massBetween: a limit one floating-point step below the last grid point", () => {
  // grid 0, 1/3, 2/3, 1 with density 1 (area 1). The limit 0.9999999999999999 is below
  // the last point, so the share is 1 up to 1e-15 (not NaN from indexing past the grid).
  const g = M.makeGrid(0, 1, 4), d = [1, 1, 1, 1];
  close(M.massBetween(g, d, 0, 0.9999999999999999), 1, 1e-12);
});

test("massBetween: limits in the wrong order", () => {
  assert.throws(() => M.massBetween(G, Z, 1, -1), /limits are in the wrong order: 1 is above -1/);
  assert.throws(() => M.massBetween(G, Z, NaN, 1), /limits must be finite numbers/);
});

/* ---------- probability of direction ---------- */

test("pd: 50% when centred on the null value", () => {
  close(M.pd(G, Z).pd, 0.5, 1e-6);
  close(M.pd(G, normal(0.7, 0.3), 0.7).pd, 0.5, 1e-6);
});

test("pd: N(1.645, 1) is 95% positive, N(-1.645, 1) is 95% negative", () => {
  // textbook: z(.95) = 1.645
  const up = M.pd(G, normal(1.645, 1));
  close(up.pd, 0.95, 1e-4);
  assert.equal(up.direction, "positive");
  const down = M.pd(G, normal(-1.645, 1));
  close(down.pd, 0.95, 1e-4);
  assert.equal(down.direction, "negative");
  // another null value: N(0,1) against 1.96 -> 97.5% below
  const other = M.pd(G, Z, 1.96);
  close(other.pd, 0.975, 1e-4);
  assert.equal(other.direction, "negative");
  assert.throws(() => M.pd(G, Z, NaN), /null value must be a finite number/);
});

test("pd: a null value outside the grid puts all mass on one side", () => {
  // N(0, 1) lies completely above -100 and completely below 100 (grid is -8..8)
  const lowNull = M.pd(G, Z, -100), highNull = M.pd(G, Z, 100);
  close(lowNull.pd, 1, 1e-12);
  assert.equal(lowNull.direction, "positive");
  close(highNull.pd, 1, 1e-12);
  assert.equal(highNull.direction, "negative");
});

test("pFromPd: p = 2 * (1 - pd)", () => {
  // by hand: pd .975 -> 2 * .025 = .05; pd .5 -> 1; pd 1 -> 0
  close(M.pFromPd(0.975), 0.05, 1e-12);
  assert.equal(M.pFromPd(0.5), 1);
  assert.equal(M.pFromPd(1), 0);
  assert.throws(() => M.pFromPd(0.4), /pd must lie between 0.5 and 1/);
  assert.throws(() => M.pFromPd(1.1), /pd must lie between 0.5 and 1/);
});

/* ---------- ROPE ---------- */

test("ropeDecision: three hand-built cases after Kruschke (2018)", () => {
  // HDI .20 to .60, ROPE -.1 to .1: no overlap -> reject the null value
  assert.equal(M.ropeDecision([[0.2, 0.6]], -0.1, 0.1), "reject");
  // HDI -.05 to .08 lies completely inside the ROPE -> accept
  assert.equal(M.ropeDecision([[-0.05, 0.08]], -0.1, 0.1), "accept");
  // HDI .05 to .45 overlaps the ROPE in part -> undecided
  assert.equal(M.ropeDecision([[0.05, 0.45]], -0.1, 0.1), "undecided");
  // HDI on the other side
  assert.equal(M.ropeDecision([[-0.6, -0.2]], -0.1, 0.1), "reject");
  // HDI wider than the ROPE on both sides
  assert.equal(M.ropeDecision([[-0.3, 0.3]], -0.1, 0.1), "undecided");
});

test("ropeDecision: boundaries and an HDI in two parts", () => {
  // limits that touch count as overlap
  assert.equal(M.ropeDecision([[0.1, 0.6]], -0.1, 0.1), "undecided");
  // HDI equal to the ROPE is inside it
  assert.equal(M.ropeDecision([[-0.1, 0.1]], -0.1, 0.1), "accept");
  // two parts on either side of the ROPE: no overlap
  assert.equal(M.ropeDecision([[-0.5, -0.2], [0.2, 0.5]], -0.1, 0.1), "reject");
  // one part inside, one outside
  assert.equal(M.ropeDecision([[-0.05, 0.05], [0.3, 0.5]], -0.1, 0.1), "undecided");
  // both parts inside
  assert.equal(M.ropeDecision([[-0.08, -0.02], [0.02, 0.08]], -0.1, 0.1), "accept");
});

test("ropeDecision: unhappy paths", () => {
  assert.throws(() => M.ropeDecision([[0, 1]], 0.1, -0.1), /limits are in the wrong order: 0.1 is above -0.1/);
  assert.throws(() => M.ropeDecision([], -0.1, 0.1), /ropeDecision needs at least one interval/);
  assert.throws(() => M.ropeDecision([[0, 1]], NaN, 0.1), /limits must be finite numbers/);
});

test("shareInRope: share of the HDI inside the ROPE", () => {
  // N(0,1), 95% HDI -1.96 to 1.96, ROPE -1 to 1: .6827 / .95 = .7186
  close(M.shareInRope(G, Z, [[-1.96, 1.96]], -1, 1), 0.7186, 1e-3);
  // ROPE covers the whole HDI -> 1; ROPE beside the HDI -> 0
  assert.equal(M.shareInRope(G, Z, [[-1.96, 1.96]], -3, 3), 1);
  assert.equal(M.shareInRope(G, Z, [[-1.96, 1.96]], 2, 3), 0);
  // half of a symmetric interval
  close(M.shareInRope(G, Z, [[-1.96, 1.96]], 0, 5), 0.5, 1e-6);
  // two parts: ROPE covers only the lower one of two mirror-image parts -> 1/2
  close(M.shareInRope(G, Z, [[-2, -1], [1, 2]], -2.5, 0), 0.5, 1e-6);
  assert.throws(() => M.shareInRope(G, Z, [[-1, 1]], 1, -1), /limits are in the wrong order/);
  assert.throws(() => M.shareInRope(G, Z, [], -1, 1), /the intervals hold no mass/);
});

test("inIntervals: closed intervals", () => {
  assert.equal(M.inIntervals([[0.2, 0.6]], 0), false);
  assert.equal(M.inIntervals([[0.2, 0.6]], 0.4), true);
  assert.equal(M.inIntervals([[0.2, 0.6]], 0.2), true);     // boundary
  assert.equal(M.inIntervals([[0.2, 0.6]], 0.6), true);     // boundary
  assert.equal(M.inIntervals([[-1, 0], [2, 3]], 1), false); // in the gap
  assert.equal(M.inIntervals([[-1, 0], [2, 3]], 2.5), true);
});

/* ---------- through the real entry points, as the page uses them ---------- */

test("end to end: the default posterior Normal(0.40, 0.10)", () => {
  // by the normal distribution: HDI .204 to .596; ROPE -.1 to .1 lies
  // outside -> reject; z = 4 -> pd = .99997, p = 2 * (1 - pd) = .00006
  const g = M.makeGrid(-2.5, 3, 2201);
  const d = M.shapeDensity("symmetric", g, 0.4, 0.1);
  const h = M.hdi(g, d, 0.95);
  close(h[0][0], 0.204, 0.004);
  close(h[0][1], 0.596, 0.004);
  assert.equal(M.inIntervals(h, 0), false);
  assert.equal(M.ropeDecision(h, -0.1, 0.1), "reject");
  assert.equal(M.shareInRope(g, d, h, -0.1, 0.1), 0);
  const p = M.pd(g, d);
  close(p.pd, 0.99997, 1e-5);
  close(M.pFromPd(p.pd), 0.00006, 2e-5);
});
