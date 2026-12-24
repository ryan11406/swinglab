// Tests for the takeaway and downswing hand checks, finding the club at P2, drills, framing help, warm-ups and reminders.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from './sim.js';
import { golferAt, TRUE_TIMES, project } from '../body.js';
import { modelFor, levelMoment, guideFor } from '../model.js';
import * as E from '../engine.js';
import * as T from '../trends.js';
import { CHECKS, checkById, formatValue, formatRange } from '../checks.js';
import { spokenCall, drillResult, drillStep, framing, phoneTilt, FramingHelp, TOPICS, muted } from '../coach.js';
import { findShafts, shaftAtP2, levelTime, spotBall, insideAngle, clock } from '../clubfind.js';
import { swingNarrative } from '../story.js';
import { backupDue } from '../store.js';

const bump = (a, b, v) => (t) => (t < a || t > b ? 0 : v * Math.sin(((t - a) / (b - a)) * Math.PI));
const swing = (o = {}, extra = {}) => {
  const view = o.view || 'dtl', fps = o.fps || 60, { frames, width } = simulate({ view, noise: 0.002, ...o, fps });
  return E.analyze(frames, { view, hand: o.hand || 'right', heightIn: 70, width, srcFps: fps, luma: 120, ...extra });
};
const FILMED = { scale: 0.26, dist: 3 }; // about 10 ft away on an iPhone's 1× lens, which is how big a golfer then looks
const get = (r, id) => r.results.find((q) => q.id === id);

// ───────────── hands at chest height ─────────────
test('hands past the chest only shows on a swing that does it, at both frame rates and for both hands', () => {
  for (const fps of [60, 240]) for (const hand of ['right', 'left']) for (let k = 0; k < 8; k++) {
    const good = get(swing({ fps, hand, seed: 3 + k * 7 }), 'd-chesthands'), bad = get(swing({ fps, hand, seed: 3 + k * 7, change: { across: bump(0.86, 1.14, -0.4) } }), 'd-chesthands');
    assert.equal(good.status, 'good'); assert.equal(good.quiet, true, 'kept off the screen');
    assert.equal(bad.status, 'issue', `${bad.value}`); assert.ok(!bad.quiet || bad.under === 'd-ott', 'shown, unless Over the top already says it');
  }
});
test('it reads the same at 60 and 240 frames a second, because it’s worked out between frames', () => {
  const v = (fps) => get(swing({ fps, noise: 0, change: { across: bump(0.86, 1.14, -0.3) } }), 'd-chesthands').value;
  assert.ok(Math.abs(v(60) - v(240)) < 1, `${v(60)} ${v(240)}`);
});
test('quiet checks stay out of the list, the ranking and the summary, and hands well behind the line are never a fault', () => {
  const r = swing(); assert.ok(!E.shown(r).some((q) => q.id === 'd-chesthands')); assert.ok(!r.priorities.includes('d-chesthands'));
  assert.equal(E.judge(-40, [-12, 1.5], 2.5, true).status, 'good');
});

test('the model golfer’s hands are where good players’ are: near the spine line going back and coming down', () => {
  const past = (t) => { const g = golferAt(t), m = (a, b) => [(g[a][2] + g[b][2]) / 2, (g[a][1] + g[b][1]) / 2], h = m('hipL', 'hipT'), c = m('shL', 'shT'), w = g.wrL; return (w[2] - (h[0] + ((c[0] - h[0]) * (w[1] - h[1])) / (c[1] - h[1]))) * 39.37; };
  assert.ok(Math.abs(past(TRUE_TIMES.backswing)) < 3.5, `${past(TRUE_TIMES.backswing)}`); assert.ok(past(TRUE_TIMES.downswing) < 2.5 && past(TRUE_TIMES.downswing) > -7, `${past(TRUE_TIMES.downswing)}`);
  const g = golferAt(TRUE_TIMES.backswing), toe = (g.wrL[2] - g.toL[2]) * 39.37; assert.ok(toe < -1 && toe > -5, `over the balls of the feet: ${toe}`);
});
test('hands well out from the body at lead-arm-level going back are flagged', () => {
  assert.equal(get(swing(), 'd-backplane').status, 'good'); assert.equal(get(swing({ change: { across: bump(0.3, 0.8, -0.7) } }), 'd-backplane').side, 'high');
});

// ───────────── takeaway ─────────────
test('takeaway: hands out and hands lifting are told apart', () => {
  const ok = swing(), out = swing({ change: { plane: bump(0, 0.6, 22) } }), up = swing({ change: { ext: bump(0, 0.55, -0.25) } });
  for (const id of ['d-takehands', 'd-takelift']) assert.equal(get(ok, id).status, 'good', id);
  assert.notEqual(get(out, 'd-takehands').status, 'good'); assert.equal(get(out, 'd-takelift').status, 'good');
  assert.notEqual(get(up, 'd-takelift').status, 'good'); assert.equal(get(up, 'd-takehands').status, 'good');
});
test('lifting reads about the same from either angle', () => {
  const a = get(swing({ fps: 240 }), 'd-takelift').value, b = get(swing({ view: 'face', fps: 240 }), 'f-takelift').value;
  assert.ok(Math.abs(a - b) < 9, `${a} ${b}`);
  assert.notEqual(get(swing({ view: 'face', change: { ext: bump(0, 0.55, -0.25) } }), 'f-takelift').status, 'good');
});

