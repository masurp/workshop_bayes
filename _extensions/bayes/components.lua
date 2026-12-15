--[[ =========================================================================
  Shortcodes for the workshop site "Introduction to Bayesian Statistics".

  Ported from the DSVAR/CADC course sites and cut down to what a workshop
  needs. The class names (bayes-phase, bayes-sess, bayes-weeknav, bayes-explainer,
  bayes-cta) are the same ones the course sites use, so the shared stylesheet
  (assets/_bayes-components.scss) applies unchanged.

    {{< route >}}        the five sessions as cards (home page)
    {{< procedure >}}    prior, data, posterior
    {{< stepchip >}}     one step of the update, as a chip
    {{< programme >}}    the timetable, from schedule.yml
    {{< sessionnav >}}   previous / next session
    {{< deck >}}         button that opens a slide deck
    {{< explainer >}}    embeds explainers/<name>/index.html

  HREFS: a link written by a shortcode must be a bare output filename
  ("session-01.html"), optionally behind a `base` the page passes in. Quarto
  does not turn ".qmd" into ".html" in shortcode output.
========================================================================== ]]

-- The five sessions. Sessions 1 to 3 each join two sections of the original
-- deck; session 4 is taught in two parts, each followed by its exercise.
local SESSIONS = {
  { n = '1', title = 'Bayesian basics',
    meta = 'An introductory example &middot; Basics of Bayesian statistics &middot; Exercise I',
    href = 'session-01.html', era = '1' },
  { n = '2', title = 'Sampling and inference',
    meta = 'Markov Chain Monte Carlo &middot; Bayesian inference vs. NHST &middot; Exercise II',
    href = 'session-02.html', era = '2' },
  { n = '3', title = 'Inference and prior beliefs',
    meta = 'HDIs, ROPEs, percentages &middot; Subjective beliefs and knowledge cumulation',
    href = 'session-03.html', era = '3' },
  { n = '4', title = 'Regression models in brms',
    meta = 'Simple and multiple regression &middot; Multilevel regression &middot; Exercises III and IV',
    href = 'session-04.html', era = '4' },
  { n = '5', title = 'Wrap up and conclusions',
    meta = 'What are we talking about?',
    href = 'session-05.html', era = '5' }
}

-- The update that every session returns to: prior -> data -> posterior.
local STEPS = {
  { n = '1', key = 'prior',     label = 'Prior',
    fn = 'p(θ)', op = '×',
    note = 'what we believe about the parameter before seeing the data',
    alt = 'A broad grey distribution over the probability of heads, centred on .5.' },
  { n = '2', key = 'data',      label = 'Data',
    fn = 'p(D | θ)', op = '∝',
    note = 'the likelihood: how plausible the data are for each parameter value',
    alt = 'Ten coin tosses shown as dots, seven of them filled for heads, above a blue likelihood curve that peaks at .7.' },
  { n = '3', key = 'posterior', label = 'Posterior',
    fn = 'p(θ | D)',
    note = 'the updated belief, which we summarize to draw inferences',
    alt = 'A narrower crimson distribution between the dashed prior and likelihood, with its 95% highest density interval as a bar underneath.' }
}

local function opt(kwargs, name, default)
  local v = kwargs[name]
  if v == nil then return default end
  v = pandoc.utils.stringify(v)
  if v == '' then return default end
  return v
end

local function mstr(v)
  if v == nil then return nil end
  local ok, s = pcall(pandoc.utils.stringify, v)
  if not ok or type(s) ~= 'string' then return nil end
  s = s:gsub('^%s+', ''):gsub('%s+$', '')
  if s == '' or s == 'null' then return nil end
  return s
end

local function esc(s)
  if s == nil then return nil end
  return (s:gsub('&', '&amp;'):gsub('<', '&lt;'):gsub('>', '&gt;'))
end

local function mesc(v) return esc(mstr(v)) end

local function active_set(spec)
  local set = {}
  for tok in string.gmatch(spec or '', '[^,%s]+') do
    tok = string.lower(tok)
    for i, s in ipairs(STEPS) do
      if tok == s.n or tok == s.key then set[i] = true end
    end
  end
  return set
end

