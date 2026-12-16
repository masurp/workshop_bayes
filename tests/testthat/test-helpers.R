# Expected values come from hand calculation, textbook values or an independent
# reference, never from the functions under test. Each test says which.

test_that("bayes_rule gives the probability from the introductory example", {
  # Hand calculation: prevalence 4.8%, sensitivity and specificity 95%.
  # true positives  .048 * .95 = .0456; false positives .952 * .05 = .0476
  # .0456 / (.0456 + .0476) = .0456 / .0932 = 0.48927
  expect_equal(bayes_rule(.048, .95, .95), 0.48927, tolerance = 1e-5)
  # Hand calculation: 1% prevalence, 90% / 90%: .009 / (.009 + .099) = 1/12
  expect_equal(bayes_rule(.01, .90, .90), 1 / 12, tolerance = 1e-12)
})

test_that("bayes_rule handles the boundaries", {
  # A perfectly specific test has no false positives: a positive is certain.
  expect_equal(bayes_rule(.2, .7, 1), 1)
  # Nobody has the disease: a positive result is always a false positive.
  expect_equal(bayes_rule(0, .95, .95), 0)
  # A test that says nothing (sensitivity = 1 - specificity) returns the prior.
  expect_equal(bayes_rule(.3, .6, .4), .3)
})

test_that("bayes_rule rejects values that are not probabilities", {
  expect_error(bayes_rule(1.2, .9, .9), "probabilities between 0 and 1")
  expect_error(bayes_rule(.1, -.1, .9), "probabilities between 0 and 1")
  expect_error(bayes_rule(NA, .9, .9), "probabilities between 0 and 1")
  expect_error(bayes_rule(0, .9, 1), "positive test is impossible")
})

test_that("beta_binomial_update follows the conjugate rule", {
  # The coin toss of session 1: Beta(30, 30), 4 heads in 10 tosses
  # gives Beta(4 + 30, 10 - 4 + 30) = Beta(34, 36).
  expect_equal(unname(beta_binomial_update(30, 30, 4, 10)), c(34, 36))
  # No data leaves the prior unchanged.
  expect_equal(unname(beta_binomial_update(2, 5, 0, 0)), c(2, 5))
  # Only failures: all tosses go to the second shape parameter.
  expect_equal(unname(beta_binomial_update(1, 1, 0, 7)), c(1, 8))
})

test_that("beta_binomial_update rejects impossible input", {
  expect_error(beta_binomial_update(0, 1, 1, 2), "must be positive")
  expect_error(beta_binomial_update(1, 1, 5, 4), "between 0 and `n`")
  expect_error(beta_binomial_update(1, 1, -1, 4), "between 0 and `n`")
})

test_that("posterior_grid multiplies and normalizes", {
  # Hand calculation: flat prior, likelihood 1:2:1 gives .25, .5, .25.
  g <- posterior_grid(c(.25, .5, .75), prior = c(1, 1, 1), likelihood = c(1, 2, 1))
  expect_equal(g$posterior, c(.25, .5, .25))
  expect_equal(g$prior, rep(1 / 3, 3))
  # Hand calculation: prior 1:1:2, likelihood 2:1:1, product 2:1:2 gives .4, .2, .4.
  g <- posterior_grid(c(.25, .5, .75), prior = c(1, 1, 2), likelihood = c(2, 1, 1))
  expect_equal(g$posterior, c(.4, .2, .4))
  expect_equal(g$likelihood, c(.5, .25, .25))
})

test_that("posterior_grid agrees with the analytic beta posterior", {
  # Independent reference: the conjugate result Beta(34, 36), evaluated with
  # dbeta() and normalized on the same grid.
  theta <- seq(0, 1, by = .001)
  g <- posterior_grid(theta, dbeta(theta, 30, 30), dbinom(4, 10, theta))
  ref <- dbeta(theta, 34, 36)
  expect_equal(g$posterior, ref / sum(ref), tolerance = 1e-10)
  expect_equal(sum(g$posterior), 1)
  expect_equal(nrow(g), length(theta))
})

