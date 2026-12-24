// Everything is kept in this app's own database on the phone.
const open = () => new Promise((ok, no) => {
  const r = indexedDB.open('swinglab', 2);
  // Version 2 adds 'jobs': analyses still to finish, kept so they survive iOS closing the app.
  r.onupgradeneeded = () => { for (const s of ['swings', 'tracks', 'videos', 'jobs']) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
// iPhones can cut an app off from its own database after it has been in the background, and every read and save then
// fails until the app is restarted. So a dropped connection is forgotten, and the work is tried once more on a new one.
let db;
const base = async () => {
  if (!db) { db = await open(); const mine = db, gone = () => { if (db === mine) db = null; }; db.onclose = gone; db.onversionchange = () => { mine.close(); gone(); }; }
  return db;
};
const lost = (e) => ['InvalidStateError', 'UnknownError', 'AbortError'].includes(e?.name) || /connection|server lost/i.test(e?.message || '');
// Reading something that isn't there gives undefined.
const attempt = async (stores, mode, fn) => {
  const t = (await base()).transaction(stores, mode);
  const out = fn(...stores.map((s) => t.objectStore(s)));
  return new Promise((ok, no) => { t.oncomplete = () => ok(out instanceof IDBRequest ? out.result : out); t.onerror = t.onabort = () => no(t.error || new Error('Couldn’t save')); });
};
const run = async (stores, mode, fn) => {
  try { return await attempt(stores, mode, fn); } catch (e) {
    if (!lost(e)) throw e; // no room, for example: trying again won't help
    const old = db; db = null; try { old?.close(); } catch { /* already gone */ }
    return attempt(stores, mode, fn);
  }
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
// Every screen needs the list of swings, and reading it means copying all their key pictures out of the database each time. So
// the list is kept once it's been read, and dropped whenever a swing changes, the app comes back from the background, or
// the camera or an analysis needs the memory.
let known = null, edits = 0;
export const forget = () => { known = null; edits++; };
globalThis.document?.addEventListener?.('visibilitychange', forget);
const change = async (...args) => { forget(); try { return await run(...args); } finally { forget(); } };
export async function saveSwing(swing, track, video) {
  await change(['swings', 'tracks', 'videos'], 'readwrite', (s, t, v) => { s.put(swing, swing.id); if (track) t.put(packTrack(track), swing.id); if (video) v.put(video, videoKey(swing)); });
}
/** Every swing, newest first. Each is a copy, so changing one changes nothing until it's saved. */
export async function listSwings() {
  if (!known) { const mine = edits, all = ((await run(['swings'], 'readonly', (s) => s.getAll())) || []).sort((a, b) => b.date - a.date); if (mine !== edits) return all; known = all; }
  return known.map((s) => ({ ...s }));
}
export const getSwing = (id) => run(['swings'], 'readonly', (s) => s.get(id));
export const getTrack = async (id) => { const t = await run(['tracks'], 'readonly', (s) => s.get(id)); return t && t.data ? unpackTrack(t) : null; };
export const getVideo = (key) => run(['videos'], 'readonly', (s) => s.get(key));
export const videoFor = (swing) => getVideo(videoKey(swing));
export async function deleteSwing(id) {
  const all = await listSwings(), me = all.find((q) => q.id === id), key = me ? videoKey(me) : id;
  const shared = all.some((q) => q.id !== id && videoKey(q) === key);
  await change(['swings', 'tracks', 'videos'], 'readwrite', (s, t, v) => { s.delete(id); t.delete(id); if (!shared) v.delete(key); });
}

/** Tags a shot 'good' or 'bad', or clears it with null. */
export const tagSwing = (id, shot) => change(['swings'], 'readwrite', (s) => { const r = s.get(id); r.onsuccess = () => { if (r.result) s.put({ ...r.result, shot }, id); }; });

/** Changes a few fields on saved swings, leaving the rest alone. */
export const patchSwings = (ids, patch) => change(['swings'], 'readwrite', (s) => { for (const id of ids) { const r = s.get(id); r.onsuccess = () => { if (r.result) s.put({ ...r.result, ...patch }, id); }; } });

/** How many swings aren't in a backup yet, when that's enough to be worth a reminder. Otherwise 0. last: when you last saved one. */
export function backupDue(swings, last = 0, now = Date.now()) {
  const fresh = swings.filter((s) => s.date > (last || 0)).length;
  return fresh >= 30 || (fresh >= 10 && now - (last || 0) > 14 * 864e5) ? fresh : 0;
}

/**
 * Which videos a cleanup may delete: ones where every swing cut from them is older than `days` and has all its key
 * frames. videos: [{ key, size }]. Swings, results, joint positions and key frames are never part of it.
 */
export function pickOldVideos(swings, videos, days, now = Date.now()) {
  const cut = now - days * 864e5, by = new Map();
  for (const s of swings) { const k = videoKey(s); if (!by.has(k)) by.set(k, []); by.get(k).push(s); }
  const pick = videos.filter(({ key }) => by.get(key)?.every((s) => s.date < cut && s.thumbs && Object.values(s.thumbs).filter(Boolean).length >= 9));
  return { keys: pick.map((v) => v.key), bytes: pick.reduce((n, v) => n + v.size, 0), swings: pick.reduce((n, v) => n + by.get(v.key).length, 0) };
}
/** Every saved video's key and size. One at a time, so a big library doesn't fill the memory. */
export async function listVideos() {
  const keys = (await run(['videos'], 'readonly', (v) => v.getAllKeys())) || [], out = [];
  for (const key of keys) { const b = await getVideo(key); if (b?.size) out.push({ key, size: b.size }); }
  return out;
}
/**
 * Which videos to let go when only the newest `keep` swings hold on to theirs. Your best swing, tour players' swings and any
 * swing missing its key frames always keep theirs. keys: the videos on the phone. Results are never part of it.
 */
export function pickExtraVideos(swings, keys, keep) {
  if (!Number.isFinite(keep)) return [];
  const has = new Set(keys), held = new Set(), spare = (s) => !s.best && !s.tour && s.thumbs && Object.values(s.thumbs).filter(Boolean).length >= 9;
  let n = 0;
  for (const s of [...swings].sort((a, b) => b.date - a.date)) { const k = videoKey(s); if (!has.has(k)) continue; if (!spare(s)) held.add(k); else if (n++ < keep) held.add(k); }
  const owned = new Set(swings.map(videoKey)); return keys.filter((k) => owned.has(k) && !held.has(k));
}
export const videoKeys = async () => (await run(['videos'], 'readonly', (v) => v.getAllKeys())) || [];
/** Lets go of older videos, if you've chosen to keep only the newest. Returns how many went. */
export async function tidyVideos() {
  const keep = settings.read().keepVideos; if (!Number.isFinite(keep)) return 0;
  const gone = pickExtraVideos(await listSwings(), await videoKeys(), keep); if (gone.length) await deleteVideos(gone); return gone.length;
}
/** The swings whose saved video is still a whole recording, not a small copy of just the swing. */
export async function bigVideos(swings) {
  const keys = new Set((await run(['videos'], 'readonly', (v) => v.getAllKeys())) || []);
  return swings.filter((s) => !s.small && keys.has(videoKey(s)));
}
/** Saves a swing with a small video of its own, and drops the recording it came from once no other swing needs it. */
export async function keepSmall(swing, track, video) {
  const was = videoKey(swing), next = { ...swing, videoId: null, clip: null, small: true };
  await saveSwing(next, track, video);
  if (was !== next.id && !(await listSwings()).some((s) => videoKey(s) === was)) await deleteVideos([was]);
}
export const deleteVideos = (keys) => run(['videos'], 'readwrite', (v) => { for (const k of keys) v.delete(k); });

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
    const key = videoKey(swing), track = (await run(['tracks'], 'readonly', (s) => s.get(swing.id))) || { joints: 19, data: new Float32Array(0) }, video = written.has(key) ? null : await getVideo(key);
    if (video) written.add(key);
    index.push({ swing, joints: track.joints, track: track.data.byteLength, video: video?.size || 0, type: video?.type || '' });
    parts.push(track.data); if (video) parts.push(video);
  }
  const text = new TextEncoder().encode(JSON.stringify({ settings: settings.read(), index }));
  return new Blob([MARK, new Uint32Array([text.length]), text, ...parts], { type: 'application/octet-stream' });
}
/**
 * Puts back what's missing and never writes over what's here: a swing still on this phone keeps its own copy, with any
 * tag, moved position or marked stick added since the backup. On a phone with no swings, your settings come back too.
 * Returns how many swings were in the file and how many were put back.
 */
export async function readBackup(file) {
  const m = MARK.length;
  if ((await file.slice(0, m).text()) !== MARK) throw new Error('That isn’t a SwingLab backup file.');
  const len = new Uint32Array(await file.slice(m, m + 4).arrayBuffer())[0];
  const { index, settings: saved } = JSON.parse(await file.slice(m + 4, m + 4 + len).text());
  const here = new Map((await listSwings()).map((s) => [s.id, s])), empty = !here.size;
  let added = 0;
  let at = m + 4 + len;
  const stray = '[object IDBRequest]'; // versions before 1.24 wrote this after a swing that had no video
  for (const e of index) {
    const data = new Float32Array(await file.slice(at, at + e.track).arrayBuffer()); at += e.track;
    const video = e.video ? new Blob([await file.slice(at, at + e.video).arrayBuffer()], { type: e.type }) : null; at += e.video;
    if (!e.video && (await file.slice(at, at + stray.length).text()) === stray) at += stray.length;
    const mine = here.get(e.swing.id);
    if (!mine) added++;
    await saveSwing(mine || e.swing, data.length ? unpackTrack({ joints: e.joints, data }) : null, video);
  }
  if (empty && saved) { const { ready, measuredWith, ...keep } = saved; settings.write(keep); }
  return { total: index.length, added };
}
