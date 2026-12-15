# =============================================================================
# The three small figures of the "prior, data, posterior" cards on the home
# page and the session pages ({{< procedure >}} in _extensions/bayes/).
#
#   Rscript R/make-procedure-figures.R
#
# One running example, the coin toss of Session 1: a Beta(5, 5) prior about
# the probability of heads, ten tosses with seven heads, and the Beta(12, 8)
# posterior. All three share the same axes, so the posterior is visibly
# narrower than the prior. Each figure is written in a light and a dark
# version to assets/img/procedure/.
# =============================================================================

library(ggplot2)
source(here::here("R", "theme-bayes.R"))
source(here::here("R", "helpers.R"))

a0 <- 5; b0 <- 5                     # prior
tosses <- c(1, 0, 1, 1, 0, 1, 1, 1, 0, 1)
y <- sum(tosses); n <- length(tosses)  # 7 heads in 10 tosses
post <- beta_binomial_update(a0, b0, y, n)   # Beta(12, 8)
hdi <- hdi_of_icdf(qbeta, .95, shape1 = post[["shape1"]], shape2 = post[["shape2"]])

theta <- seq(0, 1, length.out = 401)
curves <- data.frame(
  theta      = theta,
  prior      = dbeta(theta, a0, b0),
  # the likelihood scaled to integrate to 1, so that it shares the density axis
  likelihood = dbeta(theta, y + 1, n - y + 1),
  posterior  = dbeta(theta, post[["shape1"]], post[["shape2"]])
)
y_max <- max(curves$posterior) * 1.08
out <- here::here("assets", "img", "procedure")
dir.create(out, recursive = TRUE, showWarnings = FALSE)

base <- function(dark) {
  tk <- bayes_tokens(dark)
  list(
    scale_x_continuous(NULL, limits = c(0, 1), breaks = c(0, .5, 1),
                       labels = c("0", ".5", "1"), expand = expansion(0)),
    scale_y_continuous(NULL, breaks = NULL, expand = expansion(c(0, .02))),
    coord_cartesian(ylim = c(-0.95, y_max), clip = "off"),
    theme_bayes(base_size = 15, dark = dark, grid = "none"),
    theme(panel.grid = element_blank(),
          axis.line.x = element_line(colour = tk$hairline, linewidth = .5),
          axis.text.x = element_text(colour = tk$muted, size = 11),
          plot.margin = margin(4, 8, 2, 8))
  )
}
trio <- function(dark) if (dark) bayes_trio_dark else bayes_trio

fig_prior <- function(dark) {
  col <- trio(dark)[["prior"]]
  ggplot(curves, aes(theta, prior)) +
    geom_area(fill = col, alpha = .35) +
    geom_line(colour = col, linewidth = 1.1) +
    annotate("text", x = .5, y = -0.55, label = "θ: probability of heads",
             colour = bayes_tokens(dark)$muted, size = 3.6, family = bayes_font()) +
    base(dark)
}

fig_data <- function(dark) {
  col <- trio(dark)[["likelihood"]]
  dots <- data.frame(x = seq(.075, .925, length.out = n), heads = tosses == 1)
  ggplot(curves, aes(theta, likelihood)) +
    geom_line(colour = col, linewidth = 1.1, linetype = "solid") +
    geom_point(data = dots, aes(x, y = y_max * .93, fill = heads), inherit.aes = FALSE,
               shape = 21, size = 4.2, stroke = 1, colour = col) +
    scale_fill_manual(values = c(`TRUE` = col, `FALSE` = "transparent"), guide = "none") +
    annotate("text", x = .5, y = -0.55, label = "7 heads in 10 tosses",
             colour = bayes_tokens(dark)$muted, size = 3.6, family = bayes_font()) +
    base(dark)
}

fig_posterior <- function(dark) {
  tr <- trio(dark)
  ggplot(curves, aes(theta)) +
    geom_line(aes(y = prior), colour = tr[["prior"]], linewidth = .6, linetype = "22") +
    geom_line(aes(y = likelihood), colour = tr[["likelihood"]], linewidth = .6, linetype = "22") +
    geom_area(aes(y = posterior), fill = tr[["posterior"]], alpha = .3) +
    geom_line(aes(y = posterior), colour = tr[["posterior"]], linewidth = 1.2) +
    annotate("segment", x = hdi[1], xend = hdi[2], y = -0.55, yend = -0.55,
             colour = tr[["posterior"]], linewidth = 2.2, lineend = "round") +
    annotate("text", x = hdi[1] - .03, y = -0.55, label = "95% HDI", hjust = 1,
             colour = tr[["posterior"]], size = 3.6, fontface = "bold", family = bayes_font()) +
    base(dark)
}

for (dark in c(FALSE, TRUE)) {
  mode <- if (dark) "dark" else "light"
  for (nm in c("prior", "data", "posterior")) {
    f <- switch(nm, prior = fig_prior, data = fig_data, posterior = fig_posterior)
    ggsave(file.path(out, sprintf("%s-%s.png", nm, mode)), f(dark),
           device = ragg::agg_png, width = 3.2, height = 1.55, dpi = 300, bg = "transparent")
  }
}
message("Wrote ", length(list.files(out)), " figures to ", out)
