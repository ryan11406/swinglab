// Lays one golfer's body over another's, at the same point in the swing. Pure math: no screen, so it can be tested.
import { POSITIONS, legLength, roles, clamp } from './engine.js';

const feet = (f) => { const p = f.p, a = roles('right'); return [(p[a.LAn][0] + p[a.TAn][0]) / 2, Math.max(p[a.LAn][1], p[a.TAn][1])]; };

/** How far through the swing a frame is: 0 at address, 8 at the finish, and in between by how far it is from one position to the next. */
export function phaseOf(pos, i) {
  if (i <= pos.address) return 0;
  for (let k = 1; k < POSITIONS.length; k++) { const a = pos[POSITIONS[k - 1]], b = pos[POSITIONS[k]]; if (i <= b) return k - 1 + (i - a) / Math.max(1, b - a); }
  return POSITIONS.length - 1;
}
/** The other way round: the frame, with a fraction, at a point in the swing. */
export function frameAt(pos, g) {
  const v = clamp(g, 0, POSITIONS.length - 1), k = Math.min(POSITIONS.length - 2, Math.floor(v)), a = pos[POSITIONS[k]], b = pos[POSITIONS[k + 1]];
  return a + (b - a) * (v - k);
}

/**
 * The other golfer's joints on this golfer's picture at frame i: same point in the swing, made the same size, with the feet at
 * setup in the same place. So what's left is the difference in how they moved. Each golfer: { track, pos, hand }. Mirrored when they swing from opposite
 * sides. Null when either is too hard to see to line up.
 */
export function ghostAt(me, other, i) {
  const La = legLength(me.track), Lb = legLength(other.track), A = me.track[me.pos.address], B = other.track[other.pos.address];
  if (!La || !Lb || !A || !B) return null;
  const f = frameAt(other.pos, phaseOf(me.pos, i)), lo = Math.floor(f), u = f - lo, x = other.track[lo]?.p, y = (other.track[lo + 1] || other.track[lo])?.p;
  if (!x) return null;
  const k = La / Lb, flip = me.hand === other.hand ? 1 : -1, a = feet(A), b = feet(B), mine = roles(me.hand), theirs = roles(other.hand), out = [];
  // By role, not by slot, so a left-hander's lead arm lands on a right-hander's.
  for (const name of Object.keys(mine)) { const p = x[theirs[name]], q = y[theirs[name]]; out[mine[name]] = [a[0] + flip * k * (p[0] + (q[0] - p[0]) * u - b[0]), a[1] + k * (p[1] + (q[1] - p[1]) * u - b[1]), Math.min(p[2], q[2])]; }
  return out;
}

// The nine pictures along the bottom of the video are evenly spaced, but the swing isn't. These turn a place along them
// (0 to 1) into a frame and back, with each position in the middle of its picture.
const N = POSITIONS.length;
export function stripPlace(pos, i, count) {
  if (i < pos.address) return (0.5 / N) * (pos.address ? i / pos.address : 1);
  if (i > pos.finish) return 1 - (0.5 / N) * (1 - (i - pos.finish) / Math.max(1, count - 1 - pos.finish));
  return (phaseOf(pos, i) + 0.5) / N;
}
export function stripFrame(pos, x, count) {
  const g = clamp(x, 0, 1) * N - 0.5;
  if (g < 0) return Math.round(pos.address * (1 + g * 2));
  if (g > N - 1) return Math.round(pos.finish + (count - 1 - pos.finish) * (g - (N - 1)) * 2);
  return Math.round(frameAt(pos, g));
}
