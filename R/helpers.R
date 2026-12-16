# =============================================================================
# Helper functions shared by the decks and the exercises.
#
#   posterior_grid()        prior x likelihood on a grid, normalized
#   beta_binomial_update()  the conjugate update of the coin toss
#   bayes_rule()            Bayes' theorem for a binary hypothesis and test
#   hdi_of_icdf()           highest density interval of a known distribution
#   metropolis_islands()    King Markov's travel route (McElreath, 2020)
#   load_norms()            the experiment data, with the two mean indices
#   plot_prior_post()       prior and posterior draws of one parameter
#   effect_summary()        median, HDI, pd and share in the ROPE of several effects
#   plot_effects()          these effects in one figure, with the ROPE
#
# The first five and effect_summary() are pure functions and are tested in
# tests/testthat/.
# =============================================================================

# Posterior on a grid. `prior` and `likelihood` are evaluated at the same
# parameter values. Returns a data frame in which each of the three columns
# sums to 1, so that they can be drawn on one scale.
posterior_grid <- function(theta, prior, likelihood) {
  if (length(theta) == 0) stop("`theta` must not be empty.")
  if (length(prior) != length(theta) || length(likelihood) != length(theta)) {
    stop("`theta`, `prior` and `likelihood` must have the same length.")
  }
  if (anyNA(prior) || anyNA(likelihood)) stop("`prior` and `likelihood` must not contain NA.")
  if (any(prior < 0) || any(likelihood < 0)) stop("`prior` and `likelihood` must not be negative.")
  joint <- prior * likelihood
  if (sum(joint) == 0) stop("Prior and likelihood do not overlap: the posterior is undefined.")
  data.frame(
    theta      = theta,
    prior      = prior / sum(prior),
    likelihood = likelihood / sum(likelihood),
    posterior  = joint / sum(joint)
  )
}

# Beta(a, b) prior and y successes in n trials give a Beta(y + a, n - y + b)
# posterior. Returns the two shape parameters.
beta_binomial_update <- function(a, b, y, n) {
  if (any(c(a, b) <= 0)) stop("`a` and `b` must be positive.")
  if (y < 0 || n < 0 || y > n) stop("`y` must lie between 0 and `n`.")
  c(shape1 = a + y, shape2 = b + n - y)
}

# P(H | positive test) from the prevalence P(H), the sensitivity
# P(positive | H) and the specificity P(negative | not H).
bayes_rule <- function(prevalence, sensitivity, specificity) {
  args <- c(prevalence, sensitivity, specificity)
  if (anyNA(args) || any(args < 0) || any(args > 1)) {
    stop("All three arguments must be probabilities between 0 and 1.")
  }
  true_pos  <- prevalence * sensitivity
  false_pos <- (1 - prevalence) * (1 - specificity)
  if (true_pos + false_pos == 0) stop("A positive test is impossible with these values.")
  true_pos / (true_pos + false_pos)
}

# Highest density interval of a distribution with a known quantile function
# (Kruschke, 2015; code after Kurz, 2026). `name` is the quantile function,
# for example qbeta, and `...` are its parameters.
hdi_of_icdf <- function(name, width = .95, tol = 1e-8, ...) {
  if (width <= 0 || width >= 1) stop("`width` must lie between 0 and 1.")
  incredible_mass <- 1.0 - width
  interval_width <- function(low_tail_prob, name, width, ...) {
    name(width + low_tail_prob, ...) - name(low_tail_prob, ...)
  }
  opt_info <- optimize(interval_width, c(0, incredible_mass),
                       name = name, width = width, tol = tol, ...)
  hdi_lower_tail_prob <- opt_info$minimum
  c(name(hdi_lower_tail_prob, ...), name(width + hdi_lower_tail_prob, ...))
}

