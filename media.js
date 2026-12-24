// Reading frames out of a video, and recording from the camera.
import { startPose, restartPose, detect } from './pose.js';
import { analyze, atShaft, measure, makeContext, findSwings, clamp, median, POSITIONS, atHit, legLength, readTimes, stickAim, roles } from './engine.js';
import { FrameReader, ClipWriter } from './mp4.js';
import { findStick, agreeStick, agreeHorizon } from './stickfind.js';
import { findShafts, shaftAtP2, levelTime, spotBall, VIEWPORT, FINDER } from './clubfind.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const once = (el, ev, ms = 8000) => new Promise((ok, no) => {
  const done = (f) => (e) => { clearTimeout(t); el.removeEventListener(ev, a); el.removeEventListener('error', b); f(e); };
  const a = done(ok), b = done(() => no(new Error('This video can’t be read.'))), t = setTimeout(b, ms);
  el.addEventListener(ev, a); el.addEventListener('error', b);
});

/** A muted, hidden video that can be stepped through. Call close() when finished. */
export async function openClip(blob) {
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto';
  v.setAttribute('playsinline', ''); v.className = 'offstage';
  v.src = URL.createObjectURL(blob);
  document.body.append(v);
  const close = () => { v.reader?.close(); v.reader = null; v.pause(); URL.revokeObjectURL(v.src); v.removeAttribute('src'); v.load(); v.remove(); };
  try {
    const meta = once(v, 'loadedmetadata', 20000); v.load(); await meta;
    // iPhones don't decode a first frame until the video has been asked to play.
    try { await v.play(); v.pause(); } catch { /* a tap will start it */ }
    if (!Number.isFinite(v.duration)) { v.currentTime = 1e6; await once(v, 'seeked').catch(() => {}); if (!Number.isFinite(v.duration)) throw new Error('This video has no length.'); }
    await seek(v, 0);
  } catch (e) { close(); throw e; }
  return { video: v, width: v.videoWidth, height: v.videoHeight, duration: v.duration, close };
}

/** Resolves once SwingLab is on screen. iOS freezes it in the background, so work waits here rather than half-running. */
export const onScreen = () => (document.visibilityState !== 'hidden' ? Promise.resolve() : new Promise((ok) => {
  const f = () => { if (document.visibilityState !== 'hidden') { document.removeEventListener('visibilitychange', f); ok(); } };
  document.addEventListener('visibilitychange', f);
}));
// Counts trips to the background, so work in progress can tell it was frozen and needs to check its tools.
export let awayCount = 0;
document.addEventListener?.('visibilitychange', () => { if (document.visibilityState === 'hidden') awayCount++; });

/**
 * Moves the video to time t and waits for that exact frame. Never carries on with the wrong frame:
 * after a trip to the background the video can stop answering, so it retries, then reloads, then gives up with an error.
 */
export async function seek(v, t) {
  t = clamp(t, 0, Math.max(0, v.duration - 0.001));
  for (let attempt = 0; attempt < 4; attempt++) {
    await onScreen();
    if (Math.abs(v.currentTime - t) < 1e-4 && v.readyState >= 2 && !v.seeking) return;
    const away = awayCount, done = once(v, 'seeked', 4000).then(() => true, () => false);
    let shown = null;
    if (v.requestVideoFrameCallback) shown = new Promise((r) => v.requestVideoFrameCallback(r));
    v.currentTime = t;
    const ok = await done;
    if (ok && away === awayCount && !v.seeking && v.readyState >= 2 && Math.abs(v.currentTime - t) < 0.01) {
      if (shown) await Promise.race([shown, wait(24)]); // give the picture a moment to land
      return;
    }
    if (attempt === 1) { // the video has gone quiet: reload it and try again
      await onScreen();
      try { const ready = once(v, 'loadeddata', 6000); v.load(); await ready; } catch { /* try once more anyway */ }
    }
  }
  throw new Error('The video stopped responding. Open it again to finish the analysis.');
}

/** A tiny gray copy of a picture, to tell whether two are the same. */
function gist(paint, w, h) {
  const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d', { willReadFrequently: true });
  g.setTransform(32 / w, 0, 0, 32 / h, 0, 0); paint(g); const d = g.getImageData(0, 0, 32, 32).data, out = [];
  for (let i = 0; i < d.length; i += 4) out.push(0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]);
  const m = out.reduce((a, b) => a + b, 0) / out.length; return out.map((q) => q - m);
}
const alike = (a, b) => { let ab = 0, aa = 1e-6, bb = 1e-6; for (let i = 0; i < a.length; i++) { ab += a[i] * b[i]; aa += a[i] ** 2; bb += b[i] ** 2; } return ab / Math.sqrt(aa * bb); };

/**
 * Sets a clip up for reading frames straight through, which is much quicker than jumping. Checks it against the video first:
 * same shape, same length, and the same picture at the same moment. Anything off, and frames are read by jumping as before.
 */
async function readAhead(clip, blob) {
  const v = clip.video; if (v.reader !== undefined) return;
  v.reader = null; let r = null;
  try {
    r = await FrameReader.open(blob); if (!r) return;
    const t = clip.duration * 0.4; if (r.width !== clip.width || r.height !== clip.height || Math.abs(r.file.duration - clip.duration) > 0.15) throw new Error('Different video');
    await r.at(t); const a = gist((g) => r.draw(g), clip.width, clip.height); await seek(v, t); const b = gist((g) => g.drawImage(v, 0, 0), clip.width, clip.height);
    if (alike(a, b) < 0.97) throw new Error('Different picture');
    v.reader = r;
  } catch { r?.close(); }
}
/** The picture at time t, as something that paints it at its own size. jump: for looking here and there instead of in order. */
async function shot(v, t, jump = false) {
  if (v.reader && !jump) {
    await onScreen(); const away = awayCount;
    try { await v.reader.at(clamp(t, 0, Math.max(0, v.duration - 0.001))); if (away === awayCount) return (g) => v.reader.draw(g); } catch { /* jump instead, from here on */ }
    v.reader.close(); v.reader = null;
  }
  await seek(v, t); return (g) => g.drawImage(v, 0, 0);
}

