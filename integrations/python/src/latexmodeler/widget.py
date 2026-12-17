"""FigureWidget: a live figure that Python can change (Jupyter, JupyterLab, Colab, VS Code, marimo), via anywidget.

    w = lm.FigureWidget("surface.lmdl")
    w                                  # shows it
    w.source = new_code                # the figure redraws in place, keeping the camera
"""
from __future__ import annotations

import os
from pathlib import Path
from typing import Optional, Union

try:
    import anywidget
    import traitlets
except ImportError as e:  # pragma: no cover
    raise ImportError('FigureWidget needs anywidget: pip install "latexmodeler[widget]"') from e

from . import _read
from ._pages import page_size
from ._viewer import viewer_base


class FigureWidget(anywidget.AnyWidget):
    _esm = Path(__file__).with_name("widget.js")
    source = traitlets.Unicode("").tag(sync=True)
    name = traitlets.Unicode("figure.lmdl").tag(sync=True)
    height = traitlets.Int(0).tag(sync=True)
    viewer = traitlets.Unicode("").tag(sync=True)
    options = traitlets.Dict({}).tag(sync=True)
    error = traitlets.Unicode("").tag(sync=True)
    """the page's error message, if it has one (set by the viewer)"""

    def __init__(self, source: Union[str, os.PathLike] = "", *, name: Optional[str] = None, height: Optional[int] = None,
                 t: Optional[float] = None, slide: Optional[int] = None, autoplay: bool = False, controls: bool = True, **kw):
        code, fname = _read(source) if source else ("", None)
        w, h = page_size(code)
        opts = {k: v for k, v in {"t": t, "slide": slide, "autoplay": 1 if autoplay else None,
                                  "controls": None if controls else 0}.items() if v is not None}
        super().__init__(source=code, name=name or fname or "figure.lmdl",
                         height=int(height or max(240, min(720, 640 * h / w))),
                         viewer=viewer_base() + "embed.html", options=opts, **kw)