# King Markov's travel route: a Metropolis algorithm on a ring of islands whose
# relative population sizes are 1, 2, ..., n_islands (McElreath, 2020, ch. 9).
# Returns the island he is on in each week.
metropolis_islands <- function(num_weeks, n_islands = 10, start = 10) {
  if (num_weeks < 1) stop("`num_weeks` must be at least 1.")
  if (start < 1 || start > n_islands) stop("`start` must be one of the islands.")
  positions <- rep(0, num_weeks)
  current <- start
  for (i in seq_len(num_weeks)) {
    # record current position
    positions[i] <- current
    # flip coin to generate proposal
    proposal <- current + sample(c(-1, 1), size = 1)
    # now make sure he loops around the archipelago
    if (proposal < 1) proposal <- n_islands
    if (proposal > n_islands) proposal <- 1
    # move?
    prob_move <- proposal / current
    current <- ifelse(runif(1) < prob_move, proposal, current)
  }
  positions
}

# The experiment by Masur, DiFranzo & Bazarova (2021) with the two mean indices
# used throughout the workshop, standardized across the full sample.
load_norms <- function(path = here::here("data", "norm-experiment.csv")) {
  d <- utils::read.csv(path, header = TRUE, na.strings = "NA")
  d$perceptions <- rowMeans(d[grep("^ESL_NOR_", names(d))])
  d$behavior    <- rowMeans(d[grep("^ESL_BEH_", names(d))])
  d$perceptions_std <- as.vector(scale(d$perceptions))
  d$behavior_std    <- as.vector(scale(d$behavior))
  tibble::as_tibble(d[c("id", "norm", "profile", "perceptions", "behavior",
                        "perceptions_std", "behavior_std")])
}

# Prior and posterior draws of one parameter as overlapping densities. The
# model must have been fitted with sample_prior = TRUE.
plot_prior_post <- function(model, effect) {
  effect <- rlang::as_name(rlang::enquo(effect))
  post <- posterior::as_draws_df(model)
  prior_name <- if (effect %in% c("b_Intercept", "Intercept")) "prior_Intercept" else
    if (startsWith(effect, "b_")) {
      specific <- paste0("prior_", effect)
      if (specific %in% names(post)) specific else "prior_b"
    } else paste0("prior_", effect)
  if (!prior_name %in% names(post)) {
    stop("No prior draws for `", effect, "`. Fit the model with sample_prior = TRUE.")
  }
  draws <- rbind(
    data.frame(value = post[[effect]],     type = "posterior"),
    data.frame(value = post[[prior_name]], type = "prior")
  )
  draws$type <- factor(draws$type, levels = c("prior", "posterior"))
  ggplot2::ggplot(draws, ggplot2::aes(x = value, fill = type, colour = type)) +
    ggplot2::geom_density(alpha = .55, linewidth = .4) +
    scale_fill_bayes_trio() +
    scale_colour_bayes_trio() +
    ggplot2::scale_y_continuous(NULL, breaks = NULL) +
    ggplot2::labs(x = expression(theta), fill = NULL, colour = NULL)
}

# The data of the multilevel session: students nested in schools, from the
# 1982 High School and Beyond survey (Bryk & Raudenbush, 1992), as shipped in
# the package nlme (MathAchieve, MathAchSchool). A random sample of schools
# keeps the models quick to fit; n_schools = Inf returns all 160.
load_schools <- function(n_schools = 20, seed = 42) {
  if (n_schools < 1) stop("`n_schools` must be at least 1.")
  students <- as.data.frame(nlme::MathAchieve)
  schools  <- as.data.frame(nlme::MathAchSchool)
  d <- data.frame(
    school  = as.character(students$School),
    ses     = students$SES,
    math    = students$MathAch,
    sex     = as.character(students$Sex),
    minority = as.character(students$Minority),
    stringsAsFactors = FALSE
  )
  d$sector <- as.character(schools$Sector)[match(d$school, as.character(schools$School))]
  ids <- sort(unique(d$school))
  if (is.finite(n_schools) && n_schools < length(ids)) {
    set.seed(seed)
    ids <- sample(ids, n_schools)
  }
  tibble::as_tibble(d[d$school %in% ids, ])
}