/** Frames a second, measured from the video itself by playing a little of it slowly. */
const STANDARD_FPS = [24, 25, 30, 48, 50, 60, 100, 120, 240];
const nearestFps = (fps) => STANDARD_FPS.reduce((a, b) => (Math.abs(Math.log(b / fps)) < Math.abs(Math.log(a / fps)) ? b : a));

/**
 * The frame rate written in the video file itself (MP4 or MOV): each frame's duration from the video track's
 * sample table. Exact, and doesn't depend on how smoothly the phone plays the clip. Null if it can't be read,
 * for example a live recording, which stores its timing differently.
 */
export async function containerFps(blob) {
  const read = async (at, n) => new DataView(await blob.slice(at, Math.min(blob.size, at + n)).arrayBuffer());
  // Top-level boxes: find moov without loading the video data.
  let at = 0, moov = null;
  while (at + 8 <= blob.size) {
    const h = await read(at, 16);
    let size = h.getUint32(0), head = 8;
    const type = String.fromCharCode(h.getUint8(4), h.getUint8(5), h.getUint8(6), h.getUint8(7));
    if (size === 1) { size = Number(h.getBigUint64(8)); head = 16; } else if (size === 0) size = blob.size - at;
    if (size < head) return null;
    if (type === 'moov') { if (size > 64e6) return null; moov = await read(at, size); break; }
    at += size;
  }
  if (!moov) return null;
  const boxes = (dv, from, to) => {
    const out = [];
    for (let i = from; i + 8 <= to;) {
      let size = dv.getUint32(i), head = 8;
      const type = String.fromCharCode(dv.getUint8(i + 4), dv.getUint8(i + 5), dv.getUint8(i + 6), dv.getUint8(i + 7));
      if (size === 1) { size = Number(dv.getBigUint64(i + 8)); head = 16; } else if (size === 0) size = to - i;
      if (size < head || i + size > to) break;
      out.push({ type, start: i + head, end: i + size });
      i += size;
    }
    return out;
  };
  const child = (dv, box, type) => boxes(dv, box.start, box.end).find((b) => b.type === type);
  for (const trak of boxes(moov, 8, moov.byteLength).filter((b) => b.type === 'trak')) {
    const mdia = child(moov, trak, 'mdia'); if (!mdia) continue;
    const hdlr = child(moov, mdia, 'hdlr'), mdhd = child(moov, mdia, 'mdhd');
    if (!hdlr || !mdhd) continue;
    const kind = String.fromCharCode(...[0, 1, 2, 3].map((k) => moov.getUint8(hdlr.start + 8 + k)));
    if (kind !== 'vide') continue;
    const timescale = moov.getUint8(mdhd.start) === 1 ? moov.getUint32(mdhd.start + 20) : moov.getUint32(mdhd.start + 12);
    const stts = child(moov, child(moov, child(moov, mdia, 'minf') || { start: 0, end: 0 }, 'stbl') || { start: 0, end: 0 }, 'stts');
    if (!stts || !timescale) return null;
    // The most common frame duration wins: phones vary it slightly now and then.
    const n = moov.getUint32(stts.start + 4), tally = new Map();
    for (let k = 0; k < n && k < 5000; k++) {
      const count = moov.getUint32(stts.start + 8 + k * 8), delta = moov.getUint32(stts.start + 12 + k * 8);
      if (delta) tally.set(delta, (tally.get(delta) || 0) + count);
    }
    if (!tally.size) return null;
    const delta = [...tally].sort((x, y) => y[1] - x[1])[0][0];
    return nearestFps(timescale / delta);
  }
  return null;
}

/** Frame rate by timing playback, for clips whose file doesn't say. */
export async function measureFps(v) {
  if (!v.requestVideoFrameCallback) return 60;
  const times = [];
  let on = true;
  const tick = (_, m) => { times.push(m.mediaTime); if (on) v.requestVideoFrameCallback(tick); };
  v.requestVideoFrameCallback(tick);
  await seek(v, Math.min(v.duration * 0.3, 1));
  v.playbackRate = 0.25;
  try { await v.play(); await wait(1200); } catch { /* leave it at the default */ }
  v.pause(); v.playbackRate = 1; on = false;
  const gaps = times.slice(1).map((t, i) => t - times[i]).filter((d) => d > 1e-4 && d < 0.2).sort((x, y) => x - y);
  if (gaps.length < 4) return 60;
  // A busy phone skips frames, which doubles some gaps. The true frame gap is the shortest one that keeps turning up.
  const fps = 1 / gaps[Math.floor(gaps.length * 0.2)];
  return nearestFps(fps);
}

const brightness = (canvas, small) => {
  small.width = small.height = 24;
  const c = small.getContext('2d', { willReadFrequently: true });
  c.drawImage(canvas, 0, 0, 24, 24);
  const d = c.getImageData(0, 0, 24, 24).data;
  let s = 0;
  for (let i = 0; i < d.length; i += 4) s += 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
  return s / (d.length / 4);
};

