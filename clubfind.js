// Finding the club at P2 (shaft level going back), seen from down the line. No browser code, so it can be tested.
//
// On line, the shaft points at the camera here and there's almost nothing to see. Taken inside or outside, it swings
// across the picture and shows as a long thin line running from the hands, away from the ball or toward it. So this looks
// for that line both ways, and only that: finding nothing means "not clearly either", never "on line".
//
// A real shaft is thin, starts at the hands, stays straight, and is only there for a moment. Mats, shorts, shadows and
// alignment sticks stay put, so anything that is in the same place through the takeaway is ignored.

const deg = (r) => (r * 180) / Math.PI, rad = (d) => (d * Math.PI) / 180;

/** How far a 7-iron's head sits from the hands, in inches: what a shaft seen fully side-on would measure. */
export const REACH = { iron: 32, driver: 40 };
/** Raise this when the finder changes, so saved swings are looked at again. */
export const FINDER = 2;
/** The crop to look at, in inches either side of the hands: [away from the ball, toward it, up, down]. */
export const VIEWPORT = { back: 38, front: 44, up: 18, down: 18, perIn: 7 };

const grayOf = ({ data, width: W, height: H }) => {
  const g = new Float32Array(W * H);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = 0.3 * data[j] + 0.59 * data[j + 1] + 0.11 * data[j + 2];
  return g;
};
const middle = (xs) => { xs.sort((a, b) => a - b); return xs[xs.length >> 1]; };

/**
 * frames: [{ img: { data, width, height }, hands: [x, y] }] in time order through the takeaway, every img the same crop
 * of a still camera, `perIn` pixels to the inch. hands is where the wrists are, in crop pixels. away: -1 when away from
 * the ball is to the left.
 * Returns one entry per frame: null, or { side, angle, length, cover, from, to }: side 1 for inside (away from the ball) and
 * -1 for outside, angle in degrees from level (positive: the head is above the hands), length in inches, and both ends in
 * crop pixels. wide: look at steep angles too, for timing the takeaway. The tracked hands can be several inches off, so the line may start a little way out from them.
 */
