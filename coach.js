// What SwingLab says out loud, and when it keeps quiet. Pure logic: no sound and no screen, so it can be tested.
//
// A wrong call is worse than silence, so the bar here is higher than on screen: a reading must be one the app is
// reasonably sure of AND well outside its target, not just over the line.

import { checkFor } from './checks.js';
import { makeContext, confidenceLevel, judge, legLength, dist, median, roles, POSITIONS } from './engine.js';

/** How far outside the target counts as a clear miss, in the check's own margins. */
export const CLEAR = 0.5;
/** Body lines lean on estimated depth, so they need to be further off before they're called. */
export const CLEAR_AIM = 1;
/** "Good swing" needs at least this share of the swing's checks read with confidence. */
export const ENOUGH = 0.7;

// Hip depth and posture, seen down the line, haven't been checked against a known good swing. In testing the hips
// read about 5 in toward the ball at the top every time, which could be the pose model rather than the golfer. They're
// never spoken, and never called good either, unless they've been switched on in Settings.
const UNPROVEN = new Set(['thrust', 'posture-back', 'posture-down']);
export const unproven = (c) => c.view === 'dtl' && UNPROVEN.has(c.family);

/** What can be switched off in Settings, by the faults it covers. Hip and posture calls have their own switch. */
export const TOPICS = {
  setup: ['Setup and alignment', ['setup-tilt', 'stance', 'setup-bend', 'setup-knee', 'alignment']],
  back: ['Takeaway and backswing', ['takeaway-path', 'club-p2', 'takeaway-lift', 'arm-plane', 'lead-arm-back', 'head-back', 'sway']],
  down: ['Downswing hands', ['over-the-top', 'shallow']],
  through: ['Weight shift, impact and finish', ['hip-shift', 'head-down', 'lead-arm-impact', 'lift', 'extension', 'finish']],
};
/** Whether you've switched this check's topic off. mute: a list of TOPICS keys. */
export const muted = (c, mute = []) => mute.some((k) => TOPICS[k]?.[1].includes(c.family));

// One short swing thought per miss and direction. A check that isn't listed is never spoken: turn, tilt and X-Factor
// are rough estimates from one camera.
export const CUES = {
  'f-spine': { low: 'Tilt back a little', high: 'Stand more centered' },
  'f-stance': { low: 'Widen your stance', high: 'Narrow your stance' },
  'f-takehead': { low: 'Quiet head going back', high: 'Quiet head going back' },
  'f-takelift': { high: 'Turn, don’t lift' },
  'f-takearm': { low: 'Long lead arm going back' },
  'f-sway': { low: 'Turn, don’t sway', high: 'Load your trail side' },
  'f-topsway': { low: 'Turn, don’t sway', high: 'Load your trail side' },
  'f-toparm': { low: 'Long lead arm at the top' },
  'f-lead': { low: 'Hips start first', high: 'Don’t lunge' },
  'f-downhip': { low: 'Shift to your lead side', high: 'Turn, don’t slide' },
  'f-downhead': { low: 'Don’t hang back', high: 'Head behind the ball' },
  'f-impacthip': { low: 'Shift to your lead side', high: 'Turn, don’t slide' },
  'f-impacthead': { low: 'Don’t hang back', high: 'Head behind the ball' },
  'f-impactarm': { low: 'Long arms through the ball' },
  'f-lift': { low: 'Stay tall through the ball', high: 'Stay down through the ball' },
  'f-extend': { low: 'Extend through the ball' },
  'f-finish': { low: 'Finish on your lead foot', high: 'Finish in balance' },
  'd-bend': { low: 'Bend more from your hips', high: 'Stand a little taller' },
  'd-knee': { low: 'Soften your knees', high: 'Less knee bend' },
  'd-feet': { low: 'Square your feet', high: 'Square your feet' },
  'd-hips': { low: 'Square your hips', high: 'Square your hips' },
  'd-shoulders': { low: 'Square your shoulders', high: 'Square your shoulders' },
  'd-takehands': { low: 'Hands out going back', high: 'Hands in going back' },
  'd-p2club': { low: 'Turn it back, not up', high: 'Keep it in front of you' },
  'd-takelift': { high: 'Turn, don’t lift' },
  'd-takepost': { low: 'Stay in your posture', high: 'Keep your chest up' },
  'd-backposture': { low: 'Stay in your posture', high: 'Keep your chest up' },
  'd-topposture': { low: 'Stay in your posture', high: 'Keep your chest up' },
  'd-backplane': { low: 'Hands higher going back', high: 'Turn more, lift less' },
  'd-topplane': { low: 'Hands higher at the top', high: 'Turn more, lift less' },
  'd-topthrust': { low: 'Don’t rock back', high: 'Hips back' },
  'd-path': { low: 'Hands in front of you', high: 'Drop to your pocket' },
  'd-pocket': { low: 'Hands in front of you', high: 'Drop to your pocket' },
  'd-ott': { low: 'Hands in front of you', high: 'Drop to your pocket' },
  'd-slot': { low: 'Hands in front of you', high: 'Drop to your pocket' },
  'd-chesthands': { high: 'Drop to your pocket' },
  'd-downthrust': { low: 'Don’t rock back', high: 'Hips back' },
  'd-impactposture': { low: 'Stay in your posture', high: 'Keep your chest up' },
  'd-early': { low: 'Don’t rock back', high: 'Hips back' },
  'd-follow': { low: 'Stay down through the ball', high: 'Turn up and through' },
  'd-balance': { low: 'Hold your finish', high: 'Hold your finish' },
};

