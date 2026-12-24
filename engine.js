// Swing analysis. Pure math: no camera, no screen, no storage, so it can all be tested.
//
// A frame is { t, p, w }:
//   t  seconds in the video
//   p  19 joints as [x, y, confidence]. Both x and y are in units of the picture's height.
//   w  the same joints in estimated 3D metres [x, y, z]. y is down, z is away from the camera.

import { CHECKS, checkFor } from './checks.js';

export const POSITIONS = ['address', 'takeaway', 'backswing', 'top', 'transition', 'downswing', 'impact', 'follow', 'finish'];
export const POSITION_NAMES = {
  address: 'Address', takeaway: 'Takeaway', backswing: 'Backswing', top: 'Top', transition: 'Transition',
  downswing: 'Downswing', impact: 'Impact', follow: 'Follow-through', finish: 'Finish',
};

// MediaPipe landmark numbers that we keep, in storage order.
export const LANDMARKS = [0, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32];
const SLOT = {
  nose: 0, lEar: 1, rEar: 2, lSh: 3, rSh: 4, lEl: 5, rEl: 6, lWr: 7, rWr: 8, lHip: 9, rHip: 10,
  lKn: 11, rKn: 12, lAn: 13, rAn: 14, lHe: 15, rHe: 16, lTo: 17, rTo: 18,
};
export const J = SLOT;
const HANDS = new Set([SLOT.lEl, SLOT.rEl, SLOT.lWr, SLOT.rWr]);

/** Joint slots named by role: lead is the side nearer the target. */
export function roles(hand) {
  const [a, b] = hand === 'left' ? ['r', 'l'] : ['l', 'r'];
  const r = { nose: SLOT.nose };
  for (const k of ['Ear', 'Sh', 'El', 'Wr', 'Hip', 'Kn', 'An', 'He', 'To']) { r['L' + k] = SLOT[a + k]; r['T' + k] = SLOT[b + k]; }
  return r;
}

// ───────────── small math ─────────────
export const deg = (r) => (r * 180) / Math.PI;
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.min(a[2] ?? 1, b[2] ?? 1)];
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const median = (xs) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const quantile = (xs, q) => { const s = [...xs].sort((a, b) => a - b); return s[clamp(Math.round(q * (s.length - 1)), 0, s.length - 1)]; };

/** Angle at b between a and c, 0 to 180 degrees. 180 is a straight limb. */
export function jointAngle(a, b, c) {
  const u = [a[0] - b[0], a[1] - b[1]], v = [c[0] - b[0], c[1] - b[1]];
  const n = Math.hypot(...u) * Math.hypot(...v);
  return n ? deg(Math.acos(clamp((u[0] * v[0] + u[1] * v[1]) / n, -1, 1))) : NaN;
}
/** Lean of the line low→high from vertical. Positive leans toward +x times `sign`. */
export const leanFromVertical = (low, high, sign = 1) => deg(Math.atan2(sign * (high[0] - low[0]), low[1] - high[1]));
/** Tilt of a 3D line from level. Positive when `b` is higher than `a`. y is down. */
export function tilt3D(a, b) {
  const n = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  return n ? deg(Math.asin(clamp((a[1] - b[1]) / n, -1, 1))) : NaN;
}
/** Turn of a trail→lead line seen from above, face-on camera. 0 is square, positive is open to the target. */
export const turnFaceOn = (lead, trail, sign) => deg(Math.atan2(lead[2] - trail[2], sign * (lead[0] - trail[0])));
const wrap = (d) => ((d + 540) % 360) - 180;

// ───────────── cleaning up the track ─────────────

/** Weighted quadratic fit around each point. Follows a fast hand without flattening its peak. */
export function smoothTrack(t, x, w, half) {
  const n = t.length, out = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - half), b = Math.min(n - 1, i + half);
    const span = Math.max(t[i] - t[a], t[b] - t[i]) * 1.15 || 1;
    let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0, y0 = 0, y1 = 0, y2 = 0;
    for (let k = a; k <= b; k++) {
      const u = (t[k] - t[i]) / span, g = (1 - Math.abs(u) ** 3) ** 3 * (w[k] + 1e-3), u2 = u * u;
      s0 += g; s1 += g * u; s2 += g * u2; s3 += g * u2 * u; s4 += g * u2 * u2;
      y0 += g * x[k]; y1 += g * u * x[k]; y2 += g * u2 * x[k];
    }
    const D = s0 * (s2 * s4 - s3 * s3) - s1 * (s1 * s4 - s3 * s2) + s2 * (s1 * s3 - s2 * s2);
    out[i] = b - a < 3 || Math.abs(D) < 1e-12 ? y0 / s0
      : (y0 * (s2 * s4 - s3 * s3) - s1 * (y1 * s4 - s3 * y2) + s2 * (y1 * s3 - s2 * y2)) / D;
  }
  return out;
}

/** Replace single-frame jumps with the local median. Returns which samples were replaced. */
export function rejectJumps(x, limit, reach = 3) {
  const out = [...x], bad = new Array(x.length).fill(false);
  for (let i = 0; i < x.length; i++) {
    const win = x.slice(Math.max(0, i - reach), i + reach + 1);
    if (win.length < 4) continue;
    const m = median(win), mad = median(win.map((v) => Math.abs(v - m))) * 1.4826;
    // A fast, steady movement also sits far from the median, so compare with both neighbours too.
    const prev = x[i - 1], next = x[i + 1];
    const lonely = prev === undefined || next === undefined || (Math.abs(x[i] - prev) > limit && Math.abs(x[i] - next) > limit && (x[i] - prev) * (x[i] - next) > 0);
    if (Math.abs(x[i] - m) > Math.max(limit, 3 * mad) && lonely) { out[i] = prev !== undefined && next !== undefined ? (prev + next) / 2 : m; bad[i] = true; }
  }
  return { x: out, bad };
}

/** Fill weak joints from their neighbours in time, drop jumps, then smooth. */
export function cleanTrack(frames, realFps = 60) {
  const ok = frames.filter((f) => f.p);
  if (ok.length < 5) return [];
  const t = ok.map((f) => f.t), L = legLength(ok) || 0.4;
  const out = ok.map((f) => ({ t: f.t, p: f.p.map((q) => [...q]), w: f.w ? f.w.map((q) => [...q]) : null }));
  const gapMax = 0.25;
  for (let j = 0; j < LANDMARKS.length; j++) {
    const v = ok.map((f) => f.p[j][2]);
    const half = Math.round(clamp((HANDS.has(j) ? 0.03 : 0.05) * realFps, 2, 8));
    const channels = [['p', 0, L * 0.12], ['p', 1, L * 0.12]];
    if (ok[0].w) channels.push(['w', 0, 0.12], ['w', 1, 0.12], ['w', 2, 0.18]);
    for (const [key, c, limit] of channels) {
      const raw = ok.map((f) => (f[key] ? f[key][j][c] : 0));
      const filled = [...raw];
      for (let i = 0; i < raw.length; i++) {
        if (v[i] >= 0.3) continue;
        let a = i - 1, b = i + 1;
        while (a >= 0 && v[a] < 0.3) a--;
        while (b < raw.length && v[b] < 0.3) b++;
        if (a >= 0 && b < raw.length && t[b] - t[a] < gapMax) filled[i] = raw[a] + ((raw[b] - raw[a]) * (t[i] - t[a])) / (t[b] - t[a]);
      }
      const { x, bad } = rejectJumps(filled, limit);
      const s = smoothTrack(t, x, v.map((q, i) => (bad[i] ? 0.1 : q)), half);
      for (let i = 0; i < s.length; i++) out[i][key][j][c] = s[i];
    }
  }
  return out;
}

/** Typical leg length in the picture. The legs stay side-on enough in both views to act as a ruler. */
export function legLength(frames) {
  const ls = [];
  for (const { p } of frames) {
    if (!p) continue;
    for (const [h, k, a] of [[SLOT.lHip, SLOT.lKn, SLOT.lAn], [SLOT.rHip, SLOT.rKn, SLOT.rAn]]) {
      if (Math.min(p[h][2], p[k][2], p[a][2]) > 0.4) ls.push(dist(p[h], p[k]) + dist(p[k], p[a]));
    }
  }
  return ls.length ? quantile(ls, 0.6) : 0;
}

// ───────────── finding the swing ─────────────

/** Where the hands are. When one wrist is hidden behind the other, trust the one the camera can see. */
export function bestOf(a, b) {
  const wa = Math.max(0.02, (a[2] ?? 1) - 0.15) ** 2, wb = Math.max(0.02, (b[2] ?? 1) - 0.15) ** 2, k = wa / (wa + wb);
  return [a[0] * k + b[0] * (1 - k), a[1] * k + b[1] * (1 - k), Math.max(a[2] ?? 1, b[2] ?? 1)];
}
const handsOf = (f) => bestOf(f.p[SLOT.lWr], f.p[SLOT.rWr]);

/**
 * Your setup, averaged over the moment you stood still before the swing. Almost every reading is a change since setup,
 * so one shaky frame there would tilt all of them. Walks back from address while the body and hands stay put, for up to
 * 0.4 s of video, and takes the middle of each joint. How visible each joint was still comes from the address frame.
 */
