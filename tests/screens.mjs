// The ghost, the film strip and the charts: the parts of the screens that are plain math.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from './sim.js';
import * as E from '../engine.js';
import * as T from '../trends.js';
import { phaseOf, frameAt, ghostAt, stripPlace, stripFrame } from '../ghost.js';
import { swingDots, dayPlot, spark, statusOf } from '../charts.js';
import { checkById } from '../checks.js';
import { spokenCall } from '../coach.js';

const swing = (o = {}) => { const { frames, width } = simulate({ view: 'dtl', fps: 60, noise: 0.001, ...o }), hand = o.hand || 'right'; const r = E.analyze(frames, { view: o.view || 'dtl', hand, heightIn: 70, width, srcFps: 60, luma: 120 }); assert.ok(r.ok); return { track: r.track, pos: r.pos, hand }; };
const gap = (a, b, joints) => Math.max(...joints.map((j) => Math.hypot(a[j][0] - b[j][0], a[j][1] - b[j][1])));
const BODY = [3, 4, 9, 10, 11, 12, 13, 14];

test('a point in the swing and a frame turn into each other and back', () => {
  const { pos } = swing();
  E.POSITIONS.forEach((p, k) => { assert.equal(phaseOf(pos, pos[p]), k); assert.equal(frameAt(pos, k), pos[p]); });
  for (let i = pos.address; i <= pos.finish; i++) assert.ok(Math.abs(frameAt(pos, phaseOf(pos, i)) - i) < 1e-6);
  assert.equal(phaseOf(pos, 0), 0); assert.equal(phaseOf(pos, 9999), 8);
});

test('the ghost of the same swing lies on top of it, whatever the size, place and speed of its video', () => {
  const me = swing(), other = swing({ scale: 0.3, fps: 60, seed: 21 });
  for (const p of E.POSITIONS) { const g = ghostAt(me, other, me.pos[p]); assert.ok(gap(g, me.track[me.pos[p]].p, BODY) < 0.03, `${p} ${gap(g, me.track[me.pos[p]].p, BODY)}`); }
});

test('the ghost shows a real difference: hips that stay back sit behind hips that push forward', () => {
  const early = swing({ change: { thrust: (t) => (t > 0.5 ? Math.min(0.12, (t - 0.5) * 0.2) : 0) } }), clean = swing(), R = E.roles('right'), i = early.pos.impact;
  const g = ghostAt(early, clean, i), mine = early.track[i].p, inches = E.legLength(early.track) / (0.491 * 70);
  assert.ok((mine[R.THip][0] - g[R.THip][0]) / inches > 2, 'more than 2 inches apart at impact');
  assert.ok(gap(ghostAt(early, clean, early.pos.address), early.track[early.pos.address].p, BODY) < 0.02, 'together at address');
});

test('a left-hander’s ghost is mirrored onto a right-hander', () => {
  const me = swing(), lefty = swing({ hand: 'left' });
  for (const p of ['address', 'top', 'impact']) assert.ok(gap(ghostAt(me, lefty, me.pos[p]), me.track[me.pos[p]].p, BODY) < 0.03, p);
});

test('sliding along the pictures reaches every frame in order, and each picture is its own position', () => {
  const { pos, track } = swing(), n = track.length;
  E.POSITIONS.forEach((p, k) => { assert.equal(stripFrame(pos, (k + 0.5) / 9, n), pos[p]); assert.ok(Math.abs(stripPlace(pos, pos[p], n) - (k + 0.5) / 9) < 1e-9); });
  let last = -1; for (let x = 0; x <= 1.0001; x += 0.002) { const f = stripFrame(pos, x, n); assert.ok(f >= last && f >= 0 && f < n); last = f; }
  assert.equal(stripFrame(pos, 0, n), 0); assert.equal(stripFrame(pos, 1, n), n - 1);
  for (let i = 0; i < n; i++) assert.ok(Math.abs(stripFrame(pos, stripPlace(pos, i, n), n) - i) <= 1, `frame ${i}`);
});

test('swing dots: one for each swing, unsure ones marked, all inside the chart', () => {
  const c = checkById['d-early'], pts = [5, 0.5, -9, 2].map((value, k) => ({ id: `s${k}`, n: k + 1, value, status: statusOf(c, value), unsure: k === 3 })), svg = swingDots(pts, c);
  assert.equal(svg.match(/data-dot=/g).length, 4); assert.equal(svg.match(/<circle/g).length, 3);
  for (const m of svg.matchAll(/cy="([\d.-]+)"/g)) assert.ok(+m[1] > 0 && +m[1] < 104, m[1]);
  assert.equal(swingDots(pts.map((p) => ({ ...p, unsure: true })), c), '', 'nothing sure, nothing drawn');
});

test('charts keep every day in view, with or without an upper end to the target', () => {
  const day = 864e5, days = (vs) => T.byDay(vs.map((value, k) => ({ date: Date.UTC(2026, 11, 1, 20) + k * day, value })));
  for (const [id, vs] of [['d-early', [6, 4, 3, 2]], ['d-early', [-8, -7]], ['f-toparm', [120, 150, 176]], ['d-topposture', [-20, 14]]]) {
    const svg = dayPlot(days(vs), checkById[id]); assert.equal(svg.match(/<circle/g).length, vs.length);
    assert.ok(!/NaN|Infinity/.test(svg + spark(days(vs), checkById[id])), id);
    for (const m of svg.matchAll(/cy="([\d.-]+)"/g)) assert.ok(+m[1] >= 10 && +m[1] <= 172, `${id} ${m[1]}`);
  }
});

test('the big screen gets every miss that’s called, in order, in the same words as the voice', () => {
  const miss = (id, severity) => { const c = checkById[id]; return { id, position: c.position, value: 9, status: 'issue', side: 'high', severity, level: 'high', conf: 0.8 }; };
  const c = spokenCall({ view: 'dtl', results: [miss('d-early', 2.4), miss('d-takehands', 1.5)] }, { body: true, max: 3 });
  assert.equal(c.all.map((m) => m.text).join('. '), c.text); assert.equal(c.all[0].id, c.id);
});
