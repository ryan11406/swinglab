// SwingLab tests. Run with: npm test  (Node 22, nothing to install)
// The simulated golfer from body.js gives swings whose true positions are known.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from './sim.js';
import * as E from '../engine.js';
import * as T from '../trends.js';
import { swingStory, swingNarrative } from '../story.js';
import { checkById, formatValue, formatRange, CHECKS } from '../checks.js';
import { packTrack, unpackTrack } from '../store.js';

const run = (o = {}) => {
  const { frames, truth, width } = simulate(o);
  const view = o.view || 'face', hand = o.hand || 'right', fps = o.fps || 240;
  const r = E.analyze(o.edit ? o.edit(frames) : frames, { view, hand, heightIn: 70, width, srcFps: fps, luma: 120 });
  return { r, truth, width, view, hand };
};
const err = ({ r, truth }, p) => Math.abs(r.track[r.pos[p]].t - truth[p]);
const value = (r, id) => r.results.find((x) => x.id === id)?.value;
const result = (r, id) => r.results.find((x) => x.id === id);

// ───────────── finding positions ─────────────
for (const view of ['face', 'dtl']) for (const hand of ['right', 'left']) for (const fps of [60, 240]) {
  test(`positions found: ${view}, ${hand}-handed, ${fps} fps`, () => {
    const s = run({ view, hand, fps, noise: fps === 60 ? 0.002 : 0.001 });
    assert.ok(s.r.ok, JSON.stringify(s.r.problems));
    assert.ok(err(s, 'top') < 0.04, 'top');
    assert.ok(err(s, 'impact') < 0.05, 'impact');
    assert.ok(err(s, 'takeaway') < 0.07, `takeaway off by ${err(s, 'takeaway')}`);
    for (let i = 1; i < E.POSITIONS.length; i++) assert.ok(s.r.pos[E.POSITIONS[i]] > s.r.pos[E.POSITIONS[i - 1]], 'in order');
  });
}

test('takeaway is still read down the line when the trail wrist hides behind the lead hand', () => {
  const hide = (t, k) => (k === 'wrT' && t < 0.6 ? 0.35 : k === 'elT' && t < 0.4 ? 0.5 : undefined);
  const { r } = run({ view: 'dtl', hide, noise: 0.0015 });
  assert.notEqual(r.statuses.takeaway, 'unsure');
  assert.notEqual(result(r, 'd-takehands').level, 'low');
});

test('takeaway avoids a frame where both wrists are hidden', () => {
  const hide = (t, k) => (/^wr/.test(k) && t > 0.22 && t < 0.27 ? 0.2 : undefined);
  const { r } = run({ view: 'dtl', noise: 0.001, hide });
  assert.ok(r.detect.takeaway.hands >= 0.5, JSON.stringify(r.detect.takeaway));
});

test('a high finish doesn’t hide the swing', () => {
  // A closer camera makes the finish sit well above the top of the backswing in the picture.
  const { r } = run({ view: 'dtl', dist: 1 / 0.42 });
  assert.ok(r.ok, JSON.stringify(r.problems));
});

// ───────────── auto-trim and several swings in one clip ─────────────
test('every swing in a range-session clip is found and trimmed', () => {
  const { frames } = simulate({ view: 'face', fps: 60, starts: [0, 4, 8.5], noise: 0.001 });
  const sw = E.findSwings(frames);
  assert.equal(sw.length, 3);
  for (let i = 1; i < sw.length; i++) assert.ok(sw[i].start >= sw[i - 1].end - 1e-9, 'windows don’t overlap');
  // Each window, analyzed on its own, gives one good swing.
  for (const w of sw) {
    const part = frames.filter((f) => f.t >= w.start && f.t <= w.end);
    assert.ok(E.analyze(part, { view: 'face', hand: 'right', heightIn: 70, width: 9 / 16, srcFps: 60, luma: 120 }).ok);
  }
});

test('a coarse first look finds the swing', () => {
  const { frames } = simulate({ view: 'dtl', fps: 240, lead: 3, tail: 2 });
  const coarse = frames.filter((_, i) => i % 24 === 0); // about 10 a second, like the app's first pass
  const sw = E.findSwings(coarse);
  assert.equal(sw.length, 1);
  assert.ok(sw[0].start < 3 && sw[0].end > 3 + 1.2);
});

