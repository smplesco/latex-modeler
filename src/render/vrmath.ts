// Maths for the VR view, kept apart from WebXR so the tests can run it in Node:
// moving a model with one or two hands, and flattening strokes written in the air onto a pad.
import * as THREE from 'three';

export interface Xform { pos: THREE.Vector3; quat: THREE.Quaternion; scale: number }
export interface HandPose { pos: THREE.Vector3; quat: THREE.Quaternion }

const clampScale = (s: number, min: number, max: number) => Math.min(max, Math.max(min, s));

/** One hand holding the model: it follows the hand rigidly (moves and turns with it, same size). */
export function oneHand(start: Xform, h0: HandPose, h1: HandPose): Xform {
  // model = H1 · H0⁻¹ · model0
  const dq = h1.quat.clone().multiply(h0.quat.clone().invert());
  const pos = start.pos.clone().sub(h0.pos).applyQuaternion(dq).add(h1.pos);
  return { pos, quat: dq.multiply(start.quat).normalize(), scale: start.scale };
}

/** Two hands: pull apart to grow, push together to shrink, turn the line between them to turn the model.
 *  The point between the hands stays fixed to the model. Turning only follows the hands' yaw and tilt
 *  (the shortest rotation from the old hand-to-hand line to the new one), so it never spins on its own. */
export function twoHands(start: Xform, a0: THREE.Vector3, b0: THREE.Vector3, a1: THREE.Vector3, b1: THREE.Vector3, min = 1e-5, max = 1): Xform {
  const d0 = b0.clone().sub(a0), d1 = b1.clone().sub(a1);
  const l0 = d0.length(), l1 = d1.length();
  if (l0 < 1e-4 || l1 < 1e-4) return { pos: start.pos.clone(), quat: start.quat.clone(), scale: start.scale };
  const scale = clampScale(start.scale * l1 / l0, min, max), k = scale / start.scale;
  const dq = new THREE.Quaternion().setFromUnitVectors(d0.divideScalar(l0), d1.divideScalar(l1));
  const m0 = a0.clone().add(b0).multiplyScalar(0.5), m1 = a1.clone().add(b1).multiplyScalar(0.5);
  const pos = start.pos.clone().sub(m0).applyQuaternion(dq).multiplyScalar(k).add(m1);
  return { pos, quat: dq.multiply(start.quat).normalize(), scale };
}

/** A flat pad in the air: its centre, and its right and up directions (unit vectors). */
export interface Pad { origin: THREE.Vector3; right: THREE.Vector3; up: THREE.Vector3 }

/** A pad facing someone whose head is at `head` looking along `forward`: `dist` metres ahead, upright. */
export function padFacing(head: THREE.Vector3, forward: THREE.Vector3, dist = 0.55, drop = 0.12): Pad {
  const f = new THREE.Vector3(forward.x, 0, forward.z);
  if (f.lengthSq() < 1e-8) f.set(0, 0, -1);
  f.normalize();
  const origin = head.clone().addScaledVector(f, dist); origin.y -= drop;
  const up = new THREE.Vector3(0, 1, 0), right = new THREE.Vector3().crossVectors(f, up).normalize();
  return { origin, right, up };
}

/** a point on the pad, in millimetres from its centre (x to the right, y downwards, like a canvas) */
export function onPad(pad: Pad, p: THREE.Vector3): [number, number] {
  const d = p.clone().sub(pad.origin);
  return [d.dot(pad.right) * 1000, -d.dot(pad.up) * 1000];
}

/** the 3D point on the pad's surface for a pad point (millimetres) */
export function fromPad(pad: Pad, q: [number, number], lift = 0.001): THREE.Vector3 {
  const n = new THREE.Vector3().crossVectors(pad.right, pad.up);
  return pad.origin.clone().addScaledVector(pad.right, q[0] / 1000).addScaledVector(pad.up, -q[1] / 1000).addScaledVector(n, lift);
}