export function settledFrame(track, i, L = legLength(track)) {
  const f0 = track[i], from = track.slice(0, i + 1), keys = [SLOT.lSh, SLOT.rSh, SLOT.lHip, SLOT.rHip, SLOT.lAn, SLOT.rAn], use = [];
  if (!f0 || !L) return f0;
  const H = handsOf(f0);
  for (let k = from.length - 1; k >= 0 && f0.t - track[k].t <= 0.4 && use.length < 60; k--) {
    const f = track[k];
    if (keys.some((j) => dist(f.p[j], f0.p[j]) > 0.045 * L) || dist(handsOf(f), H) > 0.045 * L) break;
    use.push(f);
  }
  if (use.length < 3) return f0;
  const middle = (key) => f0[key].map((q, j) => q.map((v, c) => (key === 'p' && c === 2 ? v : median(use.map((f) => f[key][j][c])))));
  return { t: f0.t, p: middle('p'), w: f0.w && use.every((f) => f.w) ? middle('w') : f0.w };
}
const chestOf = (f) => mid(f.p[SLOT.lSh], f.p[SLOT.rSh]);

/** Hand height over the shoulders in leg lengths. About -0.6 at address, +0.2 at the top. Same in both views. */
export function handHeights(frames, L = legLength(frames)) {
  return frames.map((f) => (chestOf(f)[1] - handsOf(f)[1]) / L);
}

/**
 * Every full high → low → high pass of the hands, fastest first is not implied: in time order.
 * Each is frame indexes { low0, top, low, high1, end, speed }.
 */
export function locateSwings(frames, L = legLength(frames)) {
  if (frames.length < 8 || !L) return [];
  // No smoothing here: in a quick first look, impact can be a single low sample.
  const h = handHeights(frames, L), t = frames.map((f) => f.t);
  // The highest the hands get, ignoring the single highest sample in case it's a glitch. Not a share of the frames:
  // in a long range clip the swing is only a small part of it.
  const hi = [...h].sort((x, y) => y - x)[1];
  // Lowest working height. Teeing up a ball or standing with arms hanging puts the hands far below address,
  // so don't let those set the bar: address and impact sit about 1.1 to 1.2 leg-lengths below the highest point.
  // Address is about -0.6 from either angle, so anything much lower is something else. Face-on, where the top reads
  // lower, that second limit is what keeps teeing up from hiding the swing.
  const lo = Math.max(quantile(h, 0.05), hi - 1.3, -0.72);
  if (hi - lo < 0.42 || hi < -0.15) return [];
  // A high finish can sit well above the top of the backswing, so cap the span the thresholds are drawn from.
  const span = Math.min(hi - lo, 0.95), highAt = lo + 0.66 * span, lowAt = lo + 0.42 * span;
  const runs = [];
  for (let i = 0; i < h.length; i++) {
    const s = h[i] >= highAt ? 'H' : h[i] <= lowAt ? 'L' : null;
    if (!s) continue;
    const last = runs[runs.length - 1];
    if (last && last.s === s) last.b = i; else runs.push({ s, a: i, b: i });
  }
  const all = [];
  for (let r = 1; r < runs.length; r++) {
    const B = runs[r], A = runs[r - 1], C = runs[r + 1], P = runs[r - 2];
    if (B.s !== 'L' || A.s !== 'H' || !C || !P) continue;
    const peak = Math.max(...h.slice(A.a, A.b + 1));
    let top = A.b;
    while (top > A.a && h[top] < peak - 0.07) top--;
    let low = B.a;
    for (let i = B.a; i <= B.b; i++) if (h[i] < h[low]) low = i;
    const down = t[low] - t[top], through = t[C.a] - t[A.b];
    const speed = (h[top] - h[low]) / Math.max(1e-3, through + down * 0.5);
    all.push({ speed, low0: P.a, lowEnd: P.b, top, low, high1: C.a, end: C.b });
  }
  return all;
}

/** The swing to analyze. A later swing of nearly the same speed wins: practice swings come first. */
export function locateSwing(frames, L = legLength(frames)) {
  let best = null;
  for (const s of locateSwings(frames, L)) if (!best || s.speed > best.speed * 0.85) best = s;
  return best;
}

/**
 * Real swings in a clip, as time windows to analyze, each with a second or so either side.
 * Slower passes (waggles, practice swings well below full speed) are left out.
 */
export function findSwings(frames) {
  const seen = frames.filter((f) => f.p);
  const all = locateSwings(seen);
  if (!all.length) return [];
  const fast = Math.max(...all.map((s) => s.speed));
  const keep = all.filter((s) => s.speed >= fast * 0.55);
  const t = (i) => seen[clamp(i, 0, seen.length - 1)].t;
  const out = keep.map((s) => {
    const down = Math.max(t(s.low) - t(s.top), 0.12);
    return { top: t(s.top), impact: t(s.low), start: t(s.top) - down * 9, end: t(s.low) + down * 6, coreStart: t(s.top) - down * 0.5, coreEnd: t(s.low) + down * 0.7, speed: s.speed / fast };
  });
  // Neighbouring swings share the gap between them.
  for (let i = 1; i < out.length; i++) {
    const cut = (out[i - 1].impact + out[i].top) / 2;
    out[i - 1].end = Math.min(out[i - 1].end, cut); out[i].start = Math.max(out[i].start, cut);
  }
  const t0 = seen[0].t, t1 = seen[seen.length - 1].t;
  for (const w of out) { w.start = Math.max(t0, w.start); w.end = Math.min(t1, w.end); }
  return out;
}

/**
 * Which moments of a swing to read closely. Every frame through the downswing. About 60 real frames a second from the takeaway to the
 * finish. Half that while you're standing over the ball and once you're holding the finish, where nothing moves.
 * win: one of findSwings' windows. coarse: the frames it came from. high: high accuracy, which allows more frames.
 */
export function readTimes(coarse, win, { from = 0, to = Infinity, fps = 60, high = true } = {}) {
  const s = Math.max(from, win.start), e = Math.min(to, win.end), down = Math.max(0.05, win.impact - win.top), core = win.coreEnd - win.coreStart, times = [];
  const coreGap = Math.max(1, Math.ceil((core * fps) / (high ? 480 : 190))), restGap = Math.max(1, Math.floor((fps * down) / 15), Math.ceil(((e - s - core) * fps) / (high ? 600 : 150)));
  // Standing still ends where the hands last moved less than a hair between two looks in a row.
  const seen = coarse.filter((f) => f.p && f.t >= s && f.t <= win.top), L = seen.length ? legLength(seen) || 1 : 1, H = seen.map(handsOf); let still = -Infinity;
  for (let i = seen.length - 1; i > 1; i--) if (dist(H[i], H[i - 1]) < 0.02 * L && dist(H[i - 1], H[i - 2]) < 0.02 * L && win.top - seen[i].t > down * 1.5) { still = seen[i].t - down * 0.5; break; }
  const done = win.impact + down * 3.5;
  for (let k = Math.ceil(s * fps); (k + 0.5) / fps < e;) {
    const t = (k + 0.5) / fps; times.push(t);
    k += t > win.coreStart && t < win.coreEnd ? coreGap : restGap * ((t < still || t > done) && (fps * down) / restGap >= 12 ? 2 : 1);
  }
  return times;
}

/** Time window to look at closely, with room to spare at both ends. */
export function swingWindow(frames) {
  const s = locateSwing(frames);
  if (!s) return null;
  const t = (i) => frames[clamp(i, 0, frames.length - 1)].t;
  const down = Math.max(t(s.low) - t(s.top), 0.12);
  return {
    start: Math.max(t(0), t(s.top) - down * 9), end: Math.min(t(frames.length - 1), t(s.low) + down * 6),
    coreStart: t(s.top) - down * 0.5, coreEnd: t(s.low) + down * 0.7,
  };
}

const firstIndex = (a, b, test) => { for (let i = a; i <= b; i++) if (test(i)) return i; return -1; };

