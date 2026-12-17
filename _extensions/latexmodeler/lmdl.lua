--[[
LaTeX Modeler for Quarto (shared code for the filter and the shortcode): live 3D figures in HTML, static vector figures in PDF (and pictures in Word, Typst, ...).

  ```{.lmdl height=420 autoplay=true fig-cap="A saddle"}
  page("A5 landscape")
  ...
  ```

  ```{.lmdl file="figures/pendulum.lmdl" t=2}
  ```

  {{< lmdl figures/pendulum.lmdl height=400 >}}

HTML formats get a <latex-modeler> element (the viewer is loaded from latexmodeler.app, or from
`latexmodeler: viewer:` in the document's metadata). Other formats get a static figure drawn by the
`latexmodeler` command from the Python package (pip install "latexmodeler[static]"), or the picture named in
`fallback=` when that command isn't available.

The Lua code is MIT licensed; the viewer it loads is under the LaTeX Modeler Player License.
]]

local VIEWER = "https://latexmodeler.app/"
local CLI = "latexmodeler"
local STATIC_DIR = "lmdl-figures"

local function meta_string(v)
  if v == nil then return nil end
  return pandoc.utils.stringify(v)
end

local function read_meta(meta)
  local m = meta["latexmodeler"]
  if type(m) == "table" then
    VIEWER = meta_string(m["viewer"]) or VIEWER
    CLI = meta_string(m["command"]) or CLI
    STATIC_DIR = meta_string(m["static-dir"]) or STATIC_DIR
  end
  if not VIEWER:match("/$") then VIEWER = VIEWER .. "/" end
end

local function is_html()
  return quarto.doc.is_format("html:js") or quarto.doc.is_format("revealjs") or quarto.doc.is_format("dashboard")
end

local function esc_attr(s)
  return (tostring(s):gsub("&", "&amp;"):gsub('"', "&quot;"):gsub("<", "&lt;"):gsub(">", "&gt;"))
end

local function read_file(path)
  local f = io.open(path, "r")
  if not f then return nil end
  local s = f:read("a"); f:close(); return s
end

local function truthy(v) return v == "true" or v == "1" or v == "yes" or v == "" end

-- the live figure: <latex-modeler> with the page code inline
local function live(source, attrs)
  -- once per document (the filter and the shortcode each load this file, so the flag is global)
  if not _G.__latexmodeler_script then
    quarto.doc.include_text("in-header", '<script src="' .. esc_attr(VIEWER) .. 'player/embed.js" defer></script>')
    _G.__latexmodeler_script = true
  end
  local a = { 'viewer="' .. esc_attr(VIEWER .. "embed.html") .. '"' }
  for _, k in ipairs({ "height", "t", "slide", "name" }) do
    if attrs[k] then a[#a + 1] = k .. '="' .. esc_attr(attrs[k]) .. '"' end
  end
  if attrs["autoplay"] and truthy(attrs["autoplay"]) then a[#a + 1] = "autoplay" end
  if attrs["controls"] == "false" or attrs["controls"] == "none" then a[#a + 1] = 'controls="none"' end
  -- "</script" can't appear inside a script element; the element turns "<\/script" back into "</script"
  local code = source:gsub("</([sS][cC][rR][iI][pP][tT])", "<\\/%1")
  local html = "<latex-modeler " .. table.concat(a, " ") .. '><script type="text/lmdl">\n' .. code .. "\n</script></latex-modeler>"
  if attrs["fig-cap"] then
    html = '<figure class="latexmodeler">' .. html .. "<figcaption>" .. esc_attr(attrs["fig-cap"]) .. "</figcaption></figure>"
  end
  return pandoc.RawBlock("html", html)
end

-- the static figure: drawn by the latexmodeler command, cached by the code's hash
local function static(source, attrs)
  local ext = (quarto.doc.is_format("latex") or quarto.doc.is_format("beamer")) and "pdf" or "png"
  local key = pandoc.sha1(source .. "|" .. (attrs["t"] or "") .. "|" .. (attrs["slide"] or "") .. "|" .. ext)
  local out = STATIC_DIR .. "/" .. key .. "." .. ext
  local caption = attrs["fig-cap"] and pandoc.Inlines(pandoc.read(attrs["fig-cap"], "markdown").blocks[1].content) or {}
  local img_attr = pandoc.Attr("", {}, { width = attrs["width"] or "100%" })
  if not read_file(out) then
    pandoc.system.make_directory(STATIC_DIR, true)
    local args = { "render", "-", "-o", out }
    if attrs["t"] then args[#args + 1] = "--t"; args[#args + 1] = attrs["t"] end
    if attrs["slide"] then args[#args + 1] = "--slide"; args[#args + 1] = attrs["slide"] end
    local ok, err = pcall(pandoc.pipe, CLI, args, source)
    if not ok then
      if attrs["fallback"] then
        return pandoc.Para({ pandoc.Image(caption, attrs["fallback"], "", img_attr) })
      end
      quarto.log.warning("latexmodeler: could not draw a static figure (" .. tostring(err) .. "). Install it with: pip install \"latexmodeler[static]\" && playwright install chromium, or give fallback=\"picture.pdf\".")
      return pandoc.Para({ pandoc.Emph({ pandoc.Str("[LaTeX Modeler figure: see the HTML version of this document]") }) })
    end
  end
  return pandoc.Para({ pandoc.Image(caption, out, "", img_attr) })
end

local function figure(source, attrs)
  if source == nil or source:match("^%s*$") then
    return pandoc.Para({ pandoc.Emph({ pandoc.Str("[LaTeX Modeler: no page code]") }) })
  end
  if is_html() then return live(source, attrs) end
  return static(source, attrs)
end

local function block_attrs(el)
  local a = {}
  for k, v in pairs(el.attributes) do a[k] = v end
  return a
end

local function CodeBlock(el)
  if not el.classes:includes("lmdl") then return nil end
  local a = block_attrs(el)
  local source = el.text
  if a["file"] then
    source = read_file(a["file"])
    if not source then
      quarto.log.error("latexmodeler: can't read " .. a["file"])
      return pandoc.Para({ pandoc.Emph({ pandoc.Str("[LaTeX Modeler: can't read " .. a["file"] .. "]") }) })
    end
    a["name"] = a["name"] or a["file"]:match("([^/\\]+)$")
  end
  return figure(source, a)
end

-- {{< lmdl path/to/page.lmdl height=400 t=2 >}}
local function shortcode(args, kwargs)
  local path = pandoc.utils.stringify(args[1] or "")
  local a = {}
  for k, v in pairs(kwargs) do a[k] = pandoc.utils.stringify(v) end
  for i = 2, #args do a[pandoc.utils.stringify(args[i])] = "true" end
  local source = read_file(path)
  if not source then
    quarto.log.error("latexmodeler: can't read " .. path)
    return pandoc.Emph({ pandoc.Str("[LaTeX Modeler: can't read " .. path .. "]") })
  end
  a["name"] = a["name"] or path:match("([^/\\]+)$")
  return figure(source, a)
end

return { read_meta = read_meta, CodeBlock = CodeBlock, shortcode = shortcode }
