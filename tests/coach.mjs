// Tests for what's said out loud, the setup check, shot tags and the storage cleanup.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { simulate } from './sim.js';
import * as E from '../engine.js';
import * as T from '../trends.js';
import { CHECKS, checkById } from '../checks.js';
import { spokenCall, readSetup, SetupWatcher, CUES, SETUP_CALLS } from '../coach.js';
import { pickOldVideos } from '../store.js';
globalThis.document ||= {};
const { pickVoice, voice } = await import('../media.js');

const swing = (o = {}) => {
  const view = o.view || 'dtl', fps = o.fps || 60, { frames, width } = simulate({ view, noise: 0.003, ...o, fps });
  return { ...E.analyze(frames, { view, hand: o.hand || 'right', heightIn: 70, width, srcFps: fps, luma: 120 }), view, club: 'iron' };
};
/** A made-up set of readings: everything on target and clearly seen, except what's listed. */
const readings = (view, off = {}) => CHECKS.filter((c) => c.view === view).map((c) => {
  const o = off[c.id] || {}, sev = o.severity || 0;
  return { id: c.id, position: c.position, value: 0, conf: 0.6, level: o.level || 'medium', status: sev ? (sev > 1 ? 'issue' : 'work') : 'good', severity: sev, side: sev ? o.side || 'high' : null };
});

// ───────────── after a swing ─────────────
test('a textbook swing is never called out, whatever the noise', () => {
  for (const view of ['dtl', 'face']) for (let k = 0; k < 25; k++) {
    const c = spokenCall(swing({ view, seed: 11 + k * 17 }));
    assert.equal(c.kind, 'good', `${view} ${JSON.stringify(c)}`);
  }
});
test('at 30 fps the downswing can’t be read, so it never says good swing', () => {
  for (const view of ['dtl', 'face']) assert.equal(spokenCall(swing({ view, fps: 30 })).kind, 'quiet');
});
test('the biggest miss is spoken as a short cue with no numbers', () => {
  const c = spokenCall({ view: 'dtl', results: readings('dtl', { 'd-ott': { severity: 2 }, 'd-balance': { severity: 1 } }) });
  assert.deepEqual([c.kind, c.id, c.text], ['miss', 'd-ott', 'Drop to your pocket']);
});
test('up to three misses are spoken, biggest first, one per fault and no words repeated', () => {
  const results = readings('dtl', { 'd-early': { severity: 2.5 }, 'd-topthrust': { severity: 2.5 }, 'd-impactposture': { severity: 2.2, side: 'low' }, 'd-topposture': { severity: 1.5, side: 'low' }, 'd-takehands': { severity: 2 }, 'd-balance': { severity: 0.6 } });
  assert.equal(spokenCall({ view: 'dtl', results }, { body: true, max: 3 }).text, 'Hips back. Stay in your posture. Hands in going back');
  assert.equal(spokenCall({ view: 'dtl', results }, { body: true }).text, 'Hips back');
  assert.equal(spokenCall({ view: 'dtl', results: readings('dtl', { 'd-takehands': { severity: 2 } }) }, { max: 3 }).text, 'Hands in going back');
});
test('just over the line, or an unsure reading, isn’t called', () => {
  const near = spokenCall({ view: 'dtl', results: readings('dtl', { 'd-ott': { severity: 0.3 } }) });
  assert.equal(near.kind, 'good');
  const unsure = spokenCall({ view: 'dtl', results: readings('dtl', { 'd-ott': { severity: 2.5, level: 'low' } }) });
  assert.notEqual(unsure.kind, 'miss');
});
test('alignment is only spoken against a marked stick', () => {
  const results = readings('dtl', { 'd-shoulders': { severity: 2.5 } });
  assert.equal(spokenCall({ view: 'dtl', results }).kind, 'good');
  assert.equal(spokenCall({ view: 'dtl', results, stick: { a: [0, 1], b: [0, 0.6] } }).text, 'Square your shoulders');
});
test('hip and posture calls down the line are held back, and the swing isn’t called good either', () => {
  const results = readings('dtl', { 'd-early': { severity: 2.5 } });
  assert.equal(spokenCall({ view: 'dtl', results }).kind, 'quiet');
  assert.equal(spokenCall({ view: 'dtl', results }, { body: true }).text, 'Hips back');
});
test('what the setup check already said isn’t repeated', () => {
  const results = readings('face', { 'f-stance': { severity: 2, side: 'low' } });
  assert.equal(spokenCall({ view: 'face', results }).text, 'Widen your stance');
  assert.equal(spokenCall({ view: 'face', results }, { told: ['f-stance'] }).kind, 'quiet');
});
test('a rough estimate that’s well off is neither spoken nor passed as good', () => {
  assert.equal(spokenCall({ view: 'face', results: readings('face', { 'f-topturn': { severity: 2 } }) }).kind, 'quiet');
});
test('cues are short, cover real checks and claim nothing SwingLab can’t see', () => {
  for (const set of [CUES, SETUP_CALLS]) for (const [id, sides] of Object.entries(set)) {
    assert.ok(checkById[id], id);
    for (const [side, t] of Object.entries(sides)) {
      assert.ok(checkById[id][side], `${id} ${side}`);
      assert.ok(t.split(' ').length <= 6 && !/\d/.test(t), t);
      assert.ok(!/face|club|path|ball flight|score/i.test(t), t);
    }
  }
});

