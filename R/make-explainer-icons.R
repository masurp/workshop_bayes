# =============================================================================
# Small icons for the eight explainers, shown on the explainer cards (the
# explainers page, the session pages) and in the explainer band on the home
# page.
#
#   Rscript R/make-explainer-icons.R
#
# Each icon is a tiny ggplot in the colours of a Bayesian update (grey prior,
# blue likelihood, crimson posterior), without axes or text, so that it reads
# at 56 pixels. Written in a light and a dark version to assets/img/explainers/.
# =============================================================================

library(ggplot2)
source(here::here("R", "theme-bayes.R"))

out <- here::here("assets", "img", "explainers")
dir.create(out, recursive = TRUE, showWarnings = FALSE)

blank <- theme_void() +
  theme(plot.background = element_rect(fill = NA, colour = NA),
        plot.margin = margin(6, 6, 6, 6))
lw <- 2.4   # line width that survives being shown at 56 px

icons <- list(

  # Bayes' theorem as areas: a narrow column of infected people, most of them
  # positive (crimson), and a sliver of false positives among the healthy (blue).
  "belief-geometry" = function(tr, tk) {
    tiles <- data.frame(
      xmin = c(0, 0, .3, .3), xmax = c(.3, .3, 1, 1),
      ymin = c(0, .8, 0, .2),  ymax = c(.8, 1, .2, 1),
      fill = c(tr[["posterior"]], tk$hairline, tr[["likelihood"]], tk$hairline))
    ggplot(tiles) +
      geom_rect(aes(xmin = xmin, xmax = xmax, ymin = ymin, ymax = ymax, fill = I(fill)),
                colour = tk$surface, linewidth = 1.6) +
      coord_equal() + blank
  },

  "coin-update" = function(tr, tk) {
    x <- seq(0, 1, length.out = 300)
    d <- rbind(
      data.frame(x = x, y = dbeta(x, 3, 3),  k = "prior"),
      data.frame(x = x, y = dbeta(x, 8, 4),  k = "likelihood"),
      data.frame(x = x, y = dbeta(x, 10, 6), k = "posterior"))
    ggplot(d, aes(x, y, colour = k)) +
      geom_area(data = d[d$k == "posterior", ], fill = tr[["posterior"]], alpha = .25, colour = NA) +
      geom_line(linewidth = lw) +
      scale_colour_manual(values = tr, guide = "none") + blank
  },

  "sampling" = function(tr, tk) {
    set.seed(3)
    draws <- data.frame(x = rbeta(4000, 7, 4))
    x <- seq(0, 1, length.out = 300)
    ggplot(draws, aes(x)) +
      geom_histogram(aes(y = after_stat(density)), binwidth = .07, boundary = 0,
                     fill = tr[["prior"]], colour = tk$paper, linewidth = .8) +
      geom_line(data = data.frame(x = x, y = dbeta(x, 7, 4)), aes(x, y),
                colour = tr[["posterior"]], linewidth = lw) +
      coord_cartesian(xlim = c(.1, 1)) + blank
  },

  # Ten islands on a ring, each as large as its population; the king's tour
  # is the line between them.
  "king-markov" = function(tr, tk) {
    a <- seq(pi / 2, pi / 2 - 2 * pi, length.out = 11)[-11]
    isl <- data.frame(x = cos(a), y = sin(a), pop = 1:10)
    ggplot(isl, aes(x, y)) +
      geom_path(data = rbind(isl, isl[1, ]), colour = tr[["prior"]], linewidth = 1, linetype = "22") +
      geom_point(aes(size = pop), colour = tr[["posterior"]]) +
      scale_size(range = c(1.6, 6.5), guide = "none") +
      coord_equal(xlim = c(-1.25, 1.25), ylim = c(-1.25, 1.25)) + blank
  },

  "chains" = function(tr, tk) {
    set.seed(11)
    d <- do.call(rbind, lapply(1:3, function(k) {
      e <- as.numeric(stats::arima.sim(list(ar = .5), n = 26))
      data.frame(t = 1:26, y = e, k = c("prior", "likelihood", "posterior")[k])
    }))
    ggplot(d, aes(t, y, colour = k)) +
      geom_line(linewidth = 1.6, alpha = .9) +
      scale_colour_manual(values = tr, guide = "none") + blank
  },

  # A skewed posterior, its 95% HDI shaded, and a ROPE as a band around zero.
  "posterior-summaries" = function(tr, tk) {
    x <- seq(-1, 6, length.out = 400)
    y <- dgamma(x + .5, 3, 1.4)
    lo <- 0.1; hi <- 3.9
    d <- data.frame(x = x, y = y)
    ggplot(d, aes(x, y)) +
      annotate("rect", xmin = -.45, xmax = .45, ymin = -Inf, ymax = Inf,
               fill = tr[["likelihood"]], alpha = .2) +
      geom_area(data = d[d$x >= lo & d$x <= hi, ], fill = tr[["posterior"]], alpha = .35) +
      geom_line(colour = tr[["posterior"]], linewidth = lw) +
      blank
  },

  # Every batch of data makes the posterior narrower: the crimson ramp.
  "sequential-updating" = function(tr, tk) {
    x <- seq(-3, 4, length.out = 400)
    sds <- c(1.4, .9, .62, .45)
    mus <- c(.2, .9, 1.25, 1.4)
    d <- do.call(rbind, lapply(1:4, function(i)
      data.frame(x = x, y = dnorm(x, mus[i], sds[i]), k = factor(i))))
    ramp <- if (identical(tk, bayes_dark)) bayes_ramp_dark else bayes_ramp_light
    ggplot(d, aes(x, y, colour = k)) +
      geom_line(linewidth = 1.9) +
      scale_colour_manual(values = ramp[c(1, 2, 4, 5)], guide = "none") + blank
  },

  # Estimates per school without pooling (left) shrink towards the overall
  # mean under partial pooling (right).
  "partial-pooling" = function(tr, tk) {
    raw <- c(-1.6, -.9, -.3, .4, 1.1, 1.9)
    shrunk <- raw * .45
    d <- data.frame(id = seq_along(raw), raw = raw, shrunk = shrunk)
    ggplot(d) +
      geom_hline(yintercept = 0, colour = tr[["prior"]], linewidth = 1, linetype = "22") +
      geom_segment(aes(x = 0, xend = 1, y = raw, yend = shrunk), colour = tk$muted, linewidth = 1) +
      geom_point(aes(x = 0, y = raw), colour = tr[["likelihood"]], size = 4.5) +
      geom_point(aes(x = 1, y = shrunk), colour = tr[["posterior"]], size = 4.5) +
      coord_cartesian(xlim = c(-.2, 1.2), ylim = c(-2.1, 2.4)) + blank
  }
)

for (dark in c(FALSE, TRUE)) {
  tr <- if (dark) bayes_trio_dark else bayes_trio
  tk <- bayes_tokens(dark)
  for (nm in names(icons)) {
    ggsave(file.path(out, sprintf("%s-%s.png", nm, if (dark) "dark" else "light")),
           icons[[nm]](tr, tk), device = ragg::agg_png,
           width = 1.4, height = 1.4, dpi = 200, bg = "transparent")
  }
}
message("Wrote ", length(list.files(out)), " icons to ", out)