// ───────────── the club at P2 ─────────────
// A drawn takeaway: grass, a body, a mat edge and a stick that stay put, and a shaft that sweeps up through level.
let sd = 5; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
const drawn = ({ inside = 0, away = -1, gap = 0, steps = [-55, -40, -26, -13, 0, 13, 26, 40, 55] } = {}) => {
  const W = 574, H = 252, per = 7, hands = [287, 126]; // negative inside: out toward the ball. gap: how far short of the real hands the tracked ones are
  return steps.map((up) => {
    const data = new Uint8ClampedArray(W * H * 4), L = 32 * per * Math.sin((inside * Math.PI) / 180), rise = Math.abs(L), a = (up * Math.PI) / 180;
    const g = [hands[0] - away * gap * per * (inside < 0 ? 1 : -1), hands[1] + 3 * per], tip = [g[0] + away * L * Math.cos(a), g[1] - rise * Math.sin(a)];
    const near = (x, y, p, q, w) => { const dx = q[0] - p[0], dy = q[1] - p[1], k = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - p[0] - k * dx, y - p[1] - k * dy) < w; };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let c = [96, 140, 80];
      if (near(x, y, [hands[0] + away * 60, 20], [hands[0] + away * 75, 235], 38)) c = [120, 122, 124]; // shorts and legs
      if (y > 225 && y < 229) c = [215, 215, 205]; // a stick on the ground, always there
      if (near(x, y, [hands[0] + away * 8, 0], hands, 10)) c = [200, 150, 120]; // forearm
      if (inside && near(x, y, g, tip, 1.6)) c = [205, 205, 202];
      const n = (rnd() - 0.5) * 10, i = (y * W + x) * 4; data[i] = c[0] + n; data[i + 1] = c[1] + n; data[i + 2] = c[2] + n; data[i + 3] = 255;
    }
    return { img: { data, width: W, height: H }, hands };
  });
};
test('a club well inside is found and measured, for both hands', () => {
  for (const away of [-1, 1]) for (const inside of [25, 34, 45]) {
    const p = shaftAtP2(findShafts(drawn({ inside, away }), { away }));
    assert.ok(p, `${inside}° found`); assert.ok(p.side === 1 && Math.abs(insideAngle(p.length) - inside) < 7, `${inside}° read ${insideAngle(p.length)}`);
    assert.ok(Math.abs(p.angle) < 8, 'the frame where the shaft is level');
  }
});
test('a club well outside is found too, even when the tracked hands are several inches short of the real ones', () => {
  for (const away of [-1, 1]) for (const gap of [0, 6]) for (const inside of [-35, -60]) {
    const p = shaftAtP2(findShafts(drawn({ inside, away, gap }), { away }));
    assert.ok(p, `${inside}° found, gap ${gap}`); assert.equal(p.side, -1); assert.ok(insideAngle(-p.length) < -24, `${inside}° read ${insideAngle(-p.length)}`);
  }
});
test('on line, nearly on line or no club: nothing is claimed', () => {
  for (const inside of [0, 4, 9]) for (let k = 0; k < 4; k++) assert.equal(shaftAtP2(findShafts(drawn({ inside }))), null, `${inside}°`);
});
// On line, the shaft only shows on the way down to level and on the way up from it, always short side to side.
const online = ({ away = -1, late = 0, blind = 15, club = true } = {}) => {
  const W = 574, H = 476, per = 7, hands = [266, 238], ups = [...Array(16).keys()].map((k) => -52 + 7.5 * (k + late));
  const frames = ups.map((up) => {
    const data = new Uint8ClampedArray(W * H * 4), v = 32 * per * Math.sin((up * Math.PI) / 180), side = up < 0 ? -away * Math.abs(v) * 0.75 : away * Math.abs(v) * 0.72, tip = [hands[0] + side, hands[1] - v];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let c = [96, 140, 80]; if (Math.abs(x - (hands[0] + away * 90)) < 45) c = [120, 122, 124];
      if (club && Math.abs(up) > blind) { const dx = tip[0] - hands[0], dy = tip[1] - hands[1], k = Math.max(0, Math.min(1, ((x - hands[0]) * dx + (y - hands[1]) * dy) / (dx * dx + dy * dy))); if (Math.hypot(x - hands[0] - k * dx, y - hands[1] - k * dy) < 1.8) c = [50, 50, 55]; }
      const n = (rnd() - 0.5) * 10, i = (y * W + x) * 4; data[i] = c[0] + n; data[i + 1] = c[1] + n; data[i + 2] = c[2] + n; data[i + 3] = 255;
    }
    return { img: { data, width: W, height: H }, hands };
  });
  return { frames, times: ups.map((_, k) => k / 60), level: (52 / 7.5 - late) / 60 };
};
test('an on-line club is timed from the frames either side of level, for both hands', () => {
  for (const away of [-1, 1]) for (const late of [0, 0.5]) {
    const { frames, times, level } = online({ away, late }), t = levelTime(findShafts(frames, { away, wide: true }), times);
    assert.ok(t !== null && Math.abs(t - level) < 1.2 / 60, `${t} against ${level}`);
    assert.equal(shaftAtP2(findShafts(frames, { away })), null, 'and it isn’t called inside or outside');
  }
});
test('with no club to see, the takeaway isn’t timed', () => {
  const { frames, times } = online(); assert.equal(levelTime(findShafts(frames, { wide: true }), times.map((q) => q / 4)), null, 'a club can’t turn that fast');
  for (let k = 0; k < 3; k++) { const { frames, times } = online({ club: false }); assert.equal(levelTime(findShafts(frames, { wide: true }), times), null); }
  assert.equal(levelTime([null, null, null, null, null], [0, 1, 2, 3, 4]), null);
});
// A slow shutter at night: the club smears into a fan, and only the part by the hands is still a thin line.
const smeared = ({ out = 30, away = -1, speed = 6.6 } = {}) => {
  const W = 574, H = 476, per = 7, hands = [266, 238], g = [hands[0], hands[1] + 24];
  return [...Array(15).keys()].map((k) => {
    const lit = new Float32Array(W * H), N = 9, L = 32 * per;
    for (let q = 0; q < N; q++) {
      const e = ((k - 7 + q / (N - 1) - 0.5) * speed * Math.PI) / 180, tip = [g[0] - away * L * Math.cos(e) * Math.sin((out * Math.PI) / 180), g[1] - L * Math.sin(e)], dx = tip[0] - g[0], dy = tip[1] - g[1], x0 = Math.min(g[0], tip[0]) - 14, x1 = Math.max(g[0], tip[0]) + 14;
      for (let y = Math.max(0, Math.min(g[1], tip[1]) - 18 | 0); y < Math.min(H, Math.max(g[1], tip[1]) + 18); y++) for (let x = Math.max(0, x0 | 0); x < Math.min(W, x1); x++) {
        const u = Math.max(0, Math.min(1, ((x - g[0]) * dx + (y - g[1]) * dy) / (dx * dx + dy * dy))); if (Math.hypot(x - g[0] - u * dx, y - g[1] - u * dy) < 1.8 || Math.hypot(x - tip[0], (y - tip[1]) / 1.5) < 10) lit[y * W + x] += 1 / N;
      }
    }
    const data = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < W * H; i++) { const x = i % W, y = (i / W) | 0, legs = Math.abs(x - hands[0] - away * 90) < 45, v = (legs ? 95 : y > 390 ? 80 : 16) * (1 - lit[i]) + 150 * lit[i] + (rnd() - 0.5) * 6; data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v; data[i * 4 + 3] = 255; }
    return { img: { data, width: W, height: H }, hands };
  });
};
test('a club smeared by a slow shutter is followed to its head, so further outside always reads further outside', () => {
  for (const away of [-1, 1]) {
    const read = [23, 31, 43].map((out) => { const p = shaftAtP2(findShafts(smeared({ out, away }), { away })); assert.ok(p, `${out}° found`); assert.equal(p.side, -1); return insideAngle(p.length); });
    [23, 31, 43].forEach((out, k) => assert.ok(Math.abs(read[k] - out) < 7, `${out}° read ${read[k].toFixed(0)}`)); assert.ok(read[0] < read[1] && read[1] < read[2], read.join());
  }
});
test('a club is only cut off when it really ends at the side of the picture', () => {
  for (const hand of ['right', 'left']) for (const width of [9 / 16, 3 / 4, 16 / 9]) {
    const r = swing({ hand, ...FILMED }), inch = E.makeContext(r.track, r.pos, { view: 'dtl', hand, width }).inch, i = r.pos.takeaway, s = hand === 'left' ? -1 : 1, P = r.track[i].p, w = P[E.roles(hand).LWr];
    // the clubhead so many inches outside the hands, drawn where that is in the picture
    const at = (out) => ({ i, from: [w[0], w[1]], to: [w[0] + (s * out) / inch, w[1]], inches: -out }), read = (shaft, wide) => E.measure(r.track, r.pos, { view: 'dtl', hand, heightIn: 70, width: wide, shaft }).results.find((q) => q.id === 'd-p2club');
    for (const out of [6, 10, 14]) {
      const c = at(out), room = Math.min(c.to[0], width - c.to[0]) * inch; if (room < 6) continue; // no space for it in this shape of picture
      const q = read(c, width); assert.equal(E.clubCut(c, width, inch), false); assert.ok(q && q.status === 'good' && !q.quiet, `${hand} ${width.toFixed(2)} ${out} in: read and shown`);
    }
    if (hand === 'right') { // the same swing in a picture that stops at the head
      const good = at(14), bad = at(35); assert.equal(read(good, good.to[0] + 2 / inch), undefined, 'cut off: never good'); assert.equal(read(bad, bad.to[0] + 2 / inch).status, 'issue', 'already a miss');
      assert.equal(read({ ...good, by: 'you' }, good.to[0] + 2 / inch).status, 'good', 'your own mark is taken as the head');
    }
  }
});
test('the club’s angle is right from real filming distances, both hands, though its head is nearer the phone than the hands are', () => {
  const g = golferAt(TRUE_TIMES.takeaway).wrL, IN = 39.37, miss = [], flat = [];
  for (const hand of ['right', 'left']) for (const lens of [0.72, 0.83]) for (const ft of [8, 10, 14]) {
    const dist = (ft * 12) / IN, scale = lens / dist, eye = 0.85, aside = 0.35, s = hand === 'left' ? -1 : 1, r = swing({ hand, dist, scale }), width = 9 / 16;
    const seen = ([x, y, z]) => { const k = dist / (dist + x); return [width / 2 + s * (z - aside) * k * scale, 0.92 + (-eye + (-y + eye) * k) * scale]; };
    const c = E.makeContext(r.track, r.pos, { view: 'dtl', hand, heightIn: 70, width });
    for (let t = -30; t <= 40; t += 10) { // t: how far outside it really points
      const L = 32 / IN, a = seen(g), b = seen([g[0] - L * Math.cos((t * Math.PI) / 180), g[1], g[2] + L * Math.sin((t * Math.PI) / 180)]), inches = -(b[0] - a[0]) * s * c.inch;
      miss.push(Math.abs(insideAngle(inches, 'iron', c.phoneAway) + t)); flat.push(Math.abs(insideAngle(inches) + t));
    }
  }
  const mean = (xs) => xs.reduce((a, b) => a + b) / xs.length;
  assert.ok(Math.max(...miss) < 9, `worst ${Math.max(...miss)}`); assert.ok(mean(miss) < 4, `average ${mean(miss)}`); assert.ok(mean(miss) < mean(flat) / 3, 'far better than taking the head to be as far away as the hands');
});
test('two swings that say the same clock time are never judged differently', () => {
  const c = checkById['d-p2club'], seen = new Map();
  for (let a = -89; a < 89; a += 0.5) { const t = clock(a), good = E.judge(a, c.range, c.margin).status === 'good'; if (!seen.has(t)) seen.set(t, good); assert.equal(seen.get(t), good, `${t} at ${a}`); }
  assert.deepEqual([...seen].filter(([, good]) => good).map(([t]) => t), ['2:30', '3:00', '3:30']);
  const near = get(swing({}, { shaft: { i: 1, inches: -10 } }), 'd-p2club'); assert.deepEqual([near.status, near.quiet], ['good', true], 'an old find with no ends to draw stays off the list');
});
test('one stray line in a single frame isn’t a club', () => {
  for (const inside of [34, -50]) { const f = drawn({ inside: 0 }), one = drawn({ inside }); f[4] = one[4]; assert.equal(shaftAtP2(findShafts(f)), null); }
});
test('the takeaway moves to where the shaft is level, unless you set it, and stays in order', () => {
  const r = swing(), n = r.track.length, i = r.pos.takeaway - 3;
  assert.equal(E.atShaft(r.pos, { i }, n).takeaway, i); assert.equal(E.atShaft(r.pos, { i }, n, { takeaway: true }).takeaway, r.pos.takeaway);
  assert.equal(E.atShaft(r.pos, { none: true }, n), r.pos); assert.equal(E.atShaft(r.pos, { i: r.pos.top }, n), r.pos, 'out of order: left alone');
  assert.equal(E.atShaft(r.pos, null, n), r.pos);
});
test('hands that keep going out after an early takeaway are still caught, and the number doesn’t depend on that frame', () => {
  const r = swing({ change: { plane: bump(0, 0.6, 25) } }), o = { view: 'dtl', hand: 'right', heightIn: 70, width: 9 / 16, realFps: 60 };
  const early = E.measure(r.track, { ...r.pos, takeaway: r.pos.address + 5 }, o), a = get(r, 'd-takehands'), b = get(early, 'd-takehands');
  assert.equal(b.status, 'issue', `${b.value}`); assert.ok(Math.abs(a.value - b.value) < 1, `${a.value} ${b.value}`); assert.ok(b.i > r.pos.address + 5, 'points at the frame where they’re out');
  const ok = swing(); assert.equal(get(ok, 'd-takehands').status, 'good'); assert.equal(get(ok, 'd-takehands').i, ok.pos.takeaway);
});
test('misses past the top three are listed, never dropped or repeated', () => {
  const ids = ['d-ott', 'd-early', 'd-takehands', 'd-p2club', 'd-topposture', 'd-path', 'd-balance'];
  const results = CHECKS.filter((c) => c.view === 'dtl').map((c) => ({ id: c.id, position: c.position, value: 0, conf: 0.6, level: 'medium', status: ids.includes(c.id) ? 'issue' : 'good', severity: ids.includes(c.id) ? 2 : 0, side: 'high' }));
  const s = { results, priorities: E.rank(results) }, rest = E.others(s);
  assert.equal(s.priorities.length, 3); assert.equal(rest.length, 3, 'one per fault: over the top is listed once');
  assert.equal(new Set([...s.priorities, ...rest]).size, 6); assert.ok([...s.priorities, ...rest].includes('d-takehands'));
});
test('the club line starts at the grip, not the wrist, for a mark and for a shaft that was seen, with either hand', () => {
  // Measured on a real takeaway: the hands on the grip are about 3.5 in on from the wrist the tracker marks.
  for (const hand of ['right', 'left']) {
    const R = E.roles(hand), s = hand === 'left' ? -1 : 1, per = 0.01, p = Array.from({ length: 19 }, () => [0.3, 0.5, 0.9]); p[R.LWr] = [0.3, 0.5, 0.2]; p[R.TWr] = [0.3, 0.5, 0.9]; p[R.TEl] = [0.3 - s * 0.03, 0.42, 0.9];
    const n = Math.hypot(0.03, 0.08), grip = [0.3 + (s * 0.03 * 0.035) / n, 0.5 + (0.08 * 0.035) / n], to = [0.3 + s * 0.15, 0.53];
    const mine = E.clubFrom(p, { from: [0.3, 0.5], to, by: 'you' }, per, hand);
    assert.ok(Math.hypot(mine.from[0] - grip[0], mine.from[1] - grip[1]) < 1e-9); assert.ok(Math.abs(mine.inches - (-15 + (0.03 * 3.5) / n)) < 1e-6, `${mine.inches}`);
    const seen = E.clubFrom(p, { from: [0.3 + s * 0.055, 0.53], to, inches: -15 }, per, hand); // picked up 5 in out from the hands
    assert.ok(Math.abs(seen.from[0] - grip[0]) < 0.001 && seen.from[1] === 0.53, 'carried back along the shaft'); assert.ok(Math.abs(seen.inches - mine.inches) < 0.1);
    const off = { from: [0.3 + s * 0.12, 0.53], to: [0.3 + s * 0.35, 0.53], inches: -27 }, far = E.clubFrom(p, off, per, hand); assert.deepEqual([far.from, far.inches], [off.from, -27], 'the tracked hands were wrong: left as found');
  }
  assert.equal(E.clubFrom(null, { to: [0, 0], from: [0, 0] }, 0.01), null); assert.equal(E.clubFrom([], { none: true }, 0.01), null);
});
test('the club check: clock times, only shown when it’s clearly off, and not seen isn’t a reading', () => {
  assert.deepEqual([0, 15, 30, 44, -30, -76, -90].map(clock), ['3:00', '3:30', '4:00', '4:30', '2:00', '12:30', '12:00']);
  const c = checkById['d-p2club']; assert.equal(formatValue(c, 31), '4:00'); assert.equal(formatRange(c), '2:30 to 3:30'); assert.equal(E.judge(-10, c.range, c.margin).status, 'good', 'just outside the hands is fine'); assert.equal(E.judge(-30, c.range, c.margin).status, 'work', '2:00 is a little too far');
  const out = get(swing(FILMED, { shaft: { i: 1, inches: -36 } }), 'd-p2club'); assert.deepEqual([out.status, out.side, out.quiet], ['issue', 'low', undefined]);
  assert.equal(get(swing(), 'd-p2club'), undefined, 'never looked');
  const bad = get(swing(FILMED, { shaft: { i: 1, inches: 31 } }), 'd-p2club'), none = get(swing({}, { shaft: { none: true, i: 1 } }), 'd-p2club');
  assert.equal(get(swing({}, { shaft: { none: true } }), 'd-p2club'), undefined, 'never picked out: no reading, and never counted as good');
  assert.equal(bad.status, 'issue'); assert.equal(bad.quiet, undefined);
  assert.ok(none.quiet && none.unseen);
  const sw = (r, k) => ({ id: `${k}`, date: k, view: 'dtl', results: [r] });
  assert.equal(T.readings([sw(bad, 1), sw(none, 2)], 'd-p2club').length, 1, 'no made-up number in Trends');
  assert.equal(T.focus([sw(bad, 1), sw(none, 2), sw(none, 3)]).items[0].n, 3, 'but it counts as a swing that didn’t miss');
  assert.equal(get(swing({}, { shaft: { i: 1, inches: 2, by: 'you' } }), 'd-p2club').quiet, undefined, 'your own mark is always shown');
});
test('the summary never calls hands moving out an outside takeaway, and names the club only when it was seen', () => {
  const r = (id, side) => ({ id, position: 'takeaway', status: 'issue', side, level: 'high', severity: 2 });
  const hands = swingNarrative({ view: 'dtl', results: [r('d-takehands', 'high')] }).join(' '), club = swingNarrative({ view: 'dtl', results: [r('d-takehands', 'high'), r('d-p2club', 'high')] }).join(' ');
  assert.ok(!/outside takeaway|inside/.test(hands)); assert.ok(/too far inside/.test(club));
});

