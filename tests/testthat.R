# Run all R tests:  Rscript tests/testthat.R
library(testthat)
source(here::here("R", "theme-bayes.R"))
source(here::here("R", "helpers.R"))
source(here::here("R", "people.R"))
test_dir(here::here("tests", "testthat"), reporter = "summary", stop_on_failure = TRUE)
