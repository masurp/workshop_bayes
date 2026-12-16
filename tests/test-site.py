#!/usr/bin/env python3
"""Tests for the built site in _site/. Run after `quarto render`:

    python3 tests/test-site.py

What is checked, and where the expectation comes from:

1. Every page, deck, explainer, data file and exercise script that the
   workshop consists of was built (list below, from the programme).
2. No page, deck, explainer or style sheet loads anything from another server
   (privacy.qmd promises this).
3. None of our own scripts sets a cookie (privacy.qmd promises this).
4. Internal links, iframes, images and downloads point at files that exist.
5. No e-mail address appears on the site (requirement of the instructor).
6. Nothing refers to a specific past run of the workshop.

The checkers are plain functions. The class CheckerSelfTest feeds each of them
a small hand-written page with a known violation, so that a checker that stops
detecting anything fails here instead of passing silently.
"""
import pathlib
import re
import sys
import unittest
from html.parser import HTMLParser
from urllib.parse import unquote, urlsplit

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE = ROOT / "_site"

EXPECTED = [
    "index.html", "programme.html", "exercises.html", "explainers.html",
    "readings.html", "setup.html", "info.html", "license.html", "privacy.html",
    *[f"sessions/session-0{i}.html" for i in range(1, 6)],
    *[f"exercises/exercise-0{i}.html" for i in range(1, 5)],
    *[f"exercises/files/exercise-0{i}.R" for i in range(1, 5)],
    *[f"exercises/files/exercise-0{i}-solutions.R" for i in range(1, 5)],
    "slides/01_basics.html", "slides/02_sampling-inference.html",
    "slides/03_inference-priors.html", "slides/04_regression.html",
    "slides/05_wrap-up.html",
    *[f"explainers/{name}/index.html" for name in (
        "belief-geometry", "coin-update", "sampling", "king-markov", "chains",
        "posterior-summaries", "sequential-updating", "partial-pooling")],
    "assets/katex/katex.min.js", "assets/katex/katex.min.css",
    "data/norm-experiment.csv", "CITATION.cff",
]

# Attributes through which a browser fetches something without a click.
LOADING_ATTRS = {"src", "srcset", "poster", "data-src", "data-background-image",
                 "data-background-video", "data-background-iframe"}
EXTERNAL = re.compile(r"^\s*(https?:)?//", re.I)
EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}")
PAST_RUN = re.compile(r"Mainz|JGU|Gutenberg|October 2022|10th October|11th October", re.I)