// ───────────── what gets said ─────────────
const reads = (off = {}) => CHECKS.filter((c) => c.view === 'dtl').map((c) => ({ id: c.id, position: c.position, value: 0, conf: 0.6, level: 'medium', status: off[c.id] ? 'issue' : 'good', severity: off[c.id] ? 2 : 0, side: off[c.id] ? 'high' : null }));
test('new checks are shown but not spoken until they’re switched on, and block "Good swing"', () => {
  for (const id of ['d-p2club', 'd-takelift', 'd-chesthands']) {
    const q = spokenCall({ view: 'dtl', results: reads({ [id]: 1 }) });
    assert.equal(q.kind, 'quiet', id); assert.deepEqual(q.held, [id]);
    assert.equal(spokenCall({ view: 'dtl', results: reads({ [id]: 1 }) }, { fresh: true }).kind, 'miss', id);
  }
});
test('a topic switched off is kept quiet, and never turned into "Good swing"', () => {
  const s = { view: 'dtl', results: reads({ 'd-ott': 1 }) };
  assert.equal(spokenCall(s, { mute: ['back'] }).kind, 'miss'); assert.equal(spokenCall(s, { mute: ['down'] }).kind, 'quiet');
  const families = Object.values(TOPICS).flatMap((t) => t[1]); assert.equal(new Set(families).size, families.length);
  assert.equal(muted(checkById['d-p2club'], ['back']), true);
});
test('drill streaks: clear hits add, clear misses reset, anything unsure leaves it alone', () => {
  const one = (o) => [{ id: 'd-takehands', level: 'high', status: 'good', severity: 0, ...o }], kind = (o) => drillResult(one(o), 'd-takehands');
  assert.deepEqual([kind(), kind({ status: 'work', severity: 0.3 }), kind({ status: 'issue', severity: 2, side: 'high' }), kind({ level: 'low' }), kind({ shaky: true }), drillResult([], 'd-takehands')], ['hit', 'close', 'miss', 'unsure', 'unsure', 'unsure']);
  let n = 0; const said = []; for (const k of ['hit', 'hit', 'close', 'unsure', 'hit', 'miss']) { const q = drillStep(n, k, { id: 'd-takehands', side: 'high' }); n = q.streak; said.push(q.text); }
  assert.deepEqual(said, ['Got it', '2 in a row', 'Close', '', '3 in a row', 'Hands in going back']); assert.equal(n, 0);
});

