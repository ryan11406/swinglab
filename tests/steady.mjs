// Tests for how setup is averaged, borderline readings, live recordings, and comparing a session with the month before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from './sim.js';
import * as E from '../engine.js';
import * as T from '../trends.js';
import { CHECKS, checkById, checkTitle } from '../checks.js';
import { spokenCall } from '../coach.js';

const analyze = (o = {}, extra = {}) => {
  const view = o.view || 'dtl', fps = o.fps || 60, { frames, width } = simulate({ view, ...o, fps });
  return E.analyze(o.edit ? o.edit(frames) : frames, { view, hand: 'right', heightIn: 70, width, srcFps: fps, luma: 120, ...extra });
};
const get = (r, id) => r.results.find((x) => x.id === id);

test('one shaky setup frame doesn’t tilt the readings', () => {
  const clean = analyze(), i = clean.pos.address, track = clean.track.map((f) => ({ ...f, p: f.p.map((q) => [...q]) }));
  for (const j of [E.J.lHip, E.J.rHip]) track[i].p[j][0] += 0.008; // hips jump about 0.8 in on that one frame
  const m = E.measure(track, clean.pos, { view: 'dtl', hand: 'right', heightIn: 70, width: 9 / 16, realFps: 60 });
  assert.ok(Math.abs(get(m, 'd-early').value - get(clean, 'd-early').value) < 0.15, `${get(m, 'd-early').value} against ${get(clean, 'd-early').value}`);
});
test('setup is averaged only while you’re standing still', () => {
  const { track, pos } = analyze(), moving = track.map((f, k) => ({ ...f, p: f.p.map((q) => [q[0] + k * 0.02, q[1], q[2]]) }));
  assert.equal(E.settledFrame(moving, pos.address), moving[pos.address], 'moving: just that frame');
  assert.equal(E.settledFrame(track, 0), track[0], 'nothing before it');
});
test('the takeaway reading matches how far the hands really moved from rest', () => {
  const { frames } = simulate({ view: 'dtl', fps: 60 }), r = analyze(), at = r.track[r.pos.takeaway].p, rest = frames[10].p;
  const x = (p) => (p[E.J.lWr][0] + p[E.J.rWr][0]) / 2, inch = (0.491 * 70) / E.legLength(r.track);
  assert.ok(Math.abs(get(r, 'd-takehands').value - (x(at) - x(rest)) * inch) < 0.6); // address can be picked just after the hands start to move
});
test('the takeaway reading follows one wrist, so a hidden lead wrist at setup doesn’t count as movement', () => {
  const swing = (hidden) => analyze({ edit: (fs) => fs.map((f) => {
    const p = f.p.map((q) => [...q]); p[E.J.rWr][0] = p[E.J.lWr][0] + 0.03; // wrists about 3 in apart on the grip: mixing them up would read about 3 in off
    if (hidden && f.t < 1.32) p[E.J.lWr][2] = 0.08;
    return { ...f, p };
  }) });
  assert.ok(Math.abs(get(swing(true), 'd-takehands').value - get(swing(false), 'd-takehands').value) < 1.2, `${get(swing(true), 'd-takehands').value} ${get(swing(false), 'd-takehands').value}`);
});

test('a miss that vanishes a frame either way is marked borderline, never spoken, and the swing isn’t called good', () => {
  const all = CHECKS.filter((c) => c.view === 'dtl').map((c) => ({ id: c.id, position: c.position, value: 0, conf: 0.6, level: 'medium', status: 'good', severity: 0, side: null }));
  const ott = all.find((r) => r.id === 'd-ott'); Object.assign(ott, { status: 'issue', severity: 2, side: 'high' });
  assert.equal(spokenCall({ view: 'dtl', results: all }).kind, 'miss');
  ott.shaky = true; assert.equal(spokenCall({ view: 'dtl', results: all }).kind, 'quiet');
});
test('borderline is measured from the swing, and a position set by hand is trusted', () => {
  // Hips jump toward the ball for an instant right at impact: a frame either side reads quite differently.
  const r = analyze({ fps: 240 }), pos = r.pos, t0 = r.track[pos.impact].t, opts = { view: 'dtl', hand: 'right', heightIn: 70, width: 9 / 16, realFps: 240 };
  for (const f of r.track) for (const j of [E.J.lHip, E.J.rHip]) f.p[j][0] += 0.03 * Math.max(0, 1 - Math.abs(f.t - t0) / 0.015);
  assert.equal(get(E.measure(r.track, pos, opts), 'd-early').shaky, true);
  assert.equal(get(E.measure(r.track, pos, { ...opts, corrected: { impact: true } }), 'd-early').shaky, undefined);
  assert.ok(analyze().results.every((q) => !E.POSITIONS.slice(0, 4).includes(q.position) || !q.shaky), 'only the fast positions');
});
test('slipped positions stay in range and after the top', () => {
  const { track, pos } = analyze();
  for (const way of [-1, 1]) { const q = E.slipped(track, pos, way); for (const p of ['transition', 'downswing', 'impact', 'follow']) assert.ok(q[p] > pos.top && q[p] < track.length); assert.equal(q.top, pos.top); }
});