// ───────────── new checks ─────────────
const shift = (from, to, dx, dy, view = 'dtl') => (frames) => frames.map((f) => {
  const t = f.t - 1.2; if (t < from || t > to) return f;
  const k = Math.sin(((t - from) / (to - from)) * Math.PI); // ease in and out
  return { ...f, p: f.p.map((q, j) => ([5, 6, 7, 8].includes(j) ? [q[0] + dx * k, q[1] + dy * k, q[2]] : q)) };
});

test('takeaway path: inside reads negative, outside positive', () => {
  const base = value(run({ view: 'dtl' }).r, 'd-takehands');
  const out = value(run({ view: 'dtl', edit: shift(0.1, 0.4, 0.04, 0) }).r, 'd-takehands');
  const inn = value(run({ view: 'dtl', edit: shift(0.1, 0.4, -0.04, 0) }).r, 'd-takehands');
  assert.ok(out > base + 2 && inn < base - 2, `${inn} ${base} ${out}`);
  assert.equal(result(run({ view: 'dtl' }).r, 'd-takehands').status, 'good', 'the model swing is neutral');
});

test('over the top: hands coming down above the backswing path are flagged', () => {
  const good = run({ view: 'dtl' }).r;
  assert.equal(result(good, 'd-ott').status, 'good');
  const ott = run({ view: 'dtl', edit: shift(0.92, 1.14, 0.1, -0.03) }).r;
  assert.ok(value(ott, 'd-ott') > value(good, 'd-ott') + 3);
  assert.notEqual(result(ott, 'd-ott').status, 'good');
});

test('alignment: open shoulders read the right way, and turning the hips leaves them alone', () => {
  const sq = run({ view: 'dtl' }).r, c = (r) => [value(r, 'd-feet'), value(r, 'd-shoulders')];
  const [f0, s0] = c(sq);
  assert.ok(Math.abs(f0) < 2.5, `feet square: ${f0}`);
  const open = c(run({ view: 'dtl', change: { shTurn: () => 10 } }).r);
  assert.ok(Math.abs(open[1] - s0 - 10) < 3, `shoulders +10 read ${open[1] - s0}`);
  assert.ok(Math.abs(c(run({ view: 'dtl', change: { hipTurn: () => -8 } }).r)[1] - s0) < 1.5, 'shoulders unaffected');
});

test('a hidden hip and shoulder guessed in the wrong place never flag a golfer who is square', () => {
  // From behind, the lead hip and shoulder can't be seen. On real swings the tracker put both inches out the same way, and
  // hips were called about 20 degrees open every time, even with a stick down.
  const slip = (inches, feet = 0) => (frames) => { const R = E.roles('right'), k = (inches * E.legLength(frames)) / (0.491 * 70), m = (feet * E.legLength(frames)) / (0.491 * 70); return frames.map((f) => ({ ...f, p: f.p.map((q, j) => ([R.LHip, R.LSh].includes(j) ? [q[0] - k, q[1], q[2]] : [R.LAn, R.LHe, R.LTo].includes(j) ? [q[0] - m, q[1], q[2]] : q)) })); };
  const read = (inches, feet) => { const { frames, width } = simulate({ view: 'dtl', fps: 60 }); return E.analyze(slip(inches, feet)(frames), { view: 'dtl', hand: 'right', heightIn: 70, width, srcFps: 60, luma: 120, stick: { a: [width / 2, 0.95], b: [width / 2, 0.8], h: 0.5 } }); };
  for (const inches of [-4, -3, -2, 2, 3, 4]) {
    const r = read(inches), off = r.results.filter((q) => checkById[q.id].aim && q.status !== 'good' && q.level !== 'low');
    assert.deepEqual(off.map((q) => q.id), [], `${inches} in`); assert.ok(!r.results.some((q) => q.id === 'd-hips'), 'hip aim isn’t measured');
  }
  const open = read(4, 3).results.find((q) => q.id === 'd-shoulders'); // feet open as well, and those can be seen
  assert.ok(open.status !== 'good' && open.level !== 'low', JSON.stringify(open));
});

test('alignment works for left-handed golfers too', () => {
  const r = run({ view: 'dtl', hand: 'left', change: { shTurn: () => 10 } }).r, b = run({ view: 'dtl', hand: 'left' }).r;
  assert.ok(Math.abs(value(r, 'd-shoulders') - value(b, 'd-shoulders') - 10) < 3);
});