// ───────────── getting in the picture ─────────────
test('framing help names what’s wrong, waits before speaking and doesn’t nag', () => {
  const { frames, width } = simulate({ view: 'dtl', fps: 10 }), p = frames[0].p, L = E.legLength(frames);
  assert.equal(framing(p, width, L), null); assert.equal(framing(null, width, L), 'Step into the picture');
  assert.equal(framing(p.map((q) => [q[0], q[1] + 0.09, q[2]]), width, L), 'Your feet are out of the picture');
  assert.equal(framing(p, width, 0.15), 'Move the phone closer');
  const h = new FramingHelp(), said = []; for (let t = 0; t < 60; t += 0.1) { const q = h.push(t, 'Move the phone back'); if (q) said.push(t); }
  assert.equal(said.length, 2); assert.ok(said[0] >= 2.4 && said[1] - said[0] >= 6.9);
});
test('phone tilt reads the same on iPhone and Android, whose sensors have opposite signs', () => {
  const g = (pitch, roll = 0) => { const a = (pitch * Math.PI) / 180, b = (roll * Math.PI) / 180; return { x: 9.8 * Math.sin(b), y: 9.8 * Math.cos(a) * Math.cos(b), z: 9.8 * Math.sin(a) }; };
  const flip = (q) => ({ x: -q.x, y: -q.y, z: -q.z });
  for (const f of [(q) => q, flip]) assert.deepEqual([phoneTilt(f(g(2))), phoneTilt(f(g(15))), phoneTilt(f(g(-15))), phoneTilt(f(g(0, 12)))], [null, 'The phone is tilted down', 'The phone is tilted up', 'The phone is leaning sideways']);
  assert.equal(phoneTilt(undefined), null); assert.equal(phoneTilt({ x: null, y: null, z: null }), null);
});