/** Pick the nine key frames. Returns { address: index, … } or null. */
export function findPositions(track, view, hand) {
  const L = legLength(track), s = locateSwing(track, L);
  if (!s) return null;
  const R = roles(hand), sign = hand === 'left' ? -1 : 1, n = track.length;
  const t = track.map((f) => f.t), H = track.map(handsOf), h = handHeights(track, L);
  const speed = H.map((q, i) => {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    return dist(H[a], H[b]) / L / Math.max(1e-4, t[b] - t[a]);
  });

  // Top: the slowest moment among the highest hand positions.
  const around = [s.top];
  for (let i = s.top; i >= s.low0 && h[i] > h[s.top] - 0.3; i--) around.push(i);
  for (let i = s.top; i <= s.low && h[i] > h[s.top] - 0.3; i++) around.push(i);
  const peak = Math.max(...around.map((i) => h[i]));
  const flat = around.filter((i) => h[i] >= peak - 0.04).sort((a, b) => a - b);
  let top = flat[0];
  for (const i of flat) if (speed[i] <= speed[top]) top = i;

  // Impact: an estimate from the hands, because the ball isn't tracked.
  let low = Math.max(top + 1, s.low);
  for (let i = top + 1; i < Math.min(n, s.high1 + 1); i++) if (h[i] < h[low]) low = i;

  // Address: hands at rest, just before they leave for good.
  const down = t[low] - t[top];
  const from = firstIndex(0, top, (i) => t[i] >= t[top] - down * 9);
  let leave = top;
  while (leave > from && h[leave] > h[low] + 0.35 * (h[top] - h[low])) leave--;
  let still = leave, quiet = Infinity;
  const win = Math.max(2, Math.round((leave - from) / 12));
  for (let i = leave; i - win >= from; i--) {
    const m = speed.slice(i - win, i + 1).reduce((a, b) => a + b, 0) / (win + 1);
    if (m < quiet * 0.7) { quiet = m; still = i - Math.floor(win / 2); }
  }
  const rest = H[still];
  let address = still;
  for (let i = leave; i > from; i--) if (dist(H[i], rest) / L < 0.035) { address = i; break; }
  address = Math.min(address, top - 2);

  const leadArm = (i) => track[i].p[R.LWr][1] - track[i].p[R.LSh][1]; // below zero: hands above the lead shoulder
  const levelUp = (a, b) => {
    let i = firstIndex(a, b, (k) => leadArm(k) <= 0);
    if (i < 0) i = firstIndex(a, b, (k) => h[k] >= h[address] + 0.65 * (h[top] - h[address]));
    return i;
  };
  const backswing = clamp(levelUp(address + 1, top), address + 2, top - 1);
  // Takeaway: shaft about level, hands about a quarter of the way up to lead-arm-level.
  let takeaway = clamp(firstIndex(address, backswing, (i) => h[i] >= h[address] + 0.27 * (h[backswing] - h[address])), address + 1, backswing - 1);
  // Down the line the trail wrist often hides behind the lead hand here. If the hands are hard to see,
  // move a frame or two to where they're clearest. The takeaway is slow, so the numbers barely change.
  const handSeen = (i) => Math.max(track[i].p[SLOT.lWr][2], track[i].p[SLOT.rWr][2]);
  const nudge = Math.max(1, Math.round((backswing - address) * 0.08));
  if (handSeen(takeaway) < 0.6) {
    let bestI = takeaway;
    for (let i = Math.max(address + 1, takeaway - nudge); i <= Math.min(backswing - 1, takeaway + nudge); i++) if (handSeen(i) > handSeen(bestI) + 0.05) bestI = i;
    takeaway = bestI;
  }
  let downswing = firstIndex(top + 1, low, (i) => leadArm(i) >= 0 && h[i] < h[top] - 0.05);
  if (downswing < 0) downswing = firstIndex(top + 1, low, (i) => h[i] <= h[low] + 0.6 * (h[top] - h[low]));
  if (downswing < 0) downswing = Math.round((top + low) / 2);

  let impact = low;
  if (view === 'face') {
    // The hands pass a little ahead of where they started.
    const goal = H[address][0] * sign + 0.07 * L;
    const c = firstIndex(downswing, Math.min(n - 1, s.high1), (i) => H[i][0] * sign >= goal);
    if (c > 0) impact = c > downswing && Math.abs(H[c - 1][0] * sign - goal) < Math.abs(H[c][0] * sign - goal) ? c - 1 : c;
  }
  impact = clamp(impact, downswing + 1, n - 3);
  downswing = Math.min(downswing, impact - 1);
  const goalT = t[top] + 0.38 * (t[downswing] - t[top]);
  let transition = top + 1;
  for (let i = top + 1; i < downswing; i++) if (Math.abs(t[i] - goalT) < Math.abs(t[transition] - goalT)) transition = i;

  const after = firstIndex(impact, n - 1, (i) => h[i] > h[address] + 0.75 * (h[top] - h[address]));
  const highPart = after < 0 ? n - 1 : after;
  let follow = firstIndex(impact + 1, highPart, (i) => h[i] >= h[impact] + 0.33 * (h[highPart] - h[impact]));
  follow = clamp(follow < 0 ? impact + 1 : follow, impact + 1, n - 2);
  const fastest = Math.max(...speed.slice(top, highPart + 1));
  let finish = firstIndex(Math.max(highPart, follow + 1), n - 1, (i) => speed[i] < fastest * 0.07);
  if (finish < 0) finish = n - 1;
  finish = clamp(finish, follow + 1, n - 1);

  return { address, takeaway, backswing, top, transition, downswing, impact, follow, finish };
}

/** The part of the picture you take up over the whole swing, with a little room around it: [x0, y0, x1, y1] in picture heights. */
export function swingBox(track, pos, width = 9 / 16) {
  const L = legLength(track), xs = [], ys = [];
  for (const { p } of track.slice(pos.address, pos.finish + 1)) for (const q of p) if (q[2] > 0.3) { xs.push(q[0]); ys.push(q[1]); }
  if (!L || !xs.length) return [0, 0, width, 1];
  return [Math.max(0, Math.min(...xs) - 0.25 * L), Math.max(0, Math.min(...ys) - 0.3 * L), Math.min(width, Math.max(...xs) + 0.25 * L), Math.min(1, Math.max(...ys) + 0.15 * L)].map((v) => +v.toFixed(3));
}
/** The smallest crop of a given shape (width over height) that holds the box and stays inside the picture. */
export function cropTo(box, shape, width = 9 / 16) {
  const [x0, y0, x1, y1] = box || [0, 0, width, 1];
  const h = Math.min(Math.max(y1 - y0, (x1 - x0) / shape), 1, width / shape), w = h * shape;
  // When the box is taller than the crop can be, keep the feet and hands rather than the space overhead.
  return { x: clamp((x0 + x1) / 2 - w / 2, 0, width - w), y: clamp(y1 - y0 > h ? y1 - h : (y0 + y1) / 2 - h / 2, 0, 1 - h), w, h };
}

/**
 * How to show two golfers side by side at the same size with their feet lined up, whatever the shape of each video or how
 * big they are in it. Each: { track, pos, box, ball }, the ball kept in view when it was seen. Returns { shape, views: [{ x, y, w, h }] } in each picture's own heights;
 * a view can reach past the edge of its picture.
 */
export function matchFrames(each) {
  const m = each.map(({ track, pos, box: [x0, y0, x1, y1], ball }) => {
    const L = legLength(track) || 0.3, p = track[pos.address].p, x = (p[SLOT.lAn][0] + p[SLOT.rAn][0]) / 2, y = Math.max(p[SLOT.lAn][1], p[SLOT.rAn][1]);
    if (ball) { x0 = Math.min(x0, ball[0] - 0.1 * L); x1 = Math.max(x1, ball[0] + 0.1 * L); }
    return { L, x, y, left: (x - x0) / L, right: (x1 - x) / L, up: (y - y0) / L };
  });
  const most = (k) => Math.max(...m.map((q) => q[k])), down = 0.28, left = most('left') + 0.05, right = most('right') + 0.05, up = most('up') + 0.25;
  // Tall enough to read on half a phone's width, not so tall that the buttons leave the screen.
  const shape = clamp((left + right) / (up + down), 0.52, 0.8), h = Math.max(up + down, (left + right) / shape), w = h * shape, spare = (w - left - right) / 2;
  return { shape, views: m.map((q) => ({ x: q.x - (left + spare) * q.L, y: q.y - (h - down) * q.L, w: w * q.L, h: h * q.L })) };
}

/** Keep hand-corrected positions in order. Returns null when the move isn't possible. */
export function movePosition(pos, name, index, count) {
  const k = POSITIONS.indexOf(name);
  const lo = k ? pos[POSITIONS[k - 1]] + 1 : 0;
  const hi = k < POSITIONS.length - 1 ? pos[POSITIONS[k + 1]] - 1 : count - 1;
  return index < lo || index > hi ? null : { ...pos, [name]: index };
}

// ───────────── timing ─────────────

/**
 * iPhones hand a web app a slowed-down copy of a slo-mo clip. A real downswing lasts about
 * a quarter of a second, so its length in the video shows how far the clip was slowed.
 */
export function slowFactor(downswingSeconds) {
  if (!(downswingSeconds > 0.6)) return 1;
  return [4, 8].reduce((a, b) => (Math.abs(Math.log(downswingSeconds / b / 0.25)) < Math.abs(Math.log(downswingSeconds / a / 0.25)) ? b : a));
}

// ───────────── can this video be analyzed? ─────────────

export const PROBLEMS = {
  noPerson: ['No golfer found', 'The camera couldn’t pick you out in enough of the video. Film with your whole body in view against a plain background.'],
  noSwing: ['No full swing found', 'The video needs your setup, backswing and finish. If it’s a long clip, trim it closer to one swing.'],
  cutOff: ['Part of your body is out of frame', 'Move the phone back until your feet and head stay in view for the whole swing.'],
  tooFar: ['You’re too small in the picture', 'At this size your joints couldn’t be tracked clearly. Move the phone closer, or use the 1× lens instead of 0.5×. Your whole body should fill about half the height of the frame or more.'],
  tooDark: ['The video is too dark', 'Film in daylight or face the light. Backlighting also makes joints hard to find.'],
  moved: ['The camera moved', 'Positions are measured against a still background. Rest the phone on a stand or your bag.'],
  wrongView: ['This looks like the other camera angle', ''],
  wrongHand: ['This looks like a swing from the other side', 'Check the right-handed or left-handed setting, then analyze it again.'],
};

