-- LaTeX Modeler shortcode: {{< lmdl path/to/page.lmdl height=400 t=2 >}}. See lmdl.lua.
local lm = dofile(quarto.utils.resolve_path("lmdl.lua"))
return {
  ["lmdl"] = function(args, kwargs, meta)
    lm.read_meta(meta)
    return lm.shortcode(args, kwargs)
  end,
}