test('X-Factor and hip height on the model swing', () => {
  const { r } = run({ view: 'face' });
  assert.ok(Math.abs(value(r, 'f-xfactor') - (95 - 42)) < 12, `x-factor ${value(r, 'f-xfactor')}`);
  assert.ok(Math.abs(value(r, 'f-lift')) < 1.5);
});

test('tempo split and hand speed', () => {
  const { r } = run({ view: 'face', fps: 240 });
  assert.ok(Math.abs(r.tempo.back - 0.85) < 0.12 && Math.abs(r.tempo.down - 0.25) < 0.06, JSON.stringify(r.tempo));
  assert.ok(r.tempo.handMph > 10 && r.tempo.handMph < 40, `${r.tempo.handMph}`);
  assert.equal(run({ view: 'face', fps: 60 }).r.tempo.handMph, null, 'not claimed at 60 fps');
});

test('the model swing is mostly clean', () => {
  for (const view of ['face', 'dtl']) {
    const { r } = run({ view });
    const flagged = r.results.filter((x) => x.status !== 'good' && x.level !== 'low').map((x) => x.id);
    // d-topplane and d-shoulders are known: the model's arm and shoulders really do sit that way.
    assert.deepEqual(flagged.filter((id) => !['d-topplane', 'd-shoulders'].includes(id)), [], flagged.join());
  }
});

// ───────────── refusing bad video ─────────────
test('no swing, no numbers', () => {
  const { frames, width } = simulate({ view: 'face', fps: 60 });
  const still = frames.slice(0, 60);
  assert.equal(E.analyze(still, { view: 'face', hand: 'right', heightIn: 70, width, srcFps: 60, luma: 120 }).ok, false);
});
test('wrong view is caught', () => {
  const { frames, width } = simulate({ view: 'dtl', fps: 60 });
  const r = E.analyze(frames, { view: 'face', hand: 'right', heightIn: 70, width, srcFps: 60, luma: 120 });
  assert.ok(r.problems.some((p) => p.code === 'wrongView'));
});

// ───────────── formatting ─────────────
test('alignment reads as open, closed or square', () => {
  const c = checkById['d-shoulders'];
  assert.equal(formatValue(c, 6.2), '6° open'); assert.equal(formatValue(c, -3.4), '3° closed'); assert.equal(formatValue(c, 0.3), 'Square');
  assert.equal(formatRange(c), 'within 4° of parallel');
});
test('every check is complete', () => {
  for (const c of CHECKS) {
    for (const k of ['id', 'view', 'position', 'label', 'unit', 'range', 'margin', 'cap', 'weight', 'family', 'source', 'joints', 'value', 'about', 'good', 'low']) assert.ok(c[k] !== undefined, `${c.id} ${k}`);
    assert.ok(E.POSITIONS.includes(c.position), c.id);
  }
});

// ───────────── trends ─────────────
const fake = (day, id, v, view = 'face') => ({ id: `${day}-${v}-${Math.random()}`, date: Date.UTC(2026, 11, day, 18), view, priorities: [id], results: [{ id, value: v, level: 'high', status: 'good' }], tempo: { ratio: 3.4, level: 'medium' } });
test('trends: getting closer to the target counts as better', () => {
  const id = 'f-topsway', bad = [1, 2, 3, 4].map((d) => fake(d, id, -4.5)), good = [17, 18, 19].map((d) => fake(d, id, -1));
  const ch = T.changes([...bad, ...good], 'face');
  assert.equal(ch.find((c) => c.id === id).verdict, 'better');
  const ch2 = T.changes([...good.map((s) => ({ ...s, date: s.date - 20 * 864e5 })), ...bad.map((s) => ({ ...s, date: s.date + 16 * 864e5 }))], 'face');
  assert.equal(ch2.find((c) => c.id === id).verdict, 'worse');
});
test('trends: moving around inside the target is steady', () => {
  const id = 'f-topsway', a = [1, 2, 3].map((d) => fake(d, id, -2)), b = [17, 18, 19].map((d) => fake(d, id, 0.5));
  assert.equal(T.changes([...a, ...b], 'face')[0].verdict, 'steady');
});
test('trends: daily grouping and low-confidence readings', () => {
  const id = 'f-topsway', s = [fake(5, id, -1), fake(5, id, -3), fake(6, id, 0)];
  s.push({ ...fake(6, id, 9), results: [{ id, value: 9, level: 'low', status: 'issue' }] });
  const d = T.byDay(T.readings(s, id));
  assert.equal(d.length, 2); assert.equal(d[0].median, -2); assert.equal(d[1].n, 1);
});
test('session summary', () => {
  const s = [fake(5, 'f-topsway', -4), fake(5, 'f-topsway', -5), fake(5, 'f-sway', -4)];
  const sum = T.sessionSummary(s);
  assert.equal(sum.top[0].id, 'f-topsway'); assert.equal(sum.top[0].n, 2); assert.equal(sum.tempo.median, 3.4);
});

