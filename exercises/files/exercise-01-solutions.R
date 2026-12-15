# =============================================================================
# Bayesian basics and distributions (with solutions)
# =============================================================================

# In this tutorial, we are going to explore some basics of Bayesian
# statistics, including exercises to understand what it means to sample from
# a distribution, mathematically deriving posterior distributions, etc.

# Introduction ===============================================================

# If you are new to Bayesian statistics, consider working through the slides
# of Session 1, which introduce the basic concepts and exemplify Bayesian
# analysis based on real-world data.

# For a more practical tutorial on how to use the package `brms` to fit
# Bayesian regression models, see Exercise III.

library(tidyverse)

# Basics of data simulation ==================================================

# Before we engage with some Bayesian thinking, let us explore a bit how we
# can simulate data in R. All of these functions are included in base R, so
# no need for extra packages.

# Creating vectors of numbers ------------------------------------------------

# We can of course create data by simply using the function `c()` (= combine)
# to create a vector. Naturally it would be too tedious to literally create
# all vectors by hand. A first simple solution that is often handy is to
# repeat certain values with the function `rep()`. Also, don't forget that we
# can create consecutive numbers (or letters) with the colon.

# A vector of 6 values
c(1, 1, 1, 0, 0, 0)
c(rep(1, 3), rep(0, 3))

# Consecutive numbers
c(1:10)

# Sampling from a vector -----------------------------------------------------

# Data generation processes often have a certain randomness. For example, it
# could be the case that we want to "sample" one or several numbers from a
# larger vector. For this, we can use the function `sample()`, which takes
# the vector as the first argument and the size (= number of items to choose)
# as the second argument.

# Random numbers from a vector
sample(c(1:100), size = 2)

# Replicating procedures -----------------------------------------------------

# If we want to repeatedly sample from a vector (or later from a
# distribution), we need to "replicate" the procedure. Bear in mind:
# Replicating using the function `replicate()` is not the same thing as
# repeating using the function `rep()`!

# Repeating
rep(sample(c(1:100), 2), 2)

# Replicating
replicate(n = 2, expr = sample(c(1:100), 2))
replicate(n = 2, expr = sample(c(1:100), 2), simplify = F)
replicate(n = 2, expr = sample(c(1:100), 2)) %>% as.vector

# Sampling from distributions ================================================

# To exemplify some Bayesian basics, it is important to understand that we
# can also sample values from a distribution (that can be mathematically
# described).

# Random generation of numbers drawn from a distribution ---------------------

# R provides several functions that all work in the same way and allow us to
# produce different types of distributions.

# Uniform distribution
runif(n = 1, min = 0, max = 10)

# Normal (gaussian) distribution
rnorm(n = 1, mean = 0, sd = 1)
rnorm(10, 5, 2)

# Beta distribution
rbeta(10, 1, 1)

# Binomial distribution
rbinom(n = 1, size = 10, .5)
replicate(10, rbinom(n = 1, size = 10, .5))

# Question: Draw n = 1000 values from a beta distribution that is symmetric
# and bell-shaped, so that it resembles a normal (Gaussian) distribution
# (e.g., a beta distribution with the shapes $\alpha$ = 20 and $\beta$ = 20).
# How would you plot this distribution? (Don't forget to load packages that
# you might need)

# Possible solution

# A beta distribution is symmetric around .50 when both shapes are equal, and
# the larger the two shapes are, the more it looks like a normal
# distribution. We draw 1000 values and plot them as a histogram.

# Draw 1000 values from a symmetric beta distribution
x <- rbeta(n = 1000, shape1 = 20, shape2 = 20)

# Plot
ggplot(NULL, aes(x = x)) +
  geom_histogram(color = "white", fill = "#2f74b5", bins = 40) +
  xlim(0, 1)

# With smaller shapes that are still equal (try `rbeta(1000, 2, 2)`), the
# distribution remains symmetric, but it is too flat to pass as a normal
# distribution.

# Density functions ----------------------------------------------------------

# Remember the coin toss? How can we estimate the probability of observing 4
# heads out of 10 tosses if the probability of success is assumed to be 50%?
# Well, the `dbinom()` function can help us to estimate that probability!

dbinom(x = 4, size = 10, prob = .5)

# To visualize the full binomial distribution (aka the likelihood for the
# coin toss example), we need to estimate the probability of observing 4
# heads out of 10 tosses for all potential success probabilities.

# Create a sequence of probabilities from 0 to 1
x <- seq(0, 1, by = .001)