export function checkQuality(track, pos, { view, hand, luma = 120, coverage = 1, jumps = 0, width = 10 }) {
  const R = roles(hand), sign = hand === 'left' ? -1 : 1, L = legLength(track), out = [];
  const add = (code, blocking, note) => out.push({ code, blocking, title: PROBLEMS[code]?.[0], text: note || PROBLEMS[code]?.[1] });
  if (coverage < 0.6) add('noPerson', true);
  if (luma < 38) add('tooDark', true);
  else if (luma < 62) out.push({ code: 'dim', title: 'Low light', text: 'The picture is dim, so readings are less certain.' });
  // Size alone doesn't decide: a small golfer the model still tracks well is analyzed, with lower confidence.
  // Only refuse when you're small AND the joints weren't seen clearly, or so small nothing can be trusted.
  const swingFrames = track.slice(pos.address, pos.finish + 1), key = [R.LSh, R.TSh, R.LHip, R.THip, R.LKn, R.TKn, R.LAn, R.TAn];
  const clear = median(swingFrames.map(({ p }) => median(key.map((j) => p[j][2]))));
  if (L < 0.07 || (L < 0.13 && clear < 0.6)) add('tooFar', true);
  else if (L < 0.2) out.push({ code: 'small', title: 'Small in frame', text: L < 0.13 ? 'You’re small in the picture, so these readings are less certain. Standing closer, or using the 1× lens instead of 0.5×, would sharpen them.' : 'Standing closer to the camera would sharpen these readings.' });

  const a = track[pos.address].p, swing = track.slice(pos.address, pos.finish + 1);
  const outside = (j) => swing.filter(({ p }) => p[j][1] < 0.004 || p[j][1] > 0.996 || p[j][0] < 0.004 || p[j][0] > width - 0.004).length / swing.length;
  const feet = Math.max(outside(R.LAn), outside(R.TAn), outside(R.LTo)), head = outside(R.nose), hands = Math.max(outside(R.LWr), outside(R.TWr));
  if (feet > 0.15 || head > 0.15) add('cutOff', true);
  else if (hands > 0.05) out.push({ code: 'handsOut', title: 'Hands leave the frame', text: 'Leave more room above your head and to the sides.' });

  // Both ankles sliding the same way before the top means the camera moved.
  const b = track[pos.top].p;
  const shift = (j) => [b[j][0] - a[j][0], b[j][1] - a[j][1]];
  const s1 = shift(R.LAn), s2 = shift(R.TAn), same = s1[0] * s2[0] + s1[1] * s2[1] > 0 ? Math.min(Math.hypot(...s1), Math.hypot(...s2)) / L : 0;
  if (same > 0.22) add('moved', true);
  else if (same > 0.1) out.push({ code: 'moved', title: 'The camera or your feet moved', text: 'Sideways measurements are less certain in this swing.' });

  const spread = Math.abs(a[R.LSh][0] - a[R.TSh][0]) / L;
  if (view === 'face' ? spread < 0.22 : spread > 0.3) add('wrongView', true, view === 'face' ? 'You chose face-on, but this looks filmed from down the line.' : 'You chose down the line, but this looks filmed face-on.');
  else {
    const top = (handsOf(track[pos.top])[0] - handsOf(track[pos.address])[0]) * sign / L;
    const toes = (a[R.LTo][0] + a[R.TTo][0] - a[R.LHe][0] - a[R.THe][0]) * sign / L;
    if (view === 'face' ? top > 0.15 : toes < -0.12) add('wrongHand', true);
  }
  if (jumps > 0.04) out.push({ code: 'others', title: 'Someone else may be in frame', text: 'Tracking jumped between people, so check the skeleton before trusting a number.' });
  return out;
}

// ───────────── measuring ─────────────

/** The readings to show for a swing. Checks that only appear when something is wrong are left out when nothing is. */
/**
 * The takeaway is where the shaft is level going back. Hand height only guesses at that, and guesses late for anyone who
 * hinges the club up early, so when the club was seen in the video, the takeaway moves to the frame where it was level.
 * One you set by hand is left alone. Returns the positions to use.
 */
/**
 * Impact, from when the ball left. hit: { i, sure }, i the last frame it was still there. At 50 frames a second or more
 * that is impact, as near as it can be told. With fewer, impact falls somewhere before the next frame, so the closer of the two to the hands' own estimate is used.
 */
export const atHit = (pos, hit, count, corrected = {}) => (!Number.isFinite(hit?.i) || corrected?.impact ? pos : movePosition(pos, 'impact', hit.sure || hit.near ? hit.i : clamp(pos.impact, hit.i, hit.i + 1), count) || pos);
export const atShaft = (pos, shaft, count, corrected = {}) => (!Number.isFinite(shaft?.i) || corrected?.takeaway ? pos : movePosition(pos, 'takeaway', shaft.i, count) || pos);
/** The checks to list. keep: your focus, which is listed even when another check stands in for it. */
export const shown = (swing, keep = null) => swing.results.filter((r) => !r.quiet || (r.under && r.id === keep));
/**
 * Where the hands are coming down is measured several ways, and they mostly say the same thing. One is listed: Hands in the slot
 * when the ball was found, otherwise Over the top. The others are still measured, but kept quiet and marked with what stands in
 * for them, so they aren't listed, drawn, counted or spoken. Without the slot, Hands past your chest still shows if it's the only one off.
 */
export function standIn(results) {
  const get = (id) => results.find((r) => r.id === id), lead = get('d-slot') || get('d-ott');
  if (!lead) return results;
  const flagged = lead.side === 'high' && lead.level !== 'low';
  return results.map((r) => (r === lead || !['d-ott', 'd-pocket', 'd-chesthands'].includes(r.id) || (r.id === 'd-chesthands' && lead.id === 'd-ott' && !flagged) ? r : { ...r, quiet: true, under: lead.id }));
}

const FAST = new Set(['transition', 'downswing', 'impact', 'follow']);
export const confidenceLevel = (c) => (c >= 0.7 ? 'high' : c >= 0.45 ? 'medium' : 'low');

/** Everything a check needs to read the swing. Distances come out in inches. */
/**
 * Which way an alignment stick on the ground points, from two taps on the picture, in degrees against the
 * camera's line of sight. Same convention as body lines: positive points left of the camera line for a
 * right-handed golfer (open), negative right of it.
 *
 * A line on the ground heads for a vanishing point on the horizon. With the phone upright, the horizon runs
 * across the middle of the picture, and the vanishing point's distance from centre gives the angle.
 * stick: { a: [x, y], b: [x, y] } in picture heights. Returns NaN if the taps can't give a direction.
 */
export const FOCAL = 1.0; // the phone's lens, in picture heights. Main camera, portrait.
export function stickAim(stick, { width = 9 / 16, hand = 'right' } = {}) {
  if (!stick?.a || !stick?.b) return NaN;
  const [near, far] = stick.a[1] >= stick.b[1] ? [stick.a, stick.b] : [stick.b, stick.a];
  // The horizon: across the middle for a level phone, lower when the phone is tilted up, higher when tilted down.
  const h = Number.isFinite(stick.h) ? stick.h : 0.5, tilt = Math.atan((h - 0.5) / FOCAL);
  const rise = near[1] - far[1];
  if (rise < 0.015 || far[1] <= h) return NaN; // flat in the picture, or reaching above the horizon
  const vx = near[0] + ((far[0] - near[0]) * (near[1] - h)) / rise, cx = width / 2;
  return deg(Math.atan((-(hand === 'left' ? -1 : 1) * (vx - cx) * Math.cos(tilt)) / FOCAL));
}

