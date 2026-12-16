# Sourced by the setup chunk of every deck: packages, theme, helpers, options.
suppressPackageStartupMessages({
  library(tidyverse)
})
source(here::here("R", "theme-bayes.R"))
source(here::here("R", "helpers.R"))
source(here::here("R", "people.R"))

knitr::opts_chunk$set(dev.args = list(bg = "transparent"), comment = "")
options(width = 80, scipen = 2, digits = 4)

# Set once here; individual chunks should not re-theme.
theme_set(theme_bayes(base_size = 13))

# Model fits are cached in fits/ (brm(..., file = fit_path("name"))). The folder
# is not under version control: a fit is rebuilt when it is missing.
fit_path <- function(name) {
  dir.create(here::here("fits"), showWarnings = FALSE)
  here::here("fits", name)
}
options(mc.cores = 4, brms.backend = "rstan")
source(here::here("R", "models.R"))
