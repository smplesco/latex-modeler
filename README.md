# LaTeX Modeler

**3D LaTeX pages, plus an automatic equation modeller.**

You write pages in a small scripting language, saved as `.lmdl` files (pages from before the rename, saved as `.bd`, still open). Text and math are typeset with LaTeX and turned into real 3D geometry. Figures look like flat textbook drawings when viewed straight on, and you can orbit around them in 3D. You can also type any equation into the **Auto-model** box, and LaTeX Modeler works out what kind of object it is, frames and analyses it, and writes a complete annotated page for it. The page is ordinary code, so you can edit every line.

Runs in the browser, or as a Windows / macOS / Linux desktop app (Tauri).

**Start screen.** The app opens on a start screen instead of a page. From there you can:
- pick a **template**: blank page, lecture notes (ruled paper on a desk), chalkboard (framed on a classroom wall), 16:9 slides, blueprint, poster, graph-paper worksheet, or a floating figure. Or build a blank page in any size, paper and stage.
- open an **example** from the library, sorted into folders: getting started, surfaces, curves and fields, physics, calculus, linear algebra.
- type an equation to auto-model it.
- start a **board** (chalkboard, whiteboard or slate), or reopen a recent one.
- go back to the pages you already have open.

**Boards.** Boards open as **tabs** next to your pages: a board keeps its place while you switch tabs, saves itself to your board library when you close its tab, and comes back after a reload (Ctrl-click a board card to open it in its own browser tab instead). Board mode also lives on its own at **latexmodeler.app/board**. It's Screenboard, which used to be a separate app: a freehand chalkboard and whiteboard for explaining things on a call, with markers, photos, PDFs, sticky notes, live sessions, recording and a library of your boards. Use **LaTeX Modeler** in its menu (or on its Home screen) to come back to pages. If you used Screenboard at its old address, open it once and press **Move my boards**: your library comes over in one step.

**3D on boards.** Select an equation (or a text box with an equation) on a board and press the cube button, **Make it 3D**: LaTeX Modeler auto-models it and places the 3D figure next to it. Menu → **Add a LaTeX Modeler page** places any example, template or page you have open, as the whole page or just its figure. **Double-click** a figure to turn it around live (Play runs its animation, Open in LaTeX Modeler opens it as a page). Figures are pictures to everything else on the board, so they move, export, print and sync in live sessions like any image.

**Formats.** A page has a size, a paper and a *stage*, the room it sits in:
```
page("A4", "lined", {stage: "desk"})
```
- **Papers:** plain, grid, dots, lined, graph, cream, dark, blueprint, chalk.
- **Stages:**
  - studio: the classic dark room
  - desk: a wooden desk
  - gallery: a bright room
  - board: a framed chalkboard
  - present: fills the screen on black
  - float: no sheet, figures float on the page colour

To change the format of any page, use **Page ▾** in the viewer. It rewrites the `page(…)` line, so Ctrl+Z undoes it.

**Drag the picture, the code changes.** Press **✥ Drag** (or D) in the viewer, then drag a dot, a corner, an arrow tip, a label, a curve or a surface. LaTeX Modeler finds the numbers in your code that made it (following them through variables, functions and frames) and rewrites them so the mark stays under the pointer. Dragging a point written as `(x, y)` or `(x, y, z)` changes that point; dragging a curve or surface changes the parameter that bends it (`a = 0.5` in `a * x^2`); a mark made from a slider moves the slider instead. Numbers that would move the whole figure (its origin or scale) are only used when nothing closer fits. The status bar shows the line being rewritten, the whole drag is one Ctrl+Z, a press without moving jumps to the code like a click, and right-drag still turns the page.

**Ink and live recording.** Press **✎ Ink** (or I) in the viewer to draw on a page:
- **Pen** in red, blue, green or black/white, and a **highlighter**. Strokes stick to what you draw on: the paper, or a 3D surface, and they turn with it as you orbit (right-drag still turns the page).
- **Laser pointer**: a red trail that fades after a second, for pointing while you explain.
- **Undo** (Ctrl+Z) and **Clear**. Ink is saved with the page: in the `.lmdl` file (as one last `//@ink` comment line, which the editor hides and older versions simply skip), in share links, in the interactive HTML export (with an **Ink** button to hide it) and on top of the SVG export.
- **● Record** films the viewer live, with your microphone if you tick *mic*: draw, orbit, play the timeline and talk, then press Stop to get an MP4 (or WebM).

