// VR: the page in a headset (Quest, Vision Pro, PC VR through the browser). The page floats in front of you
// at table size; pinch (or squeeze a controller) to grab it and turn it with your hand, use both hands to
// make it bigger or smaller, or press Room to stand inside it. Write lets you write an equation in the air,
// which the handwriting reader turns into LaTeX on this device. The scene is a copy of the viewer's, kept
// up to date, so slides, sliders, the timeline and a live presenter's changes all show in the headset.
import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import type { Viewer } from './viewer';
import { dynVisible } from './dyn';
import { getTex } from './tex';
import { oneHand, twoHands, padFacing, onPad, fromPad, type Xform, type Pad } from './vrmath';

export interface VRButton { id: string; label: string; on?: boolean }
export interface VRHost {
  /** the app's own buttons for the menu (play, slides) */
  buttons?(): VRButton[];
  press?(id: string): void;
  /** called every headset frame: keeps the timeline playing while the page's own loop is paused */
  step?(): void;
  /** reads handwriting (strokes in millimetres, y down) as LaTeX; without it there is no Write button */
  recognize?(strokes: [number, number][][]): Promise<string>;
  /** what Write's "Model it" does with the LaTeX */
  useTex?(tex: string): void;
}

/** does this browser offer immersive VR? (Quest Browser, Safari on Vision Pro, Chrome or Edge with a PC headset) */
export async function vrSupported(): Promise<boolean> {
  // inside an iframe that wasn't given xr-spatial-tracking (an embedded figure), asking would only log a policy violation
  const policy = (document as any).permissionsPolicy ?? (document as any).featurePolicy;
  try { if (policy?.allowsFeature && !policy.allowsFeature('xr-spatial-tracking')) return false; } catch { /* ignore */ }
  try { return !!(navigator as any).xr && await (navigator as any).xr.isSessionSupported('immersive-vr'); } catch { return false; }
}

const TABLE_LONG = 0.5;    // the page's long side at table size, in metres
const ROOM_LONG = 6;       // … and when you stand inside it
const PANEL_W = 0.5, PANEL_H = 0.15, PANEL_DROP = 0.24, PANEL_SIDE = THREE.MathUtils.degToRad(38), CW = 1280, CH = 384;

let active = false;
export const vrActive = () => active;