export function findShafts(frames, { perIn = VIEWPORT.perIn, away = -1, sides = [1, -1], wide = false } = {}) {
  const { width: W, height: H } = frames[0].img, gray = frames.map((f) => grayOf(f.img)), still = new Float32Array(W * H), v = [];
  for (let i = 0; i < still.length; i++) { for (let k = 0; k < gray.length; k++) v[k] = gray[k][i]; v.length = gray.length; still[i] = middle(v); }
  const at = (g, x, y) => { // smooth read between pixels
    const i = Math.floor(x), j = Math.floor(y); if (i < 0 || j < 0 || i >= W - 1 || j >= H - 1) return NaN;
    const a = x - i, b = y - j, k = j * W + i;
    return (g[k] * (1 - a) + g[k + 1] * a) * (1 - b) + (g[k + W] * (1 - a) + g[k + W + 1] * a) * b;
  };
  const side = Math.max(2, 0.42 * perIn); // just off the edge of a shaft
  /** How much this spot looks like a thin line in the direction whose normal is (nx, ny): lighter or darker than both sides. */
  const thin = (g, x, y, nx, ny) => {
    const c = at(g, x, y), a = at(g, x + nx * side, y + ny * side), b = at(g, x - nx * side, y - ny * side);
    if (!(c === c && a === a && b === b)) return 0;
    const p = c - a, q = c - b;
    return p * q > 0 ? Math.min(Math.abs(p), Math.abs(q)) : 0;
  };
  // In low light the shutter stays open longer and the club smears into a fan, wider the further it is from the hands. So the line is
  // also looked for that wide: `smear` is half the fan's angle, in degrees.
  const smears = wide ? [0] : [0, 4, 8], blurred = (g, x, y, nx, ny, d) => {
    const c = at(g, x, y), a = at(g, x + nx * d, y + ny * d), b = at(g, x - nx * d, y - ny * d); if (!(c === c && a === a && b === b)) return 0;
    const p = c - a, q = c - b; return p * q > 0 ? Math.min(Math.abs(p), Math.abs(q)) : 0;
  };
  const step = 0.3, from = wide ? 4 : 5, steep = wide ? 78 : 36, turn = wide ? 1.5 : 1, offs = wide ? [-4.5, 4.5, 0.3] : [-1.5, 6, 0.2];
  return frames.map((f, k) => {
    const g = gray[k], [hx, hy] = f.hands;
    let best = null;
    for (const smear of smears) for (const side1 of sides) for (let a = -steep; a <= steep; a += smear ? 2 * turn : turn) {
      const dx = side1 * away * Math.cos(rad(a)), dy = -Math.sin(rad(a)), nx = -dy, ny = dx;
      for (let off = offs[0]; off <= offs[1]; off += smear ? 2 * offs[2] : offs[2]) { // the grip sits a few inches from the wrists: below them near level
        const x0 = hx + (wide ? nx * off * perIn : 0), y0 = hy + (wide ? ny : 1) * off * perIn;
        let hit = 0, miss = 0, sum = 0, last = 0, first = 0;
        for (let r = from; r <= (first ? first + 32 : 13); r += step) {
          const x = x0 + dx * r * perIn, y = y0 + dy * r * perIn;
          if (x < side + 1 || x > W - side - 2 || y < side + 1 || y > H - side - 2) break;
          const d = smear && r * perIn * Math.tan(rad(smear)) + 0.3 * perIn, s = smear ? blurred(g, x, y, nx, ny, d) : thin(g, x, y, nx, ny), was = smear ? blurred(still, x, y, nx, ny, d) : thin(still, x, y, nx, ny);
          const ok = s > 4 && s > was * 1.6 + 1.5 && (!smear || Math.abs(at(g, x, y) - at(still, x, y)) > 5); // a smear has to be something that wasn't there before
          if (ok) { first ||= r; hit++; miss = 0; sum += Math.min(s, 30); last = r; } else if (first && ++miss * step > 3.5) break; // a gap this long ends it
        }
        if (last < first + (first < from + 1 ? 5 : 12)) continue; // starting away from the hands, it has to be long to count
        const span = (last - first) / step + 1, cover = hit / span, value = hit * cover * cover;
        // From the hands when the line reaches them. When it starts further out, the tracked hands were off: allow for the grip.
        const length = first < from + 1 ? last : last - first + 4;
        if (cover > 0.6 && (!best || value > best.value)) best = { value, side: side1, angle: a, length, cover, near: first < from + 1, strength: sum / hit, from: [x0 + dx * first * perIn, y0 + dy * first * perIn], to: [x0 + dx * last * perIn, y0 + dy * last * perIn] };
      }
    }
    best = best && best.length >= 10 && best.strength >= 5.5 ? best : null;
    return best && !wide && best.side < 0 ? toHead(best, { g, still, at, perIn, away }) : best;
  });
}

/**
 * Follows a club that's outside on to its head. Out there nothing but the club moves, so anything that wasn't there before belongs to it,
 * however smeared. Without this the line stops where the shaft fades, and the club reads less outside than it is. The end becomes the
 * middle of the head. Inside, the legs are in the way, so there it's left as it was found.
 */
function toHead(s, { g, still, at, perIn, away }) {
  const [x0, y0] = s.from, seen = [], reach = Math.hypot(s.to[0] - x0, s.to[1] - y0) / perIn, start = s.length - reach; // inches from the hands to where it was first seen
  const dx = (s.to[0] - x0) / (reach * perIn), dy = (s.to[1] - y0) / (reach * perIn); let gap = 0;
  for (let r = 1; r + start < 38; r += 0.4) {
    let sum = 0, mid = 0, n = 0; const wide = (r + start) * Math.tan(rad(10)) + 1.2;
    for (let d = -wide; d <= wide; d += 0.3) {
      const x = x0 + (dx * r - dy * d) * perIn, y = y0 + (dy * r + dx * d) * perIn, v = Math.abs(at(g, x, y) - at(still, x, y)); n++;
      if (v > 9) { sum += v; mid += v * d; }
    }
    if (sum > 9 * 0.12 * n + 12) { seen.push([r, mid / sum]); gap = 0; } else if ((gap += 0.4) > 2) break;
  }
  if (seen.length < 5) return s;
  const last = seen[seen.length - 1][0], r = Math.max(reach, last - 2.4); // back from the head's far edge to its middle
  if (r <= reach + 0.5) return s;
  // Its middle, from the outer part, where the angle is clearest.
  const tail = seen.filter((q) => q[0] > last * 0.55), off = tail.reduce((a, q) => a + q[1] / q[0], 0) / tail.length, to = [x0 + (dx - dy * off) * r * perIn, y0 + (dy + dx * off) * r * perIn];
  return { ...s, to, length: start + r, angle: deg(Math.atan2(y0 - to[1], Math.abs(to[0] - x0))) };
}