**Classroom mode.** Put questions on a page with `ask()`, then **Export ▾ → Run as a class** and send students the join link. They type a name and see the page with the questions for the slide they're on:
```
ask("What is f'(x)?", {answer: "2x\sin x + x^2\cos x"})        // an expression, checked by the algebra engine
ask("Drag a until the vertex is at the origin", {slider: "a", answer: 0, tol: 0.05})
ask("Which graph is f'?", {choices: ["A", "B", "C"], answer: "B"})
ask("Sketch the tangent line at x = 1", {type: "ink"})              // students draw on the page
```
- Students can type plain math (`x(2 sin(x) + x cos(x))`) or LaTeX. Any equivalent form is right.
- The **class dashboard** shows a grid of students and questions (✓, ✗, or ● for an answer to look at). Click a cell to see the answer, mark it right or wrong by hand, or **Show to class** (with or without the name) to put it on everyone's screen.
- **Pacing**: *follow me* keeps students on your slide; *free* lets them move through the deck themselves, and the dashboard shows which slide each one is on. **Pause** covers students' screens. **Anonymize** hides names on the dashboard for projecting it. **Show ✓ ✗ to students** turns instant feedback on or off.
- **Export CSV** saves every answer and a score per student, for a spreadsheet or gradebook.
- It's peer-to-peer like live presenting: students' browsers connect straight to yours, and nothing is stored on a server. The answers stay in your browser: students get a copy of the page with every `answer:` blanked out, so write the options inside the `ask(…)` call. Keep the tab open while the class runs; a student who reloads rejoins with their answers.

---

## 1. Use it right away (no install)

Open the hosted web version (see *Publishing the web version* below), or run it locally (next section). Everything works in Chrome, Edge or Firefox.

## 2. Run it on your Windows PC (web version, for development)

1. Install **Node.js LTS** and **Git**. In PowerShell:
   ```powershell
   winget install OpenJS.NodeJS.LTS
   winget install Git.Git
   ```
   Close and reopen PowerShell afterwards.
2. Unzip the project (e.g. to `C:\Users\you\code\latex-modeler`) and open PowerShell in that folder.
3. Install and start:
   ```powershell
   npm install
   npm run dev
   ```
4. Open **http://localhost:5173**. Edits to the source reload instantly.

Other commands:

| command | what it does |
|---|---|
| `npm test` | runs the auto-modeller over ~100 equations and executes every generated page |
| `npm run typecheck` | TypeScript check |
| `npm run build` | production web build in `dist/` (works on any static host) |

## 3. Get the Windows desktop app

### Option A: let GitHub build it (no installs on your PC)

1. Create an empty repository on GitHub (e.g. `smplesco/latex-modeler`).
2. In the project folder:
   ```powershell
   git init
   git add .
   git commit -m "Initial version"
   git branch -M main
   git remote add origin https://github.com/<you>/latex-modeler.git
   git push -u origin main
   ```
3. On GitHub, open **Actions → Desktop release → Run workflow**. It builds Windows, macOS and Linux installers in about 10–15 minutes.
4. Open **Releases**. There's a draft named *LaTeX Modeler v0.1.0*. Download `LaTeX Modeler_0.1.0_x64_en-US.msi` (or `LaTeX Modeler_0.1.0_x64-setup.exe`) and run it.
5. The app isn't code-signed yet, so Windows will show **"Windows protected your PC"**. Click **More info → Run anyway**.
6. LaTeX Modeler appears in the Start menu, and double-clicking any `.lmdl` file (or an older `.bd` file) opens it in LaTeX Modeler.

Click **Publish release** on the draft when you want others to download it. To make a new version, bump `version` in `package.json` and `src-tauri/tauri.conf.json`, then run the workflow again (or push a tag like `v0.2.0`).

### Option B: build it on your own PC

One-time setup:

1. **Microsoft C++ Build Tools**: install from https://visualstudio.microsoft.com/visual-cpp-build-tools/ and tick **"Desktop development with C++"**.
2. **Rust**: `winget install Rustlang.Rustup`, then reopen PowerShell.
3. **WebView2** is already part of Windows 11 and current Windows 10.

Then, in the project folder:

```powershell
npm install
npm run tauri dev      # opens the desktop app with live reload
npm run tauri build    # makes the installers
```

