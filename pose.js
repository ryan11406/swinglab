// Loads the pose model once, keeps it on the phone, and runs it there.
import { LANDMARKS } from './engine.js';

const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35';
const FILES = {
  lib: { url: `${CDN}/vision_bundle.mjs`, type: 'text/javascript', size: 0.15e6 },
  loader: { url: `${CDN}/wasm/vision_wasm_internal.js`, type: 'text/javascript', size: 0.32e6 },
  wasm: { url: `${CDN}/wasm/vision_wasm_internal.wasm`, type: 'application/wasm', size: 11.2e6 },
  model: { url: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task', type: 'application/octet-stream', size: 9.4e6 },
};
const CACHE = 'swinglab-model-1';
const TOTAL = Object.values(FILES).reduce((s, f) => s + f.size, 0);
export const DOWNLOAD_MB = Math.round(TOTAL / 1e6);

export async function modelReady() {
  try {
    const c = await caches.open(CACHE);
    return (await Promise.all(Object.values(FILES).map((f) => c.match(f.url)))).every(Boolean);
  } catch { return false; }
}

/** The only download SwingLab ever makes. Reports progress from 0 to 1. */
export async function downloadModel(onProgress = () => {}) {
  const c = await caches.open(CACHE);
  let done = 0;
  for (const f of Object.values(FILES)) {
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

let current = null, starting = null, stamp = 0;

async function create(delegate) {
  const lib = await import(/* from the copy on the phone */ await blobURL(FILES.lib));
  const fileset = { wasmLoaderPath: await blobURL(FILES.loader), wasmBinaryPath: await blobURL(FILES.wasm) };
  const task = await lib.PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetBuffer: new Uint8Array(await (await stored(FILES.model)).arrayBuffer()), delegate },
    canvas: document.createElement('canvas'),
    runningMode: 'VIDEO', numPoses: 1,
    minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
  });
  return { task, delegate };
}

/** Starts on the phone's graphics chip, and falls back to the main processor. */
export async function startPose(prefer = 'GPU') {
  if (current && (prefer === 'GPU' || current.delegate === prefer)) return current;
  if (starting) return starting;
  starting = (async () => {
    if (current) { current.task.close?.(); current = null; }
    try { current = await create(prefer); } catch (e) {
      if (prefer === 'CPU') throw e;
      current = await create('CPU');
    }
    return current;
  })();
  try { return await starting; } finally { starting = null; }
}

/** One picture in, one frame out: { p, w }, or null when nobody is found. Coordinates are in picture heights. */
export function detect(source, width, height) {
  stamp += 33;
  const r = current.task.detectForVideo(source, stamp);
  const lm = r.landmarks?.[0], wl = r.worldLandmarks?.[0];
  if (!lm) return null;
  const k = width / height;
  return {
    p: LANDMARKS.map((n) => [lm[n].x * k, lm[n].y, lm[n].visibility ?? 1]),
    w: wl ? LANDMARKS.map((n) => [wl[n].x, wl[n].y, wl[n].z]) : null,
  };
}