// Before the swing it says what's off, not a swing thought.
export const SETUP_CALLS = {
  'f-stance': { low: 'Stance narrow', high: 'Stance wide' },
  'f-spine': { low: 'Leaning toward the target', high: 'Leaning too far back' },
  'd-shoulders': { low: 'Shoulders closed', high: 'Shoulders open' },
  'd-hips': { low: 'Hips closed', high: 'Hips open' },
  'd-feet': { low: 'Feet closed', high: 'Feet open' },
  'd-bend': { low: 'Standing too tall', high: 'Bent over too far' },
  'd-knee': { low: 'Knees too straight', high: 'Knees too bent' },
};

export const clearMiss = (c, r) => r.status !== 'good' && r.level !== 'low' && r.severity >= (c.aim ? CLEAR_AIM : CLEAR);

/**
 * What to say after a swing: { kind: 'miss', id, side, text }, { kind: 'good', text } or { kind: 'quiet' }.
 * swing: { results, view, club, stick }.
 * told: ids the setup check already called on this swing. body: speak hip depth and posture too.
 * fresh: speak the newest checks too. They stay quiet until they've been checked against a tour player's swing.
 * mute: topics you've switched off. max: how many misses to say, biggest first. One per fault, and never the same words twice. id and side are the biggest's.
 * all: every miss said, as { id, text }. held: misses that were clear but kept quiet by one of those switches, so the screen can still show them.
 */
export function spokenCall({ results, view, club = 'iron', stick = null }, { told = [], body = false, fresh = false, mute = [], max = 1 } = {}) {
  const held = [], quiet = { kind: 'quiet', held }, misses = [], swingPart = [];
  let blocked = false;
  for (const r of results) {
    const c = checkFor(r.id, club);
    if (!c || c.view !== view || r.quiet) continue;
    if (c.aim && !stick) continue; // without a stick, these depend on exactly where the phone sits
    if (r.position !== 'address' && CUES[r.id]) swingPart.push(r);
    // The answer changes if the timing is a frame out: not sure enough to call it a miss, or to call the swing good.
    if (r.shaky && r.level !== 'low') { blocked = true; continue; }
    if (!clearMiss(c, r)) continue;
    const text = CUES[r.id]?.[r.side];
    const hush = (unproven(c) && !body) || (c.trial && !fresh) || muted(c, mute);
    if (text && hush) held.push(r.id);
    if (!text || told.includes(r.id) || hush) { blocked = true; continue; } // off, but not for saying
    misses.push({ id: r.id, side: r.side, text, family: c.family, score: Math.min(r.severity, 2.5) * c.weight * r.conf * (1.16 - 0.02 * POSITIONS.indexOf(r.position)) });
  }
  if (misses.length) {
    const said = [];
    for (const m of misses.sort((a, b) => b.score - a.score)) if (said.length < max && !said.some((q) => q.family === m.family || q.text === m.text)) said.push(m);
    return { kind: 'miss', id: said[0].id, side: said[0].side, held, all: said.map(({ id, text }) => ({ id, text })), text: said.map((m) => m.text).join('. ') };
  }
  if (blocked) return quiet;
  // Nothing clearly missed. Only call it good if enough of the swing was seen, the downswing and impact included.
  const sure = swingPart.filter((r) => r.level !== 'low');
  const seen = (p) => sure.some((r) => r.position === p);
  if (!seen('downswing') || !seen('impact') || sure.length < swingPart.length * ENOUGH) return quiet;
  return { kind: 'good', text: 'Good swing', held };
}

// ───────────── before the swing ─────────────

