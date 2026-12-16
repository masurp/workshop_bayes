# =============================================================================
# Multilevel modeling in brms (with solutions)
# =============================================================================

# This tutorial introduces the process of fitting multilevel models as
# implemented in `brms`, from random intercepts and slopes to the posterior
# distributions of individual schools.

# Introduction ===============================================================

# This tutorial introduces the process of fitting multilevel models as
# implemented in `brms` (https://paul-buerkner.github.io/brms/). The formula
# syntax is very similar to that of the package `lme4` to provide a familiar
# and simple interface for performing multilevel regression analyses. So if
# you are familiar with fitting multilevel models in `lme4`, using `brms`
# will be a no-brainer.

# Preparation ================================================================

# Loading packages -----------------------------------------------------------

# For this tutorial, we will again load a number of different packages, with
# `brms` at the core.

library(tidyverse)
library(brms)
library(insight)
library(bayestestR)
library(bayesplot)
library(psych)

# Getting data ---------------------------------------------------------------

# For this tutorial, we will use a data set on students in schools from the
# 1982 High School and Beyond survey (Bryk & Raudenbush, 1992). It is part of
# the package `nlme`, which is installed together with R, so we do not have
# to download anything. The data are stored in two tables: `MathAchieve`
# contains the students and `MathAchSchool` the schools. We join the two and,
# to keep the models quick to fit, draw a random sample of 20 of the 160
# schools.

# Students (level 1)
students <- nlme::MathAchieve %>%
  as_tibble %>%
  transmute(school = as.character(School),
            ses = SES,
            math = MathAch,
            sex = as.character(Sex),
            minority = as.character(Minority))

# Schools (level 2)
schools <- nlme::MathAchSchool %>%
  as_tibble %>%
  transmute(school = as.character(School),
            sector = as.character(Sector))

# Random sample of 20 schools
set.seed(42)
ids <- sample(sort(unique(students$school)), 20)

# Joining both tables
d <- students %>%
  left_join(schools, by = "school") %>%
  filter(school %in% ids)
head(d)

# Let's explore some of the variables ----------------------------------------

# To get a better understanding of the data set, let's run some descriptive
# analyses and visualizations of the main variables.

# Schools
d %>%
  group_by(school) %>%
  tally

# Public or Catholic?
d %>%
  distinct(school, sector) %>%
  group_by(sector) %>%
  tally

# Socio-Demographics
table(d$sex)

# We have 20 different schools with student numbers ranging from 19 to 60.
# Eleven of them are Catholic schools and nine are public schools.

d %>%
  select(ses, math) %>%
  describe

# We have two variables that could be interesting to investigate, as well as
# a number of moderators that we could further include (e.g., the sector of
# the school). Let us for now look at the relationship between the
# socio-economic status of the students (ses, a standardized index that
# combines the education, the occupation and the income of the parents) and
# performing in a math test (the score ranges from about -3 to 25). To get a
# better understanding of the variables, we plot their relationships across
# schools.

# Overall (complete pooling)
d %>%
  ggplot(aes(x = ses, y = math)) +
  geom_point(alpha = .3) +
  geom_smooth(method = "lm", color = "#d0661a")

# Per school (no pooling)
d %>%
  ggplot(aes(x = ses, y = math)) +
  geom_point(alpha = .3) +
  geom_smooth(method = "lm", color = "#d0661a") +
  facet_wrap(~school)

# The first plot ignores the schools and fits one line to all students
# (complete pooling). The second plot fits a separate line to each school as
# if the schools had nothing in common (no pooling). A multilevel model lies
# between these two extremes.

# Multilevel regression analysis =============================================

# In a multilevel regression framework, we not only specify the typical
# regression formula (e.g., `y ~ x`), we also need to specify so-called
# random effects, i.e., which of the effects (including the intercept) are
# allowed to vary across the grouping variables (in this case: schools).

# Fitting a multilevel model with `brms` -------------------------------------

# If you are familiar with the syntax of `lme4`, specifying a multilevel
# model in `brms` is simple. Next to the traditional part of the formula, we
# can specify random effects like so:

# - Random intercept only: `+ (1|group)`
# - Random intercept, random slope: `+ (1 + x|group)`

