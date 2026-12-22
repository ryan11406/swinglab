// Checks the model and the bands against real tour swings filmed down the line with an iron, measured by eye from single frames.
// Points are the middle of both hands in pixels of one crop per golfer, straightened so right is toward the ball. inch is pixels
// per inch from the golfer's height, so these are good to an inch or so, not better.
import test from 'node:test';
import assert from 'node:assert/strict';
import { golferAt, project, TRUE_TIMES } from '../body.js';
import { gripAt, modelFor } from '../model.js';
import { CHECKS } from '../checks.js';
import * as E from '../engine.js';
import { simulate } from './sim.js';

const TOUR = {
  homa: { inch: 7.4, toe: 190, path: [[109, 64], [112, 91], [116, 114], [122, 135], [131, 165], [143, 196], [151, 219], [167, 256], [184, 292], [200, 335], [214, 360], [222, 362]], ball: [337, 566], shoulder: [177, 192], hands: [189, 374], level: [149, 213] },
  scott: { inch: 7.4, toe: 168, path: [[119, 106], [124, 124], [134, 164], [155, 226], [182, 304], [201, 360], [201, 378]], ball: [327, 574], shoulder: [172, 216], hands: [178, 392], level: [155, 226] },
  morikawa: { inch: 6.27, toe: 215, path: [[168, 172], [176, 202], [187, 236], [207, 292], [229, 338], [252, 392], [248, 396], [242, 393]], ball: [372, 556], shoulder: [208, 268], hands: [220, 413], level: [203, 282] },
  fleetwood: { inch: 8.7, toe: 205, path: [[142, 42], [143, 72], [147, 98], [157, 137], [190, 237], [212, 300], [230, 352], [241, 390]], ball: [408, 628], level: [190, 237] },
  hovland: { inch: 6.3, toe: 206, path: [[178, 118], [188, 165], [197, 188], [212, 240], [220, 268], [229, 308], [224, 343], [211, 350]], ball: [340, 534], level: [212, 238], odd: true }, // out, then back in
};
const swing = (change = {}) => { const { frames, width } = simulate({ view: 'dtl', fps: 60, change }), o = { view: 'dtl', hand: 'right', heightIn: 70 }; return { ...E.analyze(frames, { ...o, width, srcFps: 60, luma: 120 }), ...o }; };
/** How far points sit inside the straight line between two ends, in inches, with how far along each is. */
const inside = (P, a, b, inch) => P.map((q) => { const x = b[0] - a[0], y = b[1] - a[1], n = Math.hypot(x, y); return [((q[0] - a[0]) * x + (q[1] - a[1]) * y) / n / n, (x * (q[1] - a[1]) - y * (q[0] - a[0])) / n / inch]; });

test('neutral tour swings come down inside the golfer’s own band', () => {
  const s = swing(), m = modelFor(s, s.track), per = 1 / ((0.491 * 70) / E.legLength(s.track)), mine = inside(m.own, m.own[0], m.own[24], per);
  const at = (u) => mine.reduce((b, q) => (Math.abs(q[0] - u) < Math.abs(b[0] - u) ? q : b))[1];
  for (const [who, g] of Object.entries(TOUR)) {
    const worst = Math.max(...inside(g.path, g.path[0], g.path.at(-1), g.inch).filter((q) => q[0] < 0.95).map((q) => Math.abs(q[1] - at(q[0]))));
    assert.equal(worst < 2.4, !g.odd, `${who}: ${worst.toFixed(1)} in from the middle`);
  }
  // Two McIlroy swings, read earlier at a third, half and three quarters of the way.
  for (const P of [[1, 1.2, 2.2], [2.5, 3, 3.9]]) P.forEach((v, i) => assert.ok(Math.abs(v - at([1 / 3, 1 / 2, 3 / 4][i])) < 3, `${v}`));
});
test('the model’s hands are about as far from the feet as tour players’ at the top and with the lead arm level coming down', () => {
  const on = (p) => project(p, 'dtl', 'right')[0] * 39.37, g = golferAt(0), toe = Math.max(on(g.toL), on(g.toT)), mid = (v) => [...v].sort((a, b) => a - b)[v.length >> 1], all = Object.values(TOUR);
  const top = mid(all.map((q) => (q.path[0][0] - q.toe) / q.inch)), level = mid(all.map((q) => (q.level[0] - q.toe) / q.inch));
  assert.ok(Math.abs(on(gripAt(TRUE_TIMES.top)) - toe - top) < 2.5, `top ${top}`); assert.ok(Math.abs(on(gripAt(TRUE_TIMES.downswing)) - toe - level) < 3.2, `level ${level}`);
});
test('setting up with the hands closer or further away doesn’t move the model’s top against the feet', () => {
  const s = swing(), R = E.roles('right'), inch = (0.491 * 70) / E.legLength(s.track), top = (out) => {
    const track = s.track.map((f, i) => (i > s.pos.address + 2 ? f : { ...f, p: f.p.map((q, j) => (j === R.LWr || j === R.TWr ? [q[0] + out / inch, q[1], q[2]] : q)) })), m = modelFor(s, track), A = track[s.pos.address].p; return (m.at(TRUE_TIMES.top)[0] - Math.max(A[R.LTo][0], A[R.TTo][0])) * inch; };
  assert.ok(Math.abs(top(-3.5) - top(0)) < 0.5 && Math.abs(top(3.5) - top(0)) < 0.5, `${top(-3.5)} ${top(0)} ${top(3.5)}`);
});
test('tour hands in the slot aren’t called above it', () => {
  const d = CHECKS.find((q) => q.id === 'd-slot');
  for (const [who, g] of Object.entries(TOUR)) { if (!g.shoulder) continue;
    const { low, high } = E.slotAngles(g.ball, g.hands, g.shoulder, 1), a = (low + high) / 2, v = (Math.sin(a) * (g.level[0] - g.ball[0]) - Math.cos(a) * (g.level[1] - g.ball[1])) / g.inch;
    assert.equal(E.judge(v, d.range, d.margin).status, 'good', `${who}: ${v.toFixed(1)}`); }
});
