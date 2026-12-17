"""Just enough of the page language to size a frame before the viewer has drawn it: the page(...) line."""
from __future__ import annotations

import re

PAGES = {"A3": (297, 420), "A4": (210, 297), "A5": (148, 210), "A6": (105, 148), "letter": (215.9, 279.4),
         "legal": (215.9, 355.6), "square": (200, 200), "slide": (254, 142.9)}

_PAGE = re.compile(r'^\s*page\(\s*(?:"([^"]*)"|\(\s*([\d.]+)\s*,\s*([\d.]+)\s*\))', re.M)


def page_size(source: str) -> tuple[float, float]:
    """(width, height) in millimetres of the page that ``source`` sets up (A4 when it doesn't say)"""
    m = _PAGE.search(source)
    if not m:
        return PAGES["A4"]
    if m.group(2):
        return float(m.group(2)), float(m.group(3))
    s = m.group(1) or "A4"
    land = bool(re.search(r"\s*(landscape|L)$", s, re.I)) and not re.match(r"^(letter|legal)$", s, re.I)
    key = re.sub(r"\s*(landscape|L)$", "", s, flags=re.I).strip()
    base = PAGES.get(key) or PAGES.get(key.upper()) or PAGES.get(key.lower()) or PAGES["A4"]
    return (base[1], base[0]) if land else base
