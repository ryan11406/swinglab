// A small picture for every drill: the 3D golfer from body.js in the right pose, plus the props
// (sticks, wall, chair, headcovers) and an arrow for the move. Drawn in metres, feet on y = 0.
// A few drills read better from above, so they get a simple top-down diagram instead.

import { golferAt, project, figureShapes } from './body.js';

const f = (n) => n.toFixed(3);
const T = { address: 0, takeaway: 0.25, backswing: 0.55, top: 0.85, transition: 0.91, down: 1.0, impact: 1.1, follow: 1.2, finish: 1.75 };

const pt = (p) => `${f(p[0])} ${f(p[1])}`;
const line = (a, b, cls = 'prop', w = 0.03) => `<path class="${cls}" d="M${pt(a)}L${pt(b)}" stroke-width="${w}"/>`;
const dashed = (a, b, w = 0.016) => `<path class="prop dash" d="M${pt(a)}L${pt(b)}" stroke-width="${w}"/>`;
const ballAt = (p, r = 0.035) => `<circle class="ball" cx="${f(p[0])}" cy="${f(p[1])}" r="${r}"/>`;
const rect = (x0, y0, x1, y1, cls = 'prop') => `<rect class="${cls}" x="${f(Math.min(x0, x1))}" y="${f(Math.min(y0, y1))}" width="${f(Math.abs(x1 - x0))}" height="${f(Math.abs(y1 - y0))}" rx="0.02" stroke-width="0.02"/>`;
const cover = (p) => `<rect class="prop fill" x="${f(p[0] - 0.05)}" y="${f(p[1] - 0.09)}" width="0.1" height="0.09" rx="0.035"/>`;
/** An arrow from a to b, bent through c if given. */
function arrow(a, b, c = null) {
  const end = c || a, ang = Math.atan2(b[1] - end[1], b[0] - end[0]), k = 0.07;
  const h1 = [b[0] - k * Math.cos(ang - 0.5), b[1] - k * Math.sin(ang - 0.5)], h2 = [b[0] - k * Math.cos(ang + 0.5), b[1] - k * Math.sin(ang + 0.5)];
  const body = c ? `M${pt(a)}Q${pt(c)} ${pt(b)}` : `M${pt(a)}L${pt(b)}`;
  return `<path class="move" d="${body}" stroke-width="0.028"/><path class="move" d="M${pt(h1)}L${pt(b)}L${pt(h2)}" stroke-width="0.028"/>`;
}
const add = (p, dx, dy = 0) => [p[0] + dx, p[1] + dy];
const between = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
/** Carry the line a→b on until it reaches the ground. */
const toGround = (a, b) => between(a, b, (0 - a[1]) / (b[1] - a[1]));