test('what to work on: frequent, big, early misses rank first; one per family; drivers kept apart', () => {
  const sw = (day, rs, club) => ({ id: `w${day}-${Math.random()}`, date: Date.UTC(2026, 11, day, 18), view: 'dtl', club, priorities: [], results: rs.map(([id, status, severity, side, value]) => ({ id, value, level: 'high', status, severity, side })) });
  const swings = [];
  for (let d = 1; d <= 8; d++) swings.push(sw(d, [
    ['d-early', 'issue', 2, 'low', -3],                                  // every swing, far off
    ['d-downthrust', d % 2 ? 'work' : 'good', 0.6, 'low', -2],         // same family as early extension
    ['d-knee', d <= 2 ? 'work' : 'good', 0.5, 'high', 45],              // rare and small
    ['d-ott', 'good', 0, null, 0],
  ]));
  swings.push(sw(9, [['d-ott', 'issue', 2.5, 'high', 4]], 'driver'));
  const f = T.focus(swings, { club: 'iron' });
  assert.equal(f.items[0].id, 'd-early');
  assert.equal(f.items[0].misses, 8); assert.equal(f.items[0].side, 'low');
  assert.ok(!f.items.some((it) => it.id === 'd-downthrust'), 'one per family');
  assert.ok(!f.items.some((it) => it.id === 'd-ott'), 'driver swings stay out of the iron list');
  assert.equal(f.items.find((it) => it.id === 'd-knee').trend, 'better');
  assert.equal(T.focus(swings, { club: 'driver' }).items.length, 0, 'one driver swing is not enough');
});

test('swing summary: phases, the loop pattern, early extension, uncertain checks left out', () => {
  const r = (id, position, status, side = null, level = 'high') => ({ id, position, status, side, level, severity: status === 'issue' ? 2 : status === 'work' ? 0.6 : 0 });
  const swing = { view: 'dtl', club: 'iron', priorities: ['d-early'], tempo: { ratio: 3.1, level: 'medium' }, results: [
    r('d-bend', 'address', 'good'), r('d-knee', 'address', 'good'), r('d-takehands', 'takeaway', 'work', 'high'),
    r('d-topplane', 'top', 'issue', 'high'), r('d-ott', 'downswing', 'good'), r('d-early', 'impact', 'issue', 'high'),
    r('d-balance', 'finish', 'issue', 'low', 'low'),
  ] };
  const st = swingStory(swing);
  assert.deepEqual(st.phases.map((p) => p.title), ['Setup', 'Going back', 'Coming down']);
  assert.ok(st.phases[0].good.includes('forward bend'));
  assert.ok(st.links.some((t) => t.includes('loop')), 'out and up, then inside');
  assert.ok(st.links.some((t) => t.includes('stand up')), 'early extension');
  assert.ok(st.links.some((t) => t.includes('tour range')));
  assert.equal(st.first.label, 'Early extension at impact');
  assert.equal(st.unsure, 1);
  assert.equal(swingStory({ view: 'face', results: [r('f-sway', 'backswing', 'good')], priorities: [] }).headline, 'A clean swing by every check SwingLab could read.');
});