test('a slow rehearsal swing on the live camera isn’t mistaken for slo-mo', () => {
  const slow = { slow: 4 }; // four times slower than a real swing
  assert.equal(analyze(slow).timing.slow > 1, true, 'an uploaded clip like this is taken for slo-mo');
  const live = analyze(slow, { live: true });
  assert.equal(live.timing.slow, 1); assert.equal(live.realFps, 60); assert.ok(live.tempo.down > 0.6);
});
test('moving a position keeps how big you were in the picture', () => {
  const r = analyze(), m = E.measure(r.track, r.pos, { view: 'dtl', hand: 'right', heightIn: 70, width: 9 / 16 });
  assert.equal(m.detect.size, r.detect.size); assert.ok(m.detect.size > 0.1);
});

test('hip and posture misses that aren’t spoken are still handed to the screen', () => {
  const results = CHECKS.filter((c) => c.view === 'dtl').map((c) => ({ id: c.id, position: c.position, value: 0, conf: 0.6, level: 'medium', status: c.id === 'd-early' ? 'issue' : 'good', severity: c.id === 'd-early' ? 2 : 0, side: c.id === 'd-early' ? 'high' : null }));
  assert.deepEqual(spokenCall({ view: 'dtl', results }).held, ['d-early']);
  assert.deepEqual(spokenCall({ view: 'dtl', results }, { body: true }).held, []);
});
test('names don’t repeat themselves', () => {
  assert.equal(checkTitle(checkById['d-takehands']), 'Takeaway path');
  assert.equal(checkTitle(checkById['d-topthrust']), 'Hip depth at the top');
});
test('a session is compared with the month before it: same angle, same club, enough readings', () => {
  const sw = (day, status, o = {}) => ({ id: `${day}-${Math.random()}`, date: Date.UTC(2026, 11, day, 18), view: 'dtl', club: 'iron', results: [{ id: 'd-early', value: 2, level: 'medium', status }], ...o });
  const now = [sw(20, 'good'), sw(20, 'issue')], old = [1, 2, 3, 4, 5].map((d) => sw(d, d < 5 ? 'issue' : 'good'));
  const others = [sw(6, 'issue', { club: 'driver' }), sw(6, 'issue', { view: 'face' }), sw(21, 'issue'), sw(6, 'issue', { date: Date.UTC(2026, 8, 1) })];
  assert.deepEqual(T.before([...now, ...old, ...others], now, 'd-early'), { n: 5, misses: 4 });
  assert.equal(T.before([...now, ...old.slice(0, 4)], now, 'd-early'), null);
});

// ───────────── pictures cropped to the golfer ─────────────
test('the crop holds the golfer, keeps its shape and never leaves the picture', () => {
  for (const view of ['dtl', 'face']) for (const scale of [0.13, 0.2, 0.42]) {
    const r = analyze({ view, scale }), W = 9 / 16, box = E.swingBox(r.track, r.pos, W);
    for (const shape of [0.72, 0.74]) {
      const c = E.cropTo(box, shape, W);
      assert.ok(Math.abs(c.w / c.h - shape) < 1e-9);
      assert.ok(c.x >= -1e-9 && c.y >= -1e-9 && c.x + c.w <= W + 1e-9 && c.y + c.h <= 1 + 1e-9, `${view} ${scale}`);
      assert.ok(c.y + c.h >= box[3] - 1e-9, 'feet kept');
      if (scale < 0.3) assert.ok(c.h < 0.75, `small golfers are zoomed in on: ${c.h}`);
    }
  }
  assert.deepEqual(E.cropTo(undefined, 0.74, 9 / 16).x >= 0, true, 'swings saved before crops existed');
});

test('side by side: both golfers come out the same size with their feet in the same place, however they were filmed', () => {
  for (const view of ['dtl', 'face']) {
    const a = analyze({ view, scale: 0.17 }), b = analyze({ view, scale: 0.4 }), W = 9 / 16;
    const wide = b.track.map((f) => ({ ...f, p: f.p.map((q) => [q[0] * 0.8 + 0.9, q[1] * 0.8 + 0.1, q[2]]) })); // the second one sits in a wide, letterboxed video
    const each = [{ track: a.track, pos: a.pos, box: E.swingBox(a.track, a.pos, W) }, { track: wide, pos: b.pos, box: E.swingBox(wide, b.pos, 2.17) }], m = E.matchFrames(each);
    const at = (n, i, j) => { const v = m.views[n], q = each[n].track[i].p[j]; return [(q[0] - v.x) / v.w, (q[1] - v.y) / v.h]; };
    for (const j of [E.J.lAn, E.J.rAn, E.J.lHip, E.J.nose]) { const p = at(0, a.pos.address, j), q = at(1, b.pos.address, j); assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.04, `${view} ${j} ${p} ${q}`); }
    for (const [n, r] of [[0, a], [1, b]]) for (let i = r.pos.address; i <= r.pos.finish; i++) for (const j of [E.J.nose, E.J.lWr, E.J.rWr, E.J.lTo]) { const [x, y] = at(n, i, j); assert.ok(x > 0 && x < 1 && y > 0 && y < 1, `${view} stays in view`); }
    assert.ok(m.shape >= 0.52 && m.shape <= 0.8);
  }
});
