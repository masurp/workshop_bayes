# The people of the introductory example and the timetable slide of session 1.
# Expected values come from hand calculation; each test says which.

test_that("the population of the slides consists of whole people", {
  # Hand calculation: 420 people, 20 infected; 95% of 20 = 19 detected;
  # 400 not infected, 5% of 400 = 20 false positives.
  p <- test_population(infected = 20, healthy = 400, sensitivity = .95, specificity = .95)
  expect_equal(nrow(p), 420)
  expect_equal(sum(p$infected), 20)
  expect_equal(sum(p$infected & p$positive), 19)
  expect_equal(sum(!p$infected & p$positive), 20)
})

test_that("sensitivity and specificity are not mixed up", {
  # Hand calculation: 80% of 10 = 8 detected; 10% of 30 = 3 false positives.
  p <- test_population(10, 30, sensitivity = .8, specificity = .9)
  expect_equal(sum(p$infected & p$positive), 8)
  expect_equal(sum(!p$infected & p$positive), 3)
})

test_that("every person has a place of their own", {
  # Invariant: no two icons may be drawn on top of each other.
  p <- test_population(20, 400, .95, .95)
  expect_equal(nrow(unique(p[c("x", "y")])), 420)
  # Ten rows: 20 infected fill two columns, 400 others fill forty.
  expect_equal(sort(unique(p$y)), 1:10)
  expect_equal(length(unique(p$x[p$infected])), 2)
  expect_equal(length(unique(p$x[!p$infected])), 40)
})

test_that("a test that would need a fraction of a person is refused", {
  # 95% of 10 people is 9.5.
  expect_error(test_population(10, 200, .95, .95), "whole people")
  # Full columns only: 15 people do not fill columns of ten.
  expect_error(test_population(15, 400, 1, .95), "multiples of 10")
  expect_error(test_population(20, 400, 1.2, .95), "between 0 and 1")
})

test_that("the frames enclose exactly the people who test positive", {
  # The defect this figure had: a frame that cut through a person. Invariant:
  # a frame contains the whole icon (.8 wide, 1 high around its place) of each
  # person with a positive test and touches no other icon.
  inside <- function(px, py, poly) {          # ray casting
    n <- nrow(poly); j <- c(n, seq_len(n - 1)); hit <- FALSE
    for (i in seq_len(n)) {
      k <- j[i]
      if ((poly$y[i] > py) != (poly$y[k] > py) &&
          px < (poly$x[k] - poly$x[i]) * (py - poly$y[i]) / (poly$y[k] - poly$y[i]) + poly$x[i])
        hit <- !hit
    }
    hit
  }
  for (p in list(test_population(20, 400, .95, .95), test_population(20, 100, .5, .9),
                 test_population(10, 30, .8, .9), test_population(20, 400, 1, .95))) {
    for (group in c(TRUE, FALSE)) {
      frame <- positive_frame(p, infected = group)
      for (i in seq_len(nrow(p))) {
        corners <- expand.grid(dx = c(-.4, .4), dy = c(-.4, .4))
        got <- mapply(function(dx, dy) inside(p$x[i] + dx, p$y[i] + dy, frame),
                      corners$dx, corners$dy)
        want <- p$positive[i] && p$infected[i] == group
        expect_true(all(got == want))
      }
    }
  }
})

test_that("the timetable has only sessions and exercises, with short titles", {
  f <- withr::local_tempfile(fileext = ".yml")
  writeLines(c(
    "days:",
    "  - label: \"Day 1 · Understanding\"",
    "    blocks:",
    "      - {kind: session, label: Session 1, title: Bayesian basics, duration: 150 min}",
    "      - {kind: break, title: Lunch, duration: 60 min}",
    "      - {kind: discussion, title: Q&A, duration: 30 min}",
    "  - label: \"Day 2 · Doing\"",
    "    blocks:",
    "      - kind: session",
    "        label: Session 4.1",
    "        title: \"Regression models in brms, part 1: simple and multiple regression\"",
    "        duration: 60 min"), f)
  d <- read_timetable(f)
  # Read off the file above by hand.
  expect_equal(d$day, c("Day 1", "Day 2"))
  expect_equal(d$theme, c("Understanding", "Doing"))
  expect_equal(d$title, c("Bayesian basics", "Simple and multiple regression"))
  expect_equal(d$label, c("Session 1", "Session 4.1"))
  expect_equal(d$minutes, c(150, 60))
})

test_that("a block without a duration is reported by name", {
  f <- withr::local_tempfile(fileext = ".yml")
  writeLines(c("days:", "  - label: \"Day 1 · A\"", "    blocks:",
               "      - {kind: session, title: Bayesian basics}"), f)
  expect_error(read_timetable(f), "Bayesian basics.*duration")
})

test_that("the timetable slide contains every session and exercise of schedule.yml", {
  # Integration test on the real file. Counted by hand in schedule.yml:
  # day 1 has 2 sessions and 2 exercises, day 2 has 4 and 2.
  d <- read_timetable(here::here("schedule.yml"))
  expect_equal(as.vector(table(d$day)), c(4, 6))
  html <- timetable_html(d)
  expect_equal(lengths(regmatches(html, gregexpr("class=\"bayes-tt__row", html))), 10)
  expect_no_match(html, "Welcome|Q&amp;A")
  expect_match(html, "<code>brms</code>", fixed = TRUE)
  # Special characters in a title are escaped for HTML.
  d$title[1] <- "Priors & data"
  expect_match(timetable_html(d), "Priors &amp; data", fixed = TRUE)
})