class Page(HTMLParser):
    """Collects what a page loads, where it links to, and its visible text."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.loads, self.links, self.inline_scripts, self.styles, self.text = [], [], [], [], []
        self._in = None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        for name in LOADING_ATTRS & a.keys():
            if a[name]:
                for part in (a[name].split(",") if name == "srcset" else [a[name]]):
                    self.loads.append(part.strip().split(" ")[0])
        if tag == "link" and a.get("href"):
            rel = (a.get("rel") or "").lower()
            # canonical/alternate links are not fetched; everything else is
            if not any(r in rel for r in ("canonical", "alternate", "license", "author")):
                self.loads.append(a["href"])
        if tag == "a" and a.get("href"):
            self.links.append(a["href"])
        if tag in ("script", "style"):
            self._in = tag if not a.get("src") else None

    def handle_endtag(self, tag):
        if tag in ("script", "style"):
            self._in = None

    def handle_data(self, data):
        if self._in == "script":
            self.inline_scripts.append(data)
        elif self._in == "style":
            self.styles.append(data)
        else:
            self.text.append(data)


def parse(html_text):
    page = Page()
    page.feed(html_text)
    return page


def external_loads(html_text):
    """Everything the page would fetch from another server when opened."""
    page = parse(html_text)
    found = [u for u in page.loads if EXTERNAL.match(u)]
    for css in page.styles:
        found += external_css(css)
    return found


def external_css(css_text):
    urls = re.findall(r"url\(\s*['\"]?([^'\")]+)", css_text)
    urls += re.findall(r"@import\s+['\"]([^'\"]+)", css_text)
    return [u for u in urls if EXTERNAL.match(u)]


def network_calls(js_text):
    """Calls in a script that reach out to a server at run time."""
    return re.findall(r"\bfetch\s*\(|XMLHttpRequest|navigator\.sendBeacon|new\s+WebSocket|"
                      r"import\s*\(\s*['\"]https?:", js_text)


def sets_cookie(js_text):
    return bool(re.search(r"document\.cookie\s*=(?!=)", js_text))


def broken_targets(html_text, page_path, site=SITE):
    """Relative links and loads of a page whose target file does not exist."""
    page = parse(html_text)
    missing = []
    for url in page.links + page.loads:
        if EXTERNAL.match(url) or re.match(r"^(mailto:|tel:|javascript:|data:|#|blob:)", url):
            continue
        path = unquote(urlsplit(url).path)
        if not path:
            continue
        target = (page_path.parent / path).resolve()
        if target.is_dir():
            target = target / "index.html"
        if not target.exists():
            missing.append(url)
    return missing


def missing_css_files(css_path):
    """Local files (fonts, images) a style sheet asks for that do not exist.
    A declaration may list one font in several formats; one of them is enough."""
    missing = set()
    for declaration in re.split(r"[;{}](?![^()]*\))", read(css_path)):
        urls = [u for u in re.findall(r"url\(\s*['\"]?([^'\")]+)", declaration)
                if not EXTERNAL.match(u) and not u.startswith(("data:", "#"))]
        gone = [u for u in urls
                if not (css_path.parent / unquote(urlsplit(u).path)).exists()]
        if gone and len(gone) == len(urls):
            missing.update(gone)
    return sorted(missing)


def emails(html_text):
    page = parse(html_text)
    found = [m.group(0) for m in EMAIL.finditer(" ".join(page.text))]
    found += [u for u in page.links if u.lower().startswith("mailto:")]
    return found


def own_html():
    """Pages we wrote: everything except Quarto's bundled libraries."""
    return sorted(p for p in SITE.rglob("*.html") if "site_libs" not in p.parts)


def read(path):
    return path.read_text(encoding="utf-8", errors="replace")


class CheckerSelfTest(unittest.TestCase):
    """Known violations, written by hand. Each checker has to find its own."""

    def test_external_script_image_font_and_iframe_are_found(self):
        html = """<html><head>
          <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=X">
          <script src="//cdn.example.org/lib.js"></script>
          <style>@font-face { src: url("https://example.org/f.woff2"); }</style>
          </head><body><img src="http://example.org/a.png">
          <iframe data-src="https://example.org/embed"></iframe></body></html>"""
        self.assertEqual(len(external_loads(html)), 5)

    def test_local_resources_and_external_links_are_not_flagged(self):
        html = """<html><head><link rel="stylesheet" href="site_libs/a.css">
          <link rel="canonical" href="https://example.org/page.html">
          <script src="../shared/base.js"></script></head>
          <body><a href="https://doi.org/10.1000/x">paper</a>
          <img src="img/a.png"><p>see https://example.org in the text</p></body></html>"""
        self.assertEqual(external_loads(html), [])

    def test_network_calls_in_scripts_are_found(self):
        self.assertEqual(len(network_calls("fetch('data.json'); new XMLHttpRequest();")), 2)
        self.assertEqual(network_calls("var fetched = 1; refetch();"), [])

    def test_cookie_writes_are_found_and_reads_are_not(self):
        self.assertTrue(sets_cookie("document.cookie = 'a=1';"))
        self.assertFalse(sets_cookie("if (document.cookie == '') {}"))
        self.assertFalse(sets_cookie("localStorage.setItem('quarto-color-scheme', 'dark')"))

    def test_broken_and_working_links(self):
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            site = pathlib.Path(tmp)
            (site / "sub").mkdir()
            (site / "there.html").write_text("x")
            (site / "sub" / "index.html").write_text("x")
            page = site / "sub" / "page.html"
            html = """<a href="../there.html#top">ok</a> <a href="./">dir</a>
              <a href="gone.html">broken</a> <a href="https://example.org">ext</a>
              <a href="#here">anchor</a> <iframe src="../nope/index.html?to=2#1"></iframe>"""
            self.assertEqual(broken_targets(html, page, site),
                             ["gone.html", "../nope/index.html?to=2#1"])

    def test_missing_font_files_are_found(self):
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            css = pathlib.Path(tmp) / "a.css"
            (pathlib.Path(tmp) / "there.woff2").write_text("x")
            css.write_text("""@font-face{src:url("there.woff2?v=1")} b{src:url(gone.woff2)}
              i{background:url('data:image/png;base64,AA')} u{src:url(https://example.org/x)}
              s{src:url(there.woff2),url(old-format.ttf)}""")
            self.assertEqual(missing_css_files(css), ["gone.woff2"])

    def test_emails_are_found_in_text_and_mailto(self):
        html = '<p>write to jane.doe@example.org</p><a href="mailto:x@y.nl">mail</a>'
        self.assertEqual(len(emails(html)), 2)
        self.assertEqual(emails("<p>the @-sign and R's obj@slot</p><script>a@b.co</script>"), [])


