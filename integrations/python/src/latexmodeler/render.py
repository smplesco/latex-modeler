"""Static figures: SVG, PDF or PNG of a page, drawn by LaTeX Modeler's own vector export in a headless browser.

Needs Playwright:  pip install "latexmodeler[static]"  then  playwright install chromium
(or point LATEXMODELER_CHROME at any Chrome / Chromium / Edge binary).
"""
from __future__ import annotations

import base64
import concurrent.futures
import os
from typing import Literal, Optional

from ._viewer import MATHJAX_CONFIG, bundled, has_bundle, safe_js, viewer_base

Format = Literal["svg", "pdf", "png"]


class RenderError(RuntimeError):
    pass


def _opts(t, slide, all_slides, dpi, sliders) -> dict:
    o: dict = {}
    if t is not None:
        o["t"] = t
    if slide is not None:
        o["slide"] = int(slide)
    if all_slides:
        o["slides"] = "all"
    if dpi is not None:
        o["dpi"] = int(dpi)
    if sliders:
        o["sliders"] = {str(k): float(v) for k, v in sliders.items()}
    return o


def _render_now(source: str, fmt: Format, opts: dict) -> bytes:
    try:
        from playwright.sync_api import sync_playwright
    except ImportError as e:  # pragma: no cover
        raise RenderError('static figures need Playwright: pip install "latexmodeler[static]" && playwright install chromium') from e
    chrome = os.environ.get("LATEXMODELER_CHROME")
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=chrome) if chrome else p.chromium.launch()
        try:
            page = browser.new_page()
            errors: list[str] = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            if has_bundle():
                # everything from this package: no network needed
                page.set_content("<!DOCTYPE html><meta charset='utf-8'><script>" + MATHJAX_CONFIG + "</script><script>"
                                 + safe_js(bundled("tex-svg-full.js") or "") + "</script><script>"
                                 + safe_js(bundled("render.js") or "") + "</script>")
            else:
                page.goto(viewer_base() + "render.html")
            page.wait_for_function("() => window.LatexModelerRender", timeout=60_000)
            js = {"svg": "([s, o]) => LatexModelerRender.ready.then(() => LatexModelerRender.svg(s, o))",
                  "pdf": "([s, o]) => LatexModelerRender.ready.then(() => LatexModelerRender.pdf(s, o))",
                  "png": "([s, o]) => LatexModelerRender.ready.then(() => LatexModelerRender.png(s, o))"}[fmt]
            try:
                out = page.evaluate(js, [source, opts])
            except Exception as e:
                msg = str(e).split("\n")[0]
                raise RenderError("the page could not be drawn: " + msg + (f" ({errors[0]})" if errors else "")) from None
        finally:
            browser.close()
    return out.encode("utf-8") if fmt == "svg" else base64.b64decode(out)


def render(source: str, fmt: Format = "svg", *, t: Optional[float | str] = None, slide: Optional[int] = None,
           all_slides: bool = False, dpi: Optional[int] = None, sliders: Optional[dict] = None) -> bytes:
    """the page as SVG (UTF-8 bytes), PDF or PNG bytes.

    t: time on the page's timeline (seconds, or "end"); slide: 1-based slide of a deck;
    all_slides: PDF with one page per slide; dpi: PNG resolution (default 200); sliders: {name: value}.
    """
    if fmt not in ("svg", "pdf", "png"):
        raise ValueError("fmt must be svg, pdf or png")
    opts = _opts(t, slide, all_slides, dpi, sliders)
    # Playwright's sync API refuses to run inside an asyncio loop (Jupyter has one), so it runs on its own thread
    with concurrent.futures.ThreadPoolExecutor(1) as ex:
        return ex.submit(_render_now, source, fmt, opts).result()


__all__ = ["render", "RenderError"]
