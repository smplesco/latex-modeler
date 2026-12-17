"""Live LaTeX Modeler figures in Jupyter, Quarto and HTML, and static SVG / PDF / PNG figures for papers.

    import latexmodeler as lm
    lm.Figure("pendulum.lmdl")                    # a live 3D figure in the notebook
    lm.Figure(code, height=420, autoplay=True)    # page code as a string
    lm.Figure("pendulum.lmdl").save("pendulum.pdf")   # a static vector figure for a paper

See https://github.com/smplesco/latex-modeler/blob/main/EMBEDDING.md
"""
from __future__ import annotations

import html
import json
import os
from pathlib import Path
from typing import Optional, Union
from urllib.parse import urlencode

from ._pages import page_size
from ._share import read_fragment, share_fragment
from ._viewer import MATHJAX_CONFIG, bundled, has_bundle, safe_js, viewer_base
from .render import RenderError, render

__version__ = "0.1.0"
__all__ = ["Figure", "FigureWidget", "render", "RenderError", "share_link", "read_fragment", "static_output"]

PAGE_EXTS = (".lmdl", ".bd")
_STATIC: dict = {"fmt": None}


def static_output(fmt: Optional[str] = "png") -> None:
    """also put a static picture (``"png"`` or ``"svg"``) of every figure into notebook outputs, so the notebook
    still shows the figures as PDF, on GitHub or in nbconvert. ``static_output(None)`` turns it off.
    Needs ``latexmodeler[static]``."""
    if fmt not in (None, "png", "svg"):
        raise ValueError('static_output takes "png", "svg" or None')
    _STATIC["fmt"] = fmt


def _read(src: Union[str, os.PathLike]) -> tuple[str, Optional[str]]:
    """(page code, file name) from a path, a share link or the code itself"""
    if isinstance(src, os.PathLike) or (isinstance(src, str) and "\n" not in src and src.lower().endswith(PAGE_EXTS)):
        p = Path(src)
        return p.read_text(encoding="utf-8"), p.name
    if isinstance(src, str) and "\n" not in src and "#s=" in src:
        name, code = read_fragment(src)
        return code, name
    return str(src), None


def share_link(source: str, name: str = "figure.lmdl") -> str:
    """a link that opens the page in the LaTeX Modeler editor (nothing is uploaded: the code is in the link)"""
    return "https://latexmodeler.app/#" + share_fragment(name, source)