# One row per effect: median, HDI, probability of direction and the share of
# the HDI inside the ROPE. `draws` is a data frame with one column of posterior
# draws per effect; its names become the labels.
effect_summary <- function(draws, rope = c(-.1, .1), ci = .95) {
  if (length(rope) != 2 || rope[1] >= rope[2]) stop("`rope` must be a lower and a higher limit.")
  rows <- lapply(names(draws), function(name) {
    x <- draws[[name]]
    hdi <- bayestestR::hdi(x, ci = ci)
    inside <- x[x >= hdi$CI_low & x <= hdi$CI_high]
    data.frame(effect = name, median = stats::median(x), low = hdi$CI_low, high = hdi$CI_high,
               pd = max(mean(x > 0), mean(x < 0)),
               in_rope = mean(inside >= rope[1] & inside <= rope[2]))
  })
  out <- do.call(rbind, rows)
  out$effect <- factor(out$effect, levels = names(draws))
  out
}

# All posterior distributions in one figure, with the ROPE as a grey band and
# the summary of every effect written next to it.
plot_effects <- function(draws, rope = c(-.1, .1), ci = .95, base_size = 14, text_size = 4.2) {
  s <- effect_summary(draws, rope, ci)
  # One density per effect, scaled to the height of its row. The first effect
  # is on top, so row i sits at height k - i + 1.
  k <- ncol(draws)
  s$row <- k - seq_len(k) + 1
  curves <- do.call(rbind, lapply(seq_len(k), function(i) {
    dens <- stats::density(draws[[i]], n = 1024)
    data.frame(row = s$row[i], value = dens$x, top = s$row[i] + .8 * dens$y / max(dens$y),
               inside = dens$x >= s$low[i] & dens$x <= s$high[i])
  }))
  num <- function(x) formatC(x, format = "f", digits = 2)
  s$label <- sprintf("%s [%s, %s]\npd %.0f%% · %.0f%% in ROPE", num(s$median), num(s$low), num(s$high),
                     floor(100 * s$pd), 100 * s$in_rope)
  right <- max(curves$value)
  ribbon <- function(data, fill) {
    ggplot2::geom_ribbon(data = data, ggplot2::aes(x = value, ymin = row, ymax = top, group = row), fill = fill)
  }
  ggplot2::ggplot() +
    ggplot2::annotate("rect", xmin = rope[1], xmax = rope[2], ymin = -Inf, ymax = Inf,
                      fill = bayes_light$muted, alpha = .25) +
    ggplot2::geom_vline(xintercept = 0, linetype = "22", colour = bayes_light$muted) +
    ribbon(curves, "#9dd1d7") +
    ribbon(curves[curves$inside, ], bayes_accent()) +
    ggplot2::geom_linerange(data = s, ggplot2::aes(y = row, xmin = low, xmax = high),
                            colour = bayes_light$ink, linewidth = 1.1) +
    ggplot2::geom_point(data = s, ggplot2::aes(x = median, y = row), colour = bayes_light$ink, size = 2.8) +
    ggplot2::geom_text(data = s, ggplot2::aes(x = right, y = row, label = label), hjust = 0, vjust = -.15,
                       size = text_size, lineheight = 1, family = bayes_font(), colour = bayes_light$ink_2) +
    ggplot2::scale_y_continuous(breaks = s$row, labels = s$effect,
                                expand = ggplot2::expansion(add = c(.15, .1))) +
    ggplot2::scale_x_continuous(breaks = function(limits) {
      b <- pretty(range(curves$value)); b[b <= right]
    }, expand = ggplot2::expansion(mult = c(.02, .42))) +
    ggplot2::labs(x = NULL, y = NULL) +
    theme_bayes(base_size = base_size, grid = "none") +
    ggplot2::theme(axis.text.y = ggplot2::element_text(colour = bayes_light$ink_2, vjust = 0))
}
