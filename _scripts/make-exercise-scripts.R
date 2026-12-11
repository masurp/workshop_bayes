# =============================================================================
# Writes the R scripts of the exercises from the exercise pages, so that the
# scripts cannot drift from the pages.
#
#   Rscript _scripts/make-exercise-scripts.R
#
# For every exercises/exercise-NN.qmd it writes
#   exercises/files/exercise-NN.R             tasks with "# Code here"
#   exercises/files/exercise-NN-solutions.R   the same with the solutions
#
# The convention the pages follow:
#
#   1. The YAML front matter is dropped. The first heading of the page becomes
#      the title of the script.
#   2. Text becomes comments, headings become RStudio sections ("# Title ----").
#   3. An R chunk that the page shows is copied as code. A chunk that the page
#      hides (`#| include: false` or `#| echo: false`) is left out. A page that
#      shows a model call with `#| eval: false` and fits the cached twin in a
#      hidden chunk therefore gives a script with the plain call only.
#   4. A fenced block without braces (```r) is an illustration that is not
#      meant to run. It is copied as commented code.
#   5. A solution is everything between the raw HTML lines
#      <details class="bayes-solution"> and </details>. The exercise script
#      gets "# Code here" in its place, the solutions script gets its content.
#   6. Everything between <!-- page-only --> and <!-- /page-only --> is left
#      out, and so are fenced divs (:::) and other raw HTML blocks.
#
# The functions are tested in tests/testthat/test-exercise-scripts.R.
# =============================================================================

# Markdown that would be noise in a comment: bold and italic markers, link
# syntax (the address is kept when it is absolute), attributes in braces.
clean_markdown <- function(x) {
  x <- gsub("\\[([^]]+)\\]\\((https?://[^)]+)\\)(\\{[^}]*\\})?", "\\1 (\\2)", x)
  x <- gsub("\\[([^]]+)\\]\\([^)]*\\)(\\{[^}]*\\})?", "\\1", x)
  x <- gsub("\\*\\*([^*]+)\\*\\*", "\\1", x)
  x <- gsub("(^|[^*\\w])\\*([^*]+)\\*", "\\1\\2", x, perl = TRUE)
  x <- gsub("\\\\$", "", x)
  x
}

# One paragraph of text as wrapped comment lines. List items and quotes are
# wrapped one by one so that they keep their marker.
comment_paragraph <- function(lines, width = 80) {
  lines <- clean_markdown(lines)
  is_item <- grepl("^\\s*([-*>]|[0-9]+\\.|[a-z]\\))\\s", lines)
  # a line that continues the item above it belongs to that item
  group <- cumsum(is_item | seq_along(lines) == 1)
  out <- character(0)
  for (g in unique(group)) {
    txt <- paste(trimws(lines[group == g]), collapse = " ")
    indent <- nchar(sub("^(\\s*).*$", "\\1", lines[group == g][1]))
    hang <- if (is_item[which(group == g)[1]]) 2 else 0
    out <- c(out, strwrap(txt, width = width - 2 - indent, indent = indent,
                          exdent = indent + hang, prefix = "# "))
  }
  out
}

section_line <- function(title, level) {
  title <- clean_markdown(trimws(title))
  fill <- if (level <= 2) "=" else "-"
  n <- max(4, 78 - nchar(title) - 3)
  paste0("# ", title, " ", strrep(fill, n))
}