The installers end up in `src-tauri\target\release\bundle\msi\` and `...\bundle\nsis\`.

## 4. Publishing the web version

* **GitHub Pages:** in the repository, go to **Settings → Pages → Source: GitHub Actions**. Every push to `main` then publishes the site (workflow `pages.yml`).
* **itch.io or any static host:** run `npm run build` and upload the contents of `dist/` (zip it for itch.io as an HTML project).

**Sliders.** `k = slider("k", 1, 0, 5)` gives the page a number the reader drags. A panel of sliders and checkboxes (`toggle("grid", 1)`) appears in the corner of the viewer; the page redraws as you drag. Values are remembered per page, Reset puts back the ones in the code, and they work in exported HTML pages and for people watching you present live. See **Examples › Sliders & decks › Parabola sliders**.

**Simulations.** `ode(f, y0, t1)` solves a differential equation (Runge–Kutta), `odeat(f, y0, t)` gives the state at the timeline time so it animates, `spring(a, b)` draws a spring, `rand(i)` gives repeatable random numbers. The damped pendulum, spring-mass and Lorenz attractor examples use them with sliders.

**Slide decks and presenting.** `slide("Title")` starts a slide and `notes("…")` adds speaker notes (anything before the first `slide()` is on every slide). The viewer gets a ‹ 1 / 4 › slide bar (PgUp / PgDn), and the editor follows: putting the cursor in a slide's code shows that slide. **▶ Present** (F5) goes full screen, plays each slide's animation as it comes up, and opens a **presenter window** with your notes (bigger or smaller with A+ / A−), the current and next slide, a timer and a clock. Ink and the laser pointer work on each slide separately. Start from the **Slide deck** template.

**Presenting live.** Export ▾ → **Present live** gives you a link. Whoever opens it sees your page in their browser and follows along: slides, camera, sliders, timeline, ink and even edits you make to the code. They can press **Follow** off to look around on their own, and **Save a copy** to keep the page. Your browser connects straight to theirs (WebRTC); the page isn't uploaded anywhere.

**Cloud library and short links (optional).** **Sign in** (top right, web version) with a Google account and **Save** keeps the page in your cloud library instead of downloading a file (Shift-click Save still downloads one). The start screen lists your cloud pages on every device you sign in on, an open page follows edits saved on another device, and × on a card deletes it. In Export ▾ → **Share link**, **Make a short link** gives a short address for a copy of the page that anyone can open, signed in or not. Nothing changes if you never sign in. It runs on Firebase's free Spark plan (Auth and Firestore only): the project is set in `src/cloud/config.ts`, the security rules are `firestore.rules` (paste them into Firebase console → Firestore → Rules), and `npm run test:rules` / `npm run test:cloud` test them against the local emulators (needs Java). One Firebase project can serve several apps: each keeps its data under `apps/<app id>/`. The desktop app can open short links but signs in only on the web for now.

**Write it by hand.** **✎ Write** (on the start screen and in the Auto-model bar) opens a pad: write the equation with a finger, pen or mouse, and it's read into LaTeX as you go, on your device. Fix anything it got wrong, then model it. It reads digits, letters, Greek letters, operators, fractions, square roots, powers and subscripts, integrals and sums with limits, and names like sin, cos and log. On a **board**, select some pen strokes and press the new **handwriting** button to swap them for a typed equation (Undo brings the strokes back).

**AR.** On phones and tablets that support it, an **AR** button appears in the viewer: on Android (Chrome) the camera finds a table and a tap puts the page down, its 3D figures standing up off it; walk around it, and switch between table size and real size. On iPhone and iPad it opens in AR Quick Look. Export ▾ → **3D model for AR (USDZ)** saves the same model.

**VR (Quest, Vision Pro, PC headsets).** In a browser that offers WebXR VR (Quest Browser, Safari on Apple Vision Pro, Chrome or Edge with a PC headset), a **VR** button appears in the viewer. The page floats in front of you at table size. Pinch (or squeeze a controller) to grab it: it moves and turns with your hand. Grab it with both hands and pull them apart or together to make it bigger or smaller, or turn it. On Vision Pro, look at something and pinch, as everywhere else. A menu off to your left has **Table** and **Room** (stand inside the page: a vector field or surface at room size), **▶ Play** and **‹ ›** for the timeline and slides, **✎ Write** and **Exit VR**. **Write** puts a pad in front of you: write an equation in the air with a pinch, as on paper, and the same handwriting reader as the Write pad reads it on your device and shows the LaTeX under the pad; **Model it** turns it into a page, which appears in the headset. Labels keep facing you and lines keep their width as you move. Someone watching a **live** presentation can press **VR** in the watch bar to follow it in a headset, and exported interactive HTML pages have a VR button too.

**TikZ and pgfplots.** **Import TikZ…** on the start screen (or opening a `.tex` file) turns TikZ or pgfplots code into an editable page: lines, shapes, arcs, Bézier curves, grids, nodes, named coordinates, `\foreach`, plots, colours and arrows, and pgfplots axes with functions, coordinate lists, parametric curves, legends and `\addplot3` surfaces. Anything it can't convert is listed under Problems, never dropped silently. The other way, Export ▾ → **TikZ code** gives the page as a `tikzpicture` (labels as real LaTeX, 3D figures drawn back to front) that compiles with pdflatex, and **PDF** gives a vector PDF, one page per slide for a deck.

---

## Using LaTeX Modeler

### Auto-model: type an equation, get a page

Type LaTeX in the box at the top of the viewer and press **Enter** (or pick one from **Examples…**). A live preview shows the typeset equation and what LaTeX Modeler thinks it is. Examples of what it understands:

| you type | you get |
|---|---|
| `y = \frac{\sin x}{x}`, `f(x) = x^3 - 3x` | graph with π-ticks when it helps; roots, extrema, inflections, f′ and f″, and a tangent line that slides along when you press play |
| `z = x e^{-x^2-y^2}` | shaded 3D surface with floor contours, critical points classified (min / max / saddle), partial derivatives, and a point travelling over the surface with its gradient |
| `(x^2+y^2-1)^3 = x^2 y^3`, `\frac{x^2}{9}+\frac{y^2}{4}=1` | implicit curve; conics are named (circle, ellipse, parabola, hyperbola) with centre and radius |
| `x^2 + y^2 = 4, \quad y = x^2 - 1` | system of equations, with the solutions marked and listed |
| `x^2 + y^2 - z^2 = 1` | implicit surface; quadrics are named (sphere, ellipsoid, hyperboloids, cone, paraboloids, cylinders) |
| `r = \sin 4\theta`, `r = 1 + 0.3\sin 3\theta \sin 2\phi` | polar curve (period and area detected) · spherical surface |
| `\mathbf{r}(t) = (\cos t, \sin t, t/5)` or `x = \cos 3t, y = \sin 2t` | parametric curve with velocity, speed and arc length, and a moving point |
| `\mathbf{r}(u,v) = (\dots)` | parametric surface with tangent vectors and surface area |
| `\mathbf{F}(x,y) = (-y, x)` | vector field with streamlines, coloured arrows, divergence, curl and equilibria |
| `\frac{dy}{dx} = y(1-y)`, `y' = x - y` | slope field, RK4 solution curves, equilibria and their stability |
| `A = \begin{pmatrix} 2 & 1 \\ 1 & 3 \end{pmatrix}` | the matrix as a linear map, with eigenvectors, determinant and a morph animation (2×2 and 3×3) |
| `x^2 + y^2 \le 4` | shaded region with its area |
| `x^3 - 2x = 1` | the equation solved graphically |
| `F = G\frac{m_1 m_2}{r^2}` | any formula: the other letters become editable parameters |

