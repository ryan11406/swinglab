// Small videos, which frames get read, which videos are kept, and telling a stick from the edge of a mat.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demux, mux } from '../mp4.js';
import { pickExtraVideos } from '../store.js';
import { simulate } from './sim.js';
import * as E from '../engine.js';
import { findStick, agreeStick } from '../stickfind.js';

test('a small video written here reads back with every frame where it was put', async () => {
  const at = [0, 1 / 60, 2 / 60, 4 / 60, 8 / 60, 9 / 60], frames = at.map((t, i) => ({ t, key: i % 3 === 0, data: new Uint8Array(40 + i * 7).fill(i + 1) }));
  const blob = mux({ width: 1080, height: 1920, config: new Uint8Array([1, 0x64, 0, 0x2a, 255, 225, 0, 0]), frames }), f = await demux(blob);
  assert.equal(f.samples.length, 6); assert.equal(f.turn, 0); assert.match(f.codec, /^avc1\.64002a$/i);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  f.samples.forEach((s, i) => { assert.ok(Math.abs(s.t - at[i]) < 1e-4); assert.equal(s.key, i % 3 === 0); assert.equal(s.size, 40 + i * 7); assert.ok(bytes.slice(s.at, s.at + s.size).every((b) => b === i + 1), `frame ${i} is its own bytes`); });
});
test('a file that isn’t a video is turned down', async () => { assert.equal(await demux(new Blob([new Uint8Array(200)])), null); });

const thumbs = Object.fromEntries(E.POSITIONS.map((p) => [p, 'x'])), sw = (id, date, o = {}) => ({ id, date, thumbs, ...o });
test('only the newest videos are kept, and never at the cost of a favorite', () => {
  const swings = [...Array(20)].map((_, i) => sw(`s${i}`, 1000 - i)), keys = swings.map((s) => s.id);
  assert.deepEqual(pickExtraVideos(swings, keys, 15).sort(), ['s15', 's16', 's17', 's18', 's19']);
  assert.deepEqual(pickExtraVideos(swings, keys, 'all'), []); assert.deepEqual(pickExtraVideos(swings, keys, undefined), []);
  swings[18].best = true; swings[19].tour = true; swings[17].thumbs = { address: 'x' };
  assert.deepEqual(pickExtraVideos(swings, keys, 15).sort(), ['s15', 's16']);
});
test('a recording shared by several swings stays while any of them is kept, and unfinished work is left alone', () => {
  const swings = [sw('a', 9, { videoId: 'v' }), sw('b', 8), sw('c', 1, { videoId: 'v' }), sw('d', 0)];
  assert.deepEqual(pickExtraVideos(swings, ['v', 'b', 'd', 'someone-elses'], 2), ['d']);
});

test('every frame of the downswing is read, and fewer while you stand still', () => {
  for (const fps of [60, 240]) {
    const { frames, truth } = simulate({ view: 'dtl', fps: 15, lead: 4, tail: 4 }), win = E.findSwings(frames)[0], ts = E.readTimes(frames, win, { from: 0, to: frames.at(-1).t, fps });
    const gap = (a, b) => { const q = ts.filter((t) => t >= a && t <= b); return Math.max(...q.slice(1).map((t, i) => t - q[i])); };
    assert.ok(gap(truth.top, truth.impact) < 1.05 / fps, `${fps}: downswing`); assert.ok(gap(truth.address, truth.top) < 1.05 / 60 + 1 / fps, `${fps}: backswing`);
    assert.ok(ts.every((t, i) => !i || t > ts[i - 1])); assert.ok(ts.length < (win.end - win.start) * fps, 'fewer than every frame');
  }
});

test('alignment isn’t judged without a stick', () => {
  const { frames, width } = simulate({ view: 'dtl', fps: 60 }), o = { view: 'dtl', hand: 'right', heightIn: 70, width, srcFps: 60, luma: 120 }, ids = ['d-feet', 'd-hips', 'd-shoulders'];
  const without = E.analyze(frames, o); assert.ok(ids.every((id) => without.results.find((r) => r.id === id)?.level === 'low')); assert.ok(!without.priorities.some((p) => ids.includes(p)));
});

// A close-up of a mat: a stick lying on it, or only the mat's edge with darker ground past it.
const ground = ({ stick, edge, paint = [205, 190, 150] }) => {
  const W = 560, H = 640, data = new Uint8ClampedArray(W * H * 4), hz = 300, vx = 320; let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const on = (x, y, at, half) => Math.abs(x - (vx + ((at - vx) * (y - hz)) / (560 - hz))) < half;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let c = y < hz ? [150, 190, 230] : y < 440 ? [96, 124, 52] : [52, 74, 58];
    if (y >= 440 && edge && x > vx + ((470 - vx) * (y - hz)) / (560 - hz)) c = [120, 120, 124];
    if (edge && y >= 440 && y < 560 && on(x, y, 470, 2.2)) c = [205, 205, 205];
    if (stick && y > 455 && y < 550 && on(x, y, 420, 2.2)) c = paint;
    const k = (y * W + x) * 4, n = (rnd() - 0.5) * 8; data[k] = c[0] + n; data[k + 1] = c[1] + n; data[k + 2] = c[2] + n; data[k + 3] = 255;
  }
  return { data, width: W, height: H };
};
const zone = { x0: 0.42, x1: 0.87, y0: 0.62, y1: 0.98 }, aim = (l) => E.stickAim(l, { width: 0.875 });
test('close up, a stick on the mat is found and the mat’s edge isn’t taken for one', () => {
  const look = (o) => findStick(ground(o), { zone }), agree = (o) => { const l = look(o); return agreeStick([l, l, l], aim, { by: { toe: 0.42, leg: 0.38, sign: 1 } }); };
  const l = look({ stick: true }); assert.ok(Math.abs(l.horizon * 640 - 300) < 6, `horizon ${l.horizon * 640}`);
  for (const edge of [false, true]) { const s = agree({ stick: true, edge }); assert.ok(s, 'found'); assert.ok(Math.abs(aim(s) - aim({ a: [420 / 640, 560 / 640], b: [360 / 640, (300 + 104) / 640], h: 300 / 640 })) < 1.5); }
  assert.equal(agree({ stick: false, edge: true }), null); assert.equal(agree({ stick: false }), null);
});
test('looks that disagree don’t add up to a stick', () => {
  const l = findStick(ground({ stick: true }), { zone }), none = { candidates: [], horizon: l.horizon };
  assert.equal(agreeStick([l, none, none], aim), null); assert.equal(agreeStick([l, l, none].map((q, i) => ({ ...q, horizon: 0.3 + i * 0.1 })), aim), null);
});
test('an orange stick exactly as bright as the mat is found by its color', () => {
  const l = findStick(ground({ stick: true, paint: [130, 46, 20] }), { zone }), s = agreeStick([l, l, l], aim, { by: { toe: 0.42, leg: 0.38, sign: 1 } });
  assert.ok(s); assert.ok(Math.abs(aim(s) - aim({ a: [420 / 640, 560 / 640], b: [360 / 640, (300 + 104) / 640], h: 300 / 640 })) < 1.5);
});