/**
 * The club at P2 from the shafts found in a run of frames: the frame where the shaft is nearest level. It has to be seen
 * in two frames close by too, moving the right way, so a stray line is never taken for a club.
 * Returns { k, length, angle, from, to } or null.
 */
export function shaftAtP2(found) {
  let best = null;
  found.forEach((s, k) => {
    if (!s || Math.abs(s.angle) > 16) return;
    // Going back, the clubhead only ever rises: lower the frame before, higher the frame after. Stray lines don't do that.
    const near = [-2, -1, 1, 2].filter((d) => { const q = found[k + d], up = q && (q.angle - s.angle) * Math.sign(d); return q?.side === s.side && up >= 1 && up < 28 * Math.abs(d) && Math.abs(q.length - s.length) < 9; }).length;
    if (near >= 2 && (!best || Math.abs(s.angle) < Math.abs(best.angle))) best = { k, ...s };
  });
  return best;
}

/**
 * How far inside the club points, in degrees from straight back along your toes; negative is outside. inches: how far the clubhead is from the
 * hands across the picture, positive away from the ball. A shaft of known length covers more of the picture the more it
 * turns, so the angle follows from how much of it shows.
 * away: how far the phone is from the golfer, in inches. The head is a couple of feet nearer the phone than the hands, and the hands about a
 * foot nearer than the legs that set the scale, so everything out there looks bigger than it is. Without this a club 30° outside, 10 ft away, reads about 45°.
 */
export const HANDS_NEARER = 12;
export function insideAngle(inches, club = 'iron', away = Infinity) {
  const reach = REACH[club] || REACH.iron; if (!Number.isFinite(away)) return deg(Math.asin(Math.max(-1, Math.min(1, inches / reach))));
  // The head is on the line of sight `k` across for each inch away, and on a circle of the club's length around the hands: where they meet.
  const k = inches / away, d = (away - HANDS_NEARER) / reach;
  return deg(Math.asin(Math.max(-1, Math.min(1, (k * d) / Math.hypot(1, k)))) - Math.atan(k));
}
/** The same thing as a clock face lying on the ground: the ball is 12, straight back along the toes is 3, behind you is 6. */
export function clock(angle) {
  const half = Math.round((3 + angle / 30) * 2) / 2, h = Math.floor(half);
  return `${h || 12}:${half > h ? '30' : '00'}`;
}

/**
 * When the shaft was level, for a club that's on line. Then it points at the camera and can't be seen at that moment, but
 * it shows on the way down to it and on the way up from it, and how far the clubhead is above or below the hands is
 * something a camera behind you sees true. That gives the shaft's real slope in each frame it shows, and the slope passes
 * zero at P2. found: from findShafts with `wide`. times: when each frame is, in seconds of real time.
 * Returns the time, or null when there isn't a clean enough run to tell.
 */
export function levelTime(found, times, club = 'iron') {
  const slope = found.map((s) => s && deg(Math.asin(Math.max(-1, Math.min(1, (s.length * Math.sin(rad(s.angle))) / (REACH[club] || REACH.iron))))));
  // The longest run of frames where the club keeps rising at a believable speed. Creases and edges don't turn like that.
  const n = found.length, best = Array(n).fill(null); let top = null;
  for (let i = 0; i < n; i++) {
    if (slope[i] === null) continue;
    best[i] = { len: 1, prev: -1 };
    for (let j = i - 1; j >= 0; j--) {
      if (!best[j]) continue;
      const rate = (slope[i] - slope[j]) / (times[i] - times[j]);
      if (rate > 90 && rate < 900 && best[j].len + 1 > best[i].len) best[i] = { len: best[j].len + 1, prev: j };
    }
    if (!top || best[i].len > best[top].len) top = i;
  }
  const run = []; for (let i = top; i !== null && i >= 0; i = best[i].prev) run.unshift(i);
  if (run.length < 4 || slope[run[run.length - 1]] - slope[run[0]] < 20) return null;
  // Most of what was seen along the way has to belong to it, or it's a path picked through noise. Near level the club can
  // hardly be seen and creases get picked up instead, so those frames don't count against it.
  let fits = 0, all = 0;
  for (let n = 1; n < run.length; n++) for (let i = run[n - 1] + 1; i <= run[n]; i++) {
    if (slope[i] === null) continue;
    const a = run[n - 1], b = run[n], want = slope[a] + ((slope[b] - slope[a]) * (times[i] - times[a])) / (times[b] - times[a]);
    if (i < b && Math.abs(want) < 22) continue;
    all++; if (Math.abs(slope[i] - want) < 8) fits++;
  }
  if (fits < all * 0.75) return null;
  const after = run.find((i) => slope[i] >= 0), before = [...run].reverse().find((i) => slope[i] < 0);
  if (after !== undefined && before !== undefined && times[after] - times[before] < 0.3) return times[before] + ((times[after] - times[before]) * -slope[before]) / (slope[after] - slope[before]);
  // Seen on one side only: carry its speed on to level, if that isn't far.
  const near = after !== undefined ? run.slice(0, 4) : run.slice(-4), a = near[0], b = near[near.length - 1], rate = (slope[b] - slope[a]) / (times[b] - times[a]);
  const from = after !== undefined ? a : b, t = times[from] - slope[from] / rate;
  return Math.abs(t - times[from]) < 0.12 ? t : null;
}

