# Introduction to Bayesian Statistics

Website, slides, exercises and interactive explainers for the workshop
*Introduction to Bayesian Statistics* (Bayesian data analysis in R with
`brms`) by Philipp K. Masur (Vrije Universiteit Amsterdam).

The site is published at <https://masurp.github.io/workshop_bayes/>.

The materials are written to be reused: nothing in them refers to a specific
date or venue. The timetable lives in one file and can be adapted for each run
of the workshop.

## Layout

```
_quarto.yml         site configuration (theme, navigation, what is rendered)
schedule.yml        the timetable: days, blocks, times (single source for the programme page)
index.qmd           home
programme.qmd       programme, rendered from schedule.yml
sessions/           one page per session: slides, learning goals, explainers, readings
slides/             five revealjs decks, one per session (same theme as the site)
exercises/          four exercise pages with output and solutions
exercises/files/    the same exercises as plain R scripts, with and without solutions
explainers/         self-contained interactive figures (plain HTML and JavaScript)
data/               the data set used in slides and exercises
R/                  theme_bayes() for figures, helper functions, the models of the slides
assets/             style sheets, fonts, logos, KaTeX
_extensions/bayes/  Quarto shortcodes used by the pages (route, procedure, deck, ...)
tests/              tests for the R helpers, the explainers and the built site
_scripts/           helper scripts for rendering on another machine
_freeze/            stored results of all computations (see below)
```

## Rendering

Requirements: [Quarto](https://quarto.org) 1.5 or later, R 4.2 or later with a
working C++ toolchain, and the R packages `tidyverse`, `brms`, `rstan`,
`bayestestR`, `tidybayes`, `bayesplot`, `insight`, `see`, `extraDistr`, `nlme`,
`here` and `ragg`. The site's preparation page explains the installation of
`brms`.

```sh
quarto render      # builds the whole site into _site/
quarto preview     # live preview
```

The decks and exercises fit Bayesian models, which takes time. Two caches keep
a render short:

- `_freeze/` stores the results of every document (Quarto's `freeze: auto`).
  It is part of the repository, so a render only recomputes documents whose
  source has changed.
- `fits/` stores the fitted models (`brm(..., file = )`). It is not part of
  the repository. Delete a file there to fit that model again.

`quarto render <one-file>` does not copy the explainers again. After editing an
explainer, run a full `quarto render`.

`_scripts/studio.sh` renders the site on a second, faster machine over SSH and
copies the result back. It expects an SSH host named `studio`; without one,
ignore the script.

## Adapting the workshop

- **Timetable:** edit `schedule.yml`. The programme page reads from it, and so
  does the slide "The two days" in the first deck. The slide is only updated
  when the deck is rendered on its own: `quarto render slides/01_basics.qmd`.
- **Rapid-test example:** the numbers of people are set once, in the setup chunk
  of `slides/01_basics.qmd`; the figures are drawn by `R/people.R`.
- **Slides:** each deck in `slides/` is a Quarto document. `slides/_setup.R`
  loads the packages, the figure theme and the helper functions for all decks.
- **Models:** the models shown in several decks are defined once, in
  `R/models.R`.
- **Prior, data, posterior figures:** the three small figures on the home
  page and the session pages are drawn with ggplot by
  `Rscript R/make-procedure-figures.R` (light and dark versions in
  `assets/img/procedure/`).
- **Icons:** the small icons on the explainer and exercise cards are drawn
  by `Rscript R/make-explainer-icons.R` (light and dark versions in
  `assets/img/explainers/` and `assets/img/exercises/`).
- **Exercises:** the R scripts in `exercises/files/` are generated from the
  exercise pages. After changing a page, run
  `Rscript _scripts/make-exercise-scripts.R`.

## Tests

```sh
Rscript tests/testthat.R              # R helper functions and data
node --test tests/explainers/*.test.js  # logic of the explainers
python3 tests/test-site.py            # the built site (run after quarto render)
```

The site test checks that every page and deck was built, that internal links
resolve, and that no page, deck or explainer loads anything from another
server. The last point is what the privacy statement on the site promises.

## Licence and citation

Text, slides, figures and explainers are licensed under
[CC BY 4.0](LICENSE). The code is licensed under the [MIT License](LICENSE-CODE).
Third-party data keeps its own terms; see the
[licence page](https://masurp.github.io/workshop_bayes/license.html).

Please cite the materials as:

> Masur, P. K. (2026). *Introduction to Bayesian statistics* [Workshop
> materials]. Vrije Universiteit Amsterdam.
> https://masurp.github.io/workshop_bayes/

If you use `brms` in your research, please cite the package:

> Bürkner, P.-C. (2017). brms: An R package for Bayesian multilevel models
> using Stan. *Journal of Statistical Software, 80*(1), 1–28.
> https://doi.org/10.18637/jss.v080.i01