@unittest.skipUnless(SITE.exists(), "_site/ does not exist: run `quarto render` first")
class BuiltSite(unittest.TestCase):

    def test_everything_was_built(self):
        missing = [p for p in EXPECTED if not (SITE / p).is_file()]
        self.assertEqual(missing, [])

    def test_no_page_loads_anything_from_another_server(self):
        found = {}
        for path in SITE.rglob("*.html"):
            hits = external_loads(read(path))
            if hits:
                found[str(path.relative_to(SITE))] = hits
        self.assertEqual(found, {})

    def test_no_style_sheet_loads_anything_from_another_server(self):
        found = {}
        for path in SITE.rglob("*.css"):
            hits = external_css(read(path))
            if hits:
                found[str(path.relative_to(SITE))] = hits
        self.assertEqual(found, {})

    def test_explainers_make_no_network_calls(self):
        found = {}
        for path in (SITE / "explainers").rglob("*"):
            if path.suffix in (".js", ".html"):
                text = read(path)
                scripts = [text] if path.suffix == ".js" else parse(text).inline_scripts
                hits = [h for s in scripts for h in network_calls(s)]
                if hits:
                    found[str(path.relative_to(SITE))] = hits
        self.assertEqual(found, {})

    def test_our_own_scripts_set_no_cookie(self):
        found = []
        for path in own_html():
            if any(sets_cookie(s) for s in parse(read(path)).inline_scripts):
                found.append(str(path.relative_to(SITE)))
        for path in (SITE / "explainers").rglob("*.js"):
            if sets_cookie(read(path)):
                found.append(str(path.relative_to(SITE)))
        self.assertEqual(found, [])

    def test_internal_links_resolve(self):
        found = {}
        for path in own_html():
            hits = broken_targets(read(path), path)
            if hits:
                found[str(path.relative_to(SITE))] = sorted(set(hits))
        self.assertEqual(found, {})

    def test_fonts_and_images_of_the_style_sheets_exist(self):
        # The decks once asked for their fonts in a folder that did not exist
        # and fell back to a system font without any error.
        sheets = set()
        for path in own_html():
            for url in parse(read(path)).loads:
                target = (path.parent / unquote(urlsplit(url).path)).resolve()
                if target.suffix == ".css" and target.is_file():
                    sheets.add(target)
        self.assertGreater(len(sheets), 5)
        found = {str(c.relative_to(SITE)): m for c in sheets if (m := missing_css_files(c))}
        self.assertEqual(found, {})

    def test_no_email_address_on_the_site(self):
        found = {}
        for path in own_html():
            hits = emails(read(path))
            if hits:
                found[str(path.relative_to(SITE))] = hits
        self.assertEqual(found, {})

    def test_nothing_refers_to_a_past_run_of_the_workshop(self):
        found = {}
        for path in own_html():
            hits = PAST_RUN.findall(" ".join(parse(read(path)).text))
            if hits:
                found[str(path.relative_to(SITE))] = hits
        self.assertEqual(found, {})


# The palette is written down in several places, because knitr and an iframe
# cannot read the variables of the site. These helpers compare the copies.

