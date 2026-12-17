"""Where the LaTeX Modeler viewer comes from: the copy bundled in this package (works offline) or the hosted one."""
from __future__ import annotations

import os
from pathlib import Path

HOSTED = "https://latexmodeler.app/"
_DIR = Path(__file__).with_name("_viewer")


def viewer_base() -> str:
    """base URL of the hosted viewer (embed.html, render.html); LATEXMODELER_VIEWER overrides it"""
    base = os.environ.get("LATEXMODELER_VIEWER", HOSTED)
    return base if base.endswith("/") else base + "/"


def bundled(name: str) -> str | None:
    """the text of a bundled viewer file (player.js, render.js, tex-svg-full.js), or None when not bundled"""
    p = _DIR / name
    return p.read_text(encoding="utf-8") if p.is_file() else None


def has_bundle() -> bool:
    return all((_DIR / n).is_file() for n in ("player.js", "render.js", "tex-svg-full.js"))


MATHJAX_CONFIG = ("window.MathJax={loader:{load:[]},svg:{fontCache:'none'},options:{enableMenu:false,"
                  "renderActions:{assistiveMml:[]}},startup:{typeset:false}};")


def safe_js(js: str) -> str:
    """script text that can sit inside <script>…</script>"""
    return js.replace("</script", "<\\/script").replace("</SCRIPT", "<\\/SCRIPT").replace("<!--", "<\\!--")
