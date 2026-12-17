"""python -m unittest discover tests   (static rendering checks run only when Playwright and a browser are present)"""
import base64
import json
import os
import unittest
import zlib
from pathlib import Path

import latexmodeler as lm
from latexmodeler._pages import page_size
from latexmodeler._share import read_fragment, share_fragment

EXAMPLES = Path(__file__).resolve().parents[3] / "src" / "examples"
SADDLE = (EXAMPLES / "surfaces" / "saddle.lmdl").read_text(encoding="utf-8")


class Share(unittest.TestCase):
    def test_round_trip(self):
        src = 'page("A5")\ntex("\\\\int_0^1 x\\,dx = \\\\tfrac12", (74, 100))  // ünïcode\n'
        frag = share_fragment("é.lmdl", src)
        self.assertTrue(frag.startswith("s=z"))
        self.assertEqual(read_fragment("https://latexmodeler.app/#" + frag), ("é.lmdl", src))

    def test_same_format_as_the_app(self):
        # the app reads {n, s} JSON, deflate-raw, base64url without padding
        frag = share_fragment("a.lmdl", "x")
        raw = base64.urlsafe_b64decode(frag[3:] + "=" * (-len(frag[3:]) % 4))
        self.assertEqual(json.loads(zlib.decompress(raw, -15)), {"n": "a.lmdl", "s": "x"})
        self.assertNotIn("=", frag[3:])


class Pages(unittest.TestCase):
    def test_sizes(self):
        self.assertEqual(page_size('page("A4")'), (210, 297))
        self.assertEqual(page_size('page("A5 landscape", "grid")'), (210, 148))
        self.assertEqual(page_size('// x\npage((100, 50))'), (100.0, 50.0))
        self.assertEqual(page_size("line((0,0),(1,1))"), (210, 297))


class Figures(unittest.TestCase):
    def test_from_file_and_html(self):
        f = lm.Figure(EXAMPLES / "surfaces" / "saddle.lmdl", autoplay=True, t=1.5)
        self.assertEqual(f.name, "saddle.lmdl")
        h = f._repr_html_()
        self.assertIn("<iframe", h)
        self.assertIn("embed.html?t=1.5&amp;autoplay=1#s=z", h)
        self.assertIn('sandbox="allow-scripts', h)

    def test_from_code_and_link(self):
        f = lm.Figure(SADDLE, name="s.lmdl")
        g = lm.Figure(f.open_link())
        self.assertEqual((g.name, g.source), ("s.lmdl", SADDLE))

    def test_viewer_override(self):
        os.environ["LATEXMODELER_VIEWER"] = "https://example.org/lm"
        try:
            self.assertTrue(lm.Figure(SADDLE).url().startswith("https://example.org/lm/embed.html#"))
        finally:
            del os.environ["LATEXMODELER_VIEWER"]

    @unittest.skipUnless(lm._viewer.has_bundle(), "viewer not bundled (npm run build:python)")
    def test_offline(self):
        h = lm.Figure(SADDLE, offline=True).to_html()
        self.assertIn("srcdoc=", h)
        self.assertNotIn("</script>\n", h)  # all markup is escaped inside srcdoc


def _can_render():
    try:
        import playwright  # noqa: F401
    except ImportError:
        return False
    return bool(os.environ.get("LATEXMODELER_CHROME")) or os.environ.get("LATEXMODELER_TEST_RENDER") == "1"


@unittest.skipUnless(_can_render(), "static rendering needs Playwright and LATEXMODELER_CHROME (or LATEXMODELER_TEST_RENDER=1)")
class Static(unittest.TestCase):
    def test_svg_pdf_png(self):
        f = lm.Figure(SADDLE)
        self.assertIn("<svg", f.svg())
        self.assertTrue(f.pdf().startswith(b"%PDF-"))
        self.assertTrue(f.png(dpi=60).startswith(b"\x89PNG"))

    def test_error(self):
        with self.assertRaises(lm.RenderError):
            lm.Figure('page("A4")\nnope(').svg()


if __name__ == "__main__":
    unittest.main()