// ───────────── which swings count ─────────────
test('warm-ups, drills and tour players stay out of trends; the best swing is the marked one, or the cleanest good shot', () => {
  const s = (id, o = {}) => ({ id, date: +id, view: 'dtl', club: 'iron', hand: 'right', results: [{ id: 'd-early', level: 'high', severity: o.sev || 0 }], ...o });
  const all = [s('1', { shot: 'good', sev: 2 }), s('2', { shot: 'good', sev: 0.5 }), s('3', { warmup: true }), s('4', { tour: true, shot: 'good' })];
  assert.deepEqual(T.counted(all).map((q) => q.id), ['1', '2']);
  assert.equal(T.bestSwing(all, { view: 'dtl' }).id, '2'); assert.equal(T.bestSwing([...all, s('5', { best: true, sev: 2.5 })], { view: 'dtl' }).id, '5');
  assert.equal(T.bestSwing(all, { view: 'face' }), null);
});
test('the backup reminder waits for enough new swings', () => {
  const day = 864e5, now = 100 * day, made = (n, age) => Array.from({ length: n }, () => ({ date: now - age * day }));
  assert.equal(backupDue(made(9, 1), 0, now), 0); assert.equal(backupDue(made(12, 1), 0, now), 12);
  assert.equal(backupDue(made(12, 1), now - 3 * day, now), 0, 'backed up three days ago'); assert.equal(backupDue(made(31, 1), now - 3 * day, now), 31);
});

