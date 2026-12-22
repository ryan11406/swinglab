// A simple 3D golfer. Used for the on-screen guides and illustrations, and by the
// tests as a swing whose true positions and measurements are known.
//
// World axes: X toward the target, Y up, Z toward the ball. Right-handed golfer.
// Units are metres for someone 1.78 m tall.

const DEG = Math.PI / 180;
const LEN = { shank: 0.437, thigh: 0.437, torso: 0.5, shoulder: 0.18, hip: 0.1, upper: 0.29, fore: 0.27, club: 0.95 };

// Times in seconds from the start of the takeaway.
export const KNOTS = {
  t:      [0,    0.25, 0.55, 0.85, 0.91, 1.0,  1.1,  1.2,  1.75],
  sway:   [0,   -0.02,-0.035,-0.015,0.01, 0.06, 0.115,0.14, 0.17],
  thrust: [0,    0,   -0.005,-0.01,-0.01,-0.01,-0.005,0.0,  0.03],
  hipTurn:[0,  -12,  -30,  -42,  -36,  -8,    38,   62,   92],
  shTurn: [0,  -30,  -66,  -95,  -88,  -48,   25,   58,  112],
  bend:   [35,  35,   35,   34,   34,   34,   36,   28,    6],
  side:   [6,    6,    5,    4,    7,   13,   22,   20,   -2],
  arm:    [19,  45,   90,  150,  138,   90,   10,  -50, -150], // top: hands about head height, as in a typical tour iron
  ext:    [1,    1,    1,    1,    1,    1,    1,    1,  0.72],
  plane:  [14,  18,   28,   36,   36,   32,   22,   22,   40],
  // How far the arms work across the chest, away from the ball. Without it the hands come down well past the spine line,
  // which is over the top. Set so that with the lead arm level coming down, the hands are a few inches behind that line,
  // and the way down is close to a straight line with a slight bend inward, both as seen in
  // tour players filmed down the line; with it level going back, they're on that line and over the balls
  // of the feet, where coaches look for them; the takeaway goes nearly straight back; and at impact they're level
  // with or slightly outside where they started, never inside it.
  across: [0, 0.1, 0.38, 0.16, 0.28, 0.36, 0,       0,    0],
  club:   [2,   80,  165,  262,  254,  190,    0,  -85, -235],
  heel:   [0,    0,    0,    0,    0,  0.01, 0.04, 0.09, 0.2],
};
export const TRUE_TIMES = { address: 0, takeaway: 0.25, backswing: 0.55, top: 0.85, transition: 0.91, downswing: 1.0, impact: 1.1, follow: 1.2, finish: 1.75 };

const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// Monotone cubic interpolation, so nothing overshoots between positions.
function pchip(xs, ys, x) {
  const n = xs.length;
  if (x <= xs[0]) return ys[0];
  if (x >= xs[n - 1]) return ys[n - 1];
  let i = 0;
  while (x > xs[i + 1]) i++;
  const h = (k) => xs[k + 1] - xs[k], d = (k) => (ys[k + 1] - ys[k]) / h(k);
  const slope = (k) => {
    if (k === 0 || k === n - 1) return 0;
    const a = d(k - 1), b = d(k);
    if (a * b <= 0) return 0;
    const w1 = 2 * h(k) + h(k - 1), w2 = h(k) + 2 * h(k - 1);
    return (w1 + w2) / (w1 / a + w2 / b);
  };
  const H = h(i), s = (x - xs[i]) / H;
  return ys[i] * (1 + 2 * s) * (1 - s) ** 2 + slope(i) * H * s * (1 - s) ** 2
    + ys[i + 1] * s * s * (3 - 2 * s) + slope(i + 1) * H * s * s * (s - 1);
}

function twoBone(a, c, l1, l2, pole) {
  let v = sub(c, a), d = Math.hypot(...v);
  const max = (l1 + l2) * 0.9995;
  if (d > max) { v = v.map((q) => q * max / d); d = max; }
  const u = norm(v);
  const p = norm(add(pole, u, -dot(pole, u)));
  const x = (d * d + l1 * l1 - l2 * l2) / (2 * d);
  const y = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  return { mid: add(add(a, u, x), p, y), end: add(a, u, d) };
}

