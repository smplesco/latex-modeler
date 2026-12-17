"""latexmodeler: command line for embedding LaTeX Modeler pages.

    latexmodeler render page.lmdl -o page.pdf [--t 2] [--slide 3] [--all-slides] [--dpi 300]
    latexmodeler render - -o fig.svg < page.lmdl
    latexmodeler embed page.lmdl [--height 420] [--autoplay]      prints an <iframe> for any web page
    latexmodeler link page.lmdl                                    prints a link that opens it in the editor
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

from . import Figure, RenderError, share_link


def _source(arg: str) -> tuple[str, str]:
    if arg == "-":
        return sys.stdin.read(), "figure.lmdl"
    p = Path(arg)
    return p.read_text(encoding="utf-8"), p.name


def _t(v: str):
    return v if v == "end" else float(v)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="latexmodeler", description="Embed LaTeX Modeler pages in papers, notebooks and web pages.")
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("render", help="static figure: .svg, .pdf or .png (by the output's extension), or self-contained .html")
    r.add_argument("page", help=".lmdl file, or - for standard input")
    r.add_argument("-o", "--output", required=True)
    r.add_argument("--t", type=_t, help="time on the timeline, in seconds, or 'end'")
    r.add_argument("--slide", type=int, help="slide of a deck (1 = first)")
    r.add_argument("--all-slides", action="store_true", help="PDF: one page per slide")
    r.add_argument("--dpi", type=int, help="PNG resolution (default 200)")
    e = sub.add_parser("embed", help="print an <iframe> that shows the page live on any web page")
    e.add_argument("page")
    e.add_argument("--height", type=int)
    e.add_argument("--t", type=float)
    e.add_argument("--slide", type=int)
    e.add_argument("--autoplay", action="store_true")
    e.add_argument("--no-controls", action="store_true")
    e.add_argument("--offline", action="store_true", help="the whole viewer inside the iframe (about 3 MB)")
    lk = sub.add_parser("link", help="print a link that opens an editable copy in LaTeX Modeler")
    lk.add_argument("page")
    a = ap.parse_args(argv)

    src, name = _source(a.page)
    try:
        if a.cmd == "render":
            fig = Figure(src, name=name, t=a.t if a.t != "end" else None, slide=a.slide)
            ext = Path(a.output).suffix.lower()
            kw = {}
            if a.t == "end":
                kw["t"] = "end"
            if ext == ".pdf" and a.all_slides:
                kw["all_slides"] = True
            if ext == ".png" and a.dpi:
                kw["dpi"] = a.dpi
            fig.save(a.output, **kw)
        elif a.cmd == "embed":
            print(Figure(src, name=name, height=a.height, t=a.t, slide=a.slide, autoplay=a.autoplay,
                         controls=not a.no_controls, offline=a.offline).to_html())
        else:
            print(share_link(src, name))
    except (RenderError, ValueError, RuntimeError, OSError) as err:
        print(f"latexmodeler: {err}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