// ───────────── the model on your picture ─────────────
test('the model’s circle sits where a textbook swing’s own hands are, even when the frame is late', () => {
  for (const fps of [30, 60, 240]) for (const scale of [0.2, 0.42]) for (let shift = 0; shift < 0.03; shift += 0.011) {
    const { frames, width } = simulate({ view: 'dtl', fps, scale, lead: 1.2 + shift, dist: 60 }), r = E.analyze(frames, { view: 'dtl', hand: 'right', heightIn: 70, width, srcFps: fps, luma: 120 }), R = E.roles('right');
    const s = { ...r, view: 'dtl', hand: 'right', heightIn: 70 }, m = modelFor(s, r.track), inch = (0.491 * 70) / E.legLength(r.track);
    for (const p of ['backswing', 'downswing']) { const i = r.pos[p], w = m.wristAt(m.timeOf(i)), q = r.track[i].p[R.LWr], off = Math.hypot(w[0] - q[0], w[1] - q[1]) * inch; assert.ok(off < 2, `${p} at ${fps} fps: ${off.toFixed(1)} in`); }
  }
});
test('with the lead arm level, the model’s wrists are at your own lead shoulder’s height, and its hands just past them', () => {
  const { frames, width } = simulate({ view: 'dtl', fps: 60, change: { bend: () => -8 } }), r = E.analyze(frames, { view: 'dtl', hand: 'right', heightIn: 70, width, srcFps: 60, luma: 120 });
  const m = modelFor({ ...r, view: 'dtl', hand: 'right', heightIn: 70 }, r.track), k = levelMoment(r.track, 'right', r.pos.backswing), inch = (0.491 * 70) / E.legLength(r.track), w = m.wristAt(TRUE_TIMES.backswing), h = m.at(TRUE_TIMES.backswing);
  assert.ok(Math.abs(w[1] - k.y) * inch < 0.3); const up = (w[1] - h[1]) * inch, past = Math.hypot(w[0] - h[0], w[1] - h[1]) * inch; assert.ok(up > 1.5 && past < 4, `${up} ${past}`);
  assert.equal(levelMoment(r.track, 'right', r.pos.address), null);
});

// ───────────── the ball ─────────────
test('the ball at setup is found by going missing, and nothing else is taken for it', () => {
  const W = 240, H = 180, per = 6, make = ({ ball = null, others = [], shade = 0, mark = null }) => Array.from({ length: 5 }, () => {
    const data = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let c = [70, 95, 60]; if (Math.abs(x - 60 - y * 0.3) < 2) c = [150, 120, 100]; if (y > 150) c = [120, 120, 120];
      for (const b of [ball, ...others]) if (b && Math.hypot(x - b[0], y - b[1]) < 0.84 * per) c = [225, 225, 90];
      if (mark && Math.abs(x - mark[0]) < 16 && Math.abs(y - mark[1]) < 4) c = [60, 50, 35];
      if (shade && x < 120) c = c.map((q) => q * (1 - shade));
      const n = (rnd() - 0.5) * 10, i = (y * W + x) * 4; for (let k = 0; k < 3; k++) data[i + k] = c[k] + n; data[i + 3] = 255;
    }
    return { data, width: W, height: H };
  });
  const others = [[200, 60], [208, 66]], at = [140, 90], near = (q) => q && Math.hypot(q[0] - at[0], q[1] - at[1]) < per * 0.5;
  assert.ok(near(spotBall(make({ ball: at, others }), make({ others }), per)));
  assert.ok(near(spotBall(make({ ball: at, others }), make({ others, shade: 0.4, mark: [150, 92] }), per)), 'with a shadow moving over and a divot after');
  assert.equal(spotBall(make({ others }), make({ others }), per), null, 'a practice swing');
  assert.equal(spotBall(make({ ball: at, others }), make({ ball: at, others }), per), null, 'a ball that was never hit');
  assert.equal(spotBall(make({ others }), make({ others, shade: 0.5 }), per), null, 'only a shadow');
});
test('the slot is a normal width whatever the setup, and the club sits flat behind the ball', () => {
  for (const hand of ['right', 'left']) for (const [dx, dy] of [[0, 0], [5, 0], [-6, 0], [0, -4]]) {
    const { frames, width } = simulate({ view: 'dtl', hand, fps: 60 }), r = E.analyze(frames, { view: 'dtl', hand, heightIn: 70, width, srcFps: 60, luma: 120 }), s = hand === 'left' ? -1 : 1, inch = (0.491 * 70) / E.legLength(r.track);
    const base = E.clubGuide({ track: r.track, pos: r.pos, view: 'dtl', hand, heightIn: 70, index: r.pos.impact }), ball = [base.ball[0] + (s * dx) / inch, base.ball[1] + dy / inch], g = E.clubGuide({ track: r.track, pos: r.pos, view: 'dtl', hand, heightIn: 70, index: r.pos.impact, ball });
    const rise = (q) => (Math.atan2(ball[1] - q[1], s * (ball[0] - q[0])) * 180) / Math.PI, wide = rise(g.zone[2]) - rise(g.zone[1]);
    assert.ok(wide > 8.9 && wide < 12.1, `${wide}`); assert.deepEqual(g.ball, ball); assert.deepEqual(g.club.toe, [s, 0]); assert.ok(s * (ball[0] - g.club.to[0]) * inch < 2);
  }
});