# Estimate the probabilities of observing 4 out of 10 for all success probabilities
y <- dbinom(4, 10, x)

# Plot
ggplot(NULL, aes(x = x, y = y)) +
  geom_line(color = "#2f74b5")

# Question: How could we produce a beta density plot with the shapes $\alpha$
# = 2 and $\beta$ = 20 across probabilities from 0 to 1? How would you plot
# this?

# Possible solution

# The logic is the same as for the binomial distribution above. Yet, this
# time the sequence from 0 to 1 is the value whose density we want to know,
# and the two shapes are fixed.

# Create a sequence of probabilities from 0 to 1
x <- seq(0, 1, by = .001)

# Density of each of these values under a Beta(2, 20) distribution
y <- dbeta(x, shape1 = 2, shape2 = 20)

# Plot
ggplot(NULL, aes(x = x, y = y)) +
  geom_line()

# The coin toss example ======================================================

# Let us consider the classical coin toss example.

# Prior belief ---------------------------------------------------------------

# In a first step, let us compute our prior belief that the coin is "fair".
# In other words, there should be a high probability that we observe heads
# 50% of the time. We can do so by creating a beta distribution, centered
# around .50 and a steep decrease for values lower and higher. We immediately
# standardize the prior values to make sure we can compare them to a
# potential likelihood later.

d <- tibble(prob = seq(0, 1, by = .001),
            prior = dbeta(prob, 30, 30)) %>%
  mutate(prior = prior/sum(prior))   # standardization

# Plot
d %>%
  ggplot(aes(x = prob,
             y = prior)) +
  geom_line(color = "#8a8a80") +
  labs(x = expr(theta),
       y = "",
       title = "Prior",
       subtitle = "Beta(30, 30)")

# Question: How do we need to change the code to make our prior belief less
# (or more) certain?

# Possible solution

# We change the two shapes of the beta distribution. As long as both are
# equal, the prior stays centered around .50. Smaller shapes spread the
# belief over more values (less certain), larger shapes concentrate it around
# .50 (more certain).

tibble(prob = seq(0, 1, by = .001),
       less_certain = dbeta(prob, 5, 5),
       as_before = dbeta(prob, 30, 30),
       more_certain = dbeta(prob, 200, 200)) %>%
  gather(key, value, -prob) %>%
  group_by(key) %>%
  mutate(value = value/sum(value)) %>%   # standardization per prior
  ggplot(aes(x = prob, y = value, linetype = key)) +
  geom_line(color = "#8a8a80") +
  labs(x = expr(theta),
       y = "",
       linetype = "",
       title = "Three priors",
       subtitle = "Beta(5, 5), Beta(30, 30) and Beta(200, 200)")

# Likelihood -----------------------------------------------------------------

# As learned earlier, we write code that simulates a coin toss. By repeatedly
# sampling from a vector with two options ("heads" and "tails"), we get a
# vector that represents our coin tosses. I am using the function
# `set.seed()` here to make this coin tossing reproducible. Feel free to use
# a different value and see how it affects the outcome.

# Coin toss
set.seed(5)
toss <- sample(c("tails", "heads"), size = 10, replace = T)

# Summary
table(toss)

# Frequency Plot
ggplot(NULL,
       aes(x = toss)) +
  geom_bar(fill = "#2f74b5", width = .5) +
  scale_y_continuous(n.breaks = 5, limits = c(0, 8)) +
  labs(x = "")

# This is our data (= observable evidence). Now we would like to compute a
# likelihood distribution that reflects this observation. As we learned, coin
# tosses can be represented via a binomial distribution (remember logistic
# regression?). In my case, I observed heads only twice in 10 trials. I hence
# count the number of heads, use the function `dbinom()` and enter these
# values as first two arguments. We again standardize to make it comparable
# to the prior distribution (aka putting them on the same scale).

# Number of heads
heads <- sum(toss == "heads")
heads

# Compute likelihood
d <- d %>%
  mutate(likelihood = dbinom(x = heads, size = 10, prob = prob),
         likelihood = likelihood/sum(likelihood))

# Plot
d %>%
  gather(key, value, -prob) %>%
  mutate(key = factor(key,
                      levels = c("prior", "likelihood"))) %>%
  ggplot(aes(x = prob, y = value, color = key)) +
  geom_line() +
  scale_color_manual(values = c("#8a8a80", "#2f74b5")) +
  labs(x = expr(theta),
       y = "",
       color = "",
       title = "Prior & Likelihood")

# As we can see, our likelihood is quite different from our prior assumption.
# After all, based on our 10 trials, we can't really assume that we have a
# fair coin (but, we all know that sample size matters of course!).

