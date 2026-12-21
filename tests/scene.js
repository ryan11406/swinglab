// Synthetic range pictures for the stick finder tests.
import * as E from '../engine.js';

let seed = 3; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
/**
 * A low phone, tilted up by `pitch` degrees, looking down the target line. Ground at y = 0, target along +Z.
 * The stick lies on the mat at lateral `side`, turned `yaw` degrees (positive: toward the ball side, +X).
 */
export function scene({ W = 360, H = 640, cam = 0.9, pitch = 8, yaw = 0, side = 0.35, stick = true, bright = true } = {}) {
  const data = new Uint8ClampedArray(W * H * 4), th = (pitch * Math.PI) / 180, f = H; // focal = 1 picture height
  const a = (yaw * Math.PI) / 180, s0 = [side, 2.9], s1 = [side + Math.sin(a) * 1.4, 2.9 + Math.cos(a) * 1.4];
  const onStick = (X, Z) => {
    const dx = s1[0] - s0[0], dz = s1[1] - s0[1], L2 = dx * dx + dz * dz, k = Math.max(0, Math.min(1, ((X - s0[0]) * dx + (Z - s0[1]) * dz) / L2));
    return Math.hypot(X - s0[0] - k * dx, Z - s0[1] - k * dz) < 0.008;
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    // Ray through this pixel, camera tilted up by th.
    const u = (x - W / 2) / f, v = (y - H / 2) / f;
    const dy = -v * Math.cos(th) + Math.sin(th), dz = v * Math.sin(th) + Math.cos(th);
    let c;
    if (dy >= -1e-4) c = [150, 190, 235]; // sky
    else {
      const t = cam / -dy, X = u * t, Z = dz * t;
      const n = (rnd() - 0.5) * 26;
      if (Z > 40) c = [70, 110, 60]; // far grass
      else if (X > -1.4 && X < 0.6 && Z > 2.5 && Z < 4.5) c = stick && onStick(X, Z) ? (bright ? [225, 225, 215] : [30, 30, 30]) : [50 + n, 95 + n, 55 + n]; // mat
      else c = [120 + n, 118 + n, 112 + n]; // concrete
      if (stick && !(X > -1.4 && X < 0.6 && Z > 2.5 && Z < 4.5) && onStick(X, Z)) c = bright ? [225, 225, 215] : [30, 30, 30];
    }
    const i = (y * W + x) * 4; data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = 255;
  }
  // The golfer's legs and the club, drawn flat over the picture.
  const P = (X, Y, Z) => { const yc = Y - cam, zc = Z * Math.cos(th) + yc * Math.sin(th), ycc = -Z * Math.sin(th) + yc * Math.cos(th); return [W / 2 + (f * X) / zc, H / 2 - (f * ycc) / zc]; };
  const seg = (p, q, w, col) => {
    const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    for (let k = 0; k <= L; k += 0.5) { const cx = p[0] + ((q[0] - p[0]) * k) / L, cy = p[1] + ((q[1] - p[1]) * k) / L;
      for (let yy = Math.floor(cy - w); yy <= cy + w; yy++) for (let xx = Math.floor(cx - w); xx <= cx + w; xx++) {
        if (xx < 0 || yy < 0 || xx >= W || yy >= H || Math.hypot(xx - cx, yy - cy) > w) continue;
        const i = (yy * W + xx) * 4; data[i] = col[0]; data[i + 1] = col[1]; data[i + 2] = col[2];
      } }
  };
  const hip = P(-0.45, 0.9, 3.7), knee = P(-0.4, 0.5, 3.6), ankle = P(-0.45, 0.08, 3.65), toe = P(-0.2, 0.03, 3.65), hands = P(-0.1, 0.75, 3.55), head = P(0.25, 0.02, 3.55);
  seg(hip, knee, 9, [40, 35, 30]); seg(knee, ankle, 7, [40, 35, 30]); seg(ankle, toe, 5, [230, 230, 230]);
  seg(hands, head, 1.2, [200, 200, 205]); // the club: thin and bright, like a stick
  const pic = (q) => [q[0] / H, q[1] / H, 1];
  const slots = Array(19).fill([0, 0, 0]);
  const R = E.roles('right');
  const put = (k, q) => { slots[R[k]] = pic(q); };
  for (const sd of ['L', 'T']) { put(sd + 'Hip', hip); put(sd + 'Kn', knee); put(sd + 'An', ankle); put(sd + 'He', ankle); put(sd + 'To', toe); put(sd + 'Wr', hands); }
  return { img: { data, width: W, height: H }, pose: { p: slots, R }, truth: { horizon: 0.5 + Math.tan(th), a: P(s0[0], 0, s0[1]).map((v) => v / H), b: P(s1[0], 0, s1[1]).map((v) => v / H) } };
}

