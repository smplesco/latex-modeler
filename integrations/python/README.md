# latexmodeler

Live [LaTeX Modeler](https://latexmodeler.app/) figures in Jupyter, JupyterLab, Colab, VS Code, marimo and Quarto, and static vector figures (SVG, PDF, PNG) for papers, from the same `.lmdl` page.

```sh
pip install latexmodeler                  # live figures
pip install "latexmodeler[static]"        # + static figures (then: playwright install chromium)
```

```python
import latexmodeler as lm

fig = lm.Figure("pendulum.lmdl")    # a .lmdl file, a share link, or the page code
fig                                 # live: orbit it, play it, explore its figures
fig.save("pendulum.pdf")            # a vector PDF for a paper (.svg and .png too)
```

```sh
latexmodeler render pendulum.lmdl -o pendulum.pdf
```

Full guide: [EMBEDDING.md](https://github.com/smplesco/latex-modeler/blob/main/EMBEDDING.md).

**Licences.** The Python code is MIT. The LaTeX Modeler viewer bundled in `latexmodeler/_viewer/` is under the [LaTeX Modeler Player License](https://latexmodeler.app/licenses/PLAYER-LICENSE.txt): free to use and redistribute unchanged, including inside your notebooks and documents. MathJax (Apache 2.0), three.js, jsPDF and svg2pdf.js (MIT) are bundled with it under their own licences.