--- {{< route base="sessions/" >}} -------------------------------------------
-- variant="bar" active="2": the thin strip at the top of a session page.
local function route(args, kwargs)
  local variant = opt(kwargs, 'variant', 'full')
  local base    = opt(kwargs, 'base', '')
  local act     = opt(kwargs, 'active', nil)

  if variant == 'bar' then
    local parts = {}
    for _, s in ipairs(SESSIONS) do
      local here = (act == s.n)
      table.insert(parts, table.concat({
        '<a class="bayes-routebar__stop', here and ' is-here' or '', '" href="', base, s.href,
        '" style="--bayes-accent:var(--bayes-era-', s.era, ')">',
        '<span class="bayes-routebar__n">', s.n, '</span>',
        '<span class="bayes-routebar__t">', s.title, '</span></a>'
      }))
    end
    return pandoc.RawBlock('html',
      '<nav class="bayes-routebar" aria-label="Sessions">' .. table.concat(parts) .. '</nav>')
  end

  local cards = {}
  for _, s in ipairs(SESSIONS) do
    table.insert(cards, table.concat({
      '<a class="bayes-stop" href="', base, s.href,
      '" style="--bayes-accent:var(--bayes-era-', s.era, ')">',
      '<span class="bayes-stop__n">', s.n, '</span>',
      '<span class="bayes-stop__name">', s.title, '</span>',
      '<span class="bayes-stop__meta">', s.meta, '</span>',
      '</a>'
    }))
  end
  return pandoc.RawBlock('html',
    '<div class="bayes-route">' .. table.concat(cards) .. '</div>')
end

--- {{< procedure active="1,2" >}} ------------------------------------------
-- The one device that returns on every page and in every deck: which of the
-- three steps is being worked on. Without `active`, all three are lit.
local function procedure(args, kwargs)
  local spec = opt(kwargs, 'active', nil)
  local on = spec and active_set(spec) or { true, true, true }
  local note = opt(kwargs, 'note', nil)
  local base = opt(kwargs, 'base', '')
  local parts = {}
  for i, s in ipairs(STEPS) do
    local img = base .. 'assets/img/procedure/' .. s.key
    table.insert(parts, table.concat({
      '<div class="bayes-proc__step bayes-proc__step--', s.key, on[i] and ' is-on' or '', '"',
      s.op and (' data-op="' .. s.op .. '"') or '', '>',
      '<div class="bayes-proc__head">',
      '<span class="bayes-proc__n">', s.n, '</span>',
      '<span class="bayes-proc__label">', s.label, '</span>',
      '<code class="bayes-proc__fn">', s.fn, '</code>',
      '</div>',
      '<div class="bayes-proc__fig">',
      '<img class="bayes-proc__light" src="', img, '-light.png" alt="', s.alt, '" loading="lazy">',
      '<img class="bayes-proc__dark" src="', img, '-dark.png" alt="', s.alt, '" loading="lazy">',
      '</div>',
      '<span class="bayes-proc__note">', s.note, '</span>',
      '</div>'
    }))
  end
  return pandoc.RawBlock('html', table.concat({
    '<div class="bayes-proc">', table.concat(parts), '</div>',
    note and ('<div class="bayes-proc__caption">' .. esc(note) .. '</div>') or ''
  }))
end

--- {{< stepchip step="2" >}} -------------------------------------------------
local function stepchip(args, kwargs)
  local spec = opt(kwargs, 'step', args[1] and pandoc.utils.stringify(args[1]) or '1')
  local on = active_set(spec)
  local parts = {}
  for i, s in ipairs(STEPS) do
    if on[i] then
      table.insert(parts, '<span class="bayes-seqchip">' ..
        s.label .. '</span>')
    end
  end
  return pandoc.RawInline('html', table.concat(parts, ' '))
end

--- {{< sessionnav n="2" >}} ---------------------------------------------------
local function sessionnav(args, kwargs)
  local this = opt(kwargs, 'n', nil)
  local idx
  for i, s in ipairs(SESSIONS) do if s.n == this then idx = i end end
  if idx == nil then return pandoc.Null() end

  local function side(s, dir)
    if s == nil then return '<span></span>' end
    local isNext = (dir == 'next')
    return table.concat({
      '<a class="bayes-weeknav__link bayes-weeknav__', dir, '" href="', s.href,
      '" style="--bayes-accent:var(--bayes-era-', s.era, ')">',
      '<span class="lbl">', isNext and 'Next' or 'Previous', '</span>',
      '<span class="ttl">', isNext and '' or '&larr; ',
      'Session ', s.n, ' &middot; ', s.title,
      isNext and ' &rarr;' or '', '</span></a>'
    })
  end

  return pandoc.RawBlock('html', table.concat({
    '<nav class="bayes-weeknav">',
    side(SESSIONS[idx - 1], 'prev'),
    side(SESSIONS[idx + 1], 'next'),
    '</nav>'
  }))
end

--- {{< deck file="01_statistical-fortune-telling" base="../" >}} ------------
local function deck(args, kwargs)
  local file = opt(kwargs, 'file', args[1] and pandoc.utils.stringify(args[1]) or nil)
  if file == nil then return pandoc.Null() end
  local base  = opt(kwargs, 'base', '')
  local label = opt(kwargs, 'label', 'Open the slides')
  return pandoc.RawBlock('html', table.concat({
    '<a class="bayes-cta" href="', base, 'slides/', file, '.html" target="_blank" rel="noopener">',
    esc(label),
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"></path></svg></a>'
  }))