# In our example, we are going to estimate a random intercept and slope model
# in which both intercept and the effect of socio-economic status on math are
# allowed to vary across schools. Let's also estimate the complementary
# Frequentist model with `lme4` to investigate differences.

# Fit Bayesian model
m1 <- brm(math ~ ses + (1 + ses|school), data = d, seed = 42)

# Fit frequentist model
m1_freq <- lme4::lmer(math ~ ses + (1 + ses|school), data = d)

# Investigate results
summary(m1)
summary(m1_freq)

# As we can see, both models come to similar conclusions with regard to the
# relationship between socio-economic status and math performance. The
# Frequentist model suggests that the effect is positive and significant:
# with one unit more on the index of socio-economic status, the math score is
# about 2 points higher (b = 2.07, t = 6.0). The Bayesian posterior
# distribution suggests that the most probable values lie around 2 as well,
# and the 95% credible interval (roughly 1.4 to 2.8) is far away from zero.
# We may hence likewise conclude that students with a higher socio-economic
# status perform better in the math test. We also see that the schools differ
# considerably in their average math score (the standard deviation of the
# intercepts is about 2.8). The effect itself seems to vary less across
# schools, and we cannot say with any certainty by how much: the credible
# interval of its standard deviation ranges from almost 0 to 1.8 (something
# we will come back to later).

# Posterior distributions ----------------------------------------------------

# Let's quickly have a look at the types of posterior distributions that we
# can extract from the model. We get considerably more posteriors from a
# Bayesian multilevel model compared to a Bayesian linear regression model.
# For example, we can also visualize the posterior distribution for the
# variance around the main effect across schools. It is here where a
# particular strength of Bayesian analysis lies: We get posterior
# distributions for various parameters of our model and can thus also
# formulate and test hypotheses related to them!

# Inspection of the posterior distributions
param <- as_draws_df(m1) %>%
  as_tibble
names(param)
head(param)

# Quick visual inspection of the main effect posterior with HDIs
param$b_ses %>%
  hdi(ci = c(.9, .95, .99)) %>%
  plot +
  scale_fill_manual(values = c("#00757f", "#57b6c0", "#9dd1d7", "#d3ebee")) +
  labs(title = "Effect of socio-economic status on math")

# Quick visual inspection of the variance of the main effect across schools
param$sd_school__ses^2 %>%
  hdi(ci = c(.9, .95, .99)) %>%
  plot +
  scale_fill_manual(values = c("#00757f", "#57b6c0", "#9dd1d7", "#d3ebee")) +
  labs(title = "Variance of the effect")

# Setting meaningful priors --------------------------------------------------

# Similar to our earlier tutorial, let us think about adjusting the default
# priors. Again, we can use the function `get_prior` to better understand
# what priors we can specify.

get_prior(formula = math ~ ses + (1 + ses|school), data = d)

# In the multilevel framework, we have several different types of parameters
# for which we can set prior assumptions. First and foremost (and similar to
# the standard regression analysis), we have to specify our assumptions for
# the fixed effects (i.e., for the intercept and the relationship between our
# variables of interest). Next, we can also set priors for the random effects
# (i.e., both for random intercepts and random slopes). And finally, we can
# also set priors for the correlation between random intercepts and slopes
# and for sigma.

# Bear in mind: These are the possible priors for a simple bivariate model.
# It becomes gradually more complex with more predictors, interactions, more
# random effect structures (e.g., cross-classified models, hierarchically
# nested models...).

# priors_complex <- c(
#   # fixed effects
#   prior(normal(...), class = Intercept),
#   prior(normal(...), class = b, coef = ses),
#   # random effects
#   prior(cauchy(...), class = sd, coef = Intercept, group = school),
#   prior(cauchy(...), class = sd, coef = ses, group = school),
#   # correlation between random intercept (and if necessary slope)
#   prior(lkj(...), class = cor, group = school),
#   # sigma
#   prior(cauchy(...), class = sigma)
# )

# Rerunning the analyses -----------------------------------------------------

# Instead of specifying all priors, we can also just specify those for which
# we have prior assumptions and leave the remaining ones at the defaults of
# `brms`. For this example, I will only specify the fixed effects.