**Physics laws.** Type a physics law, such as `T = 2\pi\sqrt{L/g}`, `PV = nRT`, `F = qvB` or `v^2 = u^2 + 2a\Delta x`, in any arrangement and with the usual symbols (`KE`, `\Delta x`, `\Sigma F`, `f'`), and you get a worksheet page instead of a graph: a slider for each quantity, an animated scene, a graph, a free-body diagram where forces are involved, the law solved for every quantity, the current numbers, and a lab that simulates readings with uncertainties and finds the constant from a best-fit line. 46 laws are known, from kinematics to relativity; anything else falls back to an ordinary formula page. **Physics tools → Type a law** on the start screen lists them.

You can add a domain after a comma: `y = \sin x, \; x \in [0, 4\pi]` or `z = x^2 - y^2, \; -1 \le x \le 1`.
The parser also accepts implicit multiplication (`2\pi r`, `xy`), `\sin^2 x`, `\sqrt[3]{x}`, `|x|`, `\lfloor x \rfloor`, `\binom{n}{k}`, `n!`, `\pm`, `cases`, matrices, finite `\sum` / `\prod`, `30^\circ`, and Unicode (π, θ, ², ≤).
Calculus: definite and improper integrals (shaded area, animated Riemann sums, exact value when it recognises one, like √π or π²/6), accumulation functions `F(x) = \int_0^x f(t)\,dt` and indefinite integrals, limits (two-sided, one-sided `0^+`, at infinity, sequences), and infinite series (partial sums, convergence verdict, ratio test) including power series in x (partial-sum curves and radius of convergence).