class Figure:
    """A LaTeX Modeler page or figure, shown live (orbit, play, explore) wherever HTML runs.

    source: a .lmdl file path, a share link, or the page code itself.
    height: frame height in pixels (default: the page's own shape at 640 px wide, at most 720).
    t: start time on the timeline; slide: 1-based slide of a deck; autoplay: play the animation at once;
    controls: False hides the control strip; offline: put the whole viewer inside the output (about 3 MB),
    so it works with no internet connection; static: "png" / "svg" also includes a static picture.
    """

    def __init__(self, source: Union[str, os.PathLike], *, name: Optional[str] = None, height: Optional[int] = None,
                 t: Optional[float] = None, slide: Optional[int] = None, autoplay: bool = False, controls: bool = True,
                 offline: bool = False, static: Optional[str] = None):
        self.source, fname = _read(source)
        self.name = name or fname or "figure.lmdl"
        self.height, self.t, self.slide, self.autoplay, self.controls = height, t, slide, autoplay, controls
        self.offline, self.static = offline, static

    # ---- sizes
    def _height(self) -> int:
        if self.height:
            return int(self.height)
        w, h = page_size(self.source)
        return int(max(240, min(720, 640 * h / w)))

    def _query(self) -> str:
        q = {}
        if self.t is not None:
            q["t"] = self.t
        if self.slide is not None:
            q["slide"] = self.slide
        if self.autoplay:
            q["autoplay"] = 1
        if not self.controls:
            q["controls"] = 0
        return ("?" + urlencode(q)) if q else ""

    # ---- live
    def url(self) -> str:
        """the hosted live figure (embed.html) with this page inside the link"""
        return viewer_base() + "embed.html" + self._query() + "#" + share_fragment(self.name, self.source)

    def standalone_html(self) -> str:
        """one self-contained HTML document with the viewer and this page (needs the bundled viewer)"""
        player, mathjax = bundled("player.js"), bundled("tex-svg-full.js")
        if not (player and mathjax):
            raise RuntimeError("this copy of latexmodeler has no bundled viewer; offline figures are unavailable")
        opts = {"t": self.t, "slide": self.slide, "autoplay": self.autoplay, "controls": self.controls}
        doc = json.dumps({"name": self.name, "source": self.source}).replace("<", "\\u003c")
        return ("<!DOCTYPE html><html lang='en'><head><meta charset='utf-8'>"
                "<meta name='viewport' content='width=device-width, initial-scale=1'>"
                f"<title>{html.escape(self.name)}</title>"
                "<!-- LaTeX Modeler Player (c) smplesco, LaTeX Modeler Player License. Includes MathJax (Apache-2.0) and three.js (MIT). -->"
                f"<script>{MATHJAX_CONFIG}</script><script>{safe_js(mathjax)}</script>"
                f"<script>window.__LATEX_MODELER_DOC={doc};window.__LATEX_MODELER_EMBED={json.dumps(opts)};</script>"
                f"</head><body><script>{safe_js(player)}</script></body></html>")

    def to_html(self) -> str:
        """an <iframe> showing the live figure (what notebooks and Quarto display)"""
        common = (f'width="100%" height="{self._height()}" style="border:0;border-radius:6px;max-width:100%" '
                  f'title="{html.escape(self.name)}" allow="fullscreen" '
                  'sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-downloads"')
        if self.offline:
            return f'<iframe {common} srcdoc="{html.escape(self.standalone_html(), quote=True)}"></iframe>'
        return f'<iframe {common} loading="lazy" src="{html.escape(self.url(), quote=True)}"></iframe>'

    def _repr_html_(self) -> str:
        return self.to_html()

    def _repr_mimebundle_(self, include=None, exclude=None):
        bundle = {"text/html": self.to_html(), "text/plain": f"<LaTeX Modeler figure {self.name}>"}
        fmt = self.static or _STATIC["fmt"]
        if fmt:
            try:
                if fmt == "svg":
                    bundle["image/svg+xml"] = self.svg()
                else:
                    import base64
                    bundle["image/png"] = base64.b64encode(self.png()).decode("ascii")
            except RenderError as e:
                bundle["text/plain"] += f" (static picture unavailable: {e})"
        return bundle

    # ---- static
    def svg(self, **kw) -> str:
        """the page as a vector SVG (what LaTeX Modeler's Page as SVG export makes)"""
        return render(self.source, "svg", t=kw.pop("t", self.t), slide=kw.pop("slide", self.slide), **kw).decode("utf-8")

    def pdf(self, **kw) -> bytes:
        """the page as a vector PDF; all_slides=True gives one PDF page per slide of a deck"""
        return render(self.source, "pdf", t=kw.pop("t", self.t), slide=kw.pop("slide", self.slide), **kw)

    def png(self, dpi: int = 200, **kw) -> bytes:
        return render(self.source, "png", t=kw.pop("t", self.t), slide=kw.pop("slide", self.slide), dpi=dpi, **kw)

    def save(self, path: Union[str, os.PathLike], **kw) -> Path:
        """write the figure to a .svg, .pdf, .png or (live, self-contained) .html file, by its extension"""
        p = Path(path)
        ext = p.suffix.lower().lstrip(".")
        if ext == "html":
            p.write_text(self.standalone_html() if has_bundle() else
                         f"<!DOCTYPE html><meta charset='utf-8'><title>{html.escape(self.name)}</title>"
                         f"<style>html,body{{margin:0;height:100%}}iframe{{width:100%;height:100%;border:0}}</style>"
                         f"<iframe src=\"{html.escape(self.url(), quote=True)}\" allow=\"fullscreen\"></iframe>", encoding="utf-8")
        elif ext == "svg":
            p.write_text(self.svg(**kw), encoding="utf-8")
        elif ext == "pdf":
            p.write_bytes(self.pdf(**kw))
        elif ext == "png":
            p.write_bytes(self.png(**kw))
        else:
            raise ValueError("save to .svg, .pdf, .png or .html")
        return p

    def open_link(self) -> str:
        """a link that opens an editable copy of this page in LaTeX Modeler"""
        return share_link(self.source, self.name)


def __getattr__(name):
    # FigureWidget needs anywidget, so it loads only when asked for
    if name == "FigureWidget":
        from .widget import FigureWidget
        return FigureWidget
    raise AttributeError(name)