function reader(clip, model = 'full') {
  const v = clip.video, scale = Math.min(1, 900 / Math.max(clip.width, clip.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(clip.width * scale); canvas.height = Math.round(clip.height * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: false });
  let seen = awayCount, paint = null;
  const look = async (t) => {
    paint = await shot(v, t);
    // Back from the background: the graphics chip may have dropped the tracker, so start a fresh one.
    if (seen !== awayCount) { seen = awayCount; await onScreen(); await restartPose(model); paint = await shot(v, t); }
    ctx.setTransform(canvas.width / clip.width, 0, 0, canvas.height / clip.height, 0, 0); paint(ctx);
    try { return detect(canvas, canvas.width, canvas.height, model); } catch {
      await restartPose(model); return detect(canvas, canvas.width, canvas.height, model);
    }
  };
  return { canvas, look, paint: (g) => paint(g), width: canvas.width / canvas.height };
}

/**
 * A quick look through the clip for swings. Returns { swings: [{ start, end, … }], coarse, lumas, fps, duration, width }.
 * Pass the result to analyzeClip so the clip isn't read twice.
 */
export async function scanClip(blob, { range, step = () => {}, stopped = () => false, clip: open = null } = {}) {
  const clip = open || await openClip(blob), v = clip.video;
  try {
    await startPose(); await readAhead(clip, blob);
    const { canvas, look, width } = reader(clip), small = document.createElement('canvas');
    const stop = () => { if (stopped()) throw Object.assign(new Error('Stopped'), { stopped: true }); };
    const fps = (await containerFps(blob).catch(() => null)) || (v.reader?.file.gap ? nearestFps(1 / v.reader.file.gap) : await measureFps(v));
    const a = clamp(range?.[0] ?? 0, 0, clip.duration), b = clamp(range?.[1] ?? clip.duration, a, clip.duration);
    // Close enough together to catch a real-speed downswing, few enough that a long range session stays quick.
    const gap = clamp((b - a) / 300, 1 / 15, 1 / 8), coarse = [], lumas = [];
    const pass = async () => {
      coarse.length = 0; lumas.length = 0;
      for (let t = a; t < b; t += gap) {
        stop();
        const f = await look(t);
        coarse.push({ t, p: f?.p ?? null, w: f?.w ?? null });
        if (coarse.length % 12 === 1) lumas.push(brightness(canvas, small));
        step((t - a) / (b - a), 'Finding your swing', canvas, f?.p);
      }
    };
    await pass();
    const found = () => coarse.filter((f) => f.p).length / Math.max(1, coarse.length);
    if (found() < 0.25) { await startPose('CPU'); await pass(); }
    return { swings: found() >= 0.25 ? findSwings(coarse) : [], coarse, lumas, fps, duration: clip.duration, width, coverage: found(), range: [a, b] };
  } finally { if (!open) clip.close(); }
}

/**
 * Reads a clip and returns the analysis, plus a still for each position. `step(fraction, text, canvas, pose)` reports progress.
 * tail: only the last so many seconds matter, for a live recording that stopped right after the swing.
 * When the phone can, the result has `video`: just the swing, in a much smaller file, with the track's times matching it.
 */
export async function analyzeClip(blob, { view, hand, heightIn, range, scan, stick = null, club = 'iron', model = 'full', live = false, tail = 0, step = () => {}, stopped = () => false }) {
  const began = performance.now();
  step(0, 'Opening the video');
  const clip = await openClip(blob), v = clip.video; let writer = null;
  try {
    await startPose('GPU', model); await readAhead(clip, blob);
    const { canvas, look, paint, width } = reader(clip, model);
    const stop = () => { if (stopped()) throw Object.assign(new Error('Stopped'), { stopped: true }); };
    const a = clamp(Math.max(range?.[0] ?? 0, tail ? clip.duration - tail : 0), 0, clip.duration), b = clamp(range?.[1] ?? clip.duration, a, clip.duration);

    // First pass: a quick look to find the swing, unless it has already been done.
    if (!scan) scan = await scanClip(blob, { range: [a, b], clip, stopped, step: (f, text, c, p) => step(0.05 + 0.4 * f, text, c, p) });
    const fps = scan.fps;
    const coarse = scan.coarse.filter((f) => f.t >= a - 1e-6 && f.t <= b + 1e-6);
    const coverage = coarse.filter((f) => f.p).length / Math.max(1, coarse.length), luma = median(scan.lumas);
    const opts = { view, hand, heightIn, width, srcFps: fps, luma, stick, club, live };
    const all = findSwings(coarse);
    // The fastest swing in the range, the later one if two are close: practice swings come first.
    const win = all.reduce((best, w) => (!best || w.speed > best.speed * 0.85 ? w : best), null);
    if (!win || coverage < 0.5) {
      const r = analyze(coarse, opts);
      if (r.ok) r.ok = false;
      if (luma < 45 && !r.problems.some((p) => p.code === 'tooDark')) r.problems.unshift({ code: 'tooDark', blocking: true, title: 'The video is too dark', text: 'Film in daylight or face the light. Backlighting also makes joints hard to find.' });
      return { ...r, width, fps, duration: clip.duration };
    }

    // Second pass: every frame through the downswing, and close together from the takeaway to the finish.
    const times = readTimes(coarse, win, { from: a, to: b, fps, high: model === 'heavy' }), t0 = times[0];
    try { writer = await ClipWriter.open({ width: clip.width, height: clip.height, fps: times.length / (times[times.length - 1] - t0) }); } catch { writer = null; }
    const middle = times.length >> 1; let mark = null;
    const fine = [];
    for (let i = 0; i < times.length; i++) {
      stop();
      const f = await look(times[i]);
      if (writer) try { await writer.add(times[i] - t0, paint, clip.width, clip.height); if (i === middle) mark = gist(paint, clip.width, clip.height); } catch { writer.stop(); writer = null; }
      fine.push({ t: times[i], p: f?.p ?? null, w: f?.w ?? null });
      step(0.45 + 0.47 * (i / times.length), 'Tracking your joints', canvas, f?.p);
    }
    const r = analyze(fine, opts);
    if (!r.pos) return { ...r, width, fps, duration: clip.duration };
    step(0.94, 'Measuring each position');
    const thumbs = {};
    for (const name of POSITIONS) thumbs[name] = await still(v, r.track[r.pos[name]].t);
    if (r.ok) {
      step(0.96, 'Looking for your stick and the club');
      if (view === 'dtl' && stick === null) { // false: told not to look
        const found = await lookForStick(v, r.track, r.pos, { hand, width, stopped }).catch(() => null); stop();
        if (found) { opts.stick = r.stick = { ...found, auto: true }; Object.assign(r, measure(r.track, r.pos, { ...opts, realFps: r.realFps, quality: r.problems, timing: r.timing })); }
      }
      const shaft = await findClub(v, r.track, r.pos, { view, hand, heightIn, stopped, slow: r.timing?.slow || 1, club: opts.club }).catch(() => null); stop();
      if (view === 'dtl') { r.ball = await findBall(v, r.track, r.pos, { view, hand, heightIn, stopped }).catch(() => false); stop(); }
      if (r.ball) { r.hit = await ballLeft(v, r.track, r.pos, r.ball, { heightIn, realFps: r.realFps, stopped }).catch(() => null); stop(); }
      if (shaft || r.ball) {
        const pos = atHit(shaft ? atShaft(r.pos, shaft, r.track.length) : r.pos, r.hit, r.track.length), hitMoved = pos.impact !== r.pos.impact;
        Object.assign(r, { shaft, pos }, measure(r.track, pos, { ...opts, realFps: r.realFps, quality: r.problems, timing: r.timing, shaft, ball: r.ball || null, corrected: r.hit?.sure ? { impact: true } : {} }));
        if (hitMoved) thumbs.impact = await still(v, r.track[pos.impact].t);
        if (Number.isFinite(shaft?.i)) thumbs.takeaway = await still(v, r.track[pos.takeaway].t);
      }
    }
    // Swap the whole recording for a small file of just the swing, once it's been checked. The track's times move with it.
    let video = null;
    if (r.ok && writer) {
      const small = await writer.finish().catch(() => null); writer = null;
      if (small && small.size < blob.size * 0.8 && mark && await sameSwing(small, times[middle] - t0, mark)) { r.track = rebase(r.track, t0, times); video = small; }
    }
    step(1, 'Done');
    return { ...r, thumbs, width, fps, duration: clip.duration, video, took: Math.round(performance.now() - began), read: v.reader ? 'straight' : 'jumps' };
  } finally { writer?.stop(); clip.close(); }
}

/** Moves a track's times onto a clip cut from t0, each one well inside its frame, so jumping there lands on it. */
const rebase = (track, t0, times) => { const nudge = Math.min(...times.slice(1).map((t, i) => t - times[i])) * 0.4; return track.map((f) => ({ ...f, t: f.t - t0 + nudge })); };
/** Plays back the small copy at one moment, to be sure it opens and shows the same picture. */
async function sameSwing(blob, t, mark) {
  try { const c = await openClip(blob); try { await seek(c.video, t + 0.002); return alike(gist((g) => g.drawImage(c.video, 0, 0), c.width, c.height), mark) > 0.95; } finally { c.close(); } } catch { return false; }
}

/** Whether this phone can make small videos at all. */
export const canShrink = async () => { try { const w = await ClipWriter.open({ width: 1080, height: 1920, fps: 60 }); w?.stop(); return !!w; } catch { return false; } };

/** Makes a saved swing's video small, the same way: only the frames that were tracked. Returns { video, track }, or null to leave it be. */
export async function shrink(blob, track, { stopped = () => false } = {}) {
  if (track.length < 20) return null;
  const clip = await openClip(blob), v = clip.video, t0 = track[0].t, times = track.map((f) => f.t); let w = null;
  try {
    await readAhead(clip, blob);
    w = await ClipWriter.open({ width: clip.width, height: clip.height, fps: times.length / (times[times.length - 1] - t0) }); if (!w) return null;
    const middle = times.length >> 1; let mark = null;
    for (let i = 0; i < times.length; i++) {
      if (stopped()) return null;
      const paint = await shot(v, times[i]); await w.add(times[i] - t0, paint, clip.width, clip.height); if (i === middle) mark = gist(paint, clip.width, clip.height);
    }
    const video = await w.finish(); w = null;
    return video && video.size < blob.size * 0.8 && await sameSwing(video, times[middle] - t0, mark) ? { video, track: rebase(track, t0, times) } : null;
  } finally { w?.stop(); clip.close(); }
}

/**
 * Makes a new video from a swing's frames, for sharing. order: which frame of the track to show for each picture of the new one, repeats
 * included, so it can slow down and stop. paint(g, picture, i, w): draws one, where picture(g) draws the original at its own size, w pixels wide.
 * Resolves to an MP4, or null when this phone can't make one.
 */
export async function makeClip(blob, track, order, { width, height, fps = 30, paint, step = () => {}, stopped = () => false }) {
  const clip = await openClip(blob); let w = null;
  try {
    await readAhead(clip, blob); w = await ClipWriter.open({ width, height, fps }); if (!w) return null;
    let last = -1, picture = null;
    for (let k = 0; k < order.length; k++) {
      if (stopped()) return null;
      const i = order[k]; if (i !== last) { picture = await shot(clip.video, track[i].t); last = i; }
      await w.add(k / fps, (g) => paint(g, picture, i, clip.width), width, height); step((k + 1) / order.length);
    }
    const out = await w.finish(); w = null; return out;
  } finally { w?.stop(); clip.close(); }
}

/**
 * Looks for an alignment stick on the ground, down the line: close up around the feet, at three moments when the club is
 * somewhere different each time. Resolves to { stick: { a, b, h } in picture heights, or null when it isn't clear, horizon, and
 * candidates: every line it considered at setup, best first }. Null when you're too small in the picture.
 */
export async function searchForStick(v, track, pos, { hand = 'right', width = 9 / 16, stopped = () => false } = {}) {
  const R = roles(hand), sign = hand === 'left' ? -1 : 1, L = legLength(track), W = 560, H = 640, looks = []; if (!L) return null;
  const vh = v.videoHeight, leg = 246 / H, k = 246 / (L * vh); if (k > 3.4) return null; // too small in the picture to see a stick
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high';
  // The same patch of ground each time, placed from the setup.
  const set = track[pos.address].p, x0 = ((set[R.LAn][0] + set[R.TAn][0]) / 2) * vh - (sign > 0 ? 0.38 : 0.62) * (W / k), y0 = ((set[R.LAn][1] + set[R.TAn][1]) / 2) * vh - 0.72 * (H / k);
  const to = (q) => [((q[0] * vh - x0) * k) / H, ((q[1] * vh - y0) * k) / H, q[2]], back = (q) => [((q[0] * H) / k + x0) / vh, ((q[1] * H) / k + y0) / vh];
  const toes = [to(set[R.LTo])[0], to(set[R.TTo])[0]], toe = sign > 0 ? Math.max(...toes) : Math.min(...toes), y = 0.72, zone = { x0: sign > 0 ? toe : toe - leg * 1.5, x1: sign > 0 ? toe + leg * 1.5 : toe, y0: y - leg * 0.28, y1: y + leg * 0.75 };
  for (const i of [pos.address, pos.top, Math.min(track.length - 1, pos.finish)]) {
    if (stopped()) return null;
    const paint = await shot(v, track[i].t); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#777'; g.fillRect(0, 0, W, H); g.setTransform(k, 0, 0, k, -x0 * k, -y0 * k); paint(g);
    const found = findStick(g.getImageData(0, 0, W, H), { pose: { p: track[i].p.map(to), R }, zone });
    looks.push({ candidates: found.candidates.map((c) => ({ ...c, a: back(c.a), b: back(c.b) })), horizon: found.horizon === null ? null : back([0, found.horizon])[1] });
  }
  return { stick: agreeStick(looks, (s) => stickAim(s, { width, hand }), { by: { toe: back([toe, y])[0], leg: L, sign } }), horizon: agreeHorizon(looks), candidates: looks[0].candidates };
}
export const lookForStick = async (...args) => (await searchForStick(...args))?.stick || null;

/**
 * Looks for the club around P2, the moment the shaft is level going back. Face-on it points straight away from the target
 * there. Down the line it only shows when it's inside or outside. Returns { i, from, to, inches } in picture heights and
 * inches (positive inside, negative outside), with i
 * the frame it was seen in. { none: true } if it looked and nothing was clearly inside or outside, with i the frame the shaft was level when that could be worked out. Null when you're too small in
 * the picture to look.
 */
export async function findClub(v, track, pos, { view = 'dtl', hand = 'right', heightIn = 70, stopped = () => false, slow = 1, club = 'iron' } = {}) {
  const c = makeContext(track, pos, { view, hand, heightIn }), V = { ...VIEWPORT, up: 34, down: 34 }, away = -c.sign, H = v.videoHeight, pxIn = H / c.inch;
  if (pxIn < 4.5) return null;
  // From just after the start to most of the way up to lead-arm-level, wherever the shaft passes level.
  const a = Math.round(pos.address + (pos.backswing - pos.address) * 0.12), b = Math.round(pos.address + (pos.backswing - pos.address) * 0.85), ks = [];
  const gap = Math.max(1, Math.ceil((b - a) / 28)); for (let k = a; k <= b; k += gap) ks.push(k);
  if (ks.length < 5) return null;
  const mid = c.hands('takeaway'), left = away < 0 ? V.back : V.front, x0 = mid[0] * H - left * pxIn, y0 = mid[1] * H - V.up * pxIn;
  const cv = document.createElement('canvas'); cv.width = (V.back + V.front) * V.perIn; cv.height = (V.up + V.down) * V.perIn;
  const g = cv.getContext('2d', { willReadFrequently: true }), k = V.perIn / pxIn, frames = [];
  g.imageSmoothingQuality = 'high';
  for (const i of ks) {
    if (stopped()) return null;
    const paint = await shot(v, track[i].t);
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#777'; g.fillRect(0, 0, cv.width, cv.height);
    g.setTransform(k, 0, 0, k, -x0 * k, -y0 * k); paint(g);
    const h = c.hands(i); frames.push({ img: g.getImageData(0, 0, cv.width, cv.height), hands: [(h[0] * H - x0) * k, (h[1] * H - y0) * k] });
  }
  const p = shaftAtP2(findShafts(frames, { away, sides: view === 'face' ? [1] : [1, -1] }));
  if (!p) {
    // Nothing clearly inside or outside. An on-line club can still be timed, from the frames either side of level.
    const t = view === 'face' ? null : levelTime(findShafts(frames, { away, wide: true }), ks.map((q) => track[q].t / slow), club), none = { none: true, both: true, timed: true, v: FINDER };
    if (t === null) return none;
    let i = ks[0]; for (let q = a; q <= b; q++) if (Math.abs(track[q].t / slow - t) < Math.abs(track[i].t / slow - t)) i = q;
    return { ...none, i };
  }
  const back = ([x, y]) => [(x / k + x0) / H, (y / k + y0) / H], i = ks[p.k];
  // Ending at the side of the picture, the rest of the club is out of sight, so it's really further out than it measures.
  const to = back(p.to), room = Math.min(to[0], c.width - to[0]) / c.inch;
  return { i, both: true, timed: true, v: FINDER, ...(room < 3.5 && { cut: true }), from: back(p.from), to, inches: p.side * p.length * Math.cos((p.angle * Math.PI) / 180) };
}

/**
 * Looks for the ball at setup, down the line, by what's on the ground during the backswing and gone after impact.
 * Resolves to [x, y] in picture heights, or false when it can't be told.
 */
export async function findBall(v, track, pos, { view = 'dtl', hand = 'right', heightIn = 70, stopped = () => false } = {}) {
  const c = makeContext(track, pos, { view, hand, heightIn }), H = v.videoHeight, pxIn = H / c.inch, per = 6, at = track[pos.address].p;
  if (view !== 'dtl' || pxIn < 4) return false;
  const spread = (a, b, n) => [...new Set(Array.from({ length: n }, (_, k) => Math.round(a + ((b - a) * k) / (n - 1))))].filter((i) => i >= 0 && i < track.length);
  // The hands are well up from lead-arm-level going back to lead-arm-level coming down, so the club is off the ground too.
  const before = spread(pos.backswing, pos.downswing, 5), after = spread(Math.min(pos.follow + 1, track.length - 1), track.length - 1, 5);
  if (before.length < 3 || after.length < 3) return false;
  const toes = ['LTo', 'TTo'].map((j) => at[c.R[j]][0]), toe = c.sign > 0 ? Math.max(...toes) : Math.min(...toes), feet = ['LHe', 'LTo', 'THe', 'TTo'].map((j) => at[c.R[j]][1]).sort((a, b) => a - b), ground = (feet[1] + feet[2]) / 2;
  const cv = document.createElement('canvas'), wide = 40, tall = 30, k = per / pxIn; cv.width = wide * per; cv.height = tall * per;
  const x0 = c.sign > 0 ? toe * H + 5 * pxIn : toe * H - (5 + wide) * pxIn, y0 = ground * H - 18 * pxIn, g = cv.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high';
  const grab = async (list) => { const out = []; for (const i of list) { if (stopped()) return null; const paint = await shot(v, track[i].t); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#777'; g.fillRect(0, 0, cv.width, cv.height); g.setTransform(k, 0, 0, k, -x0 * k, -y0 * k); paint(g); out.push(g.getImageData(0, 0, cv.width, cv.height)); } return out; };
  const B = await grab(before), A = B && (await grab(after)); if (!A) return false;
  const q = spotBall(B, A, per); return q ? [(q[0] / k + x0) / H, (q[1] / k + y0) / H] : false;
}

/**
 * When the ball left: the last frame it's still where it sat, or null when that isn't clear. Compares the spot with the
 * ground around it, so a shadow moving over both doesn't matter, and jumps to the moment instead of reading every frame.
 */
export async function ballLeft(v, track, pos, ball, { heightIn = 70, realFps = 60, stopped = () => false } = {}) {
  const H = v.videoHeight, L = legLength(track), pxIn = (H * L) / (0.491 * heightIn), per = 6, half = 2.2, cv = document.createElement('canvas'); if (!ball || !L) return null;
  cv.width = cv.height = Math.round(half * 2 * per); const g = cv.getContext('2d', { willReadFrequently: true }), k = per / pxIn, n = cv.width, known = new Map(); g.imageSmoothingQuality = 'high';
  const look = async (i) => {
    if (known.has(i)) return known.get(i); if (stopped()) throw new Error('Stopped');
    await seek(v, track[i].t); g.setTransform(k, 0, 0, k, -(ball[0] * H - half * pxIn) * k, -(ball[1] * H - half * pxIn) * k); g.drawImage(v, 0, 0);
    const { data } = g.getImageData(0, 0, n, n), sum = [0, 0, 0, 0], rim = [0, 0, 0, 0];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const d = Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2) / per, to = d < 0.6 ? sum : d > 1.25 && d < 2 ? rim : null; if (to) { for (let c = 0; c < 3; c++) to[c] += data[(y * n + x) * 4 + c]; to[3]++; } }
    const q = [0, 1, 2].map((c) => sum[c] / sum[3] - rim[c] / rim[3]); known.set(i, q); return q;
  };
  const some = async (a, b) => { const qs = []; for (let m = 0; m < 5; m++) qs.push(await look(Math.round(a + ((b - a) * m) / 4))); return [0, 1, 2].map((c) => median(qs.map((q) => q[c]))); };
  const last = track.length - 1, there = await some(pos.backswing, pos.downswing), gone = await some(Math.min(pos.follow + 1, last), last), d = there.map((q, c) => q - gone[c]), size = d.reduce((s, q) => s + q * q, 0);
  if (size < 15 ** 2) return null;
  const on = async (i) => { const q = await look(i); return q.reduce((s, w, c) => s + (w - gone[c]) * d[c], 0) / size > 0.5; };
  let a = pos.downswing, b = Math.min(pos.follow + 1, last); if (!(await on(a)) || (await on(b))) return null;
  while (b - a > 1) { const m = (a + b) >> 1; if (await on(m)) a = m; else b = m; }
  // The club can hide it for a frame, and flying turf can look like it. It has to be gone for three frames in a row.
  for (let m = 1; m <= 3 && a + m < last; m++) if (await on(a + m)) { a += m; m = 0; if (a > pos.follow) return null; }
  return { i: a, sure: realFps >= 100, near: realFps >= 50 };
}

/** A small picture of one moment. */
export async function still(v, t, tall = 360) {
  const paint = await shot(v, t);
  const c = document.createElement('canvas');
  c.height = tall; c.width = Math.round((tall * v.videoWidth) / v.videoHeight);
  const g = c.getContext('2d'); g.scale(c.width / v.videoWidth, c.height / v.videoHeight); paint(g);
  return c.toDataURL('image/jpeg', 0.72);
}

// ───────────── camera ─────────────

const TYPES = ['video/mp4;codecs=avc1.640033', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
const KEEP = 3500; // milliseconds of video always on hand before a swing starts

export class Camera {
  constructor(video) { this.video = video; this.recs = []; this.held = false; this.pair = true; }

  async open(facing = 'environment') {
    this.close();
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error('This browser can’t record from the camera. Open SwingLab in Safari, or upload a video instead.');
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 120 } },
    });
    const track = this.stream.getVideoTracks()[0];
    const max = track.getCapabilities?.().frameRate?.max;
    if (max && max > (track.getSettings().frameRate || 30) + 1) await track.applyConstraints({ width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: max } }).catch(() => {});
    this.fps = Math.round(track.getSettings().frameRate || 0);
    this.video.srcObject = this.stream;
    this.video.muted = true; this.video.playsInline = true;
    await this.video.play();
    this.type = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
  }

  record() {
    const rec = new MediaRecorder(this.stream, { mimeType: this.type, videoBitsPerSecond: 18e6 });
    const item = { rec, at: performance.now(), parts: [] };
    rec.ondataavailable = (e) => e.data.size && item.parts.push(e.data);
    item.blob = new Promise((r) => { rec.onstop = () => r(new Blob(item.parts, { type: (this.type || 'video/mp4').split(';')[0] })); });
    rec.start();
    this.recs.push(item);
    return item;
  }

  /** Two recordings overlap, so one always has the last few seconds in it. */
  roll() {
    this.unroll();
    this.record();
    this.timer = setInterval(() => {
      const now = performance.now(), newest = this.recs[this.recs.length - 1];
      if (this.held || now - newest.at < KEEP) return;
      if (!this.pair) { // some browsers allow one recorder only
        if (now - newest.at > 9000) { this.drop(newest); this.record(); }
        return;
      }
      try {
        while (this.recs.length > 1) this.drop(this.recs[0]); // never more than two at once
        this.record();
      } catch { this.pair = false; }
    }, 250);
  }
  /** Stop swapping recordings while a swing is under way. */
  hold(on) { this.held = on; }
  drop(item) { this.recs = this.recs.filter((r) => r !== item); if (item.rec.state !== 'inactive') item.rec.stop(); }
  unroll() { clearInterval(this.timer); this.held = false; [...this.recs].forEach((r) => this.drop(r)); }

  /** The recording that goes back furthest. */
  async take() {
    clearInterval(this.timer);
    const best = this.recs[0];
    this.unroll();
    return best.blob;
  }
  startManual() { this.unroll(); this.manual = this.record(); }
  async stopManual() { const m = this.manual; this.manual = null; this.drop(m); return m.blob; }

  close() {
    this.unroll();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.video) this.video.srcObject = null;
  }
}