/** 3D joints at a time. `change` adds an offset to any track: { sway: (t) => 0.05 } */
export function golferAt(t, change = {}) {
  const q = (k) => pchip(KNOTS.t, KNOTS[k], t) + (change[k] ? change[k](t) : 0);
  const heel = q('heel'), sway = q('sway');
  const leadAnkle = [0.22, 0.08, 0], trailAnkle = [-0.22 + heel * 0.7, 0.08 + heel * 0.75, heel * 0.2];
  const pelvis = [sway, 0.08 + 0.838, -0.12 + q('thrust')];
  const hipT = q('hipTurn') * DEG;
  const hipAxis = [Math.cos(hipT), 0, -Math.sin(hipT)];
  const leadHip = add(pelvis, hipAxis, LEN.hip), trailHip = add(pelvis, hipAxis, -LEN.hip);

  const b = q('bend') * DEG, s = q('side') * DEG;
  const up = norm([-Math.sin(s), Math.cos(s) * Math.cos(b), Math.cos(s) * Math.sin(b)]);
  const chest = add(pelvis, up, LEN.torso);
  const flat = norm(add([1, 0, 0], up, -up[0]));
  const back = cross(up, flat), st = q('shTurn') * DEG;
  const shAxis = add(flat.map((k) => k * Math.cos(st)), back, Math.sin(st));
  const leadSh = add(chest, shAxis, LEN.shoulder), trailSh = add(chest, shAxis, -LEN.shoulder);

  const pl = q('plane') * DEG, down = [0, -Math.cos(pl), Math.sin(pl)];
  const dir = (deg) => norm(add(add([-Math.sin(deg * DEG), 0, 0], down, Math.cos(deg * DEG)), [0, 0, -1], q('across')));
  const reach = (LEN.upper + LEN.fore) * 0.995 * q('ext');
  const hands = add(leadSh, dir(q('arm')), reach);
  const lead = twoBone(leadSh, hands, LEN.upper, LEN.fore, [0.2, -1, -0.3]);
  const trail = twoBone(trailSh, hands, LEN.upper, LEN.fore, [-0.2, -1, -0.5]);

  const head = add(add(chest, up, 0.24), [0, 0.02, 0.02]);
  const face = norm([Math.sin(hipT * 0.15), -0.45, 1]), ear = norm(cross([0, 1, 0], face));
  const kneePole = [0, 0.1, 1];
  const leadLeg = twoBone(leadHip, leadAnkle, LEN.thigh, LEN.shank, kneePole);
  const trailLeg = twoBone(trailHip, trailAnkle, LEN.thigh, LEN.shank, kneePole);
  const toe = (a, out, lift) => ({ heel: add(a, [0, -0.05 + lift * 0.3, -0.05]), toe: add(a, [out, -0.06 - lift * 0.6, 0.19]) });
  const lf = toe(leadAnkle, 0.06, 0), tf = toe(trailAnkle, -0.04, heel);

  return {
    nose: add(head, face, 0.1), earL: add(head, ear, 0.075), earT: add(head, ear, -0.075), head,
    shL: leadSh, shT: trailSh, elL: lead.mid, elT: trail.mid, wrL: hands, wrT: add(hands, dir(q('arm')), 0.03),
    hipL: leadHip, hipT: trailHip, knL: leadLeg.mid, knT: trailLeg.mid, anL: leadAnkle, anT: trailAnkle,
    heL: lf.heel, heT: tf.heel, toL: lf.toe, toT: tf.toe,
    clubHead: add(hands, add([-Math.sin(q('club') * DEG), 0, 0], [0, -Math.cos(0.62), Math.sin(0.62)], Math.cos(q('club') * DEG)), LEN.club),
  };
}

/** Flat view of a 3D point. Image x to the right, y down. */
export function project(p, view, hand = 'right') {
  const s = hand === 'left' ? -1 : 1;
  return view === 'face' ? [s * p[0], -p[1]] : [s * p[2], -p[1]];
}
/** Depth away from the camera. */
export const depth = (p, view) => (view === 'face' ? -p[2] : p[0]);

const f = (n) => n.toFixed(3);

/** Silhouette of the golfer as SVG shapes in metres, feet at y = 0. */
export function figureShapes(view, t, { hand = 'right', club = true, ball = false, cls = 'fig', change = {}, noTrailArm = false } = {}) {
  const g = golferAt(t, change), P = (k) => project(g[k], view, hand);
  const line = (w, ...ks) => `<path d="M${ks.map((k) => P(k).map(f).join(' ')).join('L')}" stroke-width="${w}"/>`;
  const [hx, hy] = P('head');
  const far = [
    line(0.085, 'shL', 'elL'), line(0.065, 'elL', 'wrL'), line(0.13, 'hipL', 'knL'), line(0.095, 'knL', 'anL'), line(0.075, 'heL', 'toL'),
  ].join('');
  const near = [
    line(0.13, 'hipT', 'knT'), line(0.095, 'knT', 'anT'), line(0.075, 'heT', 'toT'),
    `<path class="solid" d="M${['shL', 'shT', 'hipT', 'hipL'].map((k) => P(k).map(f).join(' ')).join('L')}Z" stroke-width="0.14"/>`,
    noTrailArm ? '' : line(0.085, 'shT', 'elT'), noTrailArm ? '' : line(0.065, 'elT', 'wrT'),
    `<path d="M${['shL', 'shT'].map((k) => P(k)).reduce((a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]).map(f).join(' ')}L${f(hx)} ${f(hy)}" stroke-width="0.09"/>`,
    `<ellipse class="solid" cx="${f(hx)}" cy="${f(hy)}" rx="0.095" ry="0.12" stroke-width="0"/>`,
  ].join('');
  const shaft = club ? `<path class="club" d="M${P('wrL').map(f).join(' ')}L${P('clubHead').map(f).join(' ')}"/>` : '';
  const b = golferAt(0).clubHead, bp = project([b[0] + 0.03, 0.02, b[2] + 0.05], view, hand);
  const dotBall = ball ? `<circle class="ball" cx="${f(bp[0])}" cy="${f(bp[1])}" r="0.026"/>` : '';
  return `<g class="${cls}">${far}${shaft}${near}${dotBall}</g>`;
}

export function figureSVG(view, t, o = {}) {
  const box = o.box || (view === 'face' ? '-0.75 -1.95 1.5 2.02' : '-0.62 -1.95 1.5 2.02');
  return `<svg class="figure" viewBox="${box}" aria-hidden="true">${figureShapes(view, t, o)}</svg>`;
}