test('coming down, the model’s wrists are at your own lead shoulder’s height and clear of your body, wherever your hands were at address', () => {
  for (const hand of ['right', 'left']) for (const [out, drop] of [[0, 0], [0.04, 0], [-0.04, 0], [0, 0.05]]) {
    const { frames, width } = simulate({ view: 'dtl', hand, fps: 60 }), r = E.analyze(frames, { view: 'dtl', hand, heightIn: 70, width, srcFps: 60, luma: 120 }), R = E.roles(hand), s = hand === 'left' ? -1 : 1, L = E.legLength(r.track), inch = (0.491 * 70) / L;
    const track = r.track.map((f, i) => ({ ...f, p: f.p.map((q) => [...q]) })); for (const j of ['LWr', 'TWr']) track[r.pos.address].p[R[j]][0] += s * out;
    for (let i = r.pos.top + 1; i < r.pos.impact; i++) for (const j of ['LWr', 'TWr', 'LSh']) track[i].p[R[j]][1] += drop; // the whole lead side lower
    const m = modelFor({ ...r, view: 'dtl', hand, heightIn: 70 }, track), k = levelMoment(track, hand, r.pos.downswing), w = m.wristAt(TRUE_TIMES.downswing), A = track[r.pos.address].p, toe = (s > 0 ? Math.max : Math.min)(A[R.LTo][0], A[R.TTo][0]), past = s * (w[0] - toe) * inch;
    assert.ok(Math.abs(w[1] - k.y) * inch < 0.5, `${out} ${drop}`); assert.ok(past < 0 && past > -6.5, `${past.toFixed(1)} in from the toes`);
    const g = guideFor({ ...r, view: 'dtl', hand, heightIn: 70 }, track, r.pos.downswing, m), ang = (a, b) => Math.atan2(a[1] - b[1], s * (a[0] - b[0])); // the grip end points at the ball
    assert.ok(Math.abs(ang(g.ball, g.club.from) - ang(g.club.from, g.club.to)) < 0.02);
  }
});

test('hands in the slot is judged from your own ball and setup, whatever your backswing did, and only with the ball seen', () => {
  const read = (hand, change = {}, seen = true) => {
    const { frames, width } = simulate({ view: 'dtl', hand, fps: 60, change }), o = { view: 'dtl', hand, heightIn: 70, width, srcFps: 60, luma: 120 }, r = E.analyze(frames, o), R = E.roles(hand), s = hand === 'left' ? -1 : 1, inch = (0.491 * 70) / E.legLength(r.track), A = r.track[r.pos.address].p;
    const m = E.measure(r.track, r.pos, { ...o, realFps: 60, quality: [], timing: r.timing, ball: seen ? [A[R.LWr][0] + (s * 20) / inch, A[R.LAn][1] + 2 / inch] : null }); return (id) => m.results.find((q) => q.id === id);
  };
  for (const hand of ['right', 'left']) {
    assert.equal(read(hand)('d-slot').status, 'good'); assert.equal(read(hand, {}, false)('d-slot'), undefined);
    const out = bump(0.86, 1.14, -0.9), steep = read(hand, { across: out })('d-slot'); assert.ok(steep.value > 3 && steep.side === 'high', `${steep.value}`);
    // Out going back and out coming down: the old path checks see nothing wrong, this one does.
    const loop = read(hand, { across: (t) => out(t) + bump(0.2, 0.86, -1.2)(t) }); assert.notEqual(loop('d-ott').status === 'good' && loop('d-slot').status === 'good', true); assert.ok(loop('d-slot').value > 3);
  }
});
test('your own way down runs from your top to the model’s impact, bending in a little', () => {
  const { frames, width } = simulate({ view: 'dtl', fps: 60, change: { across: bump(0.6, 1.0, -0.4) } }), r = E.analyze(frames, { view: 'dtl', hand: 'right', heightIn: 70, width, srcFps: 60, luma: 120 }), R = E.roles('right'), inch = (0.491 * 70) / E.legLength(r.track), m = modelFor({ ...r, view: 'dtl', hand: 'right', heightIn: 70 }, r.track), q = r.track[r.pos.top].p[R.LWr];
  const off = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) * inch; assert.ok(off(m.own[0], q) < 5, `${off(m.own[0], q)}`); assert.ok(off(m.down[0], m.own[0]) > 1); assert.ok(off(m.own[24], m.down[24]) < 0.6, 'ends where the model’s hands are at impact');
  const [a, b] = [m.own[0], m.own[24]], n = off(a, b), bend = m.own.map((p) => ((p[1] - a[1]) * (b[0] - a[0]) - (p[0] - a[0]) * (b[1] - a[1])) * inch * inch / n); assert.ok(Math.min(...bend) > -0.01 && Math.abs(Math.max(...bend) - 1.5) < 0.2, `bends in, never out: ${Math.max(...bend)}`);
});