// ───────────── before a swing ─────────────
const still = (o = {}, edit = (f) => f) => {
  const view = o.view || 'face', { frames, width } = simulate({ view, fps: 15, noise: 0.001, ...o });
  return { frames: frames.slice(0, 16).map(edit), opts: { view, hand: o.hand || 'right', heightIn: 70, width } };
};
const R = E.roles('right');
const feet = (k) => (f) => { // moves the feet in or out around the middle
  const p = f.p.map((q) => [...q]), m = (p[R.LAn][0] + p[R.TAn][0]) / 2;
  for (const j of ['LAn', 'TAn', 'LHe', 'THe', 'LTo', 'TTo', 'LKn', 'TKn']) p[R[j]][0] = m + (p[R[j]][0] - m) * k;
  return { ...f, p };
};
const STICK = { a: [9 / 32, 0.98], b: [9 / 32, 0.7], h: 0.5 }; // straight down the camera's line
const turn = (deg) => (f) => { // turns the shoulders open, seen from above, in the 3D pose and the picture
  const p = f.p.map((q) => [...q]), w = f.w.map((q) => [...q]), a = (deg * Math.PI) / 180;
  const c = [0, 2].map((k) => (w[R.LSh][k] + w[R.TSh][k]) / 2), pc = (p[R.LSh][0] + p[R.TSh][0]) / 2;
  for (const j of [R.LSh, R.TSh]) { const x = w[j][0] - c[0], z = w[j][2] - c[1], nx = x * Math.cos(a) - z * Math.sin(a); w[j][2] = c[1] + x * Math.sin(a) + z * Math.cos(a); p[j][0] = pc + (p[j][0] - pc) + (nx - x) * 0.42; w[j][0] = c[0] + nx; }
  return { ...f, p, w };
};