export function makeContext(track, pos, { view, hand = 'right', heightIn = 70, width = 9 / 16, stick = null, corrected = {}, shaft = null, club = 'iron', ball = null }) {
  const R = roles(hand), sign = hand === 'left' ? -1 : 1, L = legLength(track);
  const inch = (0.491 * heightIn) / L; // hip to ankle is about 49% of height
  let setup = null;
  const at = (name) => (name === 'address' ? (setup ||= settledFrame(track, pos.address, L)) : track[typeof name === 'number' ? name : pos[name]]);
  const pt = (name, j) => at(name).p[R[j]];
  const hip = (n) => mid(pt(n, 'LHip'), pt(n, 'THip')), chest = (n) => mid(pt(n, 'LSh'), pt(n, 'TSh'));
  const head = (n) => mid(pt(n, 'LEar'), pt(n, 'TEar')), hands = (n) => bestOf(pt(n, 'LWr'), pt(n, 'TWr'));
  const along = (a, b) => (b[0] - a[0]) * sign * inch; // toward the target face-on, toward the ball down the line
  const world = (n, j) => at(n).w?.[R[j]];
  /**
   * How far the hands moved sideways between two moments, following the same wrist in both. Down the line the lead
   * wrist is often hidden at setup and seen later, and the wrists are a few inches apart on the grip: switching from
   * one to the other would look like movement.
   */
  const handsAlong = (a, b) => {
    const clear = (q) => Math.max(0.02, (q[2] ?? 1) - 0.15) ** 2;
    let sum = 0, total = 0;
    for (const j of ['LWr', 'TWr']) { const k = clear(pt(a, j)) * clear(pt(b, j)); sum += k * along(pt(a, j), pt(b, j)); total += k; }
    return sum / total;
  };

  /**
   * How far the hands go out in the takeaway: { inches, i }. Hands often keep pushing out after the shaft is level, so when
   * they're out, this is the farthest they get by the time they've risen about a quarter of the way to lead-arm-level (or
   * by the takeaway, if that's later). Otherwise it's where they are at the takeaway itself.
   */
  const handsOut = (limit) => {
    const T = pos.takeaway, a = chest('address')[1] - hands('address')[1], b = chest(pos.backswing)[1] - hands(pos.backswing)[1];
    let end = T; while (end < pos.backswing - 1 && chest(end)[1] - hands(end)[1] < a + 0.27 * (b - a)) end++;
    let best = { inches: handsAlong('address', T), i: T };
    for (let i = pos.address + 1; i <= end; i++) {
      // The middle of three frames, so one jumpy frame can't set the number.
      const v = median([i - 1, i, Math.min(i + 1, end)].map((k) => handsAlong('address', k)));
      if (v > limit && v > best.inches) best = { inches: v, i };
    }
    return best;
  };
  /**
   * Which way the hands leave the ball, in degrees: 0 is straight back along the ground, 90 is straight up. Face-on both
   * are read from the picture. Down the line your hands go back toward the camera, which the picture can't show and which
   * makes them look higher than they are, so both come from the estimated 3D pose. `far` is how far back, in inches.
   * Follows the same wrist throughout.
   */
  const handsLeave = (a, b) => {
    const clear = (q) => Math.max(0.02, (q[2] ?? 1) - 0.15) ** 2;
    // The 3D pose comes out at the model's own idea of your size, so scale it by its legs.
    const leg = (n) => ['L', 'T'].map((k) => { const [h, m, f] = ['Hip', 'Kn', 'An'].map((j) => world(n, k + j)); return h ? Math.hypot(h[0] - m[0], h[1] - m[1], h[2] - m[2]) + Math.hypot(m[0] - f[0], m[1] - f[1], m[2] - f[2]) : NaN; }).reduce((x, y) => x + y) / 2;
    const deep = view === 'face' ? 0 : (0.491 * heightIn) / leg(a);
    let up = 0, back = 0, total = 0;
    for (const j of ['LWr', 'TWr']) {
      const k = clear(pt(a, j)) * clear(pt(b, j));
      up += k * (view === 'face' ? (pt(a, j)[1] - pt(b, j)[1]) * inch : (world(a, j)[1] - world(b, j)[1]) * deep);
      back += k * (view === 'face' ? -along(pt(a, j), pt(b, j)) : (world(a, j)[2] - world(b, j)[2]) * deep);
      total += k;
    }
    return { angle: deg(Math.atan2(up / total, back / total)), far: back / total };
  };
  /**
   * The body at the exact moment the lead arm is level coming down, worked out between the two frames either side.
   * At 60 frames a second the hands move about 4 in a frame here, too much to take the nearest one.
   * A position set by hand is used as it is.
   */
  let level = null;
  const levelDown = () => {
    if (level) return level;
    const D = pos.downswing, gap = (i) => track[i].p[R.LWr][1] - track[i].p[R.LSh][1]; // below zero: hands above the shoulder
    let k = -1;
    if (!corrected.downswing) for (let i = pos.top + 1; i <= Math.min(pos.impact, track.length - 1); i++) if (gap(i - 1) < 0 && gap(i) >= 0 && (k < 0 || Math.abs(i - D) < Math.abs(k - D))) k = i;
    if (k < 0) return (level = track[D].p);
    const f = gap(k - 1) / (gap(k - 1) - gap(k)), A = track[k - 1].p, B = track[k].p;
    return (level = A.map((q, j) => [q[0] + (B[j][0] - q[0]) * f, q[1] + (B[j][1] - q[1]) * f, Math.min(q[2], B[j][2])]));
  };
  /** How far the hands are past a line up through the spine, toward the ball, at the hands' own height. Negative: behind it. */
  const pastSpine = (p) => {
    const h = mid(p[R.LHip], p[R.THip]), q = mid(p[R.LSh], p[R.TSh]), w = bestOf(p[R.LWr], p[R.TWr]);
    return (w[0] - (h[0] + ((q[0] - h[0]) * (w[1] - h[1])) / (q[1] - h[1]))) * sign * inch;
  };
  /**
   * How far the hands are above the middle of the slot, square to it: positive is over it, toward the ball. The slot comes
   * from the real ball and the golfer's own setup, so it doesn't matter where the backswing went. NaN when the ball wasn't seen.
   */
  const aboveSlot = (p) => {
    if (!ball) return NaN;
    const { low, high } = slotAngles(ball, hands('address'), pt('address', 'TSh'), sign), a = (low + high) / 2, w = bestOf(p[R.LWr], p[R.TWr]);
    return (Math.sin(a) * sign * (w[0] - ball[0]) - Math.cos(a) * (w[1] - ball[1])) * inch;
  };
  /** How far the hands are in front of the middle of the trail upper arm. */
  const pastBicep = (p) => (bestOf(p[R.LWr], p[R.TWr])[0] - (p[R.TSh][0] + p[R.TEl][0]) / 2) * sign * inch;

  /**
   * Signed distance of a point from the plane line, in inches, as seen down the line.
   * The line runs from the hands at address up through the trail shoulder at address.
   * Positive is above the line (toward the ball: steep, "over the top"), negative below it (flat, from the inside).
   */
  const fromPlane = (q) => {
    const A = hands('address'), B = pt('address', 'TSh');
    const ux = B[0] - A[0], uy = B[1] - A[1], n = Math.hypot(ux, uy) || 1;
    const cross = (ux * (q[1] - A[1]) - uy * (q[0] - A[0])) / n;
    // Which side is "above": the side a point toward the ball falls on.
    const ref = ux * 0 - uy * sign;
    return (Math.sign(ref) || 1) * cross * inch;
  };

  /**
   * Aim of a body line at address, seen down the line, in degrees. 0 is parallel to the camera's line of sight,
   * which is the aim line when the phone sits behind you on it. Positive is open (pointing left of the aim line
   * for a right-handed golfer), negative is closed.
   * Perspective is undone using the 3D depth of each end, assuming a standard phone lens.
   */
  const aimOf = (n, lead, trail) => {
    const a = at(n), wl = lead(a.w), wt = trail(a.w), pl = lead(a.p), pq = trail(a.p);
    if (!wl || !wt) return NaN;
    const metresPer = (inch * 0.0254), D = FOCAL * metresPer, cx = width / 2;
    const flat = (q, w) => cx + (q[0] - cx) * (D + w[2]) / D; // as if at the hips' depth
    const across = -sign * (flat(pl, wl) - flat(pq, wt)) * metresPer; // positive: lead end further from the ball
    const len = Math.hypot(wl[0] - wt[0], wl[2] - wt[2], (wl[1] - wt[1]) * 0.3);
    return len > 0.05 ? deg(Math.asin(clamp(across / len, -1, 1))) : NaN;
  };
  const jw = (j) => (q) => q?.[R[j]];
  const avg = (u, v) => [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2, (u[2] + v[2]) / 2];
  const footMid = (side) => (q) => q && avg(q[R[side + 'He']], q[R[side + 'To']]);
  // Read over the still moment before the swing starts, not one frame: steadier, and never mid-takeaway.
  const settled = (lead, trail) => {
    const i = pos.address, t0 = track[i].t, vals = [];
    for (let k = i; k >= 0 && t0 - track[k].t <= 0.4; k--) { const v = aimOf(k, lead, trail); if (Number.isFinite(v)) vals.push(v); }
    return vals.length ? median(vals) : NaN;
  };
  // Against the alignment stick when one is marked, otherwise against the camera's line of sight.
  const ref = Number.isFinite(stickAim(stick, { width, hand })) ? stickAim(stick, { width, hand }) : 0;
  const aim = {
    feet: () => settled(footMid('L'), footMid('T')) - ref,
    hips: () => settled(jw('LHip'), jw('THip')) - ref,
    shoulders: () => settled(jw('LSh'), jw('TSh')) - ref,
    stick: ref, marked: Number.isFinite(stickAim(stick, { width, hand })),
  };
  const clubInches = () => clubFrom(track[shaft?.i]?.p, shaft, 1 / inch, hand)?.inches ?? shaft?.inches;
  return { track, pos, R, sign, L, inch, view, width, at, pt, hip, chest, head, hands, clubInches, clubCut: clubCut(shaft, width, inch), phoneAway: Math.max(60, LENS * Math.max(1, width) * inch), // inches, from how big the golfer looks
    along, handsAlong, handsOut, handsLeave, levelDown, pastSpine, pastBicep, aboveSlot, shaft, club, world, fromPlane, aim, turnFaceOn, tilt3D, leanFromVertical, jointAngle, wrap };
}

// How wrong the timing of a fast position can easily be: about one frame at 60 a second.
const SLIP = 1 / 60, MOVING = ['transition', 'downswing', 'impact', 'follow'];
/** The same positions with the fast ones a moment earlier (way -1) or later (way 1). Positions set by hand stay put. */
export function slipped(track, pos, way, { slow = 1, corrected = {} } = {}) {
  const out = { ...pos };
  for (const p of MOVING) {
    if (corrected[p]) continue;
    const t = track[pos[p]].t + way * SLIP * slow;
    let i = pos[p] + way;
    while (track[i + way] && Math.abs(track[i + way].t - t) < Math.abs(track[i].t - t)) i += way;
    out[p] = clamp(i, pos.top + 1, track.length - 1);
  }
  return out;
}

/** Score one value against its range. Returns good, work or issue, and how far outside in margins. highOnly: too little is never a fault. */
export function judge(value, [lo, hi], margin, highOnly = false) {
  const miss = value < lo ? (highOnly ? 0 : value - lo) : value > hi ? value - hi : 0;
  const severity = Math.abs(miss) / margin;
  return { status: severity === 0 ? 'good' : severity <= 1 ? 'work' : 'issue', severity, side: miss < 0 ? 'low' : miss > 0 ? 'high' : null };
}

