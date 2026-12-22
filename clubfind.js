// Finding the club at P2 (shaft level going back), seen from down the line. No browser code, so it can be tested.
//
// On line, the shaft points at the camera here and there's almost nothing to see. Taken inside, it swings across the
// picture and shows as a long thin line running from the hands, away from the ball. So this looks for that line, and
// only that: finding nothing means "not clearly inside", never "on line".
//
// A real shaft is thin, starts at the hands, stays straight, and is only there for a moment. Mats, shorts, shadows and
// alignment sticks stay put, so anything that is in the same place through the takeaway is ignored.

const deg = (r) => (r * 180) / Math.PI, rad = (d) => (d * Math.PI) / 180;

/** How far a 7-iron's head sits from the hands, in inches: what a shaft seen fully side-on would measure. */
export const REACH = { iron: 32, driver: 40 };
/** The crop to look at, in inches either side of the hands: [away from the ball, toward it, up, down]. */
export const VIEWPORT = { back: 36, front: 8, up: 18, down: 18, perIn: 7 };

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
 * Returns one entry per frame: null, or { angle, length, cover, from, to } with angle in degrees from level (positive: the
 * head is above the hands), length in inches, and both ends in crop pixels.
 */
export function findShafts(frames, { perIn = VIEWPORT.perIn, away = -1 } = {}) {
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
  const step = 0.3, from = 5, to = 34;
  return frames.map((f, k) => {
    const g = gray[k], [hx, hy] = f.hands;
    let best = null;
    for (let a = -30; a <= 30; a += 1) {
      const dx = away * Math.cos(rad(a)), dy = -Math.sin(rad(a)), nx = -dy, ny = dx;
      for (let off = -1.5; off <= 6; off += 0.2) { // the grip sits a few inches below the wrists
        const x0 = hx, y0 = hy + off * perIn;
        let hit = 0, n = 0, miss = 0, sum = 0, last = 0, same = 0, score = 0;
        for (let r = from; r <= to; r += step) {
          const x = x0 + dx * r * perIn, y = y0 + dy * r * perIn;
          if (x < side + 1 || x > W - side - 2 || y < side + 1 || y > H - side - 2) break;
          const s = thin(g, x, y, nx, ny), was = thin(still, x, y, nx, ny), ok = s > 4 && s > was * 1.6 + 1.5;
          n++;
          if (s > 4 && !ok) same++;
          if (ok) { hit++; miss = 0; sum += Math.min(s, 30); last = r; score = hit; } else if (++miss * step > 3.5) break; // a gap this long ends it
        }
        if (last < from + 5) continue;
        const span = (last - from) / step + 1, cover = score / span, value = score * cover * cover;
        if (cover > 0.6 && (!best || value > best.value)) best = { value, angle: a, length: last, cover, strength: sum / hit, from: [x0, y0], to: [x0 + dx * last * perIn, y0 + dy * last * perIn] };
      }
    }
    return best && best.length >= 10 && best.strength >= 5.5 ? best : null;
  });
}

/**
 * The club at P2 from the shafts found in a run of frames: the frame where the shaft is nearest level. It has to be seen
 * in a neighboring frame too, at about the same angle, so one stray line is never taken for a club.
 * Returns { k, length, angle, from, to } or null.
 */
export function shaftAtP2(found) {
  let best = null;
  found.forEach((s, k) => {
    if (!s || Math.abs(s.angle) > 16) return;
    const near = [k - 1, k + 1].some((j) => found[j] && Math.abs(found[j].angle - s.angle) < 28 && Math.abs(found[j].length - s.length) < 9);
    if (near && (!best || Math.abs(s.angle) < Math.abs(best.angle))) best = { k, ...s };
  });
  return best;
}

/**
 * How far inside the club points, in degrees from straight back along your toes. inches: how far the clubhead is from the
 * hands across the picture, positive away from the ball. A shaft of known length covers more of the picture the more it
 * turns, so the angle follows from how much of it shows.
 */
export const insideAngle = (inches, club = 'iron') => deg(Math.asin(Math.max(-1, Math.min(1, inches / (REACH[club] || REACH.iron)))));
/** The same thing as a clock face lying on the ground: the ball is 12, straight back along the toes is 3, behind you is 6. */
export function clock(angle) {
  const half = Math.round((3 + angle / 30) * 2) / 2, h = Math.floor(half);
  return `${h}:${half > h ? '30' : '00'}`;
}