test('a good setup gets no call, from either angle and for both hands', () => {
  for (const view of ['face', 'dtl']) for (const hand of ['right', 'left']) {
    const { frames, opts } = still({ view, hand }), r = readSetup(frames, opts);
    assert.deepEqual([r.ready, r.call], [true, null], `${view} ${hand} ${JSON.stringify(r)}`);
  }
});
test('a clearly narrow stance is called', () => {
  const { frames, opts } = still({}, feet(0.5));
  assert.equal(readSetup(frames, opts).call?.text, 'Stance narrow');
});
test('a slightly narrow stance isn’t', () => {
  const { frames, opts } = still(), c = checkById['f-stance'], v = c.value(E.makeContext(frames.slice(0, 1), { address: 0 }, opts));
  const a = still({}, feet((c.range[0] - 0.08) / v));
  assert.equal(readSetup(a.frames, a.opts).call, null);
});
test('open shoulders are called with a stick marked and the feet pointing the same way, and only then', () => {
  // The feet, turned in the picture: the lead one moved across.
  const step = (inches) => (f) => { const p = f.p.map((q) => [...q]), k = (inches * E.legLength([f])) / (0.491 * 70); for (const j of ['LAn', 'LHe', 'LTo']) p[R[j]][0] -= k; return { ...f, p }; };
  const alone = still({ view: 'dtl' }, turn(20)); assert.equal(readSetup(alone.frames, { ...alone.opts, stick: STICK }).call, null, 'the hidden shoulder isn’t enough by itself');
  const both = (deg) => still({ view: 'dtl' }, (f) => step(Math.sign(deg) * 2.5)(turn(deg)(f))), { frames, opts } = both(20), flip = both(-20);
  assert.equal(readSetup(frames, opts).call, null);
  const said = [readSetup(frames, { ...opts, stick: STICK }), readSetup(flip.frames, { ...opts, stick: STICK })].map((r) => r.call?.text).sort();
  assert.deepEqual(said, ['Shoulders closed', 'Shoulders open']);
});
test('it keeps quiet while you’re moving, standing about or tiny in the picture', () => {
  const a = still({}, (f) => f), moving = a.frames.map((f, k) => ({ ...f, p: f.p.map((q) => [q[0] + k * 0.01, q[1], q[2]]) }));
  assert.equal(readSetup(moving, a.opts).ready, false, 'moving');
  const apart = still({}, (f) => { const g = feet(0.4)(f); g.p[R.LWr][0] += 0.12; g.p[R.TWr][0] -= 0.12; return g; });
  assert.equal(readSetup(apart.frames, apart.opts).ready, false, 'hands apart');
  const tiny = still({ scale: 0.1 }, feet(0.4));
  assert.equal(readSetup(tiny.frames, tiny.opts).ready, false, 'tiny');
  const wrong = still({ view: 'dtl' });
  assert.equal(readSetup(wrong.frames, { ...wrong.opts, view: 'face' }).ready, false, 'other angle');
});
test('one call, then quiet until you move, then all clear once it’s fixed', () => {
  const bad = still({ lead: 9 }, feet(0.5)), good = still({ lead: 9 }), w = new SetupWatcher(bad.opts), said = [];
  let t = 0; const feed = (f, n) => { for (let k = 0; k < n; k++) { t += 0.07; const r = w.push(t, f[k % f.length].p, f[k % f.length].w); if (r) said.push(r.call?.text || 'clear'); } };
  feed(bad.frames, 60); assert.deepEqual(said, ['Stance narrow']);
  feed(good.frames, 40); assert.deepEqual(said, ['Stance narrow', 'clear']);
});

// ───────────── swing detection around it ─────────────
const watchAll = (frames, width) => { const w = new E.SwingWatcher(), seen = []; let was = ''; for (const f of frames) { const s = w.push(f.t, f.p, width); if (s !== was) seen.push(s); was = s; if (s === 'done') break; } return seen; };
test('resetting your stance after a call isn’t taken for a swing, and the swing after it is still caught', () => {
  const { frames, width } = simulate({ view: 'face', fps: 20, lead: 6, noise: 0.001 });
  // The hands shift sideways and come back while the feet are adjusted.
  const f2 = frames.map((f) => { const k = f.t > 2 && f.t < 3 ? Math.sin((f.t - 2) * Math.PI) * 0.2 : 0; return { ...f, p: f.p.map((q, j) => (j === R.LWr || j === R.TWr ? [q[0] + k, q[1], q[2]] : q)) }; });
  const seen = watchAll(f2, width);
  assert.equal(seen.at(-1), 'done', seen.join());
  assert.ok(seen.filter((s) => s === 'ready').length >= 2, seen.join());
});
test('an ordinary swing is still caught, both angles', () => {
  for (const view of ['face', 'dtl']) { const { frames, width } = simulate({ view, fps: 20, lead: 2, noise: 0.001 }); assert.deepEqual(watchAll(frames, width).slice(-3), ['ready', 'swing', 'done']); }
});

