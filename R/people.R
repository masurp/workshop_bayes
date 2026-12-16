# =============================================================================
# Two pieces of session 1 that are drawn from data:
#
#   test_population()    the people of the rapid-test example, one row each
#   positive_frame()     the outline around those who test positive
#   plot_population()    the population as human icons, in three states
#   plot_fraction()      "infected and positive" over "all positive", as icons
#
#   read_timetable()     the days and blocks of schedule.yml
#   timetable_html()     the same as the two columns of "The two days"
#
# The first two and the last two are tested in tests/testthat/test-people.R.
# =============================================================================

PEOPLE_ROWS <- 10
PEOPLE_GAP  <- .9    # empty space between the infected and everybody else

# The infected fill the columns on the left, everybody else the columns on the
# right. Positive tests are placed so that they form one connected area: column
# by column among the infected, along the bottom row among the others (the same
# two areas as in the explainer "The geometry of changing beliefs").
# Counts must come out as whole people, because half a person cannot be drawn.
test_population <- function(infected, healthy, sensitivity, specificity) {
  if (any(c(sensitivity, specificity) < 0) || any(c(sensitivity, specificity) > 1)) {
    stop("`sensitivity` and `specificity` must lie between 0 and 1.")
  }
  if (infected %% PEOPLE_ROWS != 0 || healthy %% PEOPLE_ROWS != 0) {
    stop("`infected` and `healthy` must be multiples of ", PEOPLE_ROWS, " to fill whole columns.")
  }
  true_pos  <- infected * sensitivity
  false_pos <- healthy * (1 - specificity)
  if (any(abs(c(true_pos, false_pos) - round(c(true_pos, false_pos))) > 1e-8)) {
    stop("The positive tests must be whole people: got ", signif(true_pos, 4), " and ",
         signif(false_pos, 4), ". Choose a larger population.")
  }
  cols_i <- infected / PEOPLE_ROWS
  cols_h <- healthy / PEOPLE_ROWS
  sick <- expand.grid(y = seq_len(PEOPLE_ROWS), x = seq_len(cols_i))
  well <- expand.grid(x = seq_len(cols_h), y = seq_len(PEOPLE_ROWS))
  data.frame(
    x = c(sick$x, well$x + cols_i + PEOPLE_GAP),
    y = c(sick$y, well$y),
    infected = rep(c(TRUE, FALSE), c(infected, healthy)),
    positive = c(seq_len(infected) <= round(true_pos), seq_len(healthy) <= round(false_pos))
  )
}

# The outline of one group's positive tests. The area may end in the middle of
# a column (or row); the outline then has a step, so that it never cuts
# through a person.
positive_frame <- function(people, infected) {
  g <- people[people$infected == infected, ]
  pos <- g[g$positive, ]
  # the steps run along columns for the infected, along rows for the others
  lead <- if (infected) "x" else "y"
  run  <- if (infected) "y" else "x"
  ends <- tapply(pos[[run]], pos[[lead]], max) + .5
  at   <- as.numeric(names(ends))
  start <- min(g[[run]]) - .5
  a <- c(min(at) - .5, as.vector(rbind(at - .5, at + .5)), max(at) + .5)
  b <- c(start, rep(as.vector(ends), each = 2), start)
  if (infected) data.frame(x = a, y = b) else data.frame(x = b, y = a)
}

# A standing person in a box .62 wide and 1 high, centred on 0.
person_outline <- local({
  arc <- function(cx, cy, r, from, to, n = 8) {
    t <- seq(from, to, length.out = n) * pi / 180
    data.frame(x = cx + r * cos(t), y = cy + r * sin(t))
  }
  head <- arc(0, .355, .145, 0, 360, 24)
  right <- rbind(
    arc(.19, .06, .12, 90, 0),                   # shoulder
    arc(.255, -.16, .055, 0, -180),              # hand
    data.frame(x = c(.2, .17), y = c(.0, .0)),   # inside of the arm
    arc(.095, -.425, .075, 0, -180)              # foot
  )
  left <- right[rev(seq_len(nrow(right))), ]
  left$x <- -left$x
  body <- rbind(right, data.frame(x = c(.02, -.02), y = -.14), left)
  rbind(cbind(head, part = 1), cbind(body, part = 2))
})

# Icons for a data frame with x, y and a colour. `aspect` is the height of a
# row in units of a column width.
geom_people <- function(d, aspect = 1.3, size = 1.12) {
  d$id <- seq_len(nrow(d))
  shape <- person_outline
  poly <- merge(d[c("id", "x", "y", "fill")], shape, by = NULL, suffixes = c("", ".p"))
  poly$px <- poly$x + poly$x.p * size
  poly$py <- poly$y * aspect + poly$y.p * size
  ggplot2::geom_polygon(
    data = poly, inherit.aes = FALSE,
    ggplot2::aes(px, py, group = interaction(id, part), fill = I(fill)))
}

people_colours <- c(infected = bayes_light$primary, healthy = "#cbc5b7",
                    false_positive = "#6b665a", frame = bayes_light$ink, tint = "#f0e7d2")