// Short tones, because the screen is hard to see from the ball.
//
// Two ways to play them. Web Audio is the quick one, but on iPhone it can go silent after the app has been in
// the background. So there's a second player too: a plain audio element, which keeps working once it has been
// started by a tap. Whichever is healthy plays.
let audio, player, stale = false; // stale: back from the background, Web Audio can't be trusted until a tap rebuilds it
const RATE = 22050;
function wav(notes) {
  const step = 0.16, n = Math.round(RATE * step * notes.length), pcm = new Int16Array(n);
  notes.forEach((hz, i) => {
    for (let k = 0; k < RATE * step; k++) {
      const t = k / RATE, env = Math.min(1, t / 0.01) * Math.exp(-t / 0.045);
      pcm[Math.round(i * RATE * step) + k] = Math.round(Math.sin(2 * Math.PI * hz * t) * env * 0.4 * 32767);
    }
  });
  const head = new DataView(new ArrayBuffer(44)), str = (o, x) => [...x].forEach((c, i) => head.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); head.setUint32(4, 36 + pcm.byteLength, true); str(8, 'WAVEfmt '); head.setUint32(16, 16, true); head.setUint16(20, 1, true); head.setUint16(22, 1, true);
  head.setUint32(24, RATE, true); head.setUint32(28, RATE * 2, true); head.setUint16(32, 2, true); head.setUint16(34, 16, true); str(36, 'data'); head.setUint32(40, pcm.byteLength, true);
  return URL.createObjectURL(new Blob([head, pcm], { type: 'audio/wav' }));
}
const clips = new Map();
const clipFor = (notes) => { const k = notes.join(','); if (!clips.has(k)) clips.set(k, wav(notes)); return clips.get(k); };