export async function startVR(viewer: Viewer, host: VRHost = {}): Promise<void> {
  const xr = (navigator as any).xr;
  if (!xr || active) return;
  let session: any;
  try { session = await xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'hand-tracking'] }); }
  catch (e: any) { throw new Error("VR couldn't start" + (e?.message ? ': ' + e.message : '')); }
  active = true;

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(1); renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.xr.enabled = true;
  let floorRef = true;
  try { renderer.xr.setReferenceSpaceType('local-floor'); await renderer.xr.setSession(session); }
  catch { floorRef = false; renderer.xr.setReferenceSpaceType('local'); await renderer.xr.setSession(session); }

  // ---- the room: background, a floor grid, lights
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#202124');
  scene.add(new THREE.AmbientLight(0xffffff, 1.55));
  const sun = new THREE.DirectionalLight(0xffffff, 1.7); sun.position.set(-0.4, 1, 0.8); scene.add(sun);
  const grid = new THREE.GridHelper(30, 60, 0x4a4d55, 0x2f3238); scene.add(grid);

  // ---- the page: rig (where it is, how it's turned, metres per page-mm) → flat (lying down, centred) → copy of the viewer's scene
  const rig = new THREE.Group(); rig.visible = false; scene.add(rig);
  const flat = new THREE.Group(); flat.rotation.x = -Math.PI / 2; rig.add(flat);
  let copy: THREE.Group | null = null, inkCopy: THREE.Group | null = null, sig = '';
  let boards: THREE.Object3D[] = [], dyns: { o: THREE.Object3D; dyn: any }[] = [];
  const refresh = () => {
    if (copy) flat.remove(copy); if (inkCopy) flat.remove(inkCopy);
    copy = viewer.content.clone(true); inkCopy = viewer.ink.clone(true);
    // find the copies of the billboarded labels and view-dependent marks (clone keeps the tree's order)
    const map = new Map<THREE.Object3D, THREE.Object3D>();
    const walk = (a: THREE.Object3D, b: THREE.Object3D) => { map.set(a, b); a.children.forEach((c, i) => b.children[i] && walk(c, b.children[i])); };
    walk(viewer.content, copy);
    boards = viewer.billboards.map(b => map.get(b)!).filter(Boolean);
    dyns = viewer.dynObjs.map(d => ({ o: map.get(d.o)!, dyn: d.dyn })).filter(d => d.o);
    const { w, h } = viewer.page;
    copy.position.set(-w / 2, -h / 2, 0); inkCopy.position.copy(copy.position); inkCopy.visible = viewer.ink.visible;
    flat.add(copy, inkCopy);
    sig = viewer.version + ':' + viewer.ink.children.length + ':' + viewer.ink.visible;
  };
  refresh();

  // ---- the menu: a panel of buttons that stays in front of you
  const cv = document.createElement('canvas'); cv.width = CW; cv.height = CH;
  const g = cv.getContext('2d')!;
  const panelTex = new THREE.CanvasTexture(cv); panelTex.colorSpace = THREE.SRGBColorSpace;
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(PANEL_W, PANEL_H), new THREE.MeshBasicMaterial({ map: panelTex, transparent: true, depthTest: false }));
  panel.renderOrder = 1e6;   // always readable, even with the page pushed through it
  scene.add(panel);
  let mode: 'table' | 'room' = 'table', writing = false, status = 'Pinch to grab the page · both hands to resize', hover = '';
  let rects: { id: string; x: number; y: number; w: number; h: number }[] = [];
  const buttons = (): VRButton[] => writing
    ? [{ id: 'w:undo', label: 'Undo' }, { id: 'w:clear', label: 'Clear' }, { id: 'w:use', label: 'Model it' }, { id: 'w:done', label: 'Done' }]
    : [{ id: 'table', label: 'Table', on: mode === 'table' }, { id: 'room', label: 'Room', on: mode === 'room' },
      ...(host.recognize ? [{ id: 'write', label: '✎ Write' }] : []), ...(host.buttons?.() ?? []), { id: 'exit', label: 'Exit VR' }];
  let lastDrawn = '';
  const drawPanel = () => {
    const bs = buttons(), key = JSON.stringify([bs, status, hover]);
    if (key === lastDrawn) return; lastDrawn = key;
    g.clearRect(0, 0, CW, CH);
    g.fillStyle = 'rgba(23,24,27,0.92)'; g.beginPath(); g.roundRect(0, 0, CW, CH, 36); g.fill();
    g.font = '600 46px Inter, system-ui, sans-serif'; g.textBaseline = 'middle';
    rects = []; const pad = 26, gap = 18, bh = 130;
    const widths = bs.map(b => g.measureText(b.label).width + 64);
    const k = Math.min(1, (CW - 2 * pad - gap * (bs.length - 1)) / widths.reduce((a, b) => a + b, 0));
    let x = pad;
    bs.forEach((b, i) => {
      const w = widths[i] * k, y = pad;
      g.fillStyle = b.on ? '#36b4ff' : hover === b.id ? '#3b3e46' : '#2a2b31';
      g.beginPath(); g.roundRect(x, y, w, bh, 24); g.fill();
      g.fillStyle = b.on ? '#07131d' : '#e3e6ea'; g.textAlign = 'center';
      g.save(); g.translate(x + w / 2, y + bh / 2); g.scale(k, 1); g.fillText(b.label, 0, 0); g.restore();
      rects.push({ id: b.id, x, y, w, h: bh }); x += w + gap;
    });
    g.textAlign = 'left'; g.font = '40px Inter, system-ui, sans-serif'; g.fillStyle = '#9aa3ad';
    g.fillText(status, pad + 8, pad + bh + 70, CW - 2 * pad);
    panelTex.needsUpdate = true;
  };

  // ---- the writing pad (Write): strokes in the air, flattened onto a pad in front of you
  const padGroup = new THREE.Group(); padGroup.visible = false; scene.add(padGroup);
  const PAD_W = 0.7, PAD_H = 0.3;
  const padMesh = new THREE.Mesh(new THREE.PlaneGeometry(PAD_W, PAD_H), new THREE.MeshBasicMaterial({ color: '#fbfbf8', side: THREE.DoubleSide }));
  padGroup.add(padMesh);
  const strokeGroup = new THREE.Group(); scene.add(strokeGroup);
  const texGroup = new THREE.Group(); scene.add(texGroup);
  const inkMat = new LineMaterial({ color: 0x1b2430, linewidth: 0.004, worldUnits: true });
  let pad: Pad | null = null;
  const strokes: [number, number][][] = []; const strokeLines: Line2[] = [];
  let tex = '', readTok = 0;
  const drawStroke = (i: number) => {
    const s = strokes[i]; if (!pad) return;
    const pts = (s.length === 1 ? [s[0], [s[0][0] + 0.5, s[0][1]] as [number, number]] : s).flatMap(q => fromPad(pad!, q).toArray());
    let ln = strokeLines[i];
    if (!ln) { ln = new Line2(new LineGeometry(), inkMat); strokeLines[i] = ln; strokeGroup.add(ln); }
    else { ln.geometry.dispose(); ln.geometry = new LineGeometry(); }
    ln.geometry.setPositions(pts); ln.computeLineDistances();
  };
  const showTex = () => {
    texGroup.clear();
    if (!tex || !pad) return;
    try {
      const e = getTex(tex, true); if (e.err) return;
      const em = Math.min(0.05, 0.6 / Math.max(0.5, e.x1 - e.x0));   // metres per em, fitting under the pad
      const holder = new THREE.Group();
      for (const grp of e.groups) holder.add(new THREE.Mesh(grp.geom, new THREE.MeshBasicMaterial({ color: grp.color || '#e3e6ea', side: THREE.DoubleSide })));
      holder.scale.setScalar(em); holder.position.set(-(e.x0 + e.x1) / 2 * em, 0, 0);
      const at = new THREE.Group(); at.add(holder);
      at.position.copy(pad.origin).addScaledVector(pad.up, -PAD_H / 2 - 0.06);
      at.quaternion.copy(padGroup.quaternion); texGroup.add(at);
    } catch { /* preview only */ }
  };
  const read = async () => {
    const my = ++readTok;
    if (!strokes.length || !host.recognize) { tex = ''; status = 'Write with a pinch, as on paper'; showTex(); return; }
    const t = await host.recognize(strokes.map(s => s.map(q => [q[0] * 4, q[1] * 4] as [number, number])));
    if (my !== readTok) return;
    tex = t; status = t ? 'Read as: ' + t : "Couldn't read that yet"; showTex();
  };
  const clearWriting = () => { strokes.length = 0; for (const l of strokeLines) { strokeGroup.remove(l); l.geometry.dispose(); } strokeLines.length = 0; tex = ''; texGroup.clear(); };
  const setWriting = (on: boolean) => {
    writing = on; padGroup.visible = on; clearWriting();
    if (on) {
      pad = padFacing(head, headFwd);
      padGroup.position.copy(pad.origin);
      padGroup.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(pad.right, pad.up, new THREE.Vector3().crossVectors(pad.right, pad.up)));
      status = 'Write with a pinch, as on paper. It is read on this device.';
    } else status = 'Pinch to grab the page · both hands to resize';
  };

  // ---- hands, rays and where things are
  const head = new THREE.Vector3(0, 1.6, 0), headFwd = new THREE.Vector3(0, 0, -1), headQ = new THREE.Quaternion();
  const JOINTS = 25;
  const jointMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ color: '#cfd6de' }), JOINTS * 2);
  jointMesh.frustumCulled = false; jointMesh.count = 0; scene.add(jointMesh);
  const rayMat = new THREE.LineBasicMaterial({ color: '#36b4ff', transparent: true, opacity: 0.7 });
  const rays = new Map<any, THREE.Line>();
  let frame: any = null, ref: any = null;
  const poseOf = (space: any) => { if (!space || !frame || !ref) return null; try { const p = frame.getPose(space, ref); return p ? p.transform : null; } catch { return null; } };
  /** where a hand or controller is: its grip, else the pointer's origin. The grip stays steady while the fingers
   *  close, unlike the pinch point, so grabs don't jump and written strokes don't start with a hook. */
  const handPose = (src: any): { pos: THREE.Vector3; quat: THREE.Quaternion } | null => {
    const t = poseOf(src.gripSpace) ?? poseOf(src.targetRaySpace);
    if (!t) return null;
    return { pos: new THREE.Vector3(t.position.x, t.position.y, t.position.z), quat: new THREE.Quaternion(t.orientation.x, t.orientation.y, t.orientation.z, t.orientation.w) };
  };
  const rayOf = (src: any): THREE.Ray | null => {
    const t = poseOf(src.targetRaySpace); if (!t) return null;
    const q = new THREE.Quaternion(t.orientation.x, t.orientation.y, t.orientation.z, t.orientation.w);
    return new THREE.Ray(new THREE.Vector3(t.position.x, t.position.y, t.position.z), new THREE.Vector3(0, 0, -1).applyQuaternion(q));
  };
  const raycaster = new THREE.Raycaster();
  const panelHit = (src: any): { id: string | null; dist: number } | null => {
    const r = rayOf(src); if (!r) return null;
    raycaster.ray.copy(r);
    const hit = raycaster.intersectObject(panel, false)[0]; if (!hit?.uv) return null;
    const x = hit.uv.x * CW, y = (1 - hit.uv.y) * CH;
    const b = rects.find(q => x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h);
    return { id: b?.id ?? null, dist: hit.distance };
  };

  // ---- placing the page
  let floorY = 0;
  const place = (m: 'table' | 'room') => {
    mode = m; const { w, h } = viewer.page, long = Math.max(w, h);
    const f = new THREE.Vector3(headFwd.x, 0, headFwd.z); if (f.lengthSq() < 1e-6) f.set(0, 0, -1); f.normalize();
    const yaw = Math.atan2(-f.x, -f.z);
    rig.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    if (m === 'table') { rig.scale.setScalar(TABLE_LONG / long); rig.position.copy(head).addScaledVector(f, 0.75); rig.position.y = Math.max(floorY + 0.6, head.y - 0.5); }
    else { rig.scale.setScalar(ROOM_LONG / long); rig.position.set(head.x, floorY + 0.01, head.z); }
    rig.visible = true;
  };
  const placePanel = () => {
    const f = new THREE.Vector3(headFwd.x, 0, headFwd.z); if (f.lengthSq() < 1e-6) f.set(0, 0, -1); f.normalize();
    f.applyAxisAngle(new THREE.Vector3(0, 1, 0), PANEL_SIDE);   // off to the left, so it never covers the page
    panel.position.copy(head).addScaledVector(f, 0.5); panel.position.y = head.y - PANEL_DROP;
    panel.lookAt(head);
  };

  // ---- input: a pinch / trigger on the menu presses a button; otherwise it grabs the page (or writes, in Write)
  const grabs = new Map<any, { h0: { pos: THREE.Vector3; quat: THREE.Quaternion } }>();
  let start: Xform | null = null, startPair: [THREE.Vector3, THREE.Vector3] | null = null;
  let drawing: { src: any; stroke: [number, number][] } | null = null;
  const xformNow = (): Xform => ({ pos: rig.position.clone(), quat: rig.quaternion.clone(), scale: rig.scale.x });
  const regrab = () => {   // whenever a hand joins or leaves, start again from where the page is now
    start = xformNow(); startPair = null;
    for (const [src, gr] of grabs) { const p = handPose(src); if (p) gr.h0 = p; }
    const hs = [...grabs.values()]; if (hs.length >= 2) startPair = [hs[0].h0.pos.clone(), hs[1].h0.pos.clone()];
  };
  const buzz = (src: any) => { try { src.gamepad?.hapticActuators?.[0]?.pulse?.(0.4, 25); } catch { /* no haptics */ } };
  const press = (id: string) => {
    if (id === 'exit') { session.end(); return; }
    if (id === 'table' || id === 'room') place(id);
    else if (id === 'write') setWriting(true);
    else if (id === 'w:done') setWriting(false);
    else if (id === 'w:undo') { const i = strokes.length - 1; if (i >= 0) { strokes.pop(); const l = strokeLines.pop(); if (l) { strokeGroup.remove(l); l.geometry.dispose(); } read(); } }
    else if (id === 'w:clear') { clearWriting(); read(); }
    else if (id === 'w:use') { if (tex) { const t = tex; setWriting(false); status = 'Modelled: ' + t; host.useTex?.(t); } else status = 'Write something first'; }
    else host.press?.(id);
    lastDrawn = '';
  };
  const beginGrab = (src: any) => { const p = handPose(src); if (!p) return; grabs.set(src, { h0: p }); regrab(); };
  const endGrab = (src: any) => { if (grabs.delete(src)) regrab(); };
  // an event carries its own frame: the last animation frame is no longer active outside its callback
  const withFrame = (f: (e: any) => void) => (e: any) => { const keep = frame; if (e.frame) frame = e.frame; try { f(e); } catch (err) { console.warn(err); } finally { frame = keep; } };
  session.addEventListener('selectstart', withFrame((e: any) => {
    const src = e.inputSource, hit = panelHit(src);
    if (hit) { if (hit.id) { buzz(src); press(hit.id); } return; }
    if (writing && pad) { const p = handPose(src); if (!p) return; const s: [number, number][] = [onPad(pad, p.pos)]; strokes.push(s); drawing = { src, stroke: s }; drawStroke(strokes.length - 1); return; }
    beginGrab(src);
  }));
  session.addEventListener('selectend', withFrame((e: any) => {
    const src = e.inputSource;
    if (drawing?.src === src) { drawing = null; read(); return; }
    endGrab(src);
  }));
  session.addEventListener('squeezestart', withFrame((e: any) => beginGrab(e.inputSource)));
  session.addEventListener('squeezeend', withFrame((e: any) => endGrab(e.inputSource)));
  session.addEventListener('inputsourceschange', (e: any) => {
    for (const s of e.removed ?? []) { endGrab(s); if (drawing?.src === s) { drawing = null; read(); } const r = rays.get(s); if (r) { scene.remove(r); rays.delete(s); } }
  });

  // for the headset test (tests/vr-smoke.mjs): what the VR view is doing
  (window as any).__lmVR = { rig, panel, press, get ref() { return ref; }, rects: () => rects, state: () => ({ mode, writing, status, tex, strokes: strokes.length, grabs: grabs.size, labels: boards.length, version: sig }) };

  // ---- every frame
  let first = true;
  const vp = new THREE.Vector2(), m4 = new THREE.Matrix4();
  const camQ = new THREE.Quaternion(), pq = new THREE.Quaternion(), rotZ = new THREE.Quaternion(), zAxis = new THREE.Vector3(0, 0, 1);
  const s0 = 1e-5, s1 = 0.2;   // smallest and largest scale, metres per page-mm
  renderer.setAnimationLoop((_t: number, xf: any) => {
    frame = xf; ref = renderer.xr.getReferenceSpace();
    host.step?.();
    if (viewer.version + ':' + viewer.ink.children.length + ':' + viewer.ink.visible !== sig) refresh();
    const vpose = frame && ref ? frame.getViewerPose(ref) : null;
    if (vpose) {
      const t = vpose.transform; head.set(t.position.x, t.position.y, t.position.z); headQ.set(t.orientation.x, t.orientation.y, t.orientation.z, t.orientation.w);
      headFwd.set(0, 0, -1).applyQuaternion(headQ);
      if (first) {
        first = false; floorY = floorRef ? 0 : head.y - 1.6; grid.position.y = floorY;
        place('table'); placePanel();
      }
    }
    // the menu drifts back in front of you when you turn away from it
    const toPanel = panel.position.clone().sub(head).setY(0).normalize(), fwd = headFwd.clone().setY(0).normalize();
    if (!first && toPanel.dot(fwd) < Math.cos(THREE.MathUtils.degToRad(80)) && !grabs.size && !drawing) placePanel();
    else if (!first && Math.abs(panel.position.y - (head.y - PANEL_DROP)) > 0.35) placePanel();

    // grabbing
    if (grabs.size === 1 && start) {
      const [src, gr] = [...grabs][0]; const p = handPose(src);
      if (p) { const x = oneHand(start, gr.h0, p); rig.position.copy(x.pos); rig.quaternion.copy(x.quat); }
    } else if (grabs.size >= 2 && start && startPair) {
      const ps = [...grabs.keys()].slice(0, 2).map(handPose);
      if (ps[0] && ps[1]) { const x = twoHands(start, startPair[0], startPair[1], ps[0].pos, ps[1].pos, s0, s1); rig.position.copy(x.pos); rig.quaternion.copy(x.quat); rig.scale.setScalar(x.scale); }
    }
    // writing
    if (drawing && pad) {
      const p = handPose(drawing.src);
      if (p) { const q = onPad(pad, p.pos), l = drawing.stroke[drawing.stroke.length - 1]; if (Math.hypot(q[0] - l[0], q[1] - l[1]) >= 2) { drawing.stroke.push(q); drawStroke(strokes.indexOf(drawing.stroke)); } }
    }
    // hands (joint spheres) and pointer rays (controllers and Quest hands; Vision Pro's look-and-pinch has none)
    let n = 0; hover = '';
    for (const src of (session.inputSources ?? []) as any[]) {
      if (src.hand && frame?.getJointPose) for (const jointSpace of src.hand.values()) {
        const jp = frame.getJointPose(jointSpace, ref); if (!jp || n >= JOINTS * 2) continue;
        const p = jp.transform.position;
        m4.makeScale(jp.radius ?? 0.008, jp.radius ?? 0.008, jp.radius ?? 0.008).setPosition(p.x, p.y, p.z); jointMesh.setMatrixAt(n++, m4);
      }
      if (src.targetRayMode === 'tracked-pointer') {
        const r = rayOf(src); let line = rays.get(src);
        if (!line) { line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]), rayMat); rays.set(src, line); scene.add(line); }
        if (r) {
          const hit = panelHit(src); if (hit?.id) hover = hit.id;
          const len = hit ? hit.dist : 0.25;
          line.position.copy(r.origin); line.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), r.direction); line.scale.setScalar(len); line.visible = !grabs.has(src) && !(drawing?.src === src);
        } else line.visible = false;
      }
    }
    jointMesh.count = n; jointMesh.instanceMatrix.needsUpdate = true;
    drawPanel();

    // labels face you, view-dependent marks follow the view, lines keep their width in millimetres
    const cam = renderer.xr.getCamera();
    cam.getWorldQuaternion(camQ);
    flat.updateMatrixWorld(true);
    for (const b of boards) {
      if (!b.parent) continue;
      b.parent.getWorldQuaternion(pq);
      b.quaternion.copy(pq.invert().multiply(camQ));
      if (b.userData.rot) b.quaternion.multiply(rotZ.setFromAxisAngle(zAxis, b.userData.rot));
    }
    if (copy && dyns.length) {
      copy.getWorldQuaternion(pq);
      const v = new THREE.Vector3(0, 0, 1).applyQuaternion(camQ).applyQuaternion(pq.invert()).toArray();
      for (const d of dyns) d.o.visible = !d.o.userData.hide && dynVisible(d.dyn, v);
    }
    const eye = (cam as any).cameras?.[0] as THREE.PerspectiveCamera | undefined;
    if (eye && (eye as any).viewport) {
      const v4 = (eye as any).viewport as THREE.Vector4; vp.set(Math.max(1, v4.z), Math.max(1, v4.w));
      const dist = Math.max(0.05, head.distanceTo(rig.position));
      const pxPerMm = vp.y * eye.projectionMatrix.elements[5] / 2 / dist * rig.scale.x;
      for (const m of [...viewer.lineMats, ...viewer.inkMats]) m.resolution.copy(vp);
      inkMat.resolution.copy(vp);
      viewer.updateLines(pxPerMm);
    }
    renderer.render(scene, cam);
  });

  await new Promise<void>(res => session.addEventListener('end', () => res(), { once: true }));
  renderer.setAnimationLoop(null);
  for (const l of strokeLines) l.geometry.dispose();
  inkMat.dispose(); panelTex.dispose(); (panel.material as THREE.Material).dispose(); panel.geometry.dispose();
  jointMesh.geometry.dispose(); (jointMesh.material as THREE.Material).dispose(); rayMat.dispose(); grid.dispose();
  for (const r of rays.values()) r.geometry.dispose();
  padMesh.geometry.dispose(); (padMesh.material as THREE.Material).dispose();
  renderer.dispose();
  delete (window as any).__lmVR;
  active = false;
  viewer.resize();   // the shared line materials get the viewer's own size back
}