**Complex functions.** Type a function of z, such as `f(z) = \frac{z^2-1}{z^2+1}`, `w = \sin z`, `w = \Gamma(z)` or `w = \bar z`, and the page shows its domain colouring (the hue is the phase of f(z), zeros are black, poles white, and the bands step each time |f| doubles), the modulus surface |f(z)| coloured the same way, and the Riemann sphere, with the zeros, poles (with their order and residue) and the value at ∞ worked out. A multivalued function, such as `w = \sqrt{z^2-1}`, `w = z^{1/3}`, `w = \log z` or `w = \arcsin z`, also gets its **Riemann surface**: every sheet drawn over the plane and joined where going round a branch point carries one value into the next, with the branch points labelled. A complex number on its own (`e^{i\pi}`, `(1+2i)(3-i)`) is shown on an Argand diagram with its modulus, argument and polar form. `\Re`, `\Im`, `\arg` and `\overline{…}` are understood. In your own pages, `i` is built in, the maths functions take complex numbers, and `domaincolor`, `csurf`, `riemannsphere` and `riemannsurf` draw these figures; the Figure Explorer reads off f(z) under the mouse. See **Examples › Complex functions**.

Not supported yet: double integrals, partial-derivative notation as input, higher-order ODEs.

### The start screen

The start screen opens with an equation box and, the first time, a **two-minute guided tour** (the **▶ Tour** button runs it again): it models an equation, points out the 3D view, the code and the timeline, models a physics law and its sliders, and ends at Export. Below it the library is in tabs, so nothing needs a long scroll:

* **New page:** templates, and a blank page in any size, paper and stage.
* **Maths:** getting started, surfaces, curves and fields, calculus, linear algebra, sliders and decks.
* **Physics:** one topic at a time, chosen from a list: motion, forces, work and energy, momentum, rotation, oscillations, waves, fluids, thermal physics, circuits, fields, magnetism and induction, relativity, quantum and nuclear (45 pages, covering AP Physics 1 and IB Physics).
* **Physics tools:** free-body diagrams and energy bar charts, labs (pendulum, Hooke's law, Ohm's law, Boyle's law, free fall from video data, half-life), the physics engine, and every law you can type.
* **Boards:** chalkboards and whiteboards.

**Search all examples** looks across every tab.

### Equations that move

Type a linear or quadratic equation (`3x + 5 = 2x - 7`, `2x^2 + 3x - 4 = 0`) or a derivative (`\frac{d}{dx} x^2 \sin x`) and the page shows the working, one line turning into the next as the timeline plays: matching symbols slide to their new places, the rest fade out or in, and each step says why ("subtract 2x from both sides", "product rule", "the left side is now a perfect square"). Quadratics are factorised when the roots are whole numbers and solved by completing the square otherwise; derivatives use the sum, constant multiple, product, quotient, power and chain rules. A graph alongside follows the steps.

In your own pages, `steps(["2x + 3 = 7", {tex: "2x = 4", why: "subtract 3"}, "x = 2"], (105, 200))` animates any list of steps you write; `\textcolor{#d64545}{…}` highlights what changes.

### Units

A number followed by units is a quantity: `g = 9.81 m/s^2`, `v = 90 km/h`, `R = 2 kohm`. Results come out in named units (kg times m/s² is N; J/s is W), `to(v, "m/s")` converts, `value(x)` gives the plain number, and mixing units is caught: `3 m + 2 s` stops with "can't add 3 m (a length) and 2 s (a time)". A typed law can take given values with units (`T = 2\pi\sqrt{L/g}, L = 80\,\mathrm{cm}`) and the sliders start there; a value in the wrong units is flagged. The tests check that every built-in law balances its units.

### Physics engine

`world()` simulates rigid bodies in metres: boxes and balls (solid, disc, hoop or shell, so rolling comes out right), fixed tracks, friction and bounce, ropes, rods, pins, pulleys, springs and pushes. The same setup always gives the same motion, so the timeline scrubs freely. A snapshot gives positions, speeds, energies and the forces on any body, ready for `fbd()`. The Atwood machine, incline, rolling race, collisions and energy bar chart pages run on it, and the tests check it against the textbook answers (sliding with friction, rolling, Atwood, collisions, stacking, springs).

### Listen to a graph or surface

**🔊 Listen** (or **Alt+T**) turns the page's graph or surface into sound for blind and low-vision readers: pitch follows the height, left–right stereo follows x, the arrow keys move the point (Shift for finer steps), **Tab** jumps to the maxima, minima, saddles and roots, **H** and **V** play the whole row or column, **Space** says where you are, and every move is announced to screen readers.

**Data files.** Drop a `.csv` or `.tsv` file (phyphox, Tracker, a spreadsheet, a data logger) onto the code and it becomes `name = csv("…")`, ready for `labplot()`; very long files are thinned to 2000 rows.

### Physics tools in your own pages

The physics pages are built from a few functions you can use anywhere:

* `fbd(p, forces, opts)` draws a free-body diagram: forces as `{F: (0, -9.8), label: "\vec F_g"}`, one scale for all of them, the net force dashed, and tilted axes with components for slopes (`{axes: theta, components: true}`).
* `energybars(p, bars, opts)` draws an energy bar chart; `{total: true}` adds the total line.
* `measure(f, xs, {dy, rel, seed})` simulates readings with uncertainties; `csv(text)` reads your own.
* `labplot(F, data, opts)` plots points with error bars, the best line and the steepest and shallowest lines through every bar, and returns the gradient and intercept with their uncertainties. `table`, `fit`, `mean`, `stdev`, `pm` and `sci` help with the rest.

### The viewer

* **Drag** to orbit, **right-drag** to pan, **scroll** to zoom.
* **Click** any element to jump to the line of code that drew it.
* **Play / slider:** scripts can use `t`, the time on the timeline.
* **Camera:** a turntable tour that follows the timeline.
* **Ortho:** switch between orthographic and perspective.
* **Reset:** back to the page view.

### Figure Explorer: open any graph as a 3D model

Every plot frame on the page, and every hand-drawn 3D figure made with `onpage(...)`, gets a small **⤢ Explore** button on its corner of the paper. Click it (or double-click the figure, or press **E**) and the figure opens as its own full-size, re-computed graph on top of the page. Hand-drawn figures show the coordinates of any point or line in the drawing's own x, y, z. The page and its code are untouched; **✕ Close** or **Esc** takes you back.

* **3D figures:** drag to turn, right-drag to pan, scroll to zoom. **Iso / Top / Front / Side** snap to standard views, **Persp** toggles perspective, **Spin** turns it on a turntable.
* **Hover to probe.** The readout on the right shows exact values at the point under the mouse:
  * surfaces `z = f(x, y)`: the point, ∂f/∂x and ∂f/∂y with the two cross-sections drawn (green and red) and their tangent lines, |∇f| with the gradient arrow on the floor, and the tangent-plane equation (tick *Tangent plane* to draw it);
  * parametric surfaces: (u, v), the point, S_u, S_v and the normal;
  * implicit surfaces: the point, ∇G, and a horizontal slice through the surface at that height;
  * curves: t, r(t), r′(t), speed and curvature, with the velocity arrow;
  * 2D graphs: f(x), f′(x), f″(x) and the tangent line; contour value G(x, y); vector field F(x, y); slope dy/dx.
* **2D figures:** drag to pan and scroll to zoom. Curves are recomputed for the new window, so zooming stays sharp.
* **Click to pin** a point; pins are listed and **Copy** puts them on the clipboard. On a slope field, a click draws the solution curve through that point.
* **Range:** type new x / y / z limits and press Apply; *equal scale* keeps circles round. **Original** puts them back.
* **Parameters:** every top-level number in the code (`a = 2`, `k = 0.5`…) gets a slider. Move it to see the figure change live; **write to code** puts the value into the page.
* **Show:** turn cross-sections, wireframe, box and other helpers on or off.
* **Snapshot** saves a PNG of the explorer view; **⤢** fills the window.
* **Export → 3D model (GLB)** saves the figure with its colours, curves and labels for Blender, PowerPoint (Insert → 3D Model), Windows 3D Viewer or a web viewer. **STL for 3D printing** saves its surfaces as watertight 1.2 mm shells in millimetres, z up, ready for a slicer.
* **Phones and tablets:** tap the figure to read values (then **📌 Pin this point**), drag to pan and pinch to zoom 2D graphs; the explorer fills the screen on small displays.


### Files and export

* **New, Open…, Save** (Shift-click Save for *Save As*). On the desktop these are real files with native dialogs. In the browser, Save downloads the `.lmdl` file, and open tabs are kept between visits.
* **Export ▾:**
  * **Page as SVG:** vector output for print or Inkscape.
  * **Page as PNG:** 200 dpi.
  * **PDF:** vector; a deck gives one page per slide, each shown as it ends.
  * **TikZ code:** a standalone `.tex` file, or paste the `tikzpicture` into your own document.
  * **Current view as PNG:** what you see on screen.
  * **Share link:** the page's code compressed into a link (after the `#`, so nothing is uploaded anywhere). Whoever opens it gets a live copy of the page in the web app. Links made in the desktop app point to latexmodeler.app.
  * **Interactive HTML (3D):** one self-contained `.html` file with the page, the 3D viewer, the timeline and the Figure Explorer built in. Send it to anyone: it opens in Chrome, Edge, Firefox or Safari by double-clicking it, with nothing to install, and has an **Open in LaTeX Modeler** button for an editable copy. Two sizes:
    * **Compact (≈ 0.7–1 MB):** every label on the page is pre-rendered inside the file. Works offline; only brand-new labels (e.g. tick numbers after zooming in the explorer, or text that changes continuously while playing) fetch the LaTeX engine from the internet.
    * **Full (≈ 2.8 MB):** includes the whole LaTeX engine, so everything works offline, always.
    It can also be uploaded to itch.io (as an HTML project), GitHub Pages, Google Sites (Embed → code) or a learning platform that accepts HTML files.
  * **Embed in a paper or notebook…:** snippets to put the page in a web page (`<latex-modeler>` or an iframe), a Quarto document, a Jupyter notebook or a LaTeX paper: live and 3D where HTML runs, a vector figure in PDFs. See [EMBEDDING.md](EMBEDDING.md).
  * **3D model (GLB):** the whole page as a 3D scene.
  * **3D model for AR (USDZ):** for iPhone and iPad AR Quick Look.
  * **Present live:** a link others open to follow along as you present.
  * **Video or GIF…:** records the view as MP4 (or WebM where MP4 isn't available) or an animated GIF: a swing or full turn around the page, or the page's own animation, at 640×360 up to 1920×1080. Frames are rendered one by one, so the video is smooth however heavy the page is.
  * **Copy page code**

### Shortcuts

| shortcut | action |
|---|---|
| Ctrl+Enter | run now |
| Ctrl+S / Ctrl+Shift+S | save / save as |
| Ctrl+O | open |
| Ctrl+Alt+N | new page |
| Ctrl+M | jump to the auto-model box |
| Ctrl+/ | toggle comment |
| Space · F · O (in the viewer) | play, reset view, ortho |
| E | open the first figure in the explorer (Esc closes it) |
| PgUp / PgDn · F5 | previous / next slide · present |
| ← → Space (presenting) | move between slides; Esc ends |

### The `.lmdl` language in one minute

The full file format, with every built-in function, is at **[latexmodeler.app/lmdl](https://latexmodeler.app/lmdl/)**.

```lmdl
page("A4", "paper")                         // sizes: A3 A4 A5 letter … · styles: paper grid dots dark blueprint
tex("\textbf{Title}", (105, 280), {size: 20})   // LaTeX at a point (mm, origin bottom-left)
f(x) = sin(x) / x                           // functions; vectors are (x, y, z)
F = frame2d((30, 140), (150, 100), (-10, 10), (-0.4, 1.2), {piTicks: true})
fplot(F, f)                                 // also: cplot region quiver streamlines slopefield solcurve pplot
B = frame3d((105, 70), 80, (-2, 2), (-2, 2), (-1, 1))
splot(B, (x, y) => sin(x * y))              // also: psurf isoplot quiver pplot (all in 3D)
dot(B.map((0, 0, 0)), {r: 1, color: "#d64545"})
for k in 0..5 { line((20, 30 + 4 * k), (60, 30 + 4 * k)) }
c = 1 + 0.5 * sin(t)                        // t = timeline time → animation
k = slider("k", 1, 0, 5)                    // a number the reader drags
s = odeat((t, y) => (y.y, -k * y.x), (1, 0), t)   // solve y'' = -k y, state at time t
slide("Results", {notes: "say this"})       // everything after it is on this slide
```

The **Reference** tab at the bottom of the app lists every function.

---

## Project layout

```
src/
  lang/       the .lmdl language: parser, interpreter, built-ins, plotting library (plots.ts)
  model/      auto-modeller: LaTeX parser (latex.ts), algebra engine (sym.ts),
              numerical analysis (numeric.ts), classification + page writer (generate.ts)
  geom/       ticks, colormaps, marching squares / tetrahedra
  render/     three.js viewer, MathJax glyph meshes, SVG export
  explore/    Figure Explorer (explorer.ts) and the ⤢ Explore buttons (chips.ts)
  player.ts   the viewer-only build used inside exported .html files and embedded figures (embed.html)
              (built to public/player/player.js by `npm run build:player`; dev and build run it for you)
  embed/      <latex-modeler> for other web pages (element.ts → player/embed.js) and the static
              renderer for papers (render.ts → player/render.js, run by render.html); see EMBEDDING.md
  editor/     code editor
  platform/   web.ts and tauri.ts: the only code that differs between browser and desktop
  examples/   example pages, one folder per topic (physics/<topic>/ and physics-tools/ too), shown on the start screen
  templates/  starter pages for the New page templates
  library.ts  reads templates/examples (title from the first comment line), folders and their start-screen tabs
  ui/         start screen (home.ts), guided tour (tour.ts), card pictures (thumbs.ts), recent boards (boards.ts), reference panel
public/board/ board mode (Screenboard): one self-contained page, its service worker and manifest,
              and its libraries in lib/ (MathJax, jsPDF, JSZip, PDF.js, PeerJS), served at /board/
figure.html + src/figure.ts  the figure host boards embed: auto-model, draw a page or one figure, orbit, picture
src/render/ink.ts  pen, highlighter and laser on pages
src-tauri/    desktop wrapper (Rust): dialogs, file access, .lmdl (and older .bd) and .screenboard file associations
src/sw-template.js + src/offline.ts  the web app's service worker (vite.config.ts fills in the file list at build time)
src/inkfile.ts  how ink is written into and read back out of a .lmdl file
src/pagefile.ts  page file names: .lmdl, and older .bd files that still open
src/lang/extras.ts  slider, toggle, slide, notes, ask, ode, odeat, spring, rand
src/lang/physics.ts  fbd, energybars and the lab tools (measure, labplot, fit, table, csv, …)
src/lang/engine.ts, src/lang/mechanics.ts  the physics engine and world()
src/lang/units.ts  quantities with units
src/model/steps.ts, src/render/morph.ts  worked steps, and one formula turning into another
src/lang/cpx.ts, src/lang/cplots.ts  complex numbers, domain colouring, modulus surfaces, the Riemann sphere and Riemann surfaces
src/model/complex.ts, src/model/complexpage.ts  complex functions with every branch, their zeros, poles and branch points, and the page written for them
src/ui/audio.ts  the audio trace
src/model/laws.ts, src/model/lawpage.ts  the physics laws, how a typed law is recognised, and the page written for it
src/ui/controls.ts, src/ui/present.ts  the slider panel; presenting and the presenter window
src/live.ts   presenting live (PeerJS / WebRTC)
src/class/    classroom mode: net.ts (teacher hub and student connection, swappable transport), check.ts (answer checking), redact.ts (the answer-free copy students get), ui.ts (dashboard and student card)
src/render/tikz.ts, src/render/pdf.ts, src/import/tikz.ts  TikZ export, PDF export, TikZ / pgfplots import
src/render/ar.ts  AR (WebXR on Android, Quick Look on iOS)
src/render/vr.ts  VR (WebXR on Quest, Vision Pro and PC headsets): grab, resize, room scale, writing in the air
src/render/vrmath.ts  hand-grab and writing-pad maths for VR (tested in Node)
src/hand/     handwriting → LaTeX (templates.json is built by scripts/hand-templates.mts)
src/ui/writepad.ts  the handwriting pad
tests/run.ts  auto-model corpus, calculus, physics laws, examples and templates (examples with sliders also run at every slider's extremes)
integrations/python/  the latexmodeler Python package: live figures in Jupyter, static SVG/PDF/PNG, a CLI
_extensions/latexmodeler/  the Quarto extension ({.lmdl} blocks and the lmdl shortcode)
tests/embed-smoke.mjs  embedded and static figures in a real browser (`npm run test:embed`)
tests/board-smoke.mjs  board mode in a real browser (`npm run test:board`; first time: `npx playwright install chromium`)
tests/vr-smoke.mjs  VR in a real browser with an emulated Quest 3 and tracked hands (`npm run test:vr`, uses Meta's IWER emulator)
tests/class-smoke.mjs  classroom mode with a teacher and two students (`npm run test:class`; CLASS_PEER=host:port/path uses your own PeerJS server)
.github/workflows/  CI, desktop release builds, GitHub Pages
```

Everything runs locally: MathJax, fonts, three.js and the board libraries are bundled, so the desktop app works offline. The web version works offline too after one visit: pages, examples, board mode and 3D figures on boards are all kept by the browser. In the desktop app, double-clicking a `.screenboard` file opens it in board mode. The only outside connection is the PeerJS matchmaking server, for live board sessions. See [SECURITY.md](SECURITY.md).

---

## License

Copyright © 2026 smplesco. **All rights reserved.** This repository is public so the web version can be hosted on GitHub Pages, but no license is granted: you may not use, copy, modify or redistribute the code without written permission. See [`LICENSE`](LICENSE).

Two exceptions, so pages can be embedded anywhere:
- **The viewer** (the built `player.js`, `embed.js`, `render.js`, `embed.html` and `render.html`) is free to use and to redistribute unchanged, including inside your papers, notebooks and websites, under the [LaTeX Modeler Player License](public/licenses/PLAYER-LICENSE.txt).
- **The integration wrappers** (the Python code in `integrations/python/` and the Quarto extension in `_extensions/latexmodeler/`) are MIT licensed.

Pages you make with LaTeX Modeler, and the files you export from them, are yours.

Open-source components (MathJax, three.js, Tauri, the Inter and JetBrains Mono fonts) keep their own licenses: see [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
