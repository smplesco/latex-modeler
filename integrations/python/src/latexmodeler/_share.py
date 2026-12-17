"""Share fragments: a page's code packed into the part of a URL after '#', exactly as the app's share links do.

Format: ``s=<z|u><base64url>`` of the JSON ``{"n": name, "s": source}``; ``z`` is deflate-raw compressed.
Browsers never send the fragment to a server, so a figure link carries its page and nothing is uploaded.
"""
from __future__ import annotations

import base64
import json
import zlib


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("ascii").rstrip("=")


def share_fragment(name: str, source: str) -> str:
    """the fragment (without '#') that opens ``source`` in LaTeX Modeler or its viewer"""
    raw = json.dumps({"n": name, "s": source}, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    c = zlib.compressobj(9, zlib.DEFLATED, -15)
    return "s=z" + _b64url(c.compress(raw) + c.flush())


def read_fragment(fragment: str) -> tuple[str, str]:
    """(name, source) from a share fragment or link"""
    frag = fragment.split("#", 1)[-1]
    if not frag.startswith("s=") or len(frag) < 4 or frag[2] not in "zu":
        raise ValueError("not a LaTeX Modeler share link")
    data = base64.urlsafe_b64decode(frag[3:] + "=" * (-len(frag[3:]) % 4))
    if frag[2] == "z":
        d = zlib.decompressobj(-15)
        data = d.decompress(data, 4_000_000)
    o = json.loads(data.decode("utf-8"))
    return o.get("n") or "shared.lmdl", o["s"]