test_that("posterior_grid rejects malformed input", {
  expect_error(posterior_grid(numeric(0), numeric(0), numeric(0)), "must not be empty")
  expect_error(posterior_grid(1:3, 1:2, 1:3), "same length")
  expect_error(posterior_grid(1:2, c(1, NA), c(1, 1)), "must not contain NA")
  expect_error(posterior_grid(1:2, c(1, -1), c(1, 1)), "must not be negative")
  expect_error(posterior_grid(1:2, c(1, 0), c(0, 1)), "do not overlap")
})

test_that("hdi_of_icdf returns textbook intervals", {
  # Standard normal: the 95% HDI is the central interval, +/- 1.959964.
  expect_equal(hdi_of_icdf(qnorm, mean = 0, sd = 1), c(-1.959964, 1.959964), tolerance = 1e-5)
  # Exponential(1): the density falls monotonically, so the 95% HDI starts at 0
  # and ends at the 95% quantile, -log(.05) = 2.995732.
  expect_equal(hdi_of_icdf(qexp, rate = 1), c(0, 2.995732), tolerance = 1e-4)
  # 50% HDI of the standard normal: +/- 0.6744898 (the quartiles).
  expect_equal(hdi_of_icdf(qnorm, width = .5), c(-0.6744898, 0.6744898), tolerance = 1e-5)
  expect_error(hdi_of_icdf(qnorm, width = 1), "between 0 and 1")
})

test_that("metropolis_islands visits islands in proportion to their size", {
  # Known truth: island i has relative population i, so the share of weeks
  # spent there converges to i / 55. Monte Carlo error with 2e5 weeks and
  # strong autocorrelation: a tolerance of .01 on each share.
  set.seed(7)
  pos <- metropolis_islands(2e5)
  share <- as.vector(table(factor(pos, levels = 1:10))) / length(pos)
  expect_equal(share, (1:10) / 55, tolerance = .01, scale = 1)
})

test_that("metropolis_islands only moves between adjacent islands", {
  set.seed(1)
  pos <- metropolis_islands(5000, n_islands = 7, start = 4)
  expect_length(pos, 5000)
  expect_equal(pos[1], 4)
  expect_true(all(pos %in% 1:7))
  step <- abs(diff(pos))
  # 0 = stayed, 1 = neighbour, 6 = around the ring between islands 1 and 7
  expect_true(all(step %in% c(0, 1, 6)))
  expect_error(metropolis_islands(0), "at least 1")
  expect_error(metropolis_islands(10, n_islands = 7, start = 8), "one of the islands")
})

test_that("load_norms returns the experiment with its two indices", {
  d <- load_norms()
  # 677 participants (Masur, DiFranzo & Bazarova, 2021)
  expect_equal(nrow(d), 677)
  expect_true(all(c("norm", "profile", "perceptions", "behavior") %in% names(d)))
  # Items are on a 7-point scale, so a mean index stays between 1 and 7.
  expect_true(all(d$perceptions >= 1 & d$perceptions <= 7, na.rm = TRUE))
  expect_true(all(d$behavior >= 1 & d$behavior <= 7, na.rm = TRUE))
  # Hand calculation for participant 1 from the csv:
  raw <- read.csv(here::here("data", "norm-experiment.csv"))
  nor <- unlist(raw[1, sprintf("ESL_NOR_%02d", 1:12)])
  expect_equal(d$perceptions[1], sum(nor) / 12)
  # Standardized across the full sample: mean 0, sd 1.
  expect_equal(mean(d$perceptions_std, na.rm = TRUE), 0, tolerance = 1e-10)
  expect_equal(sd(d$behavior_std, na.rm = TRUE), 1, tolerance = 1e-10)
  beh <- unlist(raw[1, sprintf("ESL_BEH_%02d", 1:6)])
  expect_equal(d$behavior[1], sum(beh) / 6)
  # A participant with a missing item has no index (no silent partial mean).
  miss <- which(is.na(raw$ESL_NOR_02))[1]
  expect_true(is.na(d$perceptions[miss]))
})