/** Call from a tap. Starts both players, which iPhones only allow in response to a touch. */
export function unlockSound() {
  try {
    if (stale && audio) { audio.close?.().catch?.(() => {}); audio = null; }
    if (!audio || audio.state === 'closed') audio = new (window.AudioContext || window.webkitAudioContext)();
    audio.resume(); stale = false;
  } catch { /* Web Audio not available */ }
  try {
    player ||= Object.assign(document.createElement('audio'), { preload: 'auto' });
    if (!player.dataset.ready) { player.src = clipFor([440]); player.muted = true; player.play().then(() => { player.pause(); player.muted = false; player.dataset.ready = '1'; }).catch(() => {}); }
  } catch { /* no audio element either */ }
}
// Back from the background: wake Web Audio if it went to sleep. If it won't wake, the audio element takes over.
document.addEventListener?.('visibilitychange', () => {
  if (document.visibilityState === 'hidden' || !audio) return;
  stale = true; audio.resume?.().catch(() => {});
});
export function tone(...notes) {
  if (audio && audio.state === 'running' && !(stale && player?.dataset.ready)) {
    try {
      notes.forEach((hz, i) => {
        const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.16;
        o.frequency.value = hz; o.connect(g).connect(audio.destination);
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.35, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
        o.start(t); o.stop(t + 0.16);
      });
      return;
    } catch { /* fall through to the other player */ }
  }
  if (player?.dataset.ready) { try { player.src = clipFor(notes); player.currentTime = 0; player.play().catch(() => {}); } catch { /* silent */ } }
}