// Each drill: the view, the golfer's poses (first solid, the rest faint), and what to draw on top.
// J(t, joint) is a joint's position in the picture; X(v) points v metres toward the target (face-on) or the ball (down the line).
const SPECS = {
  mirror: { view: 'face', poses: [{ t: T.address }], draw: ({ X }) => rect(X(0.52), -1.95, X(0.74), -0.02) + line([X(0.57), -1.7], [X(0.65), -1.82], 'prop thin') + line([X(0.57), -1.55], [X(0.69), -1.73], 'prop thin') },
  stanceClub: { view: 'face', poses: [{ t: T.address, club: false }], draw: ({ J, X }) => {
    const l = J(0, 'shL'), r = J(0, 'shT');
    return line(add(r, X(-0.12)), add(l, X(0.12))) + dashed(l, [l[0], 0]) + dashed(r, [r[0], 0]);
  } },
  wallHead: { view: 'dtl', poses: [{ t: T.address, club: false }, { t: T.top, club: false }], draw: ({ J, X }) => {
    const h = J(0, 'head'), x = h[0] + X(0.13);
    return rect(x, -1.98, x + X(0.1), 0.02, 'prop fill soft') + `<circle class="move" cx="${f(h[0] + X(0.115))}" cy="${f(h[1])}" r="0.03" stroke-width="0.02"/>`;
  } },
  stickHip: { view: 'face', poses: [{ t: T.top }, { t: T.address }], draw: ({ J, X }) => { const x = J(0, 'hipT')[0] - X(0.14); return line([x, 0.02], [x, -1.08], 'prop', 0.035); } },
  trailInside: { view: 'face', poses: [{ t: T.top }], draw: ({ J, X }) => {
    const a = J(0, 'anT');
    return ballAt([a[0] - X(0.12), -0.04], 0.04) + arrow([a[0] - X(0.36), -0.32], [a[0] + X(0.02), -0.32]);
  } },
  leadArmOnly: { view: 'face', poses: [{ t: T.down, noTrailArm: true }, { t: T.backswing, noTrailArm: true }], draw: ({ J }) => arrow(add(J(T.backswing, 'wrL'), 0, 0.08), add(J(T.down, 'wrL'), 0, 0.08), add(J(0.8, 'wrL'), 0, 0.35)) },
  towelChest: { view: 'face', poses: [{ t: 0.2 }], draw: ({ J }) => {
    // Under both armpits, across the chest, ends showing past the arms.
    const a = add(J(0, 'shL'), 0, 0.14), b = add(J(0, 'shT'), 0, 0.14);
    return `<path class="towel" d="M${pt(between(a, b, -0.45))}L${pt(between(a, b, 1.45))}" stroke-width="0.1"/>`;
  } },
  clubShoulders: { view: 'dtl', poses: [{ t: T.top, club: false }], draw: ({ J, X }) => {
    const t = J(T.top, 'shT'), l = J(T.top, 'shL'), g = toGround(t, l), ok = g[1] === 0 && Number.isFinite(g[0]);
    return line(between(t, l, -0.3), between(t, l, 1.6)) + (ok ? dashed(between(t, l, 1.6), g) : '') + ballAt(J(0, 'clubHead').map((v, i) => (i ? -0.035 : v + X(0.03))));
  } },
  clubShouldersDown: { view: 'dtl', poses: [{ t: T.backswing, club: false }], draw: ({ J, X }) => {
    const t = J(T.backswing, 'shT'), l = J(T.backswing, 'shL'), g = toGround(t, l);
    return line(between(t, l, -0.3), between(t, l, 1.5)) + dashed(between(t, l, 1.5), g) + ballAt([g[0], -0.035]);
  } },
  stepThrough: { view: 'face', poses: [{ t: T.impact }, { t: T.top }], draw: ({ J, X }) => { const a = J(0, 'anL'); return arrow([a[0] - X(0.22), 0.06], [a[0] + X(0.1), 0.06]); } },
  bump: { view: 'face', poses: [{ t: T.down }, { t: T.top }], draw: ({ J, X }) => {
    const x = J(0, 'hipL')[0] + X(0.13), h = J(T.top, 'hipL');
    return line([x, 0.02], [x, -1.08], 'prop', 0.035) + arrow(add(h, X(-0.06), -0.05), [x - X(0.04), h[1] - 0.05]);
  } },
  feetTogether: { view: 'face', poses: [{ t: T.address }], draw: ({ J, X }) => {
    const l = J(0, 'anL'), r = J(0, 'anT'), m = (l[0] + r[0]) / 2;
    return arrow([l[0] + X(0.08), 0.06], [m + X(0.05), 0.06]) + arrow([r[0] - X(0.08), 0.06], [m - X(0.05), 0.06]);
  } },
  headBack: { view: 'face', poses: [{ t: T.impact }], draw: ({ J, X }) => {
    const b = [J(0, 'clubHead')[0] + X(0.03), -0.035], h = J(T.impact, 'head');
    return ballAt(b) + dashed(h, [b[0] - X(0.03), b[1]]) + `<circle class="move" cx="${f(b[0] - X(0.034))}" cy="${f(b[1])}" r="0.012" stroke-width="0.02"/>`;
  } },
  pumpDrill: { view: 'dtl', poses: [{ t: T.top }, { t: 0.98 }], draw: ({ J, X }) => {
    const a = add(J(T.top, 'wrT'), X(-0.16)), b = add(J(0.98, 'wrT'), X(-0.16));
    return arrow(a, b) + arrow(b, a);
  } },
  openImpact: { view: 'face', poses: [{ t: T.impact }, { t: T.address }], draw: ({ J, X }) => { const h = J(0, 'hipL'); return arrow(add(h, X(-0.12), -0.02), add(h, X(0.2), -0.02)); } },
  bothArms: { view: 'face', poses: [{ t: 1.3 }, { t: T.backswing }], draw: ({ J }) => arrow(add(J(T.backswing, 'wrL'), 0, 0.06), add(J(1.3, 'wrL'), 0, 0.06), add(J(T.impact, 'wrL'), 0, 0.28)) },
  holdFinish: { view: 'face', poses: [{ t: T.finish }], draw: ({ J, X }) => {
    const h = between(J(T.finish, 'hipL'), J(T.finish, 'hipT'), 0.5);
    return arrow(h, add(h, X(0.42))) + `<circle class="move" cx="${f(J(T.finish, 'toT')[0])}" cy="${f(J(T.finish, 'toT')[1] + 0.01)}" r="0.035" stroke-width="0.02"/>`;
  } },
  chair: { view: 'dtl', poses: [{ t: T.address }, { t: T.top }], draw: ({ J, X }) => {
    // The top of the backrest touches your backside; the seat faces away from you.
    const k = Math.sign(X(1)), rear = Math.min(...['hipT', 'hipL'].map((j) => J(0, j)[0] * k)) * k, hip = J(0, 'hipT')[1];
    const back = rear - X(0.09), front = back - X(0.42), seat = -0.46;
    return line([back, hip + 0.02], [back, 0], 'prop', 0.04) + line([back, seat], [front, seat], 'prop', 0.04) + line([front, seat], [front, 0], 'prop', 0.03);
  } },
  hinge: { view: 'dtl', poses: [{ t: T.address, club: false }], draw: ({ J, X }) => {
    const h = J(0, 'head'), hip = between(J(0, 'hipL'), J(0, 'hipT'), 0.5);
    return line(between(hip, h, -0.12), between(hip, h, 1.1)) + arrow(add(hip, X(-0.05), 0.12), add(hip, X(-0.3), 0.12));
  } },
  headcover: { view: 'dtl', poses: [{ t: T.down }, { t: T.top }], draw: ({ J, X }) => {
    const b = [J(0, 'clubHead')[0], -0.035];
    return ballAt(b) + cover([b[0] + X(0.17), 0]) + arrow(add(J(T.top, 'wrT'), X(-0.08)), add(J(T.down, 'wrT'), X(-0.08)), add(J(0.93, 'wrT'), X(-0.2)));
  } },
  backToTarget: { view: 'face', poses: [{ t: 0.95 }, { t: T.top }], draw: ({ J, X }) => arrow(add(J(T.top, 'wrL'), X(-0.12)), add(J(0.95, 'wrL'), X(-0.12))) },
  trailTray: { view: 'face', poses: [{ t: T.top }], draw: ({ J }) => {
    const w = J(T.top, 'wrT');
    return `<circle class="move" cx="${f(w[0])}" cy="${f(w[1])}" r="0.09" stroke-width="0.02"/>` + line(add(w, -0.09, 0.07), add(w, 0.09, 0.07), 'prop', 0.025);
  } },
  clubOnBody: { view: 'face', poses: [{ t: T.address, club: false }], draw: ({ J, X }) => {
    const y = (k) => J(0, k)[1], w = 0.42;
    return [y('knL') - 0.1, y('hipL') + 0.02, y('shL') + 0.15].map((v) => line([X(-w), v], [X(w), v], 'prop', 0.028)).join('') + dashed([X(-0.55), 0.03], [X(0.55), 0.03]);
  } },
  wideTake: { view: 'face', poses: [{ t: T.takeaway }, { t: T.address }], draw: ({ J, X }) => {
    const c = J(0, 'clubHead'), b = [c[0] - X(0.3), -0.035];
    return ballAt(b) + arrow([c[0] - X(0.04), 0.06], [b[0] - X(0.02), 0.06]);
  } },
  pocketStop: { view: 'dtl', poses: [{ t: T.takeaway }, { t: T.address }], draw: ({ J, X }) => {
    const h = J(T.takeaway, 'wrL'), x = J(0, 'toL')[0];
    return dashed([x, 0], [x, h[1] - 0.2]) + `<circle class="move" cx="${f(h[0])}" cy="${f(h[1])}" r="0.08" stroke-width="0.022"/>` + arrow([h[0] + X(0.36), h[1]], [h[0] + X(0.13), h[1]]);
  } },
  pocket: { view: 'dtl', poses: [{ t: 0.97 }, { t: T.top }], draw: ({ J, X }) => arrow(J(T.top, 'elT'), add(J(0, 'hipT'), X(0.03), -0.04), add(J(0.97, 'elT'), X(-0.12))) },
  separation: { view: 'face', poses: [{ t: T.top, club: false, change: { hipTurn: (t) => (t > 0.15 ? 22 : 0) } }], draw: ({ J }) => {
    const g = golferAt(T.top, { hipTurn: (t) => (t > 0.15 ? 22 : 0) }), a = project(g.hipT, 'face'), b = project(g.hipL, 'face');
    return line(between(a, b, -0.35), between(a, b, 1.35), 'prop', 0.03);
  } },
  stayDown: { view: 'face', poses: [{ t: T.follow }, { t: T.impact }], draw: ({ J, X }) => {
    const b = [J(0, 'clubHead')[0] + X(0.03), -0.035];
    return `<circle class="ball faint" cx="${f(b[0])}" cy="${f(b[1])}" r="0.035"/>` + `<path class="move" d="M${pt([b[0] + X(0.03), 0.015])}L${pt([b[0] + X(0.36), 0.015])}" stroke-width="0.04" stroke-dasharray="0.03 0.025"/>`;
  } },
};