const STILL_FOR = 0.8, FRESH = 0.35; // seconds of stillness to read, and the longest gap allowed inside them
const middle = (xs) => { const s = [...xs].sort((a, b) => a - b), q = (f) => s[Math.round(f * (s.length - 1))]; return q(0.9) - q(0.1); };

/**
 * One setup reading from about a second of standing still. frames: [{ t, p, w }].
 * Returns { ready: false } while it can't tell (not still, not in a golf stance), otherwise { ready: true, call }.
 * call is null when nothing is clearly off.
 */
export function readSetup(frames, { view, hand = 'right', heightIn = 70, width = 9 / 16, stick = null, club = 'iron', mute = [] }) {
  const no = { ready: false, call: null };
  if (frames.length < 6) return no;
  const L = legLength(frames), R = roles(hand);
  if (!L || L < 0.1) return no; // too small in the picture to judge a setup
  // Feet, hips, head and hands all still. Hands alone settle before the feet do.
  const drift = (j) => { const x = middle(frames.map((f) => f.p[j][0])), y = middle(frames.map((f) => f.p[j][1])); return Math.hypot(x, y) / L; };
  if ([R.nose, R.LAn, R.TAn, R.LHip, R.THip].some((j) => drift(j) > 0.05)) return no;
  if (Math.min(drift(R.LWr), drift(R.TWr)) > 0.05) return no;
  // One steady picture: the middle of each joint over the window.
  const n = frames[0].p.length, avg = (key) => (frames.every((f) => f[key]) ? [...Array(n).keys()].map((j) => [0, 1, 2].map((k) => median(frames.map((f) => f[key][j][k])))) : null);
  const p = avg('p'), w = avg('w'), at = (j) => p[R[j]];
  const sign = hand === 'left' ? -1 : 1;
  // Is this a golf stance at all, and from the angle chosen? Standing and chatting must never get a call.
  const across = Math.abs(at('LSh')[0] - at('TSh')[0]) / L;
  if (view === 'face' ? across < 0.3 : across > 0.3) return no;
  const both = Math.min(at('LWr')[2], at('TWr')[2]) > 0.4;
  if (both && dist(at('LWr'), at('TWr')) / L > 0.35) return no; // hands apart: not holding the club yet
  if (view === 'face' && !both) return no;
  if (view === 'dtl') { // hands hang well in front of the hips once you've bent to the ball
    const grip = at('LWr')[2] >= at('TWr')[2] ? at('LWr') : at('TWr');
    if (((grip[0] - (at('LHip')[0] + at('THip')[0]) / 2) * sign) / L < 0.22) return no;
  }
  const soft = L < 0.2 ? 0.8 : 1, found = [];
  const track = frames.map((f) => ({ t: f.t, p: f.p, w: f.w }));
  for (const id of Object.keys(SETUP_CALLS)) {
    const c = checkFor(id, club);
    if (c.view !== view || (c.aim && (!stick || !w)) || muted(c, mute)) continue;
    const seen = Math.min(...c.joints.map((j) => p[R[j]][2]));
    const level = confidenceLevel(c.cap * Math.min(1, Math.max(0.2, (seen - 0.2) / 0.5)) * soft);
    if (level === 'low') continue;
    // Read every frame on its own: the answer has to hold steady, not just average out to a miss.
    const values = track.map((f) => { try { return c.value(makeContext([f], { address: 0 }, { view, hand, heightIn, width, stick })); } catch { return NaN; } }).filter(Number.isFinite);
    if (values.length < track.length * 0.8 || middle(values) > c.margin * 0.8) continue;
    if (c.aim && c.doubt && c.doubt(makeContext(track, { address: track.length - 1 }, { view, hand, heightIn, width, stick })) < 1) continue;
    const v = median(values), r = { ...judge(v, c.range, c.margin), level };
    if (!clearMiss(c, r)) continue;
    if (id === 'd-bend' && v < 12) return no; // upright and waiting, not set up
    found.push({ id, side: r.side, text: SETUP_CALLS[id][r.side], value: v, score: Math.min(r.severity, 2.5) * c.weight });
  }
  found.sort((a, b) => b.score - a.score);
  return { ready: true, call: found[0] || null };
}

/**
 * Watches the setup on the live camera. Feed it every frame while the swing watcher says 'ready'.
 * push returns null, { call } the moment something is clearly off, or { clear: true } once you've fixed it.
 * At most two calls before a swing, and never the same one twice in a row without you moving.
 */