// ───────────── voice ─────────────

// The phone's own voices, through the browser. iPhones only allow speech after a tap has started it once, can lose it
// after a trip to the background, and may pause the camera picture while talking, so callers get told when it ends.
const synth = globalThis.speechSynthesis;
let speech = null, awakened = false;
/** A voice stored on this phone. Voices that need the internet are never used. */
export function pickVoice(voices, lang = 'en-US') {
  const own = voices.filter((v) => v.localService !== false && /^en/i.test(v.lang || ''));
  const same = (v) => v.lang.replace('_', '-').toLowerCase() === lang.toLowerCase();
  return own.find((v) => same(v) && v.default) || own.find(same) || own.find((v) => v.default) || own[0] || null;
}
export const voice = {
  rate: 1, volume: 1, // set from your choices in Settings
  get supported() {
    if (!synth || !globalThis.SpeechSynthesisUtterance) return false;
    const all = synth.getVoices(); // empty until the phone has loaded them, which is fine: it then uses its own default
    return !all.length || !!pickVoice(all);
  },
  get speaking() { return !!speech; },
  get unlocked() { return awakened; },
  /** Call from a tap: a silent word, which is what iPhones need before they'll talk on their own later. */
  unlock() {
    if (!this.supported || speech) return;
    try {
      synth.resume(); const u = new SpeechSynthesisUtterance(' '); u.volume = 0; u.lang = 'en-US';
      const v = pickVoice(synth.getVoices()); if (v) u.voice = v;
      synth.speak(u); awakened = true;
    } catch { /* no speech here */ }
  },
  /** Says it, dropping anything already being said. Resolves true once heard, false if it couldn't or was cut off. */
  say(text) {
    if (!this.supported) return Promise.resolve(false);
    this.stop();
    return new Promise((ok) => {
      let started = false, timer;
      const u = new SpeechSynthesisUtterance(text), mine = { u };
      const end = (heard) => { clearTimeout(timer); if (speech === mine) speech = null; if (mine.over) return; mine.over = true; ok(heard); };
      mine.end = end;
      try {
        const v = pickVoice(synth.getVoices());
        if (v) u.voice = v;
        u.lang = v?.lang || 'en-US'; u.rate = this.rate; u.volume = this.volume;
        u.onstart = () => { started = true; }; u.onend = () => end(true); u.onerror = () => end(false);
        speech = mine; synth.resume(); synth.speak(u);
        // Stuck speech must never hold anything up.
        timer = setTimeout(() => { if (started) { timer = setTimeout(() => { end(false); synth.cancel(); }, 8000 + (text.length * 120) / this.rate); } else { end(false); synth.cancel(); awakened = false; } }, 2000);
      } catch { end(false); }
    });
  },
  stop() { const s = speech; speech = null; if (s) { try { synth.cancel(); } catch { /* fine */ } s.end(false); } },
};
if (synth) {
  try { synth.getVoices(); synth.addEventListener?.('voiceschanged', () => synth.getVoices()); } catch { /* loads later */ }
  document.addEventListener?.('visibilitychange', () => { if (document.visibilityState === 'hidden') { voice.stop(); awakened = false; } });
}

