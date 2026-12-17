-- LaTeX Modeler filter: ```{.lmdl} code blocks become live figures (HTML) or static ones (PDF, Word, ...). See lmdl.lua.
local lm = dofile(quarto.utils.resolve_path("lmdl.lua"))
return {
  { Meta = function(meta) lm.read_meta(meta) end },
  { CodeBlock = lm.CodeBlock },
}
