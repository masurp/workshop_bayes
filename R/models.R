# =============================================================================
# The models of the running example, fitted once and shared by the decks.
#
# Each function returns a brmsfit and caches it in fits/ (see fit_path() in
# slides/_setup.R), so a model is only estimated when its file is missing.
# Decks call these functions and show the corresponding brm() call as code.
#
#   fit_m_bay()    behavior ~ perceptions, brms default priors
#   fit_m_bay2()   the same with weakly informative priors, prior draws kept
#   fit_m_bay3()   the same with a mildly informative prior on the slope
#   fit_steps()    four consecutive "studies" of n = 100, in which the
#                  posterior of one becomes the prior of the next
#
# `d` is the data from load_norms().
# =============================================================================

fit_m_bay <- function(d) {
  brms::brm(formula = behavior_std ~ 1 + perceptions_std,
            data = d[1:100, ],
            seed = 2, refresh = 0,
            file = fit_path("m_bay"))
}

fit_m_bay2 <- function(d) {
  brms::brm(formula = behavior_std ~ 1 + perceptions_std,
            prior = c(brms::prior(normal(0, 10), class = "Intercept"),
                      brms::prior(normal(0, 10), class = "b")),
            sample_prior = TRUE,
            data = d[1:100, ],
            seed = 2, refresh = 0,
            file = fit_path("m_bay2"))
}

fit_m_bay3 <- function(d) {
  brms::brm(formula = behavior_std ~ 1 + perceptions_std,
            prior = c(brms::prior(normal(0, 5), class = "Intercept"),
                      brms::prior(normal(0.2, 0.5), class = "b")),
            sample_prior = TRUE,
            data = d[1:100, ],
            seed = 2, refresh = 0,
            file = fit_path("m_bay3"))
}

# Mean and standard deviation of the posterior draws of the three parameters,
# rounded to two digits: what a researcher would take from a results table and
# use as the prior of the next study.
posterior_as_prior <- function(model) {
  draws <- posterior::as_draws_df(model)
  pars <- c(Intercept = "b_Intercept", b = "b_norm_n", sigma = "sigma")
  out <- lapply(pars, function(p) c(mean = round(mean(draws[[p]]), 2),
                                    sd   = round(stats::sd(draws[[p]]), 2)))
  as.data.frame(do.call(rbind, out))
}

fit_steps <- function(d) {
  d$norm_n <- as.numeric(as.factor(d$norm))
  rows <- list(1:100, 101:200, 201:300, 301:400)

  steps <- list()
  priors <- list()

  # Study 1: weakly informative priors.
  priors[[1]] <- c(brms::prior(normal(0, 10), class = "Intercept"),
                   brms::prior(normal(1, 3), class = "b"),
                   brms::prior(normal(0, 10), class = "sigma"))
  steps[[1]] <- brms::brm(perceptions ~ 1 + norm_n, prior = priors[[1]],
                          sample_prior = TRUE, data = d[rows[[1]], ],
                          seed = 2, refresh = 0, file = fit_path("step1"))

  # Studies 2 to 4: the posterior of the previous study is the prior.
  for (i in 2:4) {
    p <- posterior_as_prior(steps[[i - 1]])
    priors[[i]] <- c(
      brms::set_prior(sprintf("normal(%s, %s)", p["Intercept", "mean"], p["Intercept", "sd"]), class = "Intercept"),
      brms::set_prior(sprintf("normal(%s, %s)", p["b", "mean"], p["b", "sd"]), class = "b"),
      brms::set_prior(sprintf("normal(%s, %s)", p["sigma", "mean"], p["sigma", "sd"]), class = "sigma"))
    steps[[i]] <- brms::brm(perceptions ~ 1 + norm_n, prior = priors[[i]],
                            sample_prior = TRUE, data = d[rows[[i]], ],
                            seed = 2, refresh = 0, file = fit_path(paste0("step", i)))
  }
  names(steps) <- paste0("step", 1:4)
  attr(steps, "priors") <- priors
  steps
}