def tokens(css_text, selector):
    """The colour variables of the first rule with this selector."""
    block = re.search(re.escape(selector) + r"\s*\{(.*?)\}", css_text, re.S)
    clean = re.sub(r"/\*.*?\*/", "", block.group(1), flags=re.S) if block else ""
    return {k: v.lower() for k, v in re.findall(r"--([\w-]+):\s*(#[0-9a-fA-F]{6})\b", clean)}


def r_colours(r_text, vector):
    """The named colours of an R vector or list."""
    body = re.search(re.escape(vector) + r"\s*<-\s*(?:c|list)\((.*?)\)", r_text, re.S).group(1)
    return {k: v.lower() for k, v in re.findall(r'(\w+)\s*=\s*"(#[0-9a-fA-F]{6})"', body)}


class Palette(unittest.TestCase):
    def test_the_helpers(self):
        self.assertEqual(tokens(":root { --a: #ABCDEF; /* --b: #000000; */ --c: 3px; }", ":root"),
                         {"a": "#abcdef"})
        self.assertEqual(r_colours('x <- c(prior = "#ABCDEF", post = "#000000")', "x"),
                         {"prior": "#abcdef", "post": "#000000"})

    def test_every_copy_of_the_update_colours_is_the_same(self):
        site = read(ROOT / "assets/_bayes-workshop.scss")
        shell = read(ROOT / "assets/_bayes-components.scss")
        tool = read(ROOT / "explainers/shared/base.css")
        r = read(ROOT / "R/theme-bayes.R")
        for rule, tool_rule, vector, base in ((":root", ":root", "bayes_trio", "bayes_light"),
                                              ("body.quarto-dark", "body.dark", "bayes_trio_dark", "bayes_dark")):
            s, e, trio = tokens(site, rule), tokens(tool, tool_rule), r_colours(r, vector)
            brand = tokens(shell, rule)["bayes-primary"]
            for css, name in (("prior", "prior"), ("lik", "likelihood"), ("post", "posterior")):
                with self.subTest(rule=rule, colour=name):
                    self.assertEqual(s["bayes-" + css], trio[name])
                    self.assertEqual(e[css], trio[name])
            with self.subTest(rule=rule, colour="primary"):
                self.assertEqual({brand, e["accent"], r_colours(r, base)["primary"]}, {trio["posterior"]})

    def test_the_old_crimson_palette_is_gone(self):
        old = re.compile(r"#a81132|#2f74b5|#381819|#f17d83|crimson", re.I)
        found = [str(p.relative_to(ROOT)) for folder in ("R", "assets", "explainers", "exercises", "sessions", "slides")
                 for p in (ROOT / folder).rglob("*")
                 if p.suffix in {".R", ".scss", ".css", ".qmd", ".html", ".js"} and old.search(read(p))]
        self.assertEqual(found, [])


def references(text):
    """(first author, year, start of the title) of each reference in a list."""
    entry = re.compile(r"^(?:- )?([\w-][^,\n]*), [A-Z]\.[^\n]*?\((\d{4})[a-z]?\)\. ([^\n]+)$", re.M)
    return {(a, y, re.sub(r"\W+", " ", t).strip().lower()[:30]) for a, y, t in entry.findall(text)}


class Readings(unittest.TestCase):
    def test_the_reference_parser(self):
        text = "Text (2019). No.\n- Bürkner, P.-C., & Vuorre, M. (2019a). *Ordinal* models: A.\nvan de Schoot, R. (2021). Bayes."
        self.assertEqual(references(text), {("Bürkner", "2019", "ordinal models a"),
                                            ("van de Schoot", "2021", "bayes")})

    def test_the_readings_page_lists_every_reference(self):
        listed = references(read(ROOT / "readings.qmd"))
        self.assertGreater(len(listed), 20)
        missing = {}
        for folder in ("slides", "exercises", "sessions"):
            for path in (ROOT / folder).glob("*.qmd"):
                gap = references(read(path)) - listed
                if gap:
                    missing[path.name] = sorted(gap)
        self.assertEqual(missing, {})


if __name__ == "__main__":
    unittest.main(argv=[sys.argv[0], "-v"])
