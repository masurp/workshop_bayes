-- Drops HTML comments (<!-- ... -->) that stand on their own from the output.
-- In the sources they hold notes for whoever edits the page: open decisions,
-- drafting notes, design reasoning. Pandoc would copy them into the HTML, one
-- "view source" away from every student. Comments inside a larger raw HTML
-- block (an inline SVG, say) are left alone. Registered in _quarto.yml.

local function is_comment(el)
  return el.format:match('html') and el.text:match('^%s*<!%-%-.*%-%->%s*$')
end

function RawBlock(el)
  if is_comment(el) then return {} end
end

function RawInline(el)
  if is_comment(el) then return {} end
end