# The math score ranges from about -3 to 25. Without having seen the data, we
# would expect an average student somewhere in the middle of this scale. We
# therefore center the prior for the intercept on 12 and choose a standard
# deviation of 5, which still gives some credibility to all averages between
# 2 and 22. For the effect, we center the prior on zero, as it could be
# positive or negative. One unit on the index of socio-economic status is a
# large difference between two students (more than one standard deviation),
# yet the math scores themselves have a standard deviation of about 7. A
# difference of more than 10 points per unit would thus be implausibly large.
# A normal distribution with a standard deviation of 5 expresses this: about
# 95% of it lies between -10 and 10.

# Intercept
x <- seq(-10, 35, by = .01)
y <- dnorm(x, 12, 5)
ggplot(NULL, aes(x, y)) + geom_line(color = "#8a8a80") + xlim(-5, 30)

# Effect
x <- seq(-20, 20, by = .01)
y <- dnorm(x, 0, 5)
ggplot(NULL, aes(x, y)) + geom_line(color = "#8a8a80") + xlim(-15, 15)

# Set priors
priors_simple <- c(
  prior(normal(12, 5), class = Intercept),
  prior(normal(0, 5), class = b, coef = ses)
)

# Then, we refit our model. I also change some other parameters to adjust the
# results to my liking.

# Fit model
m2 <- brm(math ~ ses + (1 + ses|school),
          prior = priors_simple,
          sample_prior = T,  # to include prior draws
          warmup = 1500,
          iter = 6500,       # a bit better estimation
          chains = 2,
          cores = 2,
          data = d,
          seed = 42)         # for replicability

# Investigate results
summary(m2)

# Quick comparison between models
hdi(get_parameters(m1))
hdi(get_parameters(m2)) # not really better, but also not worse ;)

# Similar to our other tutorial, we can extract posterior samples and plot
# the difference between prior and posterior distributions.

# Get prior and posterior samples
posteriors <- get_parameters(m2) %>%
  as_tibble %>%
  mutate(type = "posterior")
priors <- prior_draws(m2) %>%
  as_tibble %>%
  select(b_ses) %>%
  mutate(type = "prior")

# Plot
bind_rows(posteriors, priors) %>%
  ggplot(aes(x = b_ses, fill = type)) +
  geom_density(alpha = .8) +
  labs(x = expr(theta), y = "", fill = "") +
  scale_fill_manual(values = c("#00757f", "#8a8a80"))

# It is pretty obvious that the data updated our rather vague prior belief
# considerably.

# Convergence checks ---------------------------------------------------------

# Exercise 1: Check whether the MCMC chains converge. Use both statistical
# parameters and visualizations!

# Possible solution

# We start with the statistical parameters. The summary of the model above
# already showed Rhat values of 1.00 and effective sample sizes in the
# thousands for all parameters. As the model also estimates an intercept and
# a slope for each school, we extract all Rhat values and look at the largest
# ones. The function `neff_ratio()` gives us the effective sample size as a
# share of the number of draws.

# Rhat of all parameters, largest first (bayesplot has a function with the
# same name, so we call the one from brms explicitly)
brms::rhat(m2) %>%
  enframe(name = "par", value = "rhat") %>%
  arrange(desc(rhat))

# Lowest ratios of effective sample size to number of draws
neff_ratio(m2) %>%
  enframe(name = "par", value = "ratio") %>%
  arrange(ratio)

# All Rhat values are below 1.01. The lowest ratios of effective sample size
# belong to the intercept and to the standard deviations of the random
# effects, which are typically the parameters that are hardest to sample in a
# multilevel model. They are above 0.1, a common rule of thumb for when to
# worry, and they still correspond to well over a thousand effective draws.
# Next, we look at the trace plots and at the auto-correlation.

draws <- as_draws_df(m2)
pars <- c("b_Intercept", "b_ses", "sd_school__Intercept",
          "sd_school__ses", "cor_school__Intercept__ses", "sigma")

# Trace plots
mcmc_trace(draws, pars = pars, facet_args = list(nrow = 3))

# Auto-correlation
mcmc_acf(draws, pars = pars, lags = 20)

