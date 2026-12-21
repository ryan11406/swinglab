// Everything is kept in this app's own database on the phone.
const open = () => new Promise((ok, no) => {
  const r = indexedDB.open('swinglab', 2);
  // Version 2 adds 'jobs': analyses still to finish, kept so they survive iOS closing the app.
  r.onupgradeneeded = () => { for (const s of ['swings', 'tracks', 'videos', 'jobs']) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
let db;
const base = async () => (db ||= await open());
const run = async (stores, mode, fn) => {
  const t = (await base()).transaction(stores, mode);
  const out = fn(...stores.map((s) => t.objectStore(s)));
  return new Promise((ok, no) => { t.oncomplete = () => ok(out?.result ?? out); t.onerror = t.onabort = () => no(t.error || new Error('Couldn’t save')); });
};

/** Poses take far less room as one block of numbers. */
export function packTrack(track) {
  const joints = track[0].p.length, a = new Float32Array(track.length * (1 + joints * 6));
  let i = 0;
  for (const f of track) { a[i++] = f.t; f.p.forEach((q, j) => { a.set(q, i); a.set(f.w?.[j] || [0, 0, 0], i + 3); i += 6; }); }
  return { joints, data: a };
}
export function unpackTrack({ joints, data }) {
  const size = 1 + joints * 6, out = [];
  for (let i = 0; i < data.length; i += size) {
    const p = [], w = [];
    for (let j = 0; j < joints; j++) { const k = i + 1 + j * 6; p.push([data[k], data[k + 1], data[k + 2]]); w.push([data[k + 3], data[k + 4], data[k + 5]]); }
    out.push({ t: data[i], p, w });
  }
  return out;
}

// Several swings cut from one clip share a single copy of the video, under swing.videoId.
const videoKey = (swing) => swing.videoId || swing.id;
export async function saveSwing(swing, track, video) {
  await run(['swings', 'tracks', 'videos'], 'readwrite', (s, t, v) => { s.put(swing, swing.id); if (track) t.put(packTrack(track), swing.id); if (video) v.put(video, videoKey(swing)); });
}
export const listSwings = async () => ((await run(['swings'], 'readonly', (s) => s.getAll())) || []).sort((a, b) => b.date - a.date);
export const getSwing = (id) => run(['swings'], 'readonly', (s) => s.get(id));
export const getTrack = async (id) => { const t = await run(['tracks'], 'readonly', (s) => s.get(id)); return t && t.data ? unpackTrack(t) : null; };
export const getVideo = (key) => run(['videos'], 'readonly', (s) => s.get(key));
export const videoFor = (swing) => getVideo(videoKey(swing));
export async function deleteSwing(id) {
  const all = await listSwings(), me = all.find((q) => q.id === id), key = me ? videoKey(me) : id;
  const shared = all.some((q) => q.id !== id && videoKey(q) === key);
  await run(['swings', 'tracks', 'videos'], 'readwrite', (s, t, v) => { s.delete(id); t.delete(id); if (!shared) v.delete(key); });
}

/**
 * Unfinished work. A job is one video waiting to be analyzed, with what's needed to carry on:
 * { id, file, name, view, source, batch, stick, range, done: [window index…], created }.
 */
export const putJob = (job) => run(['jobs'], 'readwrite', (s) => s.put(job, job.id));
export const listJobs = async () => ((await run(['jobs'], 'readonly', (s) => s.getAll())) || []).sort((a, b) => a.created - b.created);
export const deleteJob = (id) => run(['jobs'], 'readwrite', (s) => s.delete(id));
export const clearJobs = () => run(['jobs'], 'readwrite', (s) => s.clear());

/**
 * Everything the analysis saw, without the videos: settings, results and the joint positions of every frame.
 * Small enough to send, so the detection can be checked against real swings. Gzipped where the phone can.
 */
export async function makeDataExport(appVersion) {
  const r4 = (v) => Math.round(v * 1e4) / 1e4, swings = [];
  for (const swing of await listSwings()) {
    const track = await getTrack(swing.id);
    const { thumbs, ...rest } = swing;
    swings.push({ ...rest, track: track ? track.map((f) => ({ t: r4(f.t), p: f.p.map((q) => q.map(r4)), w: f.w.map((q) => q.map(r4)) })) : null });
  }
  const { hand, heightIn } = settings.read();
  const text = JSON.stringify({ kind: 'swinglab-data', app: appVersion, exported: new Date().toISOString(), hand, heightIn, swings });
  if (window.CompressionStream) {
    const gz = await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
    return new File([gz], `SwingLab data ${new Date().toLocaleDateString('en-CA')}.json.gz`, { type: 'application/gzip' });
  }
  return new File([text], `SwingLab data ${new Date().toLocaleDateString('en-CA')}.json`, { type: 'application/json' });
}

export const settings = {
  read() { try { return { hand: 'right', heightIn: 70, ...JSON.parse(localStorage.getItem('swinglab') || '{}') }; } catch { return { hand: 'right', heightIn: 70 }; } },
  write(v) { try { localStorage.setItem('swinglab', JSON.stringify({ ...this.read(), ...v })); } catch { /* private mode */ } },
};
export async function space() {
  try { const e = await navigator.storage.estimate(); return e.usage / 1e6; } catch { return null; }
}
export const keepForGood = () => navigator.storage?.persist?.().catch(() => false);

// ───────────── backup ─────────────
// One file: a short marker, the length of the index, the index as text, then the pose data and videos end to end.
const MARK = 'SWINGLAB1\n';
export async function makeBackup() {
  const index = [], parts = [];
  const written = new Set();
  for (const swing of await listSwings()) {
    const key = videoKey(swing), track = await run(['tracks'], 'readonly', (s) => s.get(swing.id)), video = written.has(key) ? null : await getVideo(key);
    if (video) written.add(key);
    index.push({ swing, joints: track.joints, track: track.data.byteLength, video: video?.size || 0, type: video?.type || '' });
    parts.push(track.data); if (video) parts.push(video);
  }
  const text = new TextEncoder().encode(JSON.stringify({ settings: settings.read(), index }));
  return new Blob([MARK, new Uint32Array([text.length]), text, ...parts], { type: 'application/octet-stream' });
}
export async function readBackup(file) {
  const m = MARK.length;
  if ((await file.slice(0, m).text()) !== MARK) throw new Error('That isn’t a SwingLab backup file.');
  const len = new Uint32Array(await file.slice(m, m + 4).arrayBuffer())[0];
  const { index } = JSON.parse(await file.slice(m + 4, m + 4 + len).text());
  let at = m + 4 + len;
  for (const e of index) {
    const data = new Float32Array(await file.slice(at, at + e.track).arrayBuffer()); at += e.track;
    const video = e.video ? new Blob([await file.slice(at, at + e.video).arrayBuffer()], { type: e.type }) : null; at += e.video;
    await saveSwing(e.swing, unpackTrack({ joints: e.joints, data }), video);
  }
  return index.length;
}