export class SetupWatcher {
  constructor(opts) { this.opts = opts; this.reset(); }
  reset() { this.hist = []; this.told = []; this.waiting = null; this.done = false; }
  /** You moved off the ball or the hands left: forget what was seen, but not what was said. */
  lost() { this.hist = []; }
  push(t, p, w, opts = {}) {
    if (this.done || !p) return null;
    const last = this.hist[this.hist.length - 1];
    if (last && t - last.t > FRESH) this.hist = [];
    this.hist.push({ t, p, w });
    while (this.hist.length && t - this.hist[0].t > STILL_FOR + 0.15) this.hist.shift();
    // After a call, wait for you to move before judging again.
    if (this.waiting) {
      const L = legLength([{ p }]) || 0.4;
      const moved = this.waiting.p.reduce((m, q, j) => ((q[2] > 0.5 && p[j][2] > 0.5) ? Math.max(m, dist(q, p[j]) / L) : m), 0);
      if (moved < 0.1) return null;
      this.waiting = null; this.hist = [];
      return null;
    }
    if (t - this.hist[0].t < STILL_FOR) return null;
    const { ready, call } = readSetup(this.hist, { ...this.opts, ...opts });
    if (!ready) return null;
    if (!call) { this.done = true; return this.told.length ? { clear: true } : null; }
    this.told.push(call.id);
    if (this.told.length >= 2) this.done = true; else this.waiting = { p };
    return { call };
  }
}

// ───────────── drills ─────────────

/**
 * How one swing went in a drill for one check: 'hit', 'miss', 'close' (just over the line) or 'unsure'.
 * Only a clear hit adds to a streak and only a clear miss ends it. Anything the app can't be sure of leaves it alone.
 */
export function drillResult(results, id, club = 'iron') {
  const c = checkFor(id, club), r = results.find((q) => q.id === id);
  if (!c || !r || r.level === 'low' || r.shaky) return 'unsure';
  return r.status === 'good' ? 'hit' : clearMiss(c, r) ? 'miss' : 'close';
}
/** The streak after a swing, and what to say about it. */
export function drillStep(streak, kind, { id, side } = {}) {
  if (kind === 'hit') { const n = streak + 1; return { streak: n, text: n === 1 ? 'Got it' : `${n} in a row` }; }
  if (kind === 'miss') return { streak: 0, text: CUES[id]?.[side] || 'Missed' };
  return { streak, text: kind === 'close' ? 'Close' : '' };
}

// ───────────── getting in the picture ─────────────

/** What's wrong with how you're framed, from one pose, or null. width: the picture's width over its height. */
export function framing(p, width, L) {
  if (!p) return 'Step into the picture';
  const out = (j) => p[j][1] <= 0.01 || p[j][1] >= 0.99 || p[j][0] <= 0.01 || p[j][0] >= width - 0.01;
  const head = out(0), feet = [13, 14, 17, 18].some(out);
  if (head && feet) return 'Move the phone back';
  if (head) return 'Your head is out of the picture';
  if (feet) return 'Your feet are out of the picture';
  return L && L < 0.2 ? 'Move the phone closer' : null;
}
/**
 * How the phone is standing, from its motion sensor's pull of gravity {x, y, z}. iPhones and Android phones report it
 * with opposite signs, so only the signs against each other are used. Null when it's close enough to upright.
 */
export function phoneTilt({ x, y, z } = {}, limit = 8) {
  if (![x, y, z].every(Number.isFinite) || Math.hypot(x, y, z) < 5) return null;
  const roll = (Math.atan2(Math.abs(x), Math.abs(y)) * 180) / Math.PI, pitch = (Math.atan2(z * Math.sign(y || 1), Math.hypot(x, y)) * 180) / Math.PI;
  if (Math.abs(x) > Math.abs(y)) return null; // on its side: a different problem, and the picture says so
  if (roll > limit * 0.75) return 'The phone is leaning sideways';
  if (pitch > limit) return 'The phone is tilted down'; // the screen faces up, so the back camera looks at the ground
  if (pitch < -limit) return 'The phone is tilted up';
  return null;
}
/**
 * Decides when framing help is worth saying: the same problem for a couple of seconds, never more than twice, with a
 * long gap between. Feed it every frame until the first swing.
 */
export class FramingHelp {
  constructor() { this.now = null; this.since = 0; this.last = -99; this.said = {}; }
  push(t, problem) {
    if (problem !== this.now) { this.now = problem; this.since = t; return null; }
    if (!problem || t - this.since < 2.5 || t - this.last < 7 || (this.said[problem] || 0) >= 2) return null;
    this.last = t; this.said[problem] = (this.said[problem] || 0) + 1;
    return problem;
  }
}