# The lines of a page as the lines of a script.
qmd_to_script <- function(lines, solutions = FALSE) {
  if (length(lines) == 0) stop("The page is empty.")
  n_open  <- sum(grepl('<details class="bayes-solution"', lines, fixed = TRUE))
  n_close <- sum(grepl("</details>", lines, fixed = TRUE))
  if (n_open != n_close) {
    stop("Unbalanced solution blocks: ", n_open, " opened, ", n_close, " closed.")
  }

  out <- character(0)
  para <- character(0)
  emit <- function(x) if (!in_solution || solutions) out <<- c(out, x)
  flush <- function() {
    if (length(para) > 0) emit(c(comment_paragraph(para), ""))
    para <<- character(0)
  }

  in_solution <- FALSE
  page_only <- FALSE
  first_heading <- TRUE
  i <- 1

  # front matter
  if (lines[1] == "---") {
    end <- which(lines[-1] == "---")[1] + 1
    if (is.na(end)) stop("The YAML front matter is not closed.")
    i <- end + 1
  }

  while (i <= length(lines)) {
    line <- lines[i]

    if (grepl("^<!--\\s*page-only\\s*-->\\s*$", line))  { flush(); page_only <- TRUE;  i <- i + 1; next }
    if (grepl("^<!--\\s*/page-only\\s*-->\\s*$", line)) { page_only <- FALSE; i <- i + 1; next }

    # fenced blocks: raw HTML, R chunks, illustrations
    if (grepl("^\\s*```", line)) {
      flush()
      close <- i + which(grepl("^\\s*```\\s*$", lines[-seq_len(i)]))[1]
      if (is.na(close)) stop("The code block that starts in line ", i, " is not closed.")
      header <- trimws(line)
      body <- if (close > i + 1) lines[(i + 1):(close - 1)] else character(0)
      i <- close + 1
      if (page_only) next

      if (grepl("^```\\{=html\\}", header)) {
        if (any(grepl('<details class="bayes-solution"', body, fixed = TRUE))) {
          if (in_solution) stop("A solution block starts inside another one.")
          emit(c(if (solutions) "# Possible solution" else "# Code here", ""))
          in_solution <- TRUE
        } else if (any(grepl("</details>", body, fixed = TRUE))) {
          in_solution <- FALSE
        }
      } else if (grepl("^```\\{r", header)) {
        is_opt <- grepl("^\\s*#\\|", body)
        opts <- gsub("\\s", "", body[is_opt])
        hidden <- any(opts %in% c("#|include:false", "#|echo:false"))
        code <- body[!is_opt]
        if (!hidden && length(code) > 0) emit(c(code, ""))
      } else if (length(body) > 0) {
        emit(c(paste0("# ", body), ""))
      }
      next
    }

    if (page_only) { i <- i + 1; next }

    if (grepl("^\\s*:::", line)) { flush(); i <- i + 1; next }

    if (grepl("^#{1,6}\\s", line)) {
      flush()
      level <- nchar(sub("^(#+).*$", "\\1", line))
      title <- sub("\\s*\\{[^}]*\\}\\s*$", "", sub("^#+\\s+", "", line))
      if (first_heading) {
        bar <- paste0("# ", strrep("=", 77))
        emit(c(bar, paste0("# ", clean_markdown(title),
                           if (solutions) " (with solutions)"), bar, ""))
        first_heading <- FALSE
      } else {
        emit(c(section_line(title, level), ""))
      }
      i <- i + 1; next
    }

    if (grepl("^\\s*$", line)) flush() else para <- c(para, line)
    i <- i + 1
  }
  flush()

  # no blank lines at the end, never more than one in a row
  keep <- !(out == "" & c(FALSE, head(out, -1) == ""))
  out <- out[keep]
  while (length(out) > 0 && out[length(out)] == "") out <- out[-length(out)]
  out
}

make_exercise_scripts <- function(dir = here::here("exercises")) {
  pages <- list.files(dir, pattern = "^exercise-[0-9]+\\.qmd$", full.names = TRUE)
  if (length(pages) == 0) stop("No exercise pages in ", dir, ".")
  dir.create(file.path(dir, "files"), showWarnings = FALSE)
  for (page in pages) {
    lines <- readLines(page, encoding = "UTF-8", warn = FALSE)
    stem <- sub("\\.qmd$", "", basename(page))
    writeLines(qmd_to_script(lines, solutions = FALSE),
               file.path(dir, "files", paste0(stem, ".R")), useBytes = TRUE)
    writeLines(qmd_to_script(lines, solutions = TRUE),
               file.path(dir, "files", paste0(stem, "-solutions.R")), useBytes = TRUE)
    message("Wrote the two scripts of ", stem)
  }
  invisible(pages)
}

if (sys.nframe() == 0) make_exercise_scripts()
