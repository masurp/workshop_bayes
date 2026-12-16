/* The geometry of changing beliefs: drawing and controls. Logic is in model.js.
   Everything is drawn into one SVG (viewBox 1100 x 384). Each element carries
   the list of steps it is visible in; a step change only switches classes, a
   change of the numbers (step 9) redraws. */
(function () {
  "use strict";
  var M = window.BeliefGeometry;
  var NS = "http://www.w3.org/2000/svg";
  var svg = document.getElementById("stage");
  var note = document.getElementById("note");
  var N = 1000, LAST = 9;
  var DEF = { prev: 0.048, sens: 0.95, spec: 0.95 };
  var st = { prev: DEF.prev, sens: DEF.sens, spec: DEF.spec, tests: 1, step: 0 };

  /* geometry */
  var BX = 118, BY = 48, BW = 400, BH = 270;      /* the box */
  var PX = 570, PR = 1085;                        /* the panel to its right */

  /* ---------------------------------------------------------------- helpers */
  function el(tag, attrs, parent, steps) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    if (steps) { e.setAttribute("data-on", steps.join(",")); e.classList.add("fade"); }
    (parent || svg).appendChild(e);
    return e;
  }
  /* text made of coloured parts: [["P(H)", "c-pr"], " · ", ...] */
  function txt(parent, x, y, parts, cls, anchor, steps) {
    var t = el("text", { x: x, y: y, "class": "t " + (cls || ""), "text-anchor": anchor || "start" }, parent, steps);
    (Array.isArray(parts) ? parts : [parts]).forEach(function (p) {
      var s = document.createElementNS(NS, "tspan");
      if (Array.isArray(p)) { s.textContent = p[0]; if (p[1]) s.setAttribute("class", p[1]); } else s.textContent = p;
      t.appendChild(s);
    });
    return t;
  }
  function pct(x) { var v = Math.round(x * 1000) / 10; return (v === Math.round(v) ? v.toFixed(0) : v.toFixed(1)) + "%"; }
  function dec(x) { return x.toFixed(3).replace(/0$/, "").replace(/\.$/, ""); }      /* 0.048, 0.95 */
  function num(n) { return n.toLocaleString("en-US"); }
  function steps(a, b) { var s = []; for (var i = a; i <= b; i++) s.push(i); return s; }
  var WORDS = [1, 2, 3, 4, 9], SYMS = [6, 7, 8];

  /* ------------------------------------------------------------------- draw */
  function draw() {
    var hud = document.getElementById("hud");
    Array.prototype.slice.call(svg.childNodes).forEach(function (n) { if (n !== hud) svg.removeChild(n); });
    var r = M.bayesRule(st.prev, st.sens, st.spec);
    var f = M.naturalFrequencies(st.prev, st.sens, st.spec, N);
    var back = el("g", {}, svg);
    svg.insertBefore(back, hud);

    drawIntro(back, r);
    drawBox(back, r, f);
    drawTree(back, f);
    drawAnswer(back, r, f);
    drawBars(back, r);
    drawHypothesis(back);
    drawFormula(back, r);
    drawBayes(back);
    setNote();
    show();
  }

  /* step 0: the intuition */
  function drawIntro(p, r) {
    var g = el("g", {}, p, [0]);
    var x0 = 250, w = 600, y = 150, h = 46, cut = x0 + w * st.sens;
    txt(g, 550, 96, "A positive test. How probable is the infection?", "big", "middle");
    el("rect", { x: x0, y: y, width: w, height: h, "class": "seg-rest" }, g);
    el("rect", { x: x0, y: y, width: cut - x0, height: h, "class": "seg-int" }, g);
    txt(g, x0, y - 10, "infected " + pct(st.sens), "b", "start");
    txt(g, x0 + w, y - 10, "not infected " + pct(1 - st.sens), "c-mu", "end");
    txt(g, 550, y + h + 34, "Intuition: the test detects " + pct(st.sens) + " of all infections, so the probability must be " + pct(st.sens) + ".", "c-i2", "middle");
  }

  /* steps 1-4 and 6-9: the population as a box */
  function drawBox(p, r, f) {
    var all = [1, 2, 3, 4, 6, 7, 8, 9];
    var g = el("g", {}, p, all);
    var cw = BW * st.prev, xs = BX + cw, yb = BY + BH;
    var tph = BH * st.sens, fph = BH * (1 - st.spec);

    el("rect", { x: xs, y: BY, width: BW - cw, height: BH, "class": "col-n" }, g);
    el("rect", { x: BX, y: BY, width: cw, height: BH, "class": "col-h" }, g);
    el("rect", { x: BX, y: yb - tph, width: cw, height: tph, "class": "pos" }, g, steps(2, 9));
    el("rect", { x: xs, y: yb - fph, width: BW - cw, height: fph, "class": "pos" }, g, steps(3, 9));
    el("line", { x1: xs, x2: xs, y1: BY, y2: yb, "class": "split" }, g);
    el("rect", { x: BX, y: BY, width: BW, height: BH, "class": "frame" }, g);
    /* what the formula steps light up */
    el("rect", { x: BX, y: BY, width: cw, height: BH, "class": "prior-edge" }, g, [6]);
    el("path", { d: "M" + BX + "," + (yb - tph) + "H" + xs + "V" + (yb - fph) + "H" + (BX + BW) + "V" + yb + "H" + BX + "Z", "class": "pos-edge" }, g, [4, 7, 8]);

    /* top: the prevalence splits the box */
    el("path", { d: "M" + BX + "," + (BY - 5) + "v-5H" + (xs - 1.5) + "v5", "class": "brk pr" }, g);
    el("path", { d: "M" + (xs + 1.5) + "," + (BY - 5) + "v-5H" + (BX + BW) + "v5", "class": "brk pr" }, g);
    txt(g, BX, BY - 18, [["infected: " + pct(st.prev), "b c-pr"], [", " + num(f.infected) + " people", "c-pr"]], "s", "start", WORDS);
    txt(g, BX + BW, BY - 18, [["not infected: " + pct(1 - st.prev) + ", " + num(f.healthy) + " people", "c-pr"]], "s", "end", WORDS);
    txt(g, BX, BY - 18, [["P(H) = " + dec(st.prev), "b c-pr"]], "", "start", SYMS);
    txt(g, BX + BW, BY - 18, [["P(¬H) = " + dec(1 - st.prev), "c-pr"]], "", "end", SYMS);

    /* left: sensitivity, within the infected column */
    var ym = Math.max(BY + 22, Math.min(yb - 30, yb - tph / 2));
    el("path", { d: "M" + (BX - 4) + "," + (yb - tph) + "h-5V" + yb + "h5", "class": "brk lk" }, g, steps(2, 9));
    txt(g, BX - 16, ym - 6, [[pct(st.sens), "b c-lk"]], "big", "end", [2, 3, 4, 9]);
    txt(g, BX - 16, ym + 11, [["of the infected", "c-lk"]], "s", "end", [2, 3, 4, 9]);
    txt(g, BX - 16, ym + 26, [["test positive:", "c-lk"]], "s", "end", [2, 3, 4, 9]);
    txt(g, BX - 16, ym + 42, [[num(f.truePos) + " of " + num(f.infected), "b c-lk"]], "s", "end", [2, 3, 4, 9]);
    txt(g, BX - 16, ym, [["P(E | H)", "b c-lk"]], "", "end", SYMS);
    txt(g, BX - 16, ym + 18, [["= " + dec(st.sens), "b c-lk"]], "", "end", SYMS);

    /* right and below: 1 - specificity, within the other column */
    el("path", { d: "M" + (BX + BW + 4) + "," + (yb - fph) + "h5V" + yb + "h-5", "class": "brk lk" }, g, steps(3, 9));
    txt(g, BX + BW, yb + 20, [[pct(1 - st.spec), "b c-lk"], [" of the not infected test positive as well: ", "c-lk"], [num(f.falsePos) + " of " + num(f.healthy), "b c-lk"]], "s", "end", [3, 4, 9]);
    txt(g, BX + BW, yb + 20, [["P(E | ¬H) = " + dec(1 - st.spec), "b c-lk"]], "", "end", SYMS);
    txt(g, BX, yb + 42, "The box is the whole population: " + num(N) + " people.", "s c-mu", "start", [1, 2, 3, 4, 9]);
  }

  /* natural frequencies as a tree */
  function drawTree(p, f) {
    var g = el("g", {}, p, [1, 2, 3, 4, 9]);
    var y1 = 42, y2 = 110, y3 = 180, xc = (PX + PR) / 2;
    var xi = 700, xh = 960, leaf = [636, 764, 896, 1024];
    function pill(x, y, w, label, cls, on) {
      var q = el("g", {}, g, on);
      el("rect", { x: x - w / 2, y: y - 15, width: w, height: 30, rx: 15, "class": "pill " + (cls || "") }, q);
      txt(q, x, y + 4.5, label, "s", "middle");
      return q;
    }
    function twig(xa, ya, xb, yb, on) {
      el("path", { d: "M" + xa + "," + (ya + 15) + "C" + xa + "," + (ya + 40) + " " + xb + "," + (yb - 40) + " " + xb + "," + (yb - 15), "class": "twig" }, g, on);
    }
    var s2 = steps(2, 9), s3 = steps(3, 9);
    twig(xc, y1, xi, y2); twig(xc, y1, xh, y2);
    twig(xi, y2, leaf[0], y3, s2); twig(xi, y2, leaf[1], y3, s2);
    twig(xh, y2, leaf[2], y3, s3); twig(xh, y2, leaf[3], y3, s3);
    pill(xc, y1, 150, [[num(f.n), "b"], " people"]);
    pill(xi, y2, 150, [[num(f.infected), "b"], " infected"], "pr");
    pill(xh, y2, 170, [[num(f.healthy), "b"], " not infected"], "pr");
    pill(leaf[0], y3, 118, [[num(f.truePos), "b"], " positive"], "lk", s2);
    pill(leaf[1], y3, 118, [[num(f.falseNeg), "b"], " negative"], "", s2);
    pill(leaf[2], y3, 118, [[num(f.falsePos), "b"], " positive"], "lk", s3);
    pill(leaf[3], y3, 118, [[num(f.trueNeg), "b"], " negative"], "", s3);
  }

  /* the posterior: a sentence in counts, the exact value, and a bar */
  function drawAnswer(p, r, f) {
    var g = el("g", {}, p, [4, 9]);
    var ok = r.positive > 0, post = ok ? r.posterior : 0;
    if (!ok) { txt(g, PX, 250, "With these values a positive test cannot occur.", "", "start"); return; }
    txt(g, PX, 240, [["About " + num(f.truePos) + " of the " + num(f.positives), "b"], " people with a positive test are infected."], "", "start");
    txt(g, PX, 260, [[dec(st.prev), "c-pr"], " × ", [dec(st.sens), "c-lk"], " / (", [dec(st.prev), "c-pr"], " × ", [dec(st.sens), "c-lk"], " + ",
                     [dec(1 - st.prev), "c-pr"], " × ", [dec(1 - st.spec), "c-lk"], ")  =  ", [pct(post), "b c-po"]], "s c-mu", "start");
    txt(g, PR, 258, [[pct(post), "c-po"]], "huge", "end");
    /* bar from 0 to 100% with the prior as a tick */
    var y = 278, h = 20, w = PR - PX, xp = PX + w * st.prev;
    el("rect", { x: PX, y: y, width: w, height: h, "class": "seg-rest" }, g);
    el("rect", { x: PX, y: y, width: w * post, height: h, "class": "seg-po" }, g);
    el("line", { x1: xp, x2: xp, y1: y - 4, y2: y + h + 4, "class": "tick" }, g);
    var left = st.prev < 0.5;
    txt(g, xp + (left ? -1 : 1), y + h + 19, [["before the test: " + pct(st.prev), "c-pr"]], "s", left ? "start" : "end");
    var postLeft = post < 0.5, both = left === postLeft;      /* keep the two labels apart */
    txt(g, both ? (left ? PR : PX) : PX + w * post, y + h + 19, [["after a positive test: " + pct(post), "b c-po"]], "s",
        both ? (left ? "end" : "start") : (postLeft ? "start" : "end"));
  }

  /* step 5: a belief that is updated */
  function drawBars(p, r) {
    var g = el("g", {}, p, [5]);
    var x0 = 290, w = 600, h = 34, post = r.positive > 0 ? r.posterior : 0;
    function row(y, title, sub, share, cls, tcls) {
      txt(g, x0 - 22, y + 15, title, "b", "end");
      txt(g, x0 - 22, y + 31, sub, "s c-mu", "end");
      el("rect", { x: x0, y: y, width: w, height: h, "class": "seg-rest" }, g);
      el("rect", { x: x0, y: y, width: w * share, height: h, "class": cls }, g);
      txt(g, x0, y - 8, [["infected " + pct(share), "b " + tcls]], "", "start");
      txt(g, x0 + w, y - 8, "not infected " + pct(1 - share), "c-mu", "end");
    }
    row(44, "Intuition", "non-Bayesian thinking", st.sens, "seg-int", "c-i2");
    el("line", { x1: x0 + 150, y1: 30, x2: x0 + 450, y2: 92, "class": "cross" }, g);
    el("line", { x1: x0 + 150, y1: 92, x2: x0 + 450, y2: 30, "class": "cross" }, g);
    txt(g, x0 + w + 18, 59, "ignores how rare", "s c-mu", "start");
    txt(g, x0 + w + 18, 75, "the disease is", "s c-mu", "start");
    row(158, "Before the test", "prior belief", st.prev, "seg-pr", "c-pr");
    el("path", { d: "M" + (x0 + 300) + ",204V252m-6,-9l6,9l6,-9", "class": "arrow" }, g);
    txt(g, x0 + 318, 233, [["positive test result (sensitivity " + pct(st.sens) + ", specificity " + pct(st.spec) + ")", "c-lk"]], "s", "start");
    row(284, "After the test", "posterior belief", post, "seg-po", "c-po");
  }

  /* step 6: what Bayes' theorem is for */
  function drawHypothesis(p) {
    var g = el("g", {}, p, [6]);
    var rows = [
      ["You have a hypothesis", [["H", "b c-pr"], ": the person is infected"], ["Before the test its probability is ", ["P(H)", "b c-pr"], ", the prevalence."]],
      ["You have observed evidence", [["E", "b c-lk"], ": the test result is positive"], ["How probable this is depends on H: ", ["P(E | H)", "b c-lk"], " and ", ["P(E | ¬H)", "b c-lk"], "."]],
      ["You want to know", [["P(H | E)", "b c-po"]], ["The probability of the hypothesis given the evidence."]]
    ];
    rows.forEach(function (rw, i) {
      var y = 62 + i * 92;
      txt(g, PX + 20, y, rw[0], "s c-mu b", "start");
      txt(g, PX + 20, y + 24, rw[1], "big", "start");
      txt(g, PX + 20, y + 45, rw[2], "s c-i2", "start");
    });
  }

  /* step 7: the areas as products of probabilities */
  function drawFormula(p, r) {
    var g = el("g", {}, p, [7]);
    var y = 104;
    txt(g, PX, y + 6, [["P(H | E)", "b c-po"]], "f1", "start");
    txt(g, 656, y + 6, "=", "f1 b", "start");
    /* the fraction as areas: true positives over all positives */
    el("line", { x1: 680, x2: 780, y1: y, y2: y, "class": "rule" }, g);
    el("rect", { x: 724, y: y - 54, width: 12, height: 46, "class": "pos" }, g);
    el("rect", { x: 684, y: y + 8, width: 12, height: 46, "class": "pos" }, g);
    txt(g, 708, y + 37, "+", "f1", "middle");
    el("rect", { x: 720, y: y + 26, width: 58, height: 10, "class": "pos" }, g);
    txt(g, 792, y + 6, "=", "f1 b", "start");
    var cx = 950;
    el("line", { x1: 816, x2: 1084, y1: y, y2: y, "class": "rule" }, g);
    txt(g, cx, y - 12, [["P(H)", "c-pr b"], " · ", ["P(E | H)", "c-lk b"]], "f1", "middle");
    txt(g, cx, y + 25, [["P(H)", "c-pr b"], " · ", ["P(E | H)", "c-lk b"], " + ", ["P(¬H)", "c-pr b"], " · ", ["P(E | ¬H)", "c-lk b"]], "f0", "middle");
    /* with the actual numbers */
    var y2 = 262, c2 = 796, ok = r.positive > 0;
    txt(g, PX, y2 - 50, "With the actual numbers", "s c-mu", "start");
    txt(g, 656, y2 + 6, "=", "f1 b", "start");
    el("line", { x1: 680, x2: 912, y1: y2, y2: y2, "class": "rule" }, g);
    txt(g, c2, y2 - 12, [[dec(st.prev), "c-pr b"], " × ", [dec(st.sens), "c-lk b"]], "f1", "middle");
    txt(g, c2, y2 + 25, [[dec(st.prev), "c-pr b"], " × ", [dec(st.sens), "c-lk b"], " + ", [dec(1 - st.prev), "c-pr b"], " × ", [dec(1 - st.spec), "c-lk b"]], "f1", "middle");
    txt(g, 926, y2 + 8, [["= ", "b"], [ok ? r.posterior.toFixed(3) : "undefined", "b c-po"]], "f2", "start");
  }

  /* step 8: Bayes' theorem */
  function drawBayes(p) {
    var g = el("g", {}, p, [8]);
    var y = 150;
    txt(g, 588, y + 8, [["P(H | E)", "b c-po"]], "f2", "start");
    txt(g, 708, y + 8, "=", "f2 b", "start");
    el("line", { x1: 742, x2: 966, y1: y, y2: y, "class": "rule" }, g);
    txt(g, 854, y - 14, [["P(E | H)", "b c-lk"], " · ", ["P(H)", "b c-pr"]], "f2", "middle");
    txt(g, 854, y + 32, [["P(E)", "b c-lk"]], "f2", "middle");
    function block(x, yy, title, cls, lines, anchor) {
      txt(g, x, yy, [[title, "b " + cls]], "", anchor);
      lines.forEach(function (l, i) { txt(g, x, yy + 17 + i * 16, l, "s c-i2", anchor); });
    }
    block(742, 42, "Likelihood", "c-lk", ["probability of the evidence", "given the hypothesis"], "start");
    el("path", { d: "M792,82 Q790,100 800,112", "class": "lead" }, g);
    block(1085, 42, "Prior", "c-pr", ["initial degree of belief", "in the hypothesis"], "end");
    el("path", { d: "M1000,82 Q985,112 950,124", "class": "lead" }, g);
    block(588, 232, "Posterior", "c-po", ["degree of belief in the", "hypothesis, after seeing", "the evidence"], "start");
    el("path", { d: "M640,216 Q646,196 640,172", "class": "lead" }, g);
    block(800, 232, "Evidence", "c-lk", ["probability of a positive test overall,", "the sum of the two orange areas:", "P(H) · P(E | H) + P(¬H) · P(E | ¬H)"], "start");
    el("path", { d: "M846,216 Q852,204 852,192", "class": "lead" }, g);
  }

  /* ---------------------------------------------------------------- the text */
  function setNote() {
    var r = M.bayesRule(st.prev, st.sens, st.spec);
    var f = M.naturalFrequencies(st.prev, st.sens, st.spec, N);
    var post = r.positive > 0 ? pct(r.posterior) : "undefined";
    var T = [
      "Philipp has taken a rapid test for an infectious disease, as he regularly does. To his surprise, the test is <b>positive</b>. He remembers vaguely that such tests have a <b>sensitivity of " + pct(st.sens) + "</b>. What is the probability that he is infected?",
      "We fail to acknowledge the true <b>prevalence</b> of the disease in the population. Let's imagine for now that it is " + pct(st.prev) + ": of " + num(N) + " people, " + num(f.infected) + " are infected and " + num(f.healthy) + " are not.",
      "We have observed a positive test result. The <b>sensitivity</b> of such a test is " + pct(st.sens) + ": in " + pct(st.sens).replace("%", "") + " out of 100 cases, the test correctly identifies an infected person as positive.",
      "Such tests also have a certain <b>specificity</b> (the ability to correctly identify people who do not have the disease), which is also " + pct(st.spec) + ". This means that they produce false positives in " + pct(1 - st.spec) + " of the cases.",
      "What is the true probability? Only the people with a positive test are left. " + num(f.truePos) + " of them are infected, " + num(f.falsePos) + " are not: " + num(f.truePos) + " / (" + num(f.truePos) + " + " + num(f.falsePos) + ") is about <b>" + post + "</b>.",
      "Non-Bayesian thinking takes the " + pct(st.sens) + " at face value. Bayesian thinking <b>updates a belief</b>: before the test the probability of an infection was " + pct(st.prev) + ", and the positive result raises it to " + post + ".",
      "When should we use Bayes' theorem? Whenever we have a hypothesis, have observed evidence, and want to know how probable the hypothesis is given that evidence. In the box, the grey column is the hypothesis and the orange areas are the evidence.",
      "How does this translate into the formula? Each orange area is a width multiplied by a height, in other words a product of two probabilities. The posterior is the area of the true positives divided by the area of all positives.",
      "Bayes' theorem. The <b>prior</b> is the width of the grey column, the <b>likelihood</b> is the orange share within it, and the <b>posterior</b> is the share of that area among all orange areas.",
      ""
    ];
    note.innerHTML = T[st.step];
  }

  function show() {
    Array.prototype.forEach.call(svg.querySelectorAll("[data-on]"), function (e) {
      var on = ("," + e.getAttribute("data-on") + ",").indexOf("," + st.step + ",") >= 0;
      e.classList.toggle("hid", !on);
    });
    document.body.classList.toggle("live", st.step === LAST);
    document.body.style.cursor = st.step === LAST ? "default" : "";
  }

  /* --------------------------------------------------------------- controls */
  var inp = { prev: document.getElementById("prev"), sens: document.getElementById("sens"), spec: document.getElementById("spec") };
  var out = { prev: document.getElementById("prev-o"), sens: document.getElementById("sens-o"), spec: document.getElementById("spec-o") };
  var count = document.getElementById("count");
  function syncControls() {
    ["prev", "sens", "spec"].forEach(function (k) {
      inp[k].value = (st[k] * 100).toFixed(1);
      out[k].textContent = pct(st[k]);
      inp[k].setAttribute("aria-valuetext", pct(st[k]));
    });
    count.textContent = st.tests === 1 ? "First positive test" : "Positive test no. " + st.tests + ": the last posterior is the prior";
  }
  ["prev", "sens", "spec"].forEach(function (k) {
    inp[k].addEventListener("input", function () {
      st[k] = Math.max(0, Math.min(1, parseFloat(inp[k].value) / 100));
      if (k === "prev") st.tests = 1;
      out[k].textContent = pct(st[k]);
      inp[k].setAttribute("aria-valuetext", pct(st[k]));
      count.textContent = st.tests === 1 ? "First positive test" : count.textContent;
      draw();
    });
  });
  document.getElementById("again").addEventListener("click", function () {
    var seq = M.repeatTest(st.prev, st.sens, st.spec, 1);
    if (Number.isNaN(seq[1])) return;
    st.prev = seq[1]; st.tests += 1;
    syncControls(); draw();
  });
  document.getElementById("reset").addEventListener("click", function () {
    st.prev = DEF.prev; st.sens = DEF.sens; st.spec = DEF.spec; st.tests = 1;
    syncControls(); draw();
  });
  /* the controls keep their own clicks and keys (the step navigation listens on the page) */
  var live = document.getElementById("live");
  ["click", "keydown"].forEach(function (ev) { live.addEventListener(ev, function (e) { e.stopPropagation(); }); });

  /* ------------------------------------------------------------------ start */
  var drawn = false;
  el("g", { id: "hud" }, svg);
  syncControls();
  window.BAYESStepNav.attach({
    max: LAST, hud: document.getElementById("hud"), x: 1090, y: 376,
    go: function (n) { st.step = n; if (drawn) { setNote(); show(); } else { drawn = true; draw(); } }
  });
})();