# The two chains overlap in all trace plots and show no trend. Some
# parameters (the intercept and the standard deviations of the random
# effects) show a bit of auto-correlation over the first lags, which is why
# their effective sample sizes are lower. Finally, `brms` did not warn us
# about divergent transitions when it fitted the model. Taken together, there
# is no sign that the chains did not converge.

# Hypothesis tests -----------------------------------------------------------

# Exercise 2: Test whether the following hypothesis holds given the estimated
# model (m2). Also use the available tools to visualize this inference
# approach.

# > Students with a higher socio-economic status will perform better on the
#   math test: their score is 2 points higher when their status is exactly
#   one unit higher on the index. We consider differences between 1.5 and 2.5
#   points to be equivalent to such an effect.

# Possible solution

# The hypothesis names a range of values that we consider equivalent to the
# expected effect. We can thus treat this range as a region of practical
# equivalence (ROPE) and check how much of the 95% HDI of the effect lies
# inside of it.

# 95% HDI of the effect
hdi(m2, parameters = "b_ses")

# Share of the HDI inside the ROPE
(rope_ses <- rope(m2, range = c(1.5, 2.5), ci = .95, parameters = "b_ses"))

# Plot
plot(rope_ses)

# About 88% of the 95% HDI lies inside the ROPE. The most credible values of
# the effect are thus in line with the hypothesis. Yet, the HDI (1.35 to
# 2.73) is not completely inside the ROPE, so with the usual decision rule we
# can neither accept nor reject the hypothesis: the data are also compatible
# with effects that are somewhat smaller than 1.5 or larger than 2.5. We can
# also compute probabilities from the posterior draws directly.

param <- as_draws_df(m2) %>%
  as_tibble

# Probability that the effect lies between 1.5 and 2.5
mean(param$b_ses > 1.5 & param$b_ses < 2.5)

# Probability that the effect is positive
p_direction(m2, parameters = "b_ses")

# Given the model and the data, the probability that the effect lies in the
# hypothesized range is about 84%, and it is practically certain that the
# effect is positive.

# Other fun stuff ============================================================

# Because we get various posteriors for different parameters in our model, we
# can investigate our model in much more detail. For example, we can extract
# posterior distributions for the random effects (i.e., deviations from the
# fixed effects per school). We can use these to plot posterior histograms
# for each school. The grey area is the region from 1.5 to 2.5 that we used
# in the hypothesis test above.

# Extracting parameters
param <- as_draws_df(m2) %>%
  as_tibble

# Posterior distribution per school
param %>%
  select(b_ses, contains(",ses]")) %>%
  sample_n(size = 200) %>%
  gather(key, value, -b_ses) %>%
  separate(key, c("school", "parameter"), sep = ",") %>%
  mutate(school = str_remove(school, "r_school\\["),
         value = b_ses + value) %>%
  ggplot(aes(x = value)) +
  annotate("rect", xmin = 1.5, xmax = 2.5, ymin = 0, ymax = Inf, fill = "grey", alpha = .4) +
  geom_histogram(fill = "#00757f", color = "white") +
  geom_vline(xintercept = 0, linetype = "dashed") +
  facet_wrap(~school, nrow = 4) +
  labs(x = "Possible parameter values")

# Of course we can also plot the probable regression lines per school. With a
# bit of data wrangling we get an interesting plot that shows quite vividly
# how the schools differ with regard to the relationship between
# socio-economic status and math: the lines differ more in their height than
# in their slope.

# Sample of regression lines per school
param %>%
  select(b_Intercept, b_ses, contains("r_school[")) %>%
  sample_n(size = 200) %>%
  gather(key, value, -b_ses, -b_Intercept) %>%
  separate(key, c("school", "parameter"), sep = ",") %>%
  mutate(school = str_remove(school, "r_school\\[")) %>%
  group_by(school, parameter) %>%
  mutate(id = 1:n()) %>%
  spread(parameter, value) %>%
  mutate(intercept = b_Intercept + `Intercept]`,
         ses = b_ses + `ses]`,
         median_int = median(intercept),
         median_ses = median(ses)) %>%
  ggplot() +
  geom_abline(aes(intercept = intercept,
                  slope = ses),
              color = "grey50", linewidth = 1/4, alpha = .2) +
  geom_abline(aes(intercept = median_int,
                  slope = median_ses),
              color = "#00757f", linewidth = 1) +
  facet_wrap(~school, nrow = 4) +
  xlim(-2.5, 1.7) +
  ylim(0, 25)