export function measure(track, pos, opts) {
  const { view, realFps = 60, quality = [], corrected = {}, timing } = opts;
  const c = makeContext(track, pos, opts);
  const soft = quality.reduce((k, q) => k * ({ dim: 0.8, small: 0.8, moved: 0.75, handsOut: 0.85, others: 0.7 }[q.code] || 1), 1);
  const rate = realFps >= 200 ? 1 : realFps >= 100 ? 0.97 : realFps >= 50 ? 0.9 : 0.6;
  const results = [];
  // Every check is read again with the fast positions a frame early and a frame late, to see if its answer survives.
  const either = [-1, 1].map((way) => makeContext(track, slipped(track, pos, way, { slow: timing?.slow, corrected }), opts));
  for (const d0 of CHECKS) {
    const d = checkFor(d0.id, opts.club); // driver targets where they differ
    if (d.view !== view || d.retired) continue;
    let value;
    try { value = d.value(c); } catch { value = NaN; }
    if (!Number.isFinite(value)) continue;
    const i = pos[d.position], near = [i - 1, i, i + 1].filter((k) => track[k]);
    const vis = (k, j) => Math.max(...j.split('|').map((x) => track[k].p[c.R[x]][2]));
    const seen = Math.min(...d.joints.map((j) => near.reduce((s, k) => s + vis(k, j), 0) / near.length));
    if (seen < 0.3) continue;
    let conf = d.cap * clamp((seen - 0.2) / 0.5, 0.2, 1) * soft;
    if (FAST.has(d.position) && !corrected[d.position]) conf *= rate;
    if (d.needsRate && realFps < d.needsRate) conf = Math.min(conf, 0.4);
    if (d.aim && !c.aim.marked) conf = Math.min(conf, 0.4); // without a stick this measures where the phone pointed as much as you
    if (d.doubt) conf *= d.doubt(c);
    const verdict = judge(value, d.range, d.margin, d.highOnly);
    // Shaky: a miss that disappears a frame either way, or a good reading that turns into a clear miss.
    const shaky = FAST.has(d.position) && !corrected[d.position] && either.some((k) => {
      let v; try { v = d.value(k); } catch { v = NaN; }
      if (!Number.isFinite(v)) return false;
      const q = judge(v, d.range, d.margin, d.highOnly);
      return verdict.status === 'good' ? q.severity >= 0.5 : q.side !== verdict.side;
    });
    const level = confidenceLevel(conf);
    // Some checks only speak up when something is wrong. Otherwise the reading is kept for Trends but marked quiet.
    const quiet = d.when === 'miss' && !d.marked?.(c) && (verdict.status === 'good' || level === 'low' || shaky), unseen = d.unseen?.(c);
    results.push({ id: d.id, position: d.position, value, conf, level, ...verdict, ...(shaky ? { shaky } : {}), ...(quiet ? { quiet } : {}), ...(unseen ? { unseen } : {}), ...(d.frame ? { i: d.frame(c) } : {}) });
  }
  const listed = standIn(results);
  return { results: listed, tempo: tempo(track, pos, { ...timing, inch: c.inch, realFps }), statuses: statuses(listed), priorities: rank(listed), detect: { ...detectNotes(track, pos, c.R), size: +c.L.toFixed(3) } };
}

/** Worst confident reading in each position. 'unsure' when nothing there can be trusted. */
export function statuses(results) {
  const order = { good: 1, work: 2, issue: 3 }, out = {};
  for (const p of POSITIONS) {
    const sure = results.filter((r) => r.position === p && r.level !== 'low' && !r.quiet);
    out[p] = sure.length ? sure.reduce((a, r) => (order[r.status] > order[a] ? r.status : a), 'good') : 'unsure';
  }
  return out;
}

/** New checks count for less, so for the same fault the proven one is the one you see. */
export const NEW = 0.8;
/** Clear misses that didn't make the top three, in the same order of importance, one per fault. */
export const others = (swing) => rank(swing.results, Infinity).filter((id) => !swing.priorities.includes(id));
/** Top three: how far off, how much it matters, how sure we are. Earlier causes edge out later symptoms. */
export function rank(results, top = 3) {
  const seen = new Set();
  return results
    .filter((r) => r.status !== 'good' && r.level !== 'low' && !r.quiet)
    .map((r) => {
      const d = CHECKS.find((k) => k.id === r.id);
      return { id: r.id, family: d.family, score: Math.min(r.severity, 2.5) * d.weight * r.conf * (r.shaky ? 0.7 : 1) * (d.trial ? NEW : 1) * (1.16 - 0.02 * POSITIONS.indexOf(r.position)) };
    })
    .sort((a, b) => b.score - a.score)
    .filter((r) => !seen.has(r.family) && seen.add(r.family))
    .slice(0, top)
    .map((r) => r.id);
}

/** Backswing time over downswing time. The ratio survives slow motion as long as the whole swing was slowed. */
export function tempo(track, pos, { slow = 1, mixed = false, inch, realFps = 60 } = {}) {
  const t = (p) => track[pos[p]].t / slow;
  const back = t('top') - t('address'), down = t('impact') - t('top');
  // Hand speed: the fastest the hands move between the top and impact. Hands, not the clubhead.
  let handMph = null;
  if (inch && realFps >= 100 && !mixed) {
    let top = 0;
    for (let i = pos.top + 1; i <= pos.impact; i++) {
      const a = handsOf(track[i - 1]), b = handsOf(track[i]), dt = (track[i].t - track[i - 1].t) / slow;
      if (dt > 0) top = Math.max(top, (dist(a, b) * inch) / dt);
    }
    handMph = top ? top / 17.6 : null; // inches a second to miles an hour
  }
  return { ratio: back / down, back, down, handMph, level: mixed ? 'low' : 'medium' };
}

/**
 * How clearly each position was seen, kept with the swing so failures can be traced later.
 * hands: how visible the best wrist was. body: the weakest of shoulders and hips. measure() adds size: leg length in
 * picture heights.
 */
export function detectNotes(track, pos, R) {
  const out = {};
  for (const p of POSITIONS) {
    const f = track[pos[p]].p, v = (j) => f[R[j]][2];
    out[p] = { hands: +Math.max(v('LWr'), v('TWr')).toFixed(2), trail: +v('TWr').toFixed(2), body: +Math.min(v('LSh'), v('TSh'), v('LHip'), v('THip')).toFixed(2) };
  }
  return out;
}

// ───────────── the whole thing ─────────────

/**
 * raw: frames from the pose model. opts: { view, hand, heightIn, width, srcFps, luma, coverage, live }.
 * live: recorded by SwingLab's own camera, so it runs at true speed however slow the swing was.
 * Returns { ok, problems, … }. `ok` is false when the video shouldn't be judged.
 */
export function analyze(raw, opts) {
  const fail = (code) => ({ ok: false, problems: [{ code, blocking: true, title: PROBLEMS[code][0], text: PROBLEMS[code][1] }] });
  const seen = raw.filter((f) => f.p);
  const coverage = raw.length ? seen.length / raw.length : 0;
  if (seen.length < 12 || coverage < 0.5) return fail('noPerson');
  const rough = locateSwing(seen);
  if (!rough) return fail('noSwing');
  const slow = opts.live ? 1 : slowFactor(seen[rough.low].t - seen[rough.top].t), realFps = (opts.srcFps || 60) * slow;
  const L = legLength(seen);
  let jumps = 0;
  for (let i = 1; i < seen.length; i++) if (seen[i].t - seen[i - 1].t < 0.2 && dist(mid(seen[i].p[9], seen[i].p[10]), mid(seen[i - 1].p[9], seen[i - 1].p[10])) > L * 0.45) jumps++;

  const scaled = seen.map((f) => ({ ...f, t: f.t / slow }));
  const sampled = 1 / Math.max(1e-3, median(scaled.slice(1).map((f, i) => f.t - scaled[i].t)));
  const track = cleanTrack(scaled, sampled).map((f, i) => ({ ...f, t: seen[i].t }));
  const pos = findPositions(track, opts.view, opts.hand);
  if (!pos) return fail('noSwing');
  const problems = checkQuality(track, pos, { ...opts, coverage, jumps: jumps / seen.length });
  if (realFps < 45) problems.push({ code: 'slowVideo', title: 'Low frame rate', text: 'At 30 frames a second the downswing is only a few frames. Film in Slo-mo for better readings.' });
  const timing = { slow, mixed: slow > 1 };
  const m = measure(track, pos, { ...opts, realFps, quality: problems, timing });
  return { ok: !problems.some((p) => p.blocking), problems, track, pos, timing, realFps, stick: opts.stick || null, club: opts.club || 'iron', ...m };
}

// ───────────── watching for a swing live ─────────────