/**
 * The ball at setup: a small round spot on the ground that's there all through the backswing and gone after impact. Anything
 * that stays (other balls, a tray, a stick) or that isn't ball-sized is ignored. before, after: the same crop of the ground
 * from a still camera, as [{ data, width, height }], from the backswing and from after the hit. perIn: pixels to the inch.
 * Returns [x, y] in crop pixels, or null.
 */
export function spotBall(before, after, perIn) {
  const { width: W, height: H } = before[0], n = W * H, v = [];
  const flat = (set) => { const out = [0, 1, 2].map(() => new Float32Array(n)); for (let c = 0; c < 3; c++) for (let i = 0; i < n; i++) { v.length = 0; for (const f of set) v.push(f.data[i * 4 + c]); out[c][i] = middle(v); } return out; };
  const B = flat(before), A = flat(after), r = 0.6 * perIn, disc = [], ring = [];
  for (let y = -Math.ceil(2 * perIn); y <= 2 * perIn; y++) for (let x = -Math.ceil(2 * perIn); x <= 2 * perIn; x++) { const d = Math.hypot(x, y); if (d <= r) disc.push(y * W + x); else if (d > 1.25 * perIn && d <= 1.9 * perIn) ring.push([y * W + x, Math.floor(((Math.atan2(y, x) + Math.PI) / (2 * Math.PI)) * 7.999)]); }
  // How a spot differs from the ground around it, in the direction it differs from it in B. Every side counts, so an edge or a line scores low.
  const score = (i) => {
    let best = Infinity; const mid = [0, 0, 0], was = [0, 0, 0], sides = Array.from({ length: 8 }, () => [0, 0, 0, 0]);
    for (const k of disc) for (let c = 0; c < 3; c++) { mid[c] += B[c][i + k] / disc.length; was[c] += A[c][i + k] / disc.length; }
    const change = mid.map((q, c) => q - was[c]), size = Math.hypot(...change); if (size < 22) return 0;
    for (const [k, s] of ring) { for (let c = 0; c < 3; c++) sides[s][c] += B[c][i + k] - A[c][i + k]; sides[s][3]++; }
    const look = Array.from({ length: 8 }, () => [0, 0, 0]); for (const [k, s] of ring) for (let c = 0; c < 3; c++) look[s][c] += B[c][i + k];
    for (let s = 0; s < 8; s++) {
      const moved = Math.hypot(...[0, 1, 2].map((c) => sides[s][c] / sides[s][3])), out = [0, 1, 2].reduce((q, c) => q + (mid[c] - look[s][c] / sides[s][3]) * change[c], 0) / size;
      best = Math.min(best, out, size - moved * 1.5);
    }
    return best;
  };
  const m = Math.ceil(2 * perIn) + 1, found = [], step = Math.max(1, Math.round(perIn * 0.2));
  for (let y = m; y < H - m; y += step) for (let x = m; x < W - m; x += step) { const q = score(y * W + x); if (q > 0) found.push([q, x, y]); }
  found.sort((a, b) => b[0] - a[0]);
  const top = found[0]; if (!top || top[0] < 18) return null;
  // One ball only: a second spot nearly as clear, somewhere else, means neither can be trusted.
  const rival = found.find((q) => Math.hypot(q[1] - top[1], q[2] - top[2]) > 2.5 * perIn); if (rival && rival[0] > top[0] * 0.6) return null;
  let sx = 0, sy = 0, sw = 0; for (const [q, x, y] of found) if (Math.hypot(x - top[1], y - top[2]) < perIn && q > top[0] * 0.5) { sx += x * q; sy += y * q; sw += q; }
  return [sx / sw, sy / sw];
}
