# Embedding LaTeX Modeler figures

One `.lmdl` page gives you a **live 3D figure** in web pages, Quarto documents and Jupyter notebooks (orbit it, play its timeline, open the Figure Explorer), and a **static vector figure** in PDFs and Word files.

In the app, **Export ▾ → Embed in a paper or notebook…** gives you ready-to-paste snippets for each of these.

| Where | Live figure | Static figure |
|---|---|---|
| Any web page, blog or LMS | `<latex-modeler>` element, or an `<iframe>` | **Export ▾ → Page as SVG** |
| Quarto (HTML, Reveal.js) | `{.lmdl}` code block or `{{< lmdl >}}` shortcode | automatic in PDF, Word and Typst output |
| Jupyter, JupyterLab, Colab, VS Code, marimo | `latexmodeler.Figure(...)` | `fig.save("fig.pdf")` |
| LaTeX papers | | **Export ▾ → PDF**, or `latexmodeler render page.lmdl -o page.pdf` |

The viewer is free to embed and redistribute unchanged: see [the LaTeX Modeler Player License](public/licenses/PLAYER-LICENSE.txt). The app itself stays all rights reserved. The Python package's code and the Quarto extension's Lua code are MIT.

---

## Web pages

```html
<script src="https://latexmodeler.app/player/embed.js" defer></script>

<!-- a .lmdl file next to the page -->
<latex-modeler src="pendulum.lmdl"></latex-modeler>

<!-- or the page code inline -->
<latex-modeler height="420" autoplay>
<script type="text/lmdl">
page("A6 landscape", "grid")
f(x, y) = x^2 - y^2
Fr = frame3d((74, 52), 40, (-1, 1), (-1, 1), (-1, 1))
splot(Fr, f)
</script>
</latex-modeler>
```

Attributes:

| attribute | |
|---|---|
| `src` | URL of a `.lmdl` file (fetched by the page, so same site or CORS-enabled) |
| `height` | frame height in pixels. Without it the frame takes the page's own shape. |
| `t` | start time on the timeline, in seconds |
| `slide` | slide of a deck to start on (1 = first) |
| `autoplay` | play the animation straight away |
| `controls="none"` | hide the control strip |
| `name` | file name shown in the link to the editor |
| `viewer` | URL of `embed.html`, if you host the viewer yourself |