/** Feed it poses as they arrive. States: search → partial → settle → ready → swing → done. */
export class SwingWatcher {
  constructor() { this.reset(); }
  reset() { this.state = 'search'; this.hist = []; this.since = 0; this.fast = 0; }
  push(t, p, width) {
    const go = (s) => { if (this.state !== s) { this.state = s; this.since = t; } return this.state; };
    if (!p) return t - (this.lastSeen ?? -9) > 0.8 && this.state !== 'swing' ? go('search') : this.finishIfDue(t, go);
    this.lastSeen = t;
    const f = { p }, L = legLength([f]) || this.L;
    if (!L) return this.state === 'swing' ? this.finishIfDue(t, go) : go('partial');
    this.L = this.L ? this.L * 0.8 + L * 0.2 : L;
    const H = handsOf(f), h = (chestOf(f)[1] - H[1]) / this.L;
    this.hist.push({ t, H, h });
    while (this.hist.length && this.hist[0].t < t - 0.6) this.hist.shift();
    const prev = this.hist[this.hist.length - 2];
    const speed = prev ? dist(H, prev.H) / this.L / Math.max(0.01, t - prev.t) : 0;

    if (this.state === 'swing') {
      if (h > -0.2) this.wentHigh = true;
      if (this.wentHigh && speed > 3.2) this.fast = this.fast || t;
      // Hands moved but never went up, and they're still again at the ball: that was a waggle or a new stance, not a swing.
      if (!this.wentHigh && !this.fast) {
        const span = Math.max(...this.hist.map((q) => dist(q.H, H))) / this.L;
        if (this.hist.length > 3 && t - this.hist[0].t > 0.42 && span < 0.07 && h < -0.36) return go('ready');
      }
      return this.finishIfDue(t, go);
    }
    const inFrame = [0, 13, 14, 17, 18].every((j) => p[j][1] > 0.01 && p[j][1] < 0.99 && p[j][0] > 0.01 && p[j][0] < width - 0.01);
    if (!inFrame) return go('partial');
    const move = Math.max(...this.hist.map((q) => dist(q.H, H))) / this.L;
    const quiet = this.hist.length > 3 && t - this.hist[0].t > 0.42 && move < 0.07 && h < -0.36;
    if (this.state === 'ready') {
      if (h > -0.32 || (move > 0.3 && speed > 0.8)) { this.fast = 0; this.wentHigh = false; return go('swing'); }
      return this.state;
    }
    return go(quiet ? 'ready' : 'settle');
  }
  finishIfDue(t, go) {
    if (this.state !== 'swing') return this.state;
    if (this.fast && t - this.fast > 1.1) return go('done');
    if (!this.fast && t - this.since > 5) return go('settle'); // walked off or put the club down
    return this.state;
  }
}

// ───────────── club guide ─────────────

/**
 * Where a textbook club would be at each position, built from your own hands. SwingLab can't see the club,
 * so this is a guide to compare against, not a measurement. It assumes a mid iron (37 in), the club length
 * most teaching positions are described with. Down the line it also returns the plane zone: the wedge between
 * the shaft line at setup and the line from the ball through the trail shoulder.
 *
 * ball: where the real ball was seen, if it was. Otherwise it's worked out from the hands and a usual shaft angle.
 * Returns { ball, seen, zone: [ball, shaftEnd, shoulderEnd] | null, position, club: { from, to } | null, head, note } in picture units.
 */
/**
 * The two edges of the slot, as angles up from the ground at the ball. Top: through the trail shoulder. Bottom: up the shaft
 * line at setup, but never less than 9° or more than 12° under the top. Hands set very low or high would otherwise make the
 * slot as wide or as tight as the setup is off.
 */
export function slotAngles(ball, handsAt, shoulder, sign) {
  const rise = (q) => Math.atan2(ball[1] - q[1], sign * (ball[0] - q[0])), high = rise(shoulder), D = Math.PI / 180;
  return { high, low: clamp(rise(handsAt), high - 12 * D, high - 9 * D) };
}
/** About where the hands hold the club: the clearer wrist, carried on a little along its forearm. */
export const gripOf = (p, R) => bestOf(...['L', 'T'].map((k) => { const w = p[R[k + 'Wr']], e = p[R[k + 'El']]; return [w[0] + (w[0] - e[0]) * 0.3, w[1] + (w[1] - e[1]) * 0.3, Math.min(w[2], e[2] + 0.2)]; }));
/** How far past the tracked wrist the middle of the grip is, in inches. The tracker marks the wrist joint, not the hands on the club. */
export const TO_GRIP = 3.5;
/** How many times its own long side away a thing has to be to just fill the picture, for an iPhone's 1× lens shooting video. */
export const LENS = 0.78;
/** Whether a club that was found ends at the side of the picture, so the rest of it is out of sight and it's really further out than it
 * measures. width: the picture's, in picture heights. inch: inches to a picture height. The found end is the middle of the head, about 2.5 in short of its edge. */
export const clubCut = (shaft, width, inch) => !!shaft?.to && shaft.by !== 'you' && Math.min(shaft.to[0], width - shaft.to[0]) * inch < 3.5;
/**
 * The club at P2, from the hands to the clubhead: { from, to, inches }, inches being how far across the picture the head is from the hands,
 * positive away from the ball. shaft: what was found or marked. p: the joints on that frame. perIn: picture heights to the inch.
 * It starts at the grip, a hand's length on from the clearer wrist along the forearm. A shaft that was seen is carried back along its own line
 * to there, unless it was seen starting well away from the tracked hands: then they were off, and it's left as it was found. Null when there's no clubhead.
 */
export function clubFrom(p, shaft, perIn, hand = 'right') {
  if (!shaft?.to || !shaft.from || !p || !perIn) return null;
  const R = roles(hand), s = hand === 'left' ? -1 : 1, k = p[R.LWr][2] >= p[R.TWr][2] ? 'L' : 'T', w = p[R[k + 'Wr']], e = p[R[k + 'El']], n = Math.hypot(w[0] - e[0], w[1] - e[1]);
  const on = (TO_GRIP * perIn * Math.min(1, n / (3 * perIn))) / (n || 1), grip = [w[0] + (w[0] - e[0]) * on, w[1] + (w[1] - e[1]) * on], across = (a) => ((a[0] - shaft.to[0]) * s) / perIn;
  if (shaft.by === 'you') return { from: grip, to: shaft.to, inches: across(grip) };
  const L = Math.hypot(shaft.to[0] - shaft.from[0], shaft.to[1] - shaft.from[1]) || 1e-6, d = [(shaft.to[0] - shaft.from[0]) / L, (shaft.to[1] - shaft.from[1]) / L], back = (grip[0] - shaft.from[0]) * d[0] + (grip[1] - shaft.from[1]) * d[1];
  if (Math.abs(back) > 8 * perIn) return { from: shaft.from, to: shaft.to, inches: shaft.inches };
  const from = [shaft.from[0] + d[0] * Math.min(0, back), shaft.from[1] + d[1] * Math.min(0, back)];
  return { from, to: shaft.to, inches: across(from) };
}
const paths = new WeakMap();
/**
 * The hands' path for drawing: one point for every frame, following the grip. Tracking gets shaky when the hands blur coming
 * down, for three reasons, and each is undone here. The two wrists trade places as the clearer one, so the change-over is
 * spread out. Some videos, screen recordings above all, repeat frames, so repeats are filled in from their neighbours. And
 * single bad frames pull the line about, so a smooth curve is fitted that ignores the odd one out. Measurements don't use this.
 */