// ───────────── good and bad shots ─────────────
let sd = 5; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
const shots = (n, value, extra = {}) => Array.from({ length: n * 2 }, (_, k) => {
  const shot = k % 2 ? 'good' : 'bad';
  return { id: `s${k}`, date: k, view: 'dtl', shot, ...extra, results: [{ id: 'd-ott', level: 'medium', status: 'good', value: value(shot) }, { id: 'd-bend', level: 'high', status: 'good', value: 30 + rnd() * 4 }] };
});
test('a real difference between good and bad shots shows up, and only that one', () => {
  const d = T.shotDifferences(shots(10, (s) => (s === 'good' ? -2 : 4) + rnd() * 2), { view: 'dtl' });
  assert.deepEqual(d.items.map((i) => i.id), ['d-ott']);
  assert.ok(d.items[0].good < d.items[0].bad);
});
test('nothing is concluded from only a few swings', () => {
  const d = T.shotDifferences(shots(7, (s) => (s === 'good' ? -9 : 9)), { view: 'dtl' });
  assert.equal(d.enough, false); assert.equal(d.items.length, 0);
});
test('random tags rarely look like a difference', () => {
  let hits = 0; for (let k = 0; k < 200; k++) hits += T.shotDifferences(shots(10, () => rnd() * 8), { view: 'dtl' }).items.length ? 1 : 0;
  assert.ok(hits <= 4, `${hits} of 200`);
});
test('clubs aren’t mixed, unsure readings don’t count, and alignment needs a stick', () => {
  const far = (s) => (s === 'good' ? -2 : 4) + rnd();
  assert.equal(T.shotDifferences(shots(10, far, { club: 'driver' }), { view: 'dtl', club: 'iron' }).good, 0);
  assert.equal(T.shotDifferences(shots(10, far).map((s) => ({ ...s, results: s.results.map((r) => ({ ...r, level: 'low' })) })), { view: 'dtl' }).compared, 0);
  const aim = shots(10, far).map((s) => ({ ...s, results: [{ ...s.results[0], id: 'd-shoulders' }] }));
  assert.equal(T.shotDifferences(aim, { view: 'dtl' }).compared, 0);
  assert.equal(T.shotDifferences(aim.map((s) => ({ ...s, stick: {} })), { view: 'dtl' }).compared, 1);
});

// ───────────── storage ─────────────
test('cleanup only picks videos whose every swing is old and has its key frames', () => {
  const day = 864e5, now = 100 * day, thumbs = Object.fromEntries(E.POSITIONS.map((p) => [p, 'x']));
  const s = (id, age, o = {}) => ({ id, date: now - age * day, thumbs, ...o });
  const list = [s('old', 40), s('new', 3), s('a', 40, { videoId: 'clip' }), s('b', 2, { videoId: 'clip' }), s('c', 50, { videoId: 'clip2' }), s('d', 50, { videoId: 'clip2' }), s('bare', 60, { thumbs: {} })];
  const videos = ['old', 'new', 'clip', 'clip2', 'bare', 'stray'].map((key) => ({ key, size: 10 }));
  assert.deepEqual(pickOldVideos(list, videos, 30, now), { keys: ['old', 'clip2'], bytes: 20, swings: 3 });
});

// ───────────── voice ─────────────
test('only voices stored on the phone are used', () => {
  assert.equal(pickVoice([{ name: 'web', lang: 'en-US', localService: false }]), null);
  assert.equal(pickVoice([{ name: 'web', lang: 'en-US', localService: false, default: true }, { name: 'fr', lang: 'fr-FR', localService: true }, { name: 'uk', lang: 'en-GB', localService: true }]).name, 'uk');
  assert.equal(pickVoice([{ name: 'uk', lang: 'en-GB', localService: true, default: true }, { name: 'us', lang: 'en_US', localService: true }]).name, 'us');
});
test('with no speech available, saying something quietly does nothing', async () => { assert.equal(await voice.say('Hips back'), false); });

// ───────────── the app package ─────────────
test('every app file is kept for offline use', () => {
  const root = new URL('../', import.meta.url), sw = readFileSync(new URL('sw.js', root), 'utf8');
  for (const f of readdirSync(root).filter((n) => /\.(js|css|html)$/.test(n) && n !== 'sw.js')) assert.ok(sw.includes(`'${f}'`), f);
});