test('the drawn hand path stays smooth and true when tracking is shaky or frames repeat', () => {
  const R = E.roles('right'), turning = (P) => P.slice(2).reduce((s, q, i) => { const a = Math.atan2(P[i + 1][1] - P[i][1], P[i + 1][0] - P[i][0]), b = Math.atan2(q[1] - P[i + 1][1], q[0] - P[i + 1][0]); return s + Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))); }, 0);
  for (const [fps, repeat] of [[60, 1], [30, 2], [240, 1]]) { const turns = [0, 0]; for (let draw = 0; draw < 5; draw++) {
    const { frames, width } = simulate({ view: 'dtl', fps }), clean = E.analyze(frames, { view: 'dtl', hand: 'right', heightIn: 70, width, srcFps: fps, luma: 120 }), inch = (0.491 * 70) / E.legLength(frames), out = [];
    frames.forEach((f) => { const p = f.p.map((q) => [...q]), T = f.t - 1.2; if (T > 0.88 && T < 1.13) for (const j of ['LWr', 'TWr']) { p[R[j]][0] += ((rnd() - 0.5) * 5) / inch; p[R[j]][1] += ((rnd() - 0.5) * 5) / inch; p[R[j]][2] = 0.25 + 0.6 * rnd(); } for (let k = 0; k < repeat; k++) out.push({ ...f, p, t: f.t + k / fps / repeat }); });
    const r = E.analyze(out, { view: 'dtl', hand: 'right', heightIn: 70, width, srcFps: fps * repeat, luma: 120 }), from = r.pos.top, to = r.pos.impact, raw = r.track.slice(from, to + 1).map((f) => E.gripOf(f.p, R)), path = E.handPath(r.track, r.pos), mine = path.slice(from, to + 1), real = clean.track.map((f) => E.gripOf(f.p, R));
    assert.equal(path.length, r.track.length); assert.ok(path.flat().every(Number.isFinite)); turns[0] += turning(mine); turns[1] += turning(raw);
    const off = (P) => P.reduce((s, q) => s + Math.min(...real.slice(1).map((v, i) => { const u = real[i], d = (v[0] - u[0]) ** 2 + (v[1] - u[1]) ** 2 || 1e-9, k = E.clamp(((q[0] - u[0]) * (v[0] - u[0]) + (q[1] - u[1]) * (v[1] - u[1])) / d, 0, 1); return Math.hypot(q[0] - u[0] - k * (v[0] - u[0]), q[1] - u[1] - k * (v[1] - u[1])); })), 0) / P.length * inch;
    assert.ok(off(mine) < 1.5 && off(mine) < off(raw) + 0.15, `${fps}: ${off(mine)} against ${off(raw)}`);
  } assert.ok(turns[0] < turns[1], `${fps}: ${turns}`); }
});

test('the way down is nearly straight, bending in a little, never out', () => {
  const g = (t) => { const p = project(golferAt(t).wrL, 'dtl', 'right'); return [p[0] * 39.37, p[1] * 39.37]; }, a = g(TRUE_TIMES.top), b = g(TRUE_TIMES.impact);
  for (let t = 0.87; t < 1.09; t += 0.01) { const q = g(t), n = Math.hypot(b[0] - a[0], b[1] - a[1]), inside = -((q[0] - a[0]) * (b[1] - a[1]) - (q[1] - a[1]) * (b[0] - a[0])) / n; assert.ok(inside > -1 && inside < 3, `${t.toFixed(2)}: ${inside.toFixed(1)} in`); }
});

test('impact goes to where the ball left, unless you set it or there are too few frames to say', () => {
  const pos = { address: 10, takeaway: 20, backswing: 30, top: 40, transition: 44, downswing: 50, impact: 60, follow: 66, finish: 90 };
  assert.equal(E.atHit(pos, { i: 56, sure: true }, 100).impact, 56); assert.equal(E.atHit(pos, { i: 56, near: true }, 100).impact, 56);
  assert.equal(E.atHit(pos, { i: 56 }, 100).impact, 57, 'slow video: between that frame and the next'); assert.equal(E.atHit(pos, { i: 60 }, 100).impact, 60);
  for (const hit of [null, undefined, { i: 48, sure: true }, { i: 70, sure: true }]) assert.equal(E.atHit(pos, hit, 100), pos); assert.equal(E.atHit(pos, { i: 56, sure: true }, 100, { impact: true }), pos);
});

test('coming down, one hands check is listed: the slot with the ball, over the top without it, and your focus either way', () => {
  const SAME = ['d-ott', 'd-pocket', 'd-slot', 'd-chesthands'], ids = (r, keep) => E.shown(r, keep).filter((q) => SAME.includes(q.id)).map((q) => q.id);
  for (const across of [() => 0, bump(0.86, 1.14, -0.9), bump(0.86, 1.14, 0.7)]) for (const ball of [true, false]) {
    const { frames, width } = simulate({ view: 'dtl', fps: 60, change: { across } }), o = { view: 'dtl', hand: 'right', heightIn: 70, width, srcFps: 60, luma: 120 }, r = E.analyze(frames, o), R = E.roles('right'), inch = (0.491 * 70) / E.legLength(r.track), A = r.track[r.pos.address].p;
    const m = E.measure(r.track, r.pos, { ...o, realFps: 60, quality: [], timing: r.timing, ball: ball ? [A[R.LWr][0] + 20 / inch, A[R.LAn][1] + 2 / inch] : null });
    const list = ids(m); assert.equal(list[0], ball ? 'd-slot' : 'd-ott'); assert.ok(list.length === 1 || (!ball && list[1] === 'd-chesthands'), `${list}`);
    assert.ok(ids(m, 'd-pocket').includes('d-pocket')); assert.ok(!m.priorities.includes('d-pocket') && (!ball || !m.priorities.includes('d-ott')));
    const s = [{ id: '1', date: 1, view: 'dtl', results: m.results }]; assert.equal(T.readings(s, 'd-pocket').length, 0); assert.equal(T.readings(s, 'd-pocket', false, true).length, m.results.find((q) => q.id === 'd-pocket').level === 'low' ? 0 : 1);
    assert.ok(swingNarrative({ view: 'dtl', results: m.results }).join(' ').length > 50);
  }
});

test('the downswing path is read as inside or outside, not plus or minus', () => {
  const c = checkById['d-path'];
  assert.deepEqual([-3, 0.1, 5].map((v) => formatValue(c, v).replace(/\u00a0/g, ' ')), ['3 in inside', '0 in', '5 in outside']);
  assert.equal(formatRange(c).replace(/\u00a0/g, ' '), '11 in inside to 2 in outside');
});