# Exercise 3: To practice fitting multilevel models with `brms`, try to
# recreate the following example in a Bayesian framework:
# <https://osf.io/czfv5>. The study represents an experience sampling design.
# Participants were prompted several times a day, right after they used their
# smartphone. The short questionnaire asked about their trust towards the
# respective conversation partner (e.g., during a WhatsApp chat) and how much
# they disclosed themselves.

# Think about ways to test the main hypotheses and how to visualize the
# analyses and results. Below, I provided some first code to load the data
# and how to merge them.

d.situ <- read.csv2("https://osf.io/m586g/download", header = TRUE, na.strings = "NA")
d.pers <- read.csv2("https://osf.io/mdjrc/download", header = TRUE, na.strings = "NA")

d_long <- left_join(d.situ, d.pers) %>%
  na.omit %>%
  select(id, age, sex, time, it, sd) %>%
  as_tibble

head(d_long)

# Possible solution

# The code of this solution is not run on this page, because the data would
# have to be downloaded each time the page is built. It runs as it stands in
# the script with the solutions.

# The data contain 1,104 situations of 164 participants. Trust (`it`) and
# self-disclosure (`sd`) were both measured in each situation on a scale from
# 0 to 10. A relationship between the two can therefore mean two things.
# Within a person, people may disclose more in situations in which they trust
# their conversation partner more than they usually do. Between persons,
# people who generally trust their conversation partners more may generally
# disclose more. To separate the two, we compute each person's mean of trust
# (between) and the deviation of each situation from this mean (within).

d_long <- d_long %>%
  group_by(id) %>%
  mutate(it_between = mean(it),
         it_within = it - it_between) %>%
  ungroup

# We then predict self-disclosure with both variables. The intercept and the
# within-person effect of trust are allowed to vary across participants. As
# trust and self-disclosure share the same scale from 0 to 10, an effect of
# more than 2 points per point of trust in either direction would be
# surprising, which we express with a normal prior with a standard deviation
# of 1.

priors_esm <- c(
  prior(normal(5, 5), class = Intercept),
  prior(normal(0, 1), class = b)
)

m3 <- brm(sd ~ it_within + it_between + (1 + it_within|id),
          prior = priors_esm,
          sample_prior = T,
          data = d_long,
          seed = 42)

# Results
summary(m3)

# Before interpreting the results, check the Rhat values and the trace plots
# as in exercise 1. Then look at three things: the posterior distributions of
# the two effects of trust, the standard deviation of the within-person
# effect across participants (`sd(it_within)`), and the regression lines of
# single participants.

draws_esm <- as_draws_df(m3)

# Within- and between-person effect with 95% HDIs
hdi(m3, ci = .95)
mcmc_areas(draws_esm, pars = c("b_it_within", "b_it_between"), prob = .95)

# Are the effects larger than a negligible effect (here: 0.1 points)?
rope(m3, range = c(-.1, .1), ci = .95)
p_direction(m3)

# How much does the within-person effect vary across participants?
hdi(draws_esm$sd_id__it_within, ci = .95)

# Regression lines of 20 randomly chosen participants
set.seed(42)
some_ids <- sample(unique(d_long$id), 20)
coef(m3)$id[, "Estimate", ] %>%
  as_tibble(rownames = "id") %>%
  mutate(id = as.integer(id)) %>%
  left_join(d_long %>% distinct(id, mean_it = it_between), by = "id") %>%
  filter(id %in% some_ids) %>%
  ggplot() +
  geom_abline(aes(intercept = Intercept + it_between * mean_it,
                  slope = it_within),
              color = "#00757f", alpha = .5) +
  xlim(-5, 5) +
  ylim(0, 10) +
  labs(x = "Trust (deviation from the person's mean)", y = "Self-disclosure")

# In our run, both effects of trust were positive with posterior means of
# about 0.2: in situations in which participants trusted their conversation
# partner one point more than usual, they disclosed about 0.2 points more.
# The within-person effect was estimated with much more certainty than the
# between-person effect, whose 95% HDI came close to zero.