end

--- {{< explainer name="forking-paths" height="560" base="../" >}} ----------
-- Embeds a self-contained page from explainers/<name>/. `base` is the path
-- from the current page up to the site root ("" at top level, "../" below).
local function explainer(args, kwargs)
  local name = opt(kwargs, 'name', args[1] and pandoc.utils.stringify(args[1]) or nil)
  if name == nil then return pandoc.Null() end
  local h    = opt(kwargs, 'height', '560')
  local base = opt(kwargs, 'base', '')
  local step = opt(kwargs, 'step', nil)
  local cap  = opt(kwargs, 'caption', 'Interactive. Runs in your browser.')
  local title = opt(kwargs, 'title', name .. ', interactive explainer')
  local src = base .. 'explainers/' .. name .. '/index.html' .. (step and ('#' .. step) or '')

  return pandoc.RawBlock('html', table.concat({
    '<figure class="bayes-explainer">',
    '<iframe src="', src, '" title="', title, '" loading="lazy" ',
    'style="width:100%;height:', h, 'px;border:1px solid var(--bayes-hairline);',
    'border-radius:var(--bayes-r-lg);background:var(--bayes-surface)"></iframe>',
    '<figcaption class="bayes-explainer__cap">', cap, ' ',
    '<a href="', base, 'explainers/', name, '/index.html" target="_blank" rel="noopener">Open full screen</a></figcaption>',
    '</figure>'
  }))
end

--[[ =========================================================================
  {{< programme >}}

  Reads schedule.yml, which _quarto.yml merges into project metadata via
  `metadata-files:`. The timetable is written there and nowhere else.
========================================================================== ]]

local KIND_LABEL = {
  session    = 'Session',
  exercise   = 'Exercise',
  discussion = 'Discussion',
  ['break']  = 'Break'
}

local function block_row(b)
  local kind  = mstr(b.kind) or 'session'
  local label = mesc(b.label) or KIND_LABEL[kind] or kind
  local title = mesc(b.title) or ''
  local href  = mstr(b.href)
  local note  = mesc(b.note)
  local time  = mesc(b.time)
  local dur   = mesc(b.duration)

  local when = {}
  if time then table.insert(when, time) end
  if dur  then table.insert(when, dur) end

  local titleHtml = href and ('<a href="' .. href .. '">' .. title .. '</a>') or title

  return table.concat({
    '<div class="bayes-sess bayes-sess--', (kind == 'session') and 'lecture' or kind, '">',
    '<div class="bayes-sess__kind">', label, '</div>',
    '<div class="bayes-sess__body">',
    '<div class="bayes-sess__title">', titleHtml, '</div>',
    note and ('<div class="bayes-sess__note">' .. note .. '</div>') or '',
    '</div>',
    '<div class="bayes-sess__when">', table.concat(when, ' · '), '</div>',
    '</div>'
  })
end

local function programme(args, kwargs, meta)
  local days = meta and meta.days
  if days == nil then
    return pandoc.RawBlock('html', table.concat({
      '<div class="bayes-note bayes-note--trap">',
      '<div class="bayes-note__label">PROGRAMME NOT LOADED</div>',
      '<p>schedule.yml did not reach page metadata. Check the ',
      '<code>metadata-files</code> entry in _quarto.yml.</p></div>'
    }))
  end

  local out = {}
  for _, d in ipairs(days) do
    local note = mesc(d.note)
    local token = mstr(d.accent)
    table.insert(out, table.concat({
      '<section class="bayes-phase"',
      token and (' style="--bayes-accent:var(--bayes-' .. token .. ')"') or '', '>',
      '<header class="bayes-phase__head">',
      '<div class="bayes-phase__top">',
      '<div class="bayes-phase__label">', mesc(d.label) or '', '</div>',
      '<div class="bayes-phase__span">', mesc(d.span) or '', '</div>',
      '</div>',
      note and ('<p class="bayes-phase__note">' .. note .. '</p>') or '',
      '</header>',
      '<div class="bayes-prog">'
    }))
    if d.blocks then
      for _, b in ipairs(d.blocks) do table.insert(out, block_row(b)) end
    end
    table.insert(out, '</div></section>')
  end
  return pandoc.RawBlock('html', table.concat(out))
end

return {
  ['route']      = route,
  ['procedure']  = procedure,
  ['stepchip']   = stepchip,
  ['sessionnav'] = sessionnav,
  ['deck']       = deck,
  ['explainer']  = explainer,
  ['programme']  = programme
}