export function handPath(track, pos, hand = 'right') {
  const had = paths.get(track), key = `${hand} ${pos.address} ${pos.top} ${pos.impact}`; if (had?.key === key) return had.path;
  const R = roles(hand), n = track.length, L = legLength(track) || 0.4, down = Math.max(1e-3, track[pos.impact].t - track[pos.top].t);
  const each = ['L', 'T'].map((k) => track.map(({ p }) => { const w = p[R[k + 'Wr']], e = p[R[k + 'El']]; return [w[0] + (w[0] - e[0]) * 0.3, w[1] + (w[1] - e[1]) * 0.3, Math.max(0.02, Math.min(w[2], e[2] + 0.2) - 0.15) ** 2]; }));
  const around = (i, r, f) => { let s = 0, c = 0; for (let k = Math.max(0, i - r); k <= Math.min(n - 1, i + r); k++) { const g = 1 + r - Math.abs(k - i); s += g * f(k); c += g; } return s / c; };
  // The middle of the grip: a steady mix of the two wrists, each moved over by the usual gap between them.
  const share = track.map((_, i) => around(i, 4, (k) => each[0][k][2] / (each[0][k][2] + each[1][k][2]))), gap = [0, 1].map((c) => track.map((_, i) => around(i, 4, (k) => each[0][k][c] - each[1][k][c])));
  const raw = track.map((_, i) => [0, 1].map((c) => { const m = share[i], now = each[0][i][2] / (each[0][i][2] + each[1][i][2]); return now * (each[0][i][c] - (1 - m) * gap[c][i]) + (1 - now) * (each[1][i][c] + m * gap[c][i]); }));
  // Repeats: the hands hardly move for a frame in the middle of moving fast.
  const step = raw.map((q, i) => (i ? dist(q, raw[i - 1]) : 0)), keep = [];
  for (let i = 0; i < n; i++) if (!(i > pos.address && i < n - 1 && Math.max(step[i - 1] || 0, step[i + 1]) > 0.035 * L && step[i] < 0.2 * Math.max(step[i - 1] || 0, step[i + 1]))) keep.push(i);
  const t = keep.map((i) => track[i].t), fit = [0, 1].map((c) => keep.map((i) => raw[i][c])), out = [0, 1].map((c) => [...fit[c]]);
  const reach = keep.map((_, i) => { const w = 0.17 * down; let r = 2; while (r < 12 && (t[Math.min(t.length - 1, i + r + 1)] - t[Math.max(0, i - r - 1)]) / 2 <= w) r++; return r; });
  let trust = keep.map(() => 1);
  for (let round = 0; round < 3; round++) {
    // smoothTrack takes one width, so do each width that's needed and pick per frame.
    for (const r of new Set(reach)) for (const c of [0, 1]) { const s = smoothTrack(t, fit[c], trust, r); reach.forEach((q, i) => { if (q === r) out[c][i] = s[i]; }); }
    const off = keep.map((_, i) => Math.hypot(fit[0][i] - out[0][i], fit[1][i] - out[1][i])), usual = Math.max(0.012 * L, median(off) * 3);
    trust = off.map((d) => (d < usual * 2.5 ? (1 - (d / (usual * 2.5)) ** 2) ** 2 : 0) + 0.02);
  }
  let k = 0; const path = track.map((f, i) => { while (k < keep.length - 2 && keep[k + 1] <= i) k++; const a = k, b = Math.min(k + 1, keep.length - 1), u = b === a ? 0 : clamp((f.t - t[a]) / (t[b] - t[a]), 0, 1); return [0, 1].map((c) => out[c][a] + (out[c][b] - out[c][a]) * u); });
  paths.set(track, { key, path }); return path;
}
/** The same points with a smooth curve through them, for drawing. */
export function curve(pts, per = 4) {
  if (pts.length < 3) return pts;
  const out = []; for (let i = 0; i < pts.length - 1; i++) { const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(pts.length - 1, i + 2)]; for (let k = 0; k < per; k++) { const u = k / per, u2 = u * u, u3 = u2 * u; out.push([0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * u + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * u2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * u3))); } }
  out.push(pts[pts.length - 1]); return out;
}
export const GUIDE_CLUB_IN = 37, GUIDE_DRIVER_IN = 45;
export function clubGuide({ track, pos, view, hand = 'right', heightIn = 70, index, club = 'iron', ball: seen = null }) {
  const driver = club === 'driver', LEN = driver ? GUIDE_DRIVER_IN : GUIDE_CLUB_IN;
  const c = makeContext(track, pos, { view, hand, heightIn }), s = c.sign, Lp = LEN / c.inch;
  const A = c.hands('address'), at = track[pos.address].p;
  const ground = median(['LHe', 'LTo', 'THe', 'TTo'].map((j) => at[c.R[j]][1]));
  // Shaft angle at setup: steep enough that the clubhead reaches the ground from where your hands are.
  // A small error in how tall you look moves this a lot when the shaft is steep, so it's kept to angles golfers really use.
  const DEG = Math.PI / 180, down = clamp(Math.asin(clamp((ground - A[1]) * c.inch / LEN, 0.35, 0.95)), (driver ? 38 : 47) * DEG, (driver ? 52 : 60) * DEG);
  // Face-on, the ball sits a little ahead of centre for an iron, and inside the lead heel for a driver.
  const ankL = c.pt('address', 'LAn'), ankT = c.pt('address', 'TAn'), heelL = c.pt('address', 'LHe');
  const faceBall = driver ? heelL[0] - s * Math.abs(ankL[0] - ankT[0]) * 0.08 : (ankL[0] + ankT[0]) / 2 + s * Math.abs(ankL[0] - ankT[0]) * 0.08;
  const ball = view !== 'dtl' ? [faceBall, ground] : seen || [A[0] + (s * (ground - A[1])) / Math.tan(down), ground];
  const unit = (v) => { const n = Math.hypot(v[0], v[1]) || 1; return [v[0] / n, v[1] / n]; };
  const along = (from, dir, len) => [from[0] + dir[0] * len, from[1] + dir[1] * len];
  let zone = null;
  if (view === 'dtl') {
    const sh = c.pt('address', 'TSh');
    const { low, high } = slotAngles(ball, A, sh, s);
    const ray = (a, len) => along(ball, [-s * Math.cos(a), -Math.sin(a)], len);
    zone = [ball, ray(low, Lp * 2.1), ray(high, Lp * 2.4)];
  }
  // Which position is on screen: only exact positions get a club, give or take a frame.
  const position = POSITIONS.find((p) => Math.abs(pos[p] - index) <= 1) || null;
  const kind = driver ? 'driver' : 'iron', perIn = 1 / c.inch; // picture units per inch, for drawing the grip and clubhead to scale
  if (!position || position === 'finish') return { ball, seen: !!seen, zone, position, club: null, kind, perIn, note: position ? null : 'Step to a position to see the club guide.' };
  const H = c.hands(index), sh = c.pt(index, 'LSh');
  const lead = unit([H[0] - sh[0], H[1] - sh[1]]);
  // Perpendicular to the lead arm, on the upward side: a full wrist hinge with the lead arm level.
  const hinge = (() => { const a = [-lead[1], lead[0]], b = [lead[1], -lead[0]]; return a[1] < b[1] ? a : b; })();
  const deg2 = (d) => (d * Math.PI) / 180;
  const toGround = (dir) => Math.max(0.2 * Lp, (ground - H[1]) / Math.max(0.2, dir[1]));
  let dir, len, note, toe = null;
  if (view === 'face') {
    ({
      address: () => {
        if (driver) { dir = unit([ball[0] - H[0], ground - H[1]]); len = toGround(dir); note = 'Shaft from your hands out to the ball forward in your stance, hands about level with it'; }
        else { dir = [-s * Math.sin(deg2(5)), Math.cos(deg2(5))]; len = toGround(dir); note = 'Shaft hanging nearly straight down, hands just ahead of the ball'; }
      },
      takeaway: () => { dir = [-s, 0]; len = Lp; note = 'Shaft parallel to the ground, pointing away from the target'; },
      backswing: () => { dir = hinge; len = Lp * 0.85; note = 'Wrists hinged: the shaft about square to your lead arm, pointing up'; },
      top: () => { const up = driver ? 0 : 20; dir = [s * Math.cos(deg2(up)), -Math.sin(deg2(up))]; len = Lp * 0.9; note = driver ? 'Shaft about parallel to the ground, pointing toward the target' : 'Shaft a little short of parallel, pointing toward the target'; },
      transition: () => { dir = [s * Math.cos(deg2(20)), -Math.sin(deg2(20))]; len = Lp * 0.9; note = 'Still set: the club hasn’t moved yet as your lower body starts down'; },
      downswing: () => { dir = hinge; len = Lp * 0.85; note = 'Angle held: the shaft about square to your lead arm, pointing up'; },
      impact: () => {
        if (driver) { dir = unit([ball[0] - H[0], ground - H[1]]); len = toGround(dir); note = 'Shaft nearly upright, hands about level with the ball, catching it slightly on the way up'; }
        else { dir = [-s * Math.sin(deg2(10)), Math.cos(deg2(10))]; len = toGround(dir); note = 'Shaft leaning toward the target, hands ahead of the ball'; }
      },
      follow: () => { dir = [s, 0]; len = Lp; note = 'Shaft parallel to the ground, pointing at the target'; },
    })[position]();
  } else {
    const plane = unit([zone[1][0] - ball[0], zone[1][1] - ball[1]]); // up the bottom edge of the slot, away from the ball
    // Shaft level and on the target line: seen from behind, the clubhead is at the height of the hands and just outside
    // them, with the toe up and leaning with your spine.
    const ends = () => { const h = c.hip('address'), q = c.chest('address'); dir = [s, 0]; len = 1.5 / c.inch; toe = unit([q[0] - h[0], q[1] - h[1]]); };
    ({
      address: () => { dir = unit([ball[0] - A[0], ball[1] - A[1]]); len = Lp; note = 'Shaft from your hands down to the ball'; },
      takeaway: () => { ends(); note = 'Shaft level and pointing at the camera, so all you see is the clubhead, level with the hands and just outside them, toe up'; },
      backswing: () => { dir = unit([H[0] - ball[0], H[1] - ball[1]]); len = Lp * 0.85; note = 'Shaft pointing back down at the ball line'; },
      top: () => { dir = unit([s * 0.2, -1]); len = Lp * 0.12; note = 'Shaft parallel to the target line, pointing at the target, away from the camera'; },
      transition: () => { dir = unit([s * 0.2, -1]); len = Lp * 0.12; note = 'Hands dropping inside the zone before the body unwinds'; },
      downswing: () => { dir = plane; len = Lp * 0.85; note = 'Shaft in the slot, the grip end pointing down at the ball'; },
      impact: () => { dir = unit([ball[0] - H[0], ball[1] - H[1]]); len = Math.hypot(ball[0] - H[0], ball[1] - H[1]); note = 'Shaft back on its setup line, through the ball'; },
      follow: () => { ends(); note = 'Shaft level again and pointing at the target, so the clubhead is behind the hands, toe up'; },
    })[position]();
  }
  // On the ground: the hosel just short of the ball, the sole flat and the toe pointing away from you.
  let to = along(H, dir, len); const grounded = view === 'dtl' && ['address', 'impact'].includes(position);
  if (grounded) { to = [ball[0] - s * 1.6 / c.inch, ball[1] + (seen ? 0.6 / c.inch : 0)]; toe = [s, 0]; }
  return { ball, seen: !!seen, zone, position, club: { from: H, to, full: len > Lp * 0.5, toe, endOn: !!toe && !grounded }, kind, perIn, note };
}