test_that("the three update colours are distinct and named", {
  expect_named(bayes_trio, c("prior", "likelihood", "posterior"))
  expect_equal(length(unique(bayes_trio)), 3)
  # The posterior is the workshop's primary colour (assets/light.scss).
  expect_equal(bayes_trio[["posterior"]], bayes_light$primary)
})

test_that("load_schools returns students nested in schools", {
  # Published values: 7,185 students in 160 schools, 90 public and 70 Catholic
  # (Bryk & Raudenbush, 1992; documented in ?nlme::MathAchieve).
  all <- load_schools(n_schools = Inf)
  expect_equal(nrow(all), 7185)
  expect_equal(length(unique(all$school)), 160)
  per_school <- unique(all[c("school", "sector")])
  expect_equal(nrow(per_school), 160)   # one sector per school, no duplicates from the join
  expect_equal(sum(per_school$sector == "Public"), 90)
  expect_equal(sum(per_school$sector == "Catholic"), 70)
  expect_false(anyNA(all$sector))

  d <- load_schools()
  expect_equal(length(unique(d$school)), 20)
  # The sample is reproducible and the seed matters.
  expect_identical(d, load_schools())
  expect_false(identical(sort(unique(d$school)), sort(unique(load_schools(seed = 1)$school))))
  # Boundary: one school; more schools than exist returns all of them.
  expect_equal(length(unique(load_schools(1)$school)), 1)
  expect_equal(nrow(load_schools(500)), 7185)
  expect_error(load_schools(0), "at least 1")
})

test_that("effect_summary() describes every column", {
  skip_if_not_installed("bayestestR")
  # Squares of 1 to 100, divided by 1000: closest together at the lower end, so
  # the 95% HDI starts at the smallest draw and leaves out the largest ones.
  squares <- (1:100)^2 / 1000
  s <- effect_summary(data.frame(up = squares, down = -squares), rope = c(-.1005, .1005))
  expect_equal(as.character(s$effect), c("up", "down"))
  expect_equal(s$median, c(2.5505, -2.5505))          # mean of 50^2 and 51^2
  expect_equal(s$pd, c(1, 1))
  expect_equal(s$low[1], .001); expect_equal(s$high[2], -.001)
  expect_true(s$high[1] >= 95^2 / 1000 && s$high[1] <= 96^2 / 1000)
  # ten draws (1^2 to 10^2) lie in the ROPE, out of 95 or 96 in the HDI
  expect_equal(s$in_rope, c(10, 10) / 95.5, tolerance = .01)
})

test_that("effect_summary() counts only draws inside the HDI for the ROPE", {
  skip_if_not_installed("bayestestR")
  # 90 draws between 1 and 2, and 10 near zero that the 80% HDI leaves out.
  draws <- data.frame(x = c(seq(1, 2, length.out = 90), seq(-.05, .05, length.out = 10)))
  expect_equal(effect_summary(draws, ci = .80)$in_rope, 0)
  expect_gt(effect_summary(draws, ci = .97)$in_rope, .05)
})

test_that("effect_summary() takes the larger side for negative effects and refuses a bad ROPE", {
  skip_if_not_installed("bayestestR")
  expect_equal(effect_summary(data.frame(x = c(-(1:9), 1)))$pd, .9)
  expect_error(effect_summary(data.frame(x = 1:10), rope = c(.1, -.1)), "rope")
})

test_that("plot_effects() shows the effects in the given order, first on top", {
  skip_if_not_installed("bayestestR")
  set.seed(1)
  p <- plot_effects(data.frame(b = rnorm(200, 1, .1), a = rnorm(200, 0, .1)))
  built <- ggplot2::ggplot_build(p)
  axis <- built$layout$panel_params[[1]]$y
  expect_equal(as.character(axis$get_labels())[order(-axis$breaks)], c("b", "a"))
})