test('swing narrative uses golf terms and skips what it couldn’t read', () => {
  const r = (id, position, status, side = null) => ({ id, position, status, side, level: 'high', severity: 1 });
  const loop = swingNarrative({ view: 'dtl', results: [r('d-takehands', 'takeaway', 'work', 'high'), r('d-topplane', 'top', 'issue', 'high'), r('d-ott', 'downswing', 'good'), r('d-early', 'impact', 'issue', 'high')] }).join(' ');
  for (const w of ['hands push out', 'steep', 'drop your hands', 'loop', 'early extension']) assert.ok(loop.includes(w), w);
  assert.ok(!loop.includes('set up'), 'no setup readings, no setup sentence');
  const ott = swingNarrative({ view: 'dtl', results: [r('d-takehands', 'takeaway', 'work', 'low'), r('d-ott', 'downswing', 'issue', 'high')] }).join(' ');
  for (const w of ['pull inside', 'over the top', 'out-to-in']) assert.ok(ott.includes(w), w);
  const face = swingNarrative({ view: 'face', results: [r('f-sway', 'backswing', 'issue', 'low'), r('f-impacthip', 'impact', 'work', 'low'), r('f-impactarm', 'impact', 'work', 'low')] }).join(' ');
  for (const w of ['sway', 'hang back', 'chicken wing']) assert.ok(face.includes(w), w);
});

// ───────────── storage ─────────────
test('poses survive being packed for storage', () => {
  const { frames } = simulate({ view: 'face', fps: 30, lead: 0.2, tail: 0 });
  const back = unpackTrack(packTrack(frames.slice(0, 5)));
  assert.equal(back.length, 5);
  assert.ok(Math.abs(back[3].p[7][0] - frames[3].p[7][0]) < 1e-6 && Math.abs(back[3].w[9][2] - frames[3].w[9][2]) < 1e-6);
});

test('small in the picture but well tracked: analyzed, with a note', () => {
  const { r } = run({ view: 'dtl', scale: 0.13, noise: 0.0005 });
  assert.ok(r.ok, JSON.stringify(r.problems));
  assert.ok(r.problems.some((p) => p.code === 'small'));
  assert.ok(r.detect.size > 0.09 && r.detect.size < 0.13);
});
test('small and poorly tracked: refused', () => {
  const { r } = run({ view: 'face', scale: 0.13, hide: () => 0.45 });
  assert.equal(r.ok, false);
  assert.ok(r.problems.some((p) => p.code === 'tooFar'));
});

test('teeing up and standing around in the clip don’t hide the swing, from either angle', () => {
  for (const view of ['dtl', 'face']) {
    const { frames } = simulate({ view, fps: 60, lead: 6, tail: 4, noise: 0.001 });
    // Before the swing: standing with arms hanging, then bent down at the tee with hands at the ground. After: walking off.
    const edited = frames.map((f) => {
      const t = f.t - 6, dy = t < -3.5 ? 0.035 : t < -1.2 ? 0.13 : t < -0.6 ? 0 : t > 2.6 ? 0.035 : 0;
      return dy ? { ...f, p: f.p.map((q, j) => ([5, 6, 7, 8].includes(j) ? [q[0], q[1] + dy, q[2]] : q)) } : f;
    });
    // The first look is never coarser than 8 pictures a second, and can start on any of them.
    for (const step of [4, 7]) for (let from = 0; from < step; from++) assert.equal(E.findSwings(edited.filter((_, i) => i % step === from)).length, 1, `${view}, every ${step} frames from ${from}`);
  }
});
test('a long range clip with one swing in it', () => {
  const { frames } = simulate({ view: 'face', fps: 30, lead: 25, tail: 12 });
  const coarse = frames.filter((_, i) => i % 4 === 0); // about 8 a second, like the first look on a long clip
  assert.equal(E.findSwings(coarse).length, 1);
});