# state 1: who is infected; 2: + the infected who test positive;
# state 3: + the others who test positive.
plot_population <- function(people, state = 1, aspect = 1.3, text = 4.4) {
  k <- people_colours
  people$fill <- ifelse(people$infected, k[["infected"]],
                 ifelse(people$positive & state >= 3, k[["false_positive"]], k[["healthy"]]))
  sick <- people[people$infected, ]
  well <- people[!people$infected, ]
  top  <- (PEOPLE_ROWS + .5) * aspect
  pct  <- function(a, b) paste0(round(100 * a / b), "%")
  frame <- function(inf) {
    f <- positive_frame(people, inf)
    ggplot2::annotate("polygon", x = f$x, y = f$y * aspect, fill = k[["tint"]],
                      colour = k[["frame"]], linewidth = .7, linejoin = "mitre")
  }
  label <- function(x, y, label, colour, ...) {
    ggplot2::annotate("text", x = x, y = y, label = label, colour = colour,
                      size = text, lineheight = .95, ...)
  }
  p <- ggplot2::ggplot()
  if (state >= 2) p <- p + frame(TRUE) +
    label(-.1, 5.5 * aspect, hjust = 1, colour = k[["frame"]], fontface = "bold",
          label = paste0(sum(sick$positive), " of ", nrow(sick), "\ntest positive\n(",
                         pct(sum(sick$positive), nrow(sick)), ")"))
  if (state >= 3) p <- p + frame(FALSE) +
    label(min(well$x) - .5, -.35, hjust = 0, colour = k[["frame"]], fontface = "bold",
          label = paste0(sum(well$positive), " of ", nrow(well), " test positive as well (",
                         pct(sum(well$positive), nrow(well)), ")"))
  p + geom_people(people, aspect) +
    label(max(sick$x) + .5, top + .75, hjust = 1, colour = k[["infected"]], fontface = "bold",
          label = paste(nrow(sick), "infected")) +
    label(min(well$x) - .4, top + .75, hjust = 0, colour = bayes_light$ink_3, fontface = "bold",
          label = paste(nrow(well), "not infected")) +
    ggplot2::coord_equal(xlim = c(-6.2, max(people$x) + .6), ylim = c(-1.1, top + 1.5),
                         expand = FALSE, clip = "off") +
    ggplot2::theme_void(base_family = bayes_font()) +
    ggplot2::theme(geom = ggplot2::element_geom(family = bayes_font()))
}

# The posterior as a fraction of people: infected with a positive test over
# everybody with a positive test.
plot_fraction <- function(people) {
  k <- people_colours
  tp <- sum(people$infected & people$positive)
  fp <- sum(!people$infected & people$positive)
  all <- tp + fp
  top <- data.frame(x = seq_len(tp) + fp / 2, y = 1.5, fill = k[["infected"]])
  low <- data.frame(x = seq_len(all), y = 0, fill = rep(k[c("infected", "false_positive")], c(tp, fp)))
  ggplot2::ggplot() +
    geom_people(rbind(top, low), aspect = 1, size = 1.18) +
    ggplot2::annotate("segment", x = .3, xend = all + .7, y = .75, yend = .75,
                      colour = bayes_light$ink, linewidth = .8) +
    ggplot2::coord_equal(xlim = c(.2, all + .8), ylim = c(-.65, 2.15), expand = FALSE) +
    ggplot2::theme_void()
}

# --- the timetable -----------------------------------------------------------

# One row per session and exercise of schedule.yml; breaks, the welcome and the
# Q&A are only on the programme page. "Regression models in
# brms, part 1: simple and multiple regression" becomes "Simple and multiple
# regression"; the programme page shows the long title.
read_timetable <- function(path) {
  days <- yaml::read_yaml(path)$days
  rows <- lapply(days, function(day) {
    name <- strsplit(day$label, " · ", fixed = TRUE)[[1]]
    blocks <- Filter(function(b) b$kind %in% c("session", "exercise"), day$blocks)
    do.call(rbind, lapply(blocks, function(b) {
      minutes <- suppressWarnings(as.numeric(sub(" min$", "", b$duration %||% NA)))
      if (is.na(minutes)) stop("The block \"", b$title, "\" has no duration in minutes.")
      title <- sub("^.*, part [0-9]+: ", "", b$title)
      substr(title, 1, 1) <- toupper(substr(title, 1, 1))
      data.frame(day = name[1], theme = name[2], kind = b$kind,
                 label = b$label %||% "", title = title, minutes = minutes)
    }))
  })
  do.call(rbind, rows)
}

# Both days side by side. The height of a block is its share of the day.
timetable_html <- function(d) {
  esc <- function(s) gsub("<", "&lt;", gsub("&", "&amp;", s, fixed = TRUE), fixed = TRUE)
  row <- function(b) paste0(
    "<div class=\"bayes-tt__row bayes-tt__row--", b$kind, "\" style=\"flex-grow:", b$minutes, "\">",
    "<span class=\"k\">", esc(b$label), "</span>",
    "<span class=\"t\">", gsub("\\bbrms\\b", "<code>brms</code>", esc(b$title)), "</span>",
    "<span class=\"d\">", b$minutes, " min</span></div>")
  day <- function(name) {
    b <- d[d$day == name, ]
    paste0("<div class=\"bayes-tt__day\"><div class=\"bayes-tt__head\"><b>", esc(name), "</b><span>",
           esc(b$theme[1]), "</span></div>",
           paste(vapply(seq_len(nrow(b)), function(i) row(b[i, ]), ""), collapse = ""), "</div>")
  }
  paste0("<div class=\"bayes-tt\">", paste(vapply(unique(d$day), day, ""), collapse = ""), "</div>")
}