# Posterior ------------------------------------------------------------------

# How can we now compute the posterior distribution? Simply by multiplying
# the prior with the likelihood. Because the beta distribution (prior) is a
# conjugate prior for the binomial distribution (likelihood), we get another
# beta distribution by multiplying them. We again standardize to make all
# three comparable.

d <- d %>%
  mutate(posterior = (prior*likelihood)/sum(prior*likelihood))

d %>%
  gather(key, value, -prob) %>%
  mutate(key = factor(key,
                      levels = c("prior", "likelihood", "posterior"))) %>%
  ggplot(aes(x = prob, y = value, color = key)) +
  geom_line() +
  scale_color_manual(values = c("#8a8a80", "#2f74b5", "#a81132")) +
  labs(x = expr(theta), y = "", color = "",
       title = "Prior, likelihood & posterior")

# As we can see, the likelihood adjusted the prior belief slightly. The
# posterior distribution now suggests a somewhat biased coin that shows tails
# slightly more often than heads.

# Yet, it should be clearly visible that we do not fully base our posterior
# belief on the data, the prior actually has a considerable influence on our
# posterior belief. And why should it not? I am sure everyone will agree that
# the data here is less informative than our experience of how coins
# generally fall...

# Question: Let's practice. Let's say we toss the coin again ten times. Can
# we use our previous posterior as new prior and our new data as new
# likelihood? What does the posterior look like after that? And what happens
# if we toss the coin 100 times?

# Remember, we can compute the posterior beta distribution like so:

# $Beta(30, 30) \times Binomial(2, 10, \theta)$

# $Beta(2 + 30, 10 - 2 + 30)$

# Possible solution

# Yes, we can. The posterior of the first ten tosses, Beta(32, 38), is what
# we believe before the new tosses, so it serves as the new prior. We toss
# the coin ten more times and repeat the three steps from above.

# Ten new tosses
set.seed(10)
toss2 <- sample(c("tails", "heads"), size = 10, replace = T)
heads2 <- sum(toss2 == "heads")
heads2

# The previous posterior is the new prior
d2 <- tibble(prob = d$prob,
             prior = d$posterior) %>%
  mutate(likelihood = dbinom(x = heads2, size = 10, prob = prob),
         likelihood = likelihood/sum(likelihood),
         posterior = (prior*likelihood)/sum(prior*likelihood))

# Plot
d2 %>%
  gather(key, value, -prob) %>%
  mutate(key = factor(key,
                      levels = c("prior", "likelihood", "posterior"))) %>%
  ggplot(aes(x = prob, y = value, color = key)) +
  geom_line() +
  scale_color_manual(values = c("#8a8a80", "#2f74b5", "#a81132")) +
  labs(x = expr(theta), y = "", color = "",
       title = "Ten more tosses")

# This time we observed heads five times. Following the rule above, the new
# posterior is Beta(32 + 5, 38 + 10 - 5) = Beta(37, 43). We can check that
# the values we computed step by step are the same as this beta distribution.

# Posterior according to the rule for conjugate priors
check <- dbeta(d2$prob, 37, 43)
check <- check/sum(check)

# Same values as our posterior?
all.equal(d2$posterior, check)

# With 100 tosses, the data have much more to say. The likelihood becomes
# narrow, and so does the posterior, which now sits closer to the likelihood
# than to the prior.

# 100 new tosses
set.seed(100)
toss3 <- sample(c("tails", "heads"), size = 100, replace = T)
heads3 <- sum(toss3 == "heads")
heads3

# Again, the posterior of the first ten tosses is the prior
d3 <- tibble(prob = d$prob,
             prior = d$posterior) %>%
  mutate(likelihood = dbinom(x = heads3, size = 100, prob = prob),
         likelihood = likelihood/sum(likelihood),
         posterior = (prior*likelihood)/sum(prior*likelihood))

# Plot
d3 %>%
  gather(key, value, -prob) %>%
  mutate(key = factor(key,
                      levels = c("prior", "likelihood", "posterior"))) %>%
  ggplot(aes(x = prob, y = value, color = key)) +
  geom_line() +
  scale_color_manual(values = c("#8a8a80", "#2f74b5", "#a81132")) +
  labs(x = expr(theta), y = "", color = "",
       title = "One hundred more tosses")

# In our case, 50 of the 100 tosses showed heads, so the posterior is Beta(32
# + 50, 38 + 50) = Beta(82, 88). The belief that the coin is biased towards
# tails has become much weaker.