From script: `el.source = code` redraws the figure in place, keeping the camera. The element fires `ready` (with the page size in mm) and `error` (with the page's error message).

Each figure runs in a sandboxed iframe of `https://latexmodeler.app/embed.html`, so a page can never reach the document around it. The page code is passed in with `postMessage`; nothing is uploaded.

**Sites that allow iframes but not scripts** (wikis, course pages, site builders): put the page inside the link, exactly like a share link:

```html
<iframe src="https://latexmodeler.app/embed.html#s=z…" width="100%" height="480" style="border:0"
        allow="fullscreen" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-downloads"></iframe>
```

`embed.html` takes the same options as a query string: `embed.html?t=2&slide=3&autoplay=1&controls=0#s=…`.

**Offline, or no outside requests at all:** use **Export ▾ → Interactive HTML (3D)** (one self-contained file), or host a copy of the viewer: `embed.html`, `player/`, `vendor/` and `licenses/` from the web build (`npm run build` → `dist/`), and point `viewer=` at your copy.

## Quarto

Add the extension to your project once:

```sh
quarto add smplesco/latex-modeler
```

turn the filter on in the document (or in `_quarto.yml`), and write pages in `{.lmdl}` blocks:

````markdown
---
filters:
  - latexmodeler
---

```{.lmdl file="figures/pendulum.lmdl" fig-cap="A damped pendulum" autoplay=true}
```

```{.lmdl height=380}
page("A6 landscape")
f(x, y) = sin(x) * cos(y)
Fr = frame3d((74, 52), 40, (-3, 3), (-3, 3), (-1, 1))
splot(Fr, f)
```

{{< lmdl figures/saddle.lmdl height=300 >}}
````

Block attributes: `file`, `height`, `t`, `slide`, `autoplay`, `controls=false`, `name`, `fig-cap`, `width` (static figures, default `100%`), `fallback` (a picture to use when a static figure can't be drawn).

- **HTML, Reveal.js and dashboards** get the live figure.
- **PDF (LaTeX), Beamer** get a vector PDF figure; **Word, PowerPoint, Typst** and other formats get a PNG. These are drawn by the `latexmodeler` command from the Python package (below), so install it where you render: `pip install "latexmodeler[static]" && playwright install chromium`. Figures are cached in `lmdl-figures/` by a hash of their code.

Document options:

```yaml
latexmodeler:
  viewer: https://latexmodeler.app/   # or your own copy of the viewer
  command: latexmodeler               # the command that draws static figures
  static-dir: lmdl-figures
```

## Jupyter and Python

```sh
pip install latexmodeler                 # live figures
pip install "latexmodeler[static]"       # + static SVG / PDF / PNG (then: playwright install chromium)
pip install "latexmodeler[widget]"       # + FigureWidget
```

```python
import latexmodeler as lm

fig = lm.Figure("pendulum.lmdl")          # a file, a share link, or the page code as a string
fig                                       # live in Jupyter, JupyterLab, Colab, VS Code

lm.Figure(code, height=420, t=2, autoplay=True, controls=False)
lm.Figure("pendulum.lmdl", offline=True)  # the whole viewer inside the notebook (about 3 MB): works with no internet

fig.save("pendulum.pdf")                  # vector PDF for a paper; also .svg, .png and (live) .html
fig.save("deck.pdf", all_slides=True)     # one PDF page per slide
fig.svg(t="end")                          # the last frame of the timeline

lm.static_output("png")                   # also store a picture of every figure in the notebook, so it still
                                          # shows on GitHub, in nbconvert PDFs and in Quarto's PDF output

w = lm.FigureWidget("surface.lmdl")       # a figure Python can change in place
w.source = new_code                       # redraws, keeping the camera
```

Live figures load the viewer from latexmodeler.app (`LATEXMODELER_VIEWER` points them at another copy). Static figures are drawn in a headless browser by LaTeX Modeler's own vector export, so they match **Export ▾ → PDF** exactly; set `LATEXMODELER_CHROME` to use an installed Chrome, Chromium or Edge instead of Playwright's.

Command line:

```sh
latexmodeler render page.lmdl -o page.pdf           # or .svg, .png (--dpi 300), .html
latexmodeler render page.lmdl -o end.svg --t end    # a moment on the timeline (--t 2.5) or a slide (--slide 3)
latexmodeler embed page.lmdl --height 420           # prints an <iframe> for any web page
latexmodeler link page.lmdl                         # a link that opens an editable copy in LaTeX Modeler
```

## LaTeX papers

Export the page as a PDF (**Export ▾ → PDF**, or `latexmodeler render`) and include it like any figure:

```latex
\begin{figure}
  \centering
  \includegraphics[width=\linewidth]{pendulum.pdf}
  \caption{A damped pendulum. Live version: \url{https://latexmodeler.app/#s=…}}
\end{figure}
```

For a paper that also has an HTML version (arXiv, a journal site or a Quarto book), write it in Quarto and the same `{.lmdl}` block gives the static figure in the PDF and the live one in HTML.

---

## For maintainers

- `src/player.ts` is the viewer. In embed mode (`embed.html`, or `window.__LATEX_MODELER_EMBED`) it drops the top bar for a control strip on hover, reads its page from `#s=…` or from `postMessage({type: 'lmdl:doc', name, source})`, accepts new versions of the page later, and answers `lmdl:waiting` / `lmdl:ready` (with the page size or error).
- `src/embed/element.ts` → `public/player/embed.js`: the `<latex-modeler>` element.
- `src/embed/render.ts` → `public/player/render.js`, run by `public/render.html`: `LatexModelerRender.svg / pdf / png / info`.
- `npm run build:player` builds all three; `npm run test:embed` checks them in a real browser (after `npm run build`).
- `integrations/python/`: the `latexmodeler` package. `npm run build:python` copies the built viewer into it (`_viewer/`, not in git) before building a wheel, so the published package works offline. Its tests: `cd integrations/python && python -m unittest discover tests`.
- `_extensions/latexmodeler/`: the Quarto extension. It sits at the top of the repository so that `quarto add smplesco/latex-modeler` finds it.