// ───────────── alignment stick ─────────────
// A phone held upright 1.1 m off the ground, looking level, with the main lens. Ground points projected exactly.
const camera = (X, Z, width = 9 / 16, h = 1.1) => [width / 2 + (E.FOCAL * X) / Z, 0.5 + (E.FOCAL * h) / Z];
const stickAt = (yawDeg, side = 0.35) => {
  const a = yawDeg * Math.PI / 180, p0 = [side, 2.2], p1 = [side + Math.sin(a) * 1.6, 2.2 + Math.cos(a) * 1.6];
  return { a: camera(...p0), b: camera(...p1) };
};
test('alignment stick angle from two taps', () => {
  // Lateral drift toward the ball side (+x for a right-hander) points right of the line: closed, negative.
  for (const yaw of [-8, -3, 0, 4, 10]) {
    assert.ok(Math.abs(E.stickAim(stickAt(yaw)) + yaw) < 0.3, `yaw ${yaw} read ${E.stickAim(stickAt(yaw))}`);
    assert.ok(Math.abs(E.stickAim(stickAt(yaw), { hand: 'left' }) - yaw) < 0.3, 'mirrored for left-handers');
  }
  const s = stickAt(5); assert.equal(E.stickAim({ a: s.b, b: s.a }).toFixed(3), E.stickAim(s).toFixed(3), 'tap order doesn’t matter');
  assert.ok(Number.isNaN(E.stickAim({ a: [0.2, 0.8], b: [0.4, 0.805] })), 'flat line refused');
  assert.ok(Number.isNaN(E.stickAim(null)));
});
test('alignment is measured against the stick when one is marked', () => {
  const { frames, width } = simulate({ view: 'dtl' });
  const plain = E.analyze(frames, { view: 'dtl', hand: 'right', heightIn: 70, width, srcFps: 240, luma: 120 });
  const stick = stickAt(-6); // the stick points 6° right of the camera line, i.e. reads 6° "open" from the camera
  const withStick = E.analyze(frames, { view: 'dtl', hand: 'right', heightIn: 70, width, srcFps: 240, luma: 120, stick });
  for (const id of ['d-feet', 'd-shoulders']) {
    const diff = value(withStick, id) - value(plain, id);
    assert.ok(Math.abs(diff + E.stickAim(stick)) < 0.01, `${id} shifted by ${diff}`);
  }
  assert.equal(value(withStick, 'd-takehands'), value(plain, 'd-takehands'), 'nothing else changes');
});

test('every drill has a picture, for both hands', async () => {
  const { drillSVG } = await import('../drawings.js');
  for (const c of CHECKS) for (const d of [...(c.lowDrills || []), ...(c.highDrills || [])]) {
    for (const hand of ['right', 'left']) {
      const svg = drillSVG(d.key, hand);
      assert.ok(svg.startsWith('<svg') && !/NaN|undefined/.test(svg), `${d.key} ${hand}`);
    }
  }
});

test('club guide: plane zone and textbook club', () => {
  for (const view of ['face', 'dtl']) for (const hand of ['right', 'left']) {
    const { r } = run({ view, hand });
    const s = hand === 'left' ? -1 : 1;
    for (const p of E.POSITIONS) {
      const g = E.clubGuide({ track: r.track, pos: r.pos, view, hand, heightIn: 70, index: r.pos[p] });
      assert.equal(g.position, p);
      if (p === 'finish') { assert.equal(g.club, null); continue; }
      assert.ok(g.club.to.every(Number.isFinite), `${view} ${hand} ${p}`);
    }
    const g0 = E.clubGuide({ track: r.track, pos: r.pos, view, hand, heightIn: 70, index: r.pos.address });
    const H = r.track[r.pos.address];
    if (view === 'dtl') {
      assert.ok(s * (g0.ball[0] - g0.club.from[0]) > 0, 'ball is out in front of the hands');
      assert.ok(g0.zone && g0.zone.every((q) => q.every(Number.isFinite)));
      // The top edge of the zone (through the trail shoulder) is steeper than the shaft line.
      const ang = (q) => Math.atan2(g0.ball[1] - q[1], s * (g0.ball[0] - q[0]));
      assert.ok(ang(g0.zone[2]) > ang(g0.zone[1]));
    } else assert.equal(g0.zone, null);
    // At the takeaway face-on, the club points away from the target.
    const gt = E.clubGuide({ track: r.track, pos: r.pos, view, hand, heightIn: 70, index: r.pos.takeaway });
    if (view === 'face') assert.ok(s * (gt.club.to[0] - gt.club.from[0]) < 0);
    // Down the line it points at the camera: the clubhead is level with the hands and just outside them, toe up.
    else for (const p of ['takeaway', 'follow']) {
      const { club } = E.clubGuide({ track: r.track, pos: r.pos, view, hand, heightIn: 70, index: r.pos[p] }), inch = (0.491 * 70) / E.legLength(r.track), out = s * (club.to[0] - club.from[0]) * inch;
      assert.ok(Math.abs(club.to[1] - club.from[1]) * inch < 0.5 && out > 0 && out < 3, `${p} ${hand} ${out}`); assert.ok(club.toe[1] < -0.5 && s * club.toe[0] > 0);
    }
  }
  const { r } = run({ view: 'face' });
  assert.equal(E.clubGuide({ track: r.track, pos: r.pos, view: 'face', heightIn: 70, index: r.pos.address + 5 }).club, null, 'between positions: no club');
});