// ───────────── phone check ─────────────

/** What this phone's camera really delivers in a web app. */
export async function testCamera(video) {
  const cam = new Camera(video), out = {};
  try {
    await cam.open();
    const s = cam.stream.getVideoTracks()[0].getSettings(), caps = cam.stream.getVideoTracks()[0].getCapabilities?.() || {};
    out.picture = `${video.videoWidth} × ${video.videoHeight}`; out.reported = s.frameRate; out.max = caps.frameRate?.max; out.format = cam.type;
    const a = cam.record(); await wait(1200);
    try { cam.record(); out.pair = true; } catch { out.pair = false; }
    await wait(2000);
    cam.drop(a);
    const blob = await a.blob; out.megabytes = blob.size / 1e6;
    cam.close();
    const clip = await openClip(blob);
    out.seconds = clip.duration; out.recorded = await measureFps(clip.video); out.shape = `${clip.width} × ${clip.height}`;
    clip.close();
  } finally { cam.close(); }
  return out;
}

/** Whether an uploaded slo-mo clip still has all its frames: steps through it and counts repeats. */
export async function testClip(blob) {
  const clip = await openClip(blob), v = clip.video, c = document.createElement('canvas');
  try {
    const fps = (await containerFps(blob).catch(() => null)) || await measureFps(v), x = c.getContext('2d', { willReadFrequently: true });
    c.width = 96; c.height = Math.round((96 * clip.height) / clip.width);
    let prev = null, same = 0; const n = Math.min(60, Math.floor(clip.duration * fps * 0.4)), from = Math.floor(clip.duration * fps * 0.35);
    for (let k = 0; k < n; k++) {
      await seek(v, (from + k + 0.5) / fps);
      x.drawImage(v, 0, 0, c.width, c.height);
      const d = x.getImageData(0, 0, c.width, c.height).data;
      if (prev) { let diff = 0; for (let i = 0; i < d.length; i += 16) diff += Math.abs(d[i] - prev[i]); if (diff / (d.length / 16) < 0.08) same++; }
      prev = d;
    }
    return { seconds: clip.duration, fps, shape: `${clip.width} × ${clip.height}`, megabytes: blob.size / 1e6, repeats: n > 1 ? same / (n - 1) : null };
  } finally { clip.close(); }
}

/** Milliseconds per picture for the pose model, on a clip with a person in it. */
export async function testPose(blob) {
  const clip = await openClip(blob), out = {};
  try {
    const c = document.createElement('canvas'), k = Math.min(1, 900 / Math.max(clip.width, clip.height));
    c.width = Math.round(clip.width * k); c.height = Math.round(clip.height * k);
    for (const want of ['GPU', 'CPU']) {
      const { delegate } = await startPose(want);
      let hits = 0, ms = 0;
      for (let i = 0; i < 24; i++) {
        await seek(clip.video, (clip.duration * (i + 1)) / 26);
        c.getContext('2d').drawImage(clip.video, 0, 0, c.width, c.height);
        const t = performance.now(), f = detect(c, c.width, c.height);
        if (i > 3) ms += performance.now() - t;
        if (f) hits++;
      }
      out[want] = { ms: ms / 20, found: hits / 24, ran: delegate };
    }
  } finally { clip.close(); await startPose('GPU').catch(() => {}); }
  return out;
}
