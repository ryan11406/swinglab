// Loads the pose model once, keeps it on the phone, and runs it there.
import { LANDMARKS } from './engine.js';

const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35';
const FILES = {
  lib: { url: `${CDN}/vision_bundle.mjs`, type: 'text/javascript', size: 0.15e6 },
  loader: { url: `${CDN}/wasm/vision_wasm_internal.js`, type: 'text/javascript', size: 0.32e6 },
  wasm: { url: `${CDN}/wasm/vision_wasm_internal.wasm`, type: 'application/wasm', size: 11.2e6 },
  model: { url: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task', type: 'application/octet-stream', size: 9.4e6 },
};
// The high-accuracy model: slower, about three times the size, and better at small or partly hidden golfers.
const HEAVY = { url: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/1/pose_landmarker_heavy.task', type: 'application/octet-stream', size: 30.7e6 };
export const HEAVY_MB = Math.round(HEAVY.size / 1e6);
const CACHE = 'swinglab-model-1';
const TOTAL = Object.values(FILES).reduce((s, f) => s + f.size, 0);
export const DOWNLOAD_MB = Math.round(TOTAL / 1e6);

export async function modelReady() {
  try {
    const c = await caches.open(CACHE);
    return (await Promise.all(Object.values(FILES).map((f) => c.match(f.url)))).every(Boolean);
  } catch { return false; }
}

export async function heavyReady() {
  try { return !!(await (await caches.open(CACHE)).match(HEAVY.url)); } catch { return false; }
}
export const downloadHeavy = (onProgress) => fetchAll([HEAVY], onProgress);
export async function removeHeavy() { try { await (await caches.open(CACHE)).delete(HEAVY.url); } catch { /* nothing to remove */ } close('heavy'); }

/** The only download SwingLab ever makes. Reports progress from 0 to 1. */
export const downloadModel = (onProgress) => fetchAll(Object.values(FILES), onProgress);
async function fetchAll(files, onProgress = () => {}) {
  const c = await caches.open(CACHE), TOTAL = files.reduce((n, f) => n + f.size, 0);
  let done = 0;
  for (const f of files) {
    if (await c.match(f.url)) { done += f.size; onProgress(done / TOTAL); continue; }
    const res = await fetch(f.url, { mode: 'cors', credentials: 'omit' });
    if (!res.ok) throw new Error(`Download failed (${res.status})`);
    const parts = []; let got = 0;
    if (res.body?.getReader) {
      const r = res.body.getReader();
      for (;;) {
        const { done: end, value } = await r.read();
        if (end) break;
        parts.push(value); got += value.length;
        onProgress(Math.min(0.99, (done + Math.min(got, f.size)) / TOTAL));
      }
    } else parts.push(await res.arrayBuffer());
    await c.put(f.url, new Response(new Blob(parts, { type: f.type }), { headers: { 'Content-Type': f.type } }));
    done += f.size;
  }
  onProgress(1);
}

const stored = async (f) => { const r = await (await caches.open(CACHE)).match(f.url); if (!r) throw new Error('The pose model isn’t on this phone yet.'); return r; };
const blobURL = async (f) => URL.createObjectURL(new Blob([await (await stored(f)).arrayBuffer()], { type: f.type }));

// One tracker per model: the standard one watches the live camera, the chosen one analyzes.
const tasks = {}, starting = {};
// iOS can take the graphics chip away while the app is in the background. The tracker then looks alive but finds nobody
// or throws, so any tracker from before a trip away is replaced the next time it's asked for.
let trips = 0;
globalThis.document?.addEventListener?.('visibilitychange', () => { if (document.visibilityState === 'hidden') trips++; });
let stamp = 0;
const close = (model) => { try { tasks[model]?.task.close?.(); } catch { /* already gone */ } delete tasks[model]; };

async function create(delegate, model) {
  const born = trips; // a trip away while it loads counts too
  const lib = await import(/* from the copy on the phone */ await blobURL(FILES.lib));
  const fileset = { wasmLoaderPath: await blobURL(FILES.loader), wasmBinaryPath: await blobURL(FILES.wasm) };
  const task = await lib.PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetBuffer: new Uint8Array(await (await stored(model === 'heavy' ? HEAVY : FILES.model)).arrayBuffer()), delegate },
    canvas: document.createElement('canvas'),
    runningMode: 'VIDEO', numPoses: 1,
    minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
  });
  return { task, delegate, trips: born };
}

/**
 * Starts a tracker on the phone's graphics chip, falling back to the main processor.
 * model: 'full' (standard) or 'heavy' (high accuracy).
 */
export async function startPose(prefer = 'GPU', model = 'full') {
  const cur = tasks[model];
  if (cur && cur.trips === trips && (prefer === 'GPU' || cur.delegate === prefer)) return cur;
  if (starting[model]) return starting[model];
  starting[model] = (async () => {
    close(model);
    try { tasks[model] = await create(prefer, model); } catch (e) {
      if (prefer === 'CPU') throw e;
      tasks[model] = await create('CPU', model);
    }
    return tasks[model];
  })();
  try { return await starting[model]; } finally { delete starting[model]; }
}

/** Throws the tracker away and starts a fresh one: after iOS has frozen the app, the graphics chip may have lost it. */
export async function restartPose(model = 'full') {
  const delegate = tasks[model]?.delegate || 'GPU';
  close(model);
  return startPose(delegate, model);
}

/** One picture in, one frame out: { p, w }, or null when nobody is found. Coordinates are in picture heights. */
export function detect(source, width, height, model = 'full') {
  stamp += 33;
  const r = tasks[model].task.detectForVideo(source, stamp);
  const lm = r.landmarks?.[0], wl = r.worldLandmarks?.[0];
  if (!lm) return null;
  const k = width / height;
  return {
    p: LANDMARKS.map((n) => [lm[n].x * k, lm[n].y, lm[n].visibility ?? 1]),
    w: wl ? LANDMARKS.map((n) => [wl[n].x, wl[n].y, wl[n].z]) : null,
  };
}
