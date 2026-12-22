// A simulated video: the 3D golfer from body.js, seen by a perfect or noisy camera.
import { golferAt, TRUE_TIMES } from '../body.js';

const KEYS = ['nose', 'earL', 'earT', 'shL', 'shT', 'elL', 'elT', 'wrL', 'wrT', 'hipL', 'hipT', 'knL', 'knT', 'anL', 'anT', 'heL', 'heT', 'toL', 'toT'];
// Storage slots are MediaPipe's left/right. A right-handed golfer's lead side is the left.
const order = (hand) => {
  const swap = (k) => k.replace(/L$/, '§').replace(/T$/, 'L').replace(/§$/, 'T');
  const slots = ['nose', 'earL', 'earT', 'shL', 'shT', 'elL', 'elT', 'wrL', 'wrT', 'hipL', 'hipT', 'knL', 'knT', 'anL', 'anT', 'heL', 'heT', 'toL', 'toT'];
  return hand === 'left' ? slots.map((k) => (k === 'nose' ? k : swap(k))) : slots;
};

let seed = 1;
const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const gauss = () => { let s = 0; for (let i = 0; i < 6; i++) s += rand(); return (s - 3) / Math.sqrt(0.5); };

/**
 * opts: view, hand, fps, lead (still seconds before), tail, noise (picture heights), change (golferAt offsets),
 * hide(t, key) → visibility override, slow (slo-mo factor), swings (start times for several swings)
 */
export function simulate({ view = 'face', hand = 'right', fps = 240, lead = 1.2, tail = 1.0, noise = 0, change = {}, hide = null, slow = 1, starts = [0], gapBetween = 0, seed: sd = 7, scale = 0.42, dist = 3, eye = 0.85, aside = view === 'dtl' ? 0.35 : 0 } = {}) {
  seed = sd;
  const s = hand === 'left' ? -1 : 1, slots = order(hand);
  const end = starts[starts.length - 1] + 1.75 + tail, frames = [];
  const width = 9 / 16;
  for (let t = -lead; t <= end; t += 1 / fps) {
    let local = -1;
    for (const a of starts) if (t >= a - 0.6) local = t - a;
    const g = golferAt(Math.max(0, local), change);
    const p = [], w = [];
    for (const key of slots) {
      const q = g[key === 'nose' ? 'nose' : key];
      const k = KEYS.indexOf(key);
      // camera picture: x right, y down, in picture heights; mild perspective
      const depth = view === 'face' ? -q[2] : q[0];
      const z = dist / (dist + depth);
      const ix = view === 'face' ? s * q[0] : s * q[2], iy = -q[1];
      // The phone is at hand height, behind the hands down the line and in front of the chest face-on, as the app asks.
      const x = width / 2 + (ix - s * aside) * z * scale, y = 0.92 + (-eye + (iy + eye) * z) * scale;
      let vis = 0.98;
      if (hide) vis = hide(local, KEYS[k], g) ?? vis;
      p.push([x + noise * gauss(), y + noise * gauss(), vis]);
      w.push(view === 'face' ? [s * q[0], -q[1], -q[2]] : [s * q[2], -q[1], q[0]]);
    }
    frames.push({ t: (t + lead) * slow, p, w });
  }
  return { frames, width, truth: Object.fromEntries(Object.entries(TRUE_TIMES).map(([k, v]) => [k, (v + starts[starts.length - 1] + lead) * slow])) };
}