// From above, for the drills that are about lines on the ground. Target at the top of the picture.
const flag = (x, y) => `<path class="prop" d="M${f(x)} ${f(y + 0.34)}V${f(y)}" stroke-width="0.025"/><path class="prop fill" d="M${f(x)} ${f(y)}l0.18 0.06l-0.18 0.06z"/>`;
const feet = (x, y) => `<rect class="foot" x="${f(x - 0.06)}" y="${f(y - 0.32)}" width="0.12" height="0.2" rx="0.06"/><rect class="foot" x="${f(x - 0.06)}" y="${f(y + 0.12)}" width="0.12" height="0.2" rx="0.06"/>`;
const TOP = {
  trainTracks: (s) => feet(-0.35 * s, 0.25) + line([0.05 * s, 0.9], [0.05 * s, -1.0], 'prop', 0.035) + line([-0.18 * s, 0.9], [-0.18 * s, -1.0], 'prop', 0.035) + ballAt([-0.06 * s, 0.25], 0.04) + flag(0.05 * s, -1.42) + dashed([0.05 * s, -1.0], [0.05 * s, -1.1]),
  stickAtTarget: (s) => ballAt([0, 0.55], 0.04) + `<circle class="move" cx="0" cy="0.1" r="0.035" stroke-width="0.02"/>` + dashed([0, 0.5], [0, -1.05]) + flag(0, -1.42) + `<circle class="foot" cx="0" cy="0.98" r="0.09"/>` + arrow([0, 0.85], [0, 0.66]),
  ballWall: (s) => feet(-0.35 * s, 0.1) + ballAt([0.05 * s, 0.1], 0.04) + `<path class="move" d="M${f(0.05 * s)} ${f(0.05)}Q${f(0.05 * s)} ${f(0.55)} ${f(-0.12 * s)} ${f(0.9)}" stroke-width="0.025" stroke-dasharray="0.04 0.03"/>` + cover([0.15 * s, 0.48]) + cover([-0.1 * s, 0.48]) + flag(0.05 * s, -1.42),
};

/** The picture for one drill, as SVG markup. Empty if there isn't one. */
export function drillSVG(key, hand = 'right') {
  const s = hand === 'left' ? -1 : 1;
  if (TOP[key]) return `<svg class="drillpic" viewBox="-0.8 -1.5 1.6 2.6" role="img" aria-label="Diagram, seen from above">${TOP[key](s)}</svg>`;
  const spec = SPECS[key];
  if (!spec) return '';
  const { view } = spec, J = (t, k) => project(golferAt(t)[k], view, hand), X = (v) => s * v;
  const figs = spec.poses.map((p, i) => figureShapes(view, p.t, { hand, club: p.club !== false, change: p.change || {}, noTrailArm: !!p.noTrailArm, cls: i ? 'fig ghost' : 'fig' })).reverse().join('');
  const box = view === 'face' ? '-0.85 -2.0 1.7 2.14' : `${s > 0 ? -0.7 : -0.95} -2.0 1.65 2.14`;
  return `<svg class="drillpic" viewBox="${box}" role="img" aria-label="Drill illustration">${figs}${spec.draw({ J, X, view, s })}</svg>`;
}

export const DRILL_KEYS = [...Object.keys(SPECS), ...Object.keys(TOP)];
