# =============================================================================
# A first model with brms (with solutions)
# =============================================================================

# In this tutorial, we are going to check that `brms` and its dependencies
# work on your computer, fit a first Bayesian regression model and have a
# first look at its posterior distributions.

# Introduction ===============================================================

# When you fit a model with `brms`, the package actually calls `rstan` in the
# background, which, in turn, is an R interface to the statistical
# programming language `Stan`.

# Stan is built in the programming language C++ and models have to be
# compiled using C++ to be run. This is all taken care of by brms, so you
# just need to run `brm(...)` to fit any model.

# `brms` uses a syntax for specifying model formulae that is based on the
# syntax of the commonly known `lme4` package (for multilevel modeling). The
# comparatively easy syntax of brms is then converted into Stan code
# automatically.

# That said, since the models have to be compiled in C++, you need to set up
# your computer so that it can actually use C++. This has to be done only
# once, before installing `brms`. The preparation page describes how to do
# this and which packages you need.

# Check that your installation works =========================================

# You can verify the installation of `rstan` by running:

example(stan_model, package = "rstan", run.dontrun = TRUE)

# If the model compiles and starts sampling, you are set.

# A simple example ===========================================================

# Fitting the model ----------------------------------------------------------

# We load the `tidyverse` and `brms` and fit a simple regression model to the
# `iris` data, which come with R: we predict the length of the sepals of 150
# flowers with the length of their petals. Apart from the name of the
# function, the call looks exactly like a call of `lm()`. The argument `seed`
# makes sure that we all get the same draws.

library(tidyverse)
library(brms)

# Fit model
model <- brm(Sepal.Length ~ Petal.Length, data = iris, seed = 42)

# Fitting takes longer than you might be used to. Most of this time is spent
# on the steps described above: `brms` writes the Stan code, the code is
# compiled in C++ and only then the four MCMC chains are sampled, which is a
# matter of seconds for this model. If you are curious what the Stan code of
# the model looks like, you can have a look at it:

stancode(model)

# Results --------------------------------------------------------------------

# Results
summary(model)

# The table looks similar to the output of `lm()`. Yet, each row summarizes a
# posterior distribution. The column Estimate is the mean of the posterior
# distribution and Est.Error is its standard deviation. l-95% CI and u-95% CI
# are the bounds of an equal-tailed 95% credible interval, that is, the 2.5%
# and the 97.5% quantile of the posterior distribution. Rhat and the two
# effective sample sizes (ESS) tell us whether we can trust the MCMC chains.
# Values of Rhat close to 1 suggest that the chains converged.

# Posterior distribution -----------------------------------------------------

# The summary is computed from the posterior draws, which we can extract with
# the function `as_draws_df()`. Each row is one draw, and each parameter of
# the model has its own column.

posteriors <- as_draws_df(model)
posteriors

# We can use these draws to plot the posterior distribution of the slope.

# Plot posterior distribution
posteriors %>%
  ggplot(aes(x = b_Petal.Length)) +
  geom_histogram(color = "white", fill = "#00757f", bins = 40) +
  labs(x = "Effect of petal length on sepal length")

# Everything the summary reports about the slope can be computed from this
# one column.

mean(posteriors$b_Petal.Length)
sd(posteriors$b_Petal.Length)
quantile(posteriors$b_Petal.Length, probs = c(.025, .975))

# Comparison with a frequentist model ----------------------------------------

# How different are these results from the ones we would get with `lm()`?

# Fit frequentist model
model_freq <- lm(Sepal.Length ~ Petal.Length, data = iris)

# Compare the coefficients
coef(summary(model_freq))
confint(model_freq)
fixef(model)

# The two models agree to the second decimal, both in the estimates and in
# the intervals. This is no coincidence: we did not specify any priors, and
# by default `brms` uses flat priors for the regression coefficients. With
# flat priors, the posterior distribution is driven by the likelihood alone.
# What differs is the interpretation. The 95% credible interval contains the
# slope with a probability of 95%, given the model and the data, which is a
# statement the confidence interval does not allow.

# Trace plots ----------------------------------------------------------------

# Before we interpret a model, we should check whether the MCMC chains
# converged. The function `plot()` shows the posterior distribution of each
# parameter and, next to it, the trace plot of the four chains.

plot(model)

# The package `bayesplot` offers the same plot with more options, for
# example, for a single parameter.

library(bayesplot)
mcmc_trace(posteriors, pars = "b_Petal.Length")

# The chains overlap and move around the same value without any trend. This
# is how trace plots should look.

# Exercises ==================================================================

# Exercise 1: The interval in the summary is an equal-tailed interval.
# Compute the 95% highest density interval (HDI) of the slope with the
# function `hdi()` from the package `bayestestR`. Does it differ from the
# interval in the summary? Can you also plot it?

# Possible solution

# The function `hdi()` accepts a vector of draws as well as the entire model.

library(bayestestR)

# HDI of the slope
hdis <- hdi(posteriors$b_Petal.Length, ci = .95)
hdis

# HDIs of all regression coefficients
hdi(model, ci = .95)

# Plot
plot(hdis)

# The HDI and the equal-tailed interval are practically the same here. This
# is what we should expect, because the posterior distribution of the slope
# is symmetric. The two intervals differ when a posterior distribution is
# skewed, as is often the case for standard deviations.

# Exercise 2: Add the width of the petals (`Petal.Width`) as a second
# predictor. What happens to the effect of `Petal.Length`?

# Possible solution

model2 <- brm(Sepal.Length ~ Petal.Length + Petal.Width, data = iris, seed = 42)

summary(model2)

# The effect of `Petal.Length` becomes larger (.54 instead of .41), but also
# less certain: the standard deviation of its posterior distribution rises
# from .02 to .07. The reason is that the two predictors are highly
# correlated (r = .96), which makes it hard to tell their effects apart.
# Holding the length of the petals constant, flowers with wider petals tend
# to have somewhat shorter sepals. We can compare the two posterior
# distributions of `Petal.Length` directly.

bind_rows(
  as_draws_df(model) %>% as_tibble %>% mutate(model = "one predictor"),
  as_draws_df(model2) %>% as_tibble %>% mutate(model = "two predictors")
) %>%
  ggplot(aes(x = b_Petal.Length, linetype = model)) +
  geom_density(color = "#00757f") +
  labs(x = "Effect of petal length on sepal length", linetype = "")

# Exercise 3: Does the first model describe the data well? Use the function
# `pp_check()` to compare data that are simulated from the model with the
# observed data.

# Possible solution

# The function `pp_check()` draws the distribution of the observed outcome
# (`y`) and the distributions of data sets that were simulated from the
# posterior (`yrep`), here 100 of them.

pp_check(model, ndraws = 100)

# The simulated data sets cover the observed distribution quite well. A
# simple linear model with a normally distributed error seems to be a
# reasonable description of these data.
