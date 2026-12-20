import * as E from './engine.js';
import { checkById, CHECKS, formatValue, formatRange, direction } from './checks.js';
import { golferAt, project, figureSVG, figureShapes, TRUE_TIMES } from './body.js';
import { drawOverlay, COLOR } from './overlay.js';
import * as Pose from './pose.js';
import * as M from './media.js';
import * as S from './store.js';

const VERSION = '1.0';
const app = document.getElementById('app'), tabs = document.getElementById('tabs'), sheet = document.getElementById('sheet'), toastBox = document.getElementById('toast');
const $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const VIEW = { face: 'Face-on', dtl: 'Down the line' };
const IN = { address: 'at address', takeaway: 'in the takeaway', backswing: 'in the backswing', top: 'at the top', transition: 'in transition', downswing: 'in the downswing', impact: 'at impact', follow: 'in the follow-through', finish: 'at the finish' };
const STATUS = { good: 'Good', work: 'Needs work', issue: 'Issue', unsure: 'Not sure' };
const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

// ───────────── small pieces ─────────────
const ICONS = {
  back: '<path d="M15 5l-7 7 7 7"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>', home: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>', history: '<path d="M4 6h16M4 12h16M4 18h10"/>', gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  play: '<path d="M8 5l11 7-11 7z" fill="currentColor"/>', pause: '<path d="M8 5v14M16 5v14" stroke-width="4"/>', prev: '<path d="M15 6l-6 6 6 6"/>', next: '<path d="M9 6l6 6-6 6"/>', flip: '<path d="M4 9a8 8 0 0114-3l2 2M20 4v4h-4M20 15a8 8 0 01-14 3l-2-2M4 20v-4h4"/>', trash: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>', film: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M10 9l5 3-5 3z" fill="currentColor"/>', camera: '<path d="M4 8h4l2-3h4l2 3h4v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
};
const icon = (n) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;
const mark = (s) => `<svg class="mark ${s}" viewBox="0 0 20 20" role="img" aria-label="${STATUS[s]}">${{
  good: '<circle cx="10" cy="10" r="9" fill="currentColor"/><path d="M6 10.4l2.8 2.8L14.2 7" fill="none" stroke="#0a1716" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  work: '<path d="M10 1.6l9 16.4H1z" fill="currentColor" stroke="currentColor" stroke-linejoin="round"/><path d="M10 7.5v5" stroke="#0a1716" stroke-width="2.2" stroke-linecap="round"/><circle cx="10" cy="15.2" r="1.2" fill="#0a1716"/>',
  issue: '<rect x="1.5" y="1.5" width="17" height="17" rx="4" fill="currentColor"/><path d="M6.8 6.8l6.4 6.4M13.2 6.8l-6.4 6.4" stroke="#0a1716" stroke-width="2.2" stroke-linecap="round"/>',
  unsure: '<circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="3 3"/>',
}[s]}</svg>`;
const confidence = (l) => { const n = { low: 1, medium: 2, high: 3 }[l]; return `<span class="conf" aria-hidden="true">${[1, 2, 3].map((i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>${l[0].toUpperCase() + l.slice(1)} confidence`; };
const when = (d) => { const t = new Date(d), now = new Date(), days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5); return `${days === 0 ? 'Today' : days === 1 ? 'Yesterday' : t.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${t.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`; };
let toastTimer;
const toast = (t) => { toastBox.textContent = t; toastBox.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => toastBox.classList.remove('on'), 2800); };

/** Where a value sits against its range. */
function gauge(c, r) {
  const [lo, hi] = c.range, open = c.range[1] === 180, span = hi - lo, a = lo - Math.max(c.margin * 2.2, span * 0.4), b = open ? 180 : hi + Math.max(c.margin * 2.2, span * 0.4);
  const at = (v) => E.clamp(((v - a) / (b - a)) * 100, 1.5, 98.5);
  return `<div class="gauge t-${r.level === 'low' ? 'unsure' : r.status}" role="img" aria-label="${esc(formatValue(c, r.value))}, target ${esc(formatRange(c))}"><i style="left:${at(lo)}%;width:${at(hi) - at(lo)}%"></i><b style="left:${at(r.value)}%"></b></div>`;
}
const verdict = (c, r) => (r.status === 'good' ? c.good : r.side === 'low' ? c.low : c.high);
const drillsFor = (c, r) => (r.status === 'good' ? [] : r.side === 'low' ? c.lowDrills : c.highDrills);

// ───────────── moving between screens ─────────────
// Screens never touch the web address: iPhones ask for the camera again whenever it changes.
let leave = null, trail = [], here = null, turn = 0;
async function go(name, arg = {}, { keep = true } = {}) {
  closeSheet();
  if (leave) { const f = leave; leave = null; try { f(); } catch { /* already gone */ } }
  if (keep && here) trail.push(here);
  here = { name, arg };
  const mine = ++turn;
  app.className = ''; tabs.hidden = !['home', 'history', 'settings'].includes(name);
  if (!tabs.hidden) trail = [];
  tabs.innerHTML = [['home', 'Home', 'home'], ['history', 'History', 'history'], ['settings', 'Settings', 'gear']].map(([id, t, i]) => `<button data-go="${id}" ${id === name ? 'aria-current="page"' : ''}>${icon(i)}${t}</button>`).join('');
  await SCREENS[name](arg, () => mine === turn);
  if (mine === turn) { scrollTo(0, 0); app.focus({ preventScroll: true }); }
}
const back = () => { const p = trail.pop(); if (p) go(p.name, p.arg, { keep: false }); else go('home', {}, { keep: false }); };
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-go],[data-back],[data-check]');
  if (!b) return;
  if (b.dataset.back !== undefined) back();
  else if (b.dataset.go) go(b.dataset.go, b.dataset.arg ? JSON.parse(b.dataset.arg) : {});
  else if (b.dataset.check) openCheck(b.dataset.check);
});
const bar = (title = '', right = '') => `<div class="bar"><button data-back aria-label="Back">${icon('back')}Back</button><strong>${title}</strong>${right || '<span style="width:60px"></span>'}</div>`;

function openSheet(html) {
  sheet.innerHTML = `<div class="panel" role="dialog" aria-modal="true"><div class="bar"><span></span><button data-close aria-label="Close">${icon('close')}</button></div>${html}</div>`;
  sheet.hidden = false; $('[data-close]', sheet).focus();
}
function closeSheet() { sheet.hidden = true; sheet.innerHTML = ''; }
sheet.addEventListener('click', (e) => { if (e.target === sheet || e.target.closest('[data-close]')) closeSheet(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });

let swingNow = null; // the swing on screen
function openCheck(id) {
  const c = checkById[id], r = swingNow?.results.find((m) => m.id === id);
  if (!r) return;
  const ds = drillsFor(c, r), low = r.level === 'low';
  openSheet(`
    <p class="mute">${E.POSITION_NAMES[c.position]}, ${VIEW[c.view].toLowerCase()}</p>
    <h1>${c.label}</h1>
    <p class="big t-${low ? 'unsure' : r.status}" style="margin-top:18px">${formatValue(c, r.value)}</p>
    <p class="mute" style="margin-top:6px">${direction(c, r.value) ? `${direction(c, r.value)[0].toUpperCase() + direction(c, r.value).slice(1)}. ` : ''}Target: ${formatRange(c)}</p>
    ${gauge(c, r)}
    <h3 style="margin-top:20px;display:flex;gap:8px;align-items:center">${mark(low ? 'unsure' : r.status)}${low ? 'Too uncertain to judge' : STATUS[r.status]}</h3>
    <p style="margin-top:6px">${low ? `The reading points to this: ${verdict(c, r)[0].toLowerCase() + verdict(c, r).slice(1)} But it isn’t reliable enough to act on.` : verdict(c, r)}</p>
    ${ds.length ? `<h2>How to fix it</h2>${ds.map((d) => `<div class="drill"><h3>${d.name}</h3><p class="mute">${d.how}</p></div>`).join('')}` : ''}
    <h2>About this number</h2>
    <p class="mute">${c.about}</p>
    <p style="margin-top:12px">${confidence(r.level)}</p>
    <p class="mute small">${why(c, r)}</p>
    <p class="mute small" style="margin-top:8px">${c.source === 'tour' ? 'The target comes from published tour-player data, widened to allow for camera error.' : 'The target is a common coaching guideline, not measured tour data.'}</p>
    ${here.name === 'timeline' ? '' : `<button class="second" style="margin-top:20px" id="see">${icon('film')}See it on the video</button>`}`);
  $('#see', sheet)?.addEventListener('click', () => go('timeline', { id: swingNow.id, position: c.position, check: id }));
}
function why(c, r) {
  const out = [];
  if (c.estimate) out.push('One camera can’t see depth, so this is worked out from an estimated 3D pose.');
  if (c.needsRate && swingNow.realFps < c.needsRate) out.push('This moves too fast for this video’s frame rate. Film in Slo-mo to get a better reading.');
  else if (['transition', 'downswing', 'impact', 'follow'].includes(c.position)) out.push(c.position === 'impact' ? 'Impact is estimated from your hands, because the ball isn’t tracked.' : 'This part of the swing is fast, so a frame either way changes the number.');
  if (r.conf < c.cap * 0.7 && !c.needsRate) out.push('Some joints were hard to see in this frame.');
  return out.join(' ') || 'The joints are clear and this part of the swing is slow enough to measure well.';
}

// ───────────── screens ─────────────
const SCREENS = {
  // First launch
  async setup() {
    const s = S.settings.read(), ready = await Pose.modelReady();
    app.innerHTML = `
      <div class="hero">${heroArt()}<h1 style="padding-bottom:20px">SwingLab</h1></div>
      ${isApple && !installed ? `
        <h2>Add SwingLab to your Home Screen</h2>
        <p class="mute">Do this first. The Home Screen app keeps its own storage, so swings saved in Safari won’t appear there.</p>
        <ol class="plain" style="margin-top:12px"><li>Tap the Share button in Safari. You may need to tap the … button first.</li><li>Choose Add to Home Screen, then Add.</li><li>Open SwingLab from its new icon.</li></ol>
        <div class="stack"><button class="second" id="anyway">Continue in Safari instead</button></div>` : setupForm(s, ready)}`;
    $('#anyway')?.addEventListener('click', () => { app.innerHTML = `<h1>Set up SwingLab</h1>${setupForm(s, ready)}`; wire(); });
    const wire = () => {
      wireProfile();
      $('#begin').addEventListener('click', async (e) => {
        const b = e.currentTarget; b.disabled = true; $('#dl').hidden = false;
        try {
          await Pose.downloadModel((f) => { $('#dl i').style.width = `${f * 100}%`; b.textContent = f < 1 ? `Downloading ${Math.round(f * 100)}%` : 'Starting'; });
          await S.keepForGood();
          S.settings.write({ ready: true }); go('home', {}, { keep: false });
        } catch (err) { b.disabled = false; b.textContent = 'Try again'; $('#dlnote').textContent = `The download didn’t finish. Check your connection and try again. (${err.message})`; }
      });
    };
    if ($('#begin')) wire();
  },

  async home(_, live) {
    const swings = await S.listSwings(), last = swings[0];
    if (!live()) return;
    const p = last?.priorities[0], c = p && checkById[p], r = p && last.results.find((m) => m.id === p);
    app.innerHTML = `
      <div class="hero"><h1>SwingLab</h1>${heroArt()}</div>
      <div class="stack"><button class="main" data-go="view">Analyze a swing</button></div>
      ${c ? `<h2>Work on this next</h2><button class="next" data-go="results" data-arg='${JSON.stringify({ id: last.id })}'><strong>${c.label} ${IN[c.position]}</strong><strong class="t-${r.status}">${formatValue(c, r.value)}</strong><span class="p">${verdict(c, r)}</span></button>` : ''}
      ${swings.length ? `<h2>Recent swings</h2>${swingRows(swings.slice(0, 4))}` : `<h2>Two camera angles, two sets of checks</h2><p class="mute">Face-on shows sway, weight shift and head movement. Down the line shows posture, early extension and hand path. Film both to get the full picture.</p>`}`;
  },

  view() {
    const hand = S.settings.read().hand;
    app.innerHTML = `${bar()}
      <h1>Where is the camera?</h1><p class="lede">Each angle has its own checks, so this choice matters.</p>
      <div class="views">
        <button data-go="source" data-arg='{"view":"face"}'>${figureSVG('face', 0, { hand, ball: true })}<strong>Face-on</strong><span>Camera faces your chest</span></button>
        <button data-go="source" data-arg='{"view":"dtl"}'>${figureSVG('dtl', 0, { hand, ball: true, box: hand === 'left' ? '-0.95 -1.95 1.5 2.02' : undefined })}<strong>Down the line</strong><span>Camera behind you, looking at the target</span></button>
      </div>`;
  },

  source({ view }) {
    const face = view === 'face';
    app.innerHTML = `${bar()}
      <h1>${VIEW[view]}</h1>
      <div class="place">${placement(view)}<ul>${(face
    ? ['Straight out from your chest, level with the ball', 'About 10 feet away, at hand height', 'Phone upright and still, whole body in view']
    : ['On the line through your hands, aimed at the target', 'About 10 feet behind, at hand height', 'Phone upright and still, whole body in view']).map((t) => `<li>${t}</li>`).join('')}</ul></div>
      <div class="stack">
        <label class="main">${icon('film')}Upload a video<input type="file" accept="video/*" id="file"></label>
        <button class="second" data-go="live" data-arg='${JSON.stringify({ view })}'>${icon('camera')}Use the live camera</button>
      </div>
      <p class="mute small" style="margin-top:20px">For the most accurate numbers, film with Slo-mo in the Camera app and upload it. The live camera runs at a lower frame rate, which is fine for quick checks between shots.</p>`;
    $('#file').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) go('trim', { view, file: f }); });
  },

  async trim({ view, file }, live) {
    app.innerHTML = `${bar('Choose the swing')}<p class="mute">Opening the video</p>`;
    let clip;
    try { clip = await M.openClip(file); } catch (e) {
      if (live()) app.innerHTML = `${bar()}<h1>That video won’t open</h1><p class="lede">${esc(e.message)} Try a clip from the Camera app.</p><div class="stack"><button class="main" data-back>Choose another</button></div>`;
      return;
    }
    if (!live()) return clip.close();
    leave = clip.close;
    const D = clip.duration, r = [0, D];
    app.innerHTML = `${bar('Choose the swing')}
      <div class="stage" style="--aspect:${clip.width / clip.height}"><div class="box"></div></div>
      <div class="trim"><div class="span"></div><button role="slider" aria-label="Start"></button><button role="slider" aria-label="End"></button></div>
      <p class="mute small" style="margin-top:10px;text-align:center" id="len"></p>
      <div class="stack"><button class="main" id="ok">Analyze this swing</button></div>
      <p class="mute small" style="margin-top:14px">Drag the ends in to leave one swing, with a second of stillness before it.</p>`;
    clip.video.classList.remove('offstage'); $('.box').append(clip.video);
    const knobs = $$('.trim button'), rail = $('.trim');
    const paint = () => {
      knobs.forEach((k, i) => { k.style.left = `${(r[i] / D) * 100}%`; k.setAttribute('aria-valuemin', 0); k.setAttribute('aria-valuemax', D.toFixed(1)); k.setAttribute('aria-valuenow', r[i].toFixed(1)); });
      $('.trim .span').style.cssText = `left:${(r[0] / D) * 100}%;width:${((r[1] - r[0]) / D) * 100}%`;
      $('#len').textContent = `${(r[1] - r[0]).toFixed(1)} seconds of ${D.toFixed(1)}`;
    };
    const show = latest((t) => M.seek(clip.video, t));
    const set = (i, t) => { const least = Math.min(1, D); r[i] = i ? E.clamp(t, r[0] + least, D) : E.clamp(t, 0, r[1] - least); paint(); show(r[i]); };
    knobs.forEach((k, i) => {
      k.addEventListener('pointerdown', (e) => { k.setPointerCapture(e.pointerId); });
      k.addEventListener('pointermove', (e) => { if (k.hasPointerCapture(e.pointerId)) { const b = rail.getBoundingClientRect(); set(i, ((e.clientX - b.left) / b.width) * D); } });
      k.addEventListener('keydown', (e) => { const d = { ArrowLeft: -0.1, ArrowRight: 0.1 }[e.key]; if (d) set(i, r[i] + d); });
    });
    paint();
    $('#ok').addEventListener('click', () => go('working', { view, file, range: [...r], source: 'upload' }, { keep: false }));
  },

  async live({ view }) {
    const hand = S.settings.read().hand;
    app.className = 'full';
    app.innerHTML = `<div class="cam"><video playsinline muted></video><div class="guide">${guide(view, hand)}</div>
      <div class="headline"><button data-back aria-label="Close camera">${icon('close')}</button><p class="say" role="status">Starting the camera</p><button id="flip" aria-label="Switch camera">${icon('flip')}</button></div>
      <div class="foot"><span id="rate"></span><button class="rec" aria-label="Record by hand" disabled><i></i></button><span>Auto-detect is on</span></div></div>`;
    const box = $('.cam'), video = $('video', box), say = $('.say'), rec = $('.rec'), cam = new M.Camera(video);
    let on = true, manual = false, facing = 'environment', lock, raf;
    const tell = (a, b = '') => { const html = `${a}${b ? `<small>${b}</small>` : ''}`; if (say.dataset.t !== html) { say.dataset.t = html; say.innerHTML = html; } };
    leave = () => { on = false; cancelAnimationFrame(raf); cam.close(); lock?.release?.(); };
    M.unlockSound();
    navigator.wakeLock?.request('screen').then((l) => { if (on) lock = l; else l.release(); }).catch(() => {});
    const start = async () => {
      try { await cam.open(facing); } catch (e) {
        if (!on) return;
        leave(); leave = null; app.className = '';
        app.innerHTML = `${bar()}<h1>The camera isn’t available</h1><p class="lede">${e.name === 'NotAllowedError' ? 'SwingLab needs the camera to film your swing. The video stays on your phone. Close and reopen SwingLab, then choose Allow when it asks.' : esc(e.message)}</p><div class="stack"><button class="main" data-go="source" data-arg='${JSON.stringify({ view })}'>Upload a video instead</button></div>`;
        return;
      }
      if (!on) return cam.close();
      video.classList.toggle('flip', facing === 'user');
      $('#rate').textContent = cam.fps ? `${cam.fps} fps` : '';
      rec.disabled = false; cam.roll();
    };
    await start();
    if (!on || !cam.stream) return;
    const finish = (blob) => go('working', { view, file: blob, source: 'live' }, { keep: false });
    $('#flip').addEventListener('click', async () => { facing = facing === 'user' ? 'environment' : 'user'; await start(); });
    rec.addEventListener('click', async () => {
      M.unlockSound();
      if (!manual) { manual = true; rec.classList.add('on'); rec.setAttribute('aria-label', 'Stop recording'); cam.startManual(); box.className = 'cam live-swing'; tell('Recording', 'Tap again when you’ve finished your swing'); setTimeout(() => { if (on && manual) rec.click(); }, 20000); }
      else { manual = false; rec.disabled = true; tell('Got it'); const b = await cam.stopManual(); if (on) finish(b); }
    });
    try { tell('Getting ready', 'Loading swing detection'); await Pose.startPose(); } catch { tell('Auto-detect isn’t working', 'Use the red button to record'); return; }
    const watch = new E.SwingWatcher(), small = document.createElement('canvas');
    const SAY = { search: ['Step into the frame', 'Line up with the outline'], partial: ['Move back a little', 'Your head and feet need to be in view'], settle: ['Set up to the ball', 'Hold still for a moment'], ready: ['Swing when you’re ready'], swing: ['Recording'], done: ['Got it'] };
    let last = 0, state = '', busy = 0;
    const loop = async (now) => {
      if (!on) return;
      raf = requestAnimationFrame(loop);
      if (manual || video.readyState < 2 || now - last < Math.max(45, busy * 1.6)) return; // leave the phone room to record smoothly
      last = now;
      const k = 480 / Math.max(video.videoWidth, video.videoHeight); small.width = video.videoWidth * k; small.height = video.videoHeight * k;
      small.getContext('2d').drawImage(video, 0, 0, small.width, small.height);
      const f = Pose.detect(small, small.width, small.height); busy = performance.now() - now;
      const s = watch.push(now / 1000, f?.p, small.width / small.height);
      if (s === state) return;
      state = s; tell(...SAY[s]); box.className = `cam live-${s}`; cam.hold(s === 'swing' || s === 'done');
      if (s === 'ready') M.tone(880);
      if (s === 'done') { on = false; cancelAnimationFrame(raf); M.tone(660, 990); rec.disabled = true; const b = await cam.take(); finish(b); }
    };
    raf = requestAnimationFrame(loop);
  },

  async working(arg, live) {
    const { view, file, range, source } = arg, prefs = S.settings.read();
    app.className = 'full';
    app.innerHTML = `<div class="working"><canvas></canvas><div class="low"><h2 style="margin:0" id="what">Opening the video</h2><div class="meter"><i></i></div><button class="text" data-go="source" data-arg='${JSON.stringify({ view })}'>Cancel</button></div></div>`;
    const out = $('.working canvas'), x = out.getContext('2d'); let n = 0;
    let result;
    try {
      result = await M.analyzeClip(file, { view, hand: prefs.hand, heightIn: prefs.heightIn, range, stopped: () => !live(), step: (f, text, frame, p) => {
        if (!live()) return;
        $('#what').textContent = text; $('.meter i').style.width = `${f * 100}%`;
        if (!frame || n++ % 2) return;
        if (out.width !== frame.width) { out.width = frame.width; out.height = frame.height; }
        x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(frame, 0, 0);
        if (p) { x.scale(out.height, out.height); drawOverlay(x, { frame: { p }, view, hand: prefs.hand, skeleton: true }); }
      } });
    } catch (e) {
      if (!live() || e.stopped) return;
      app.className = '';
      app.innerHTML = `${bar()}<h1>The analysis stopped</h1><p class="lede">${esc(e.message)}</p><div class="stack"><button class="main" data-go="source" data-arg='${JSON.stringify({ view })}'>Try again</button></div>`;
      return;
    }
    if (!live()) return;
    if (!result.ok) return go('refused', { ...arg, result }, { keep: false });
    await finishSwing(result, { view, source, file, prefs });
  },

  refused({ view, file, source, range, result }) {
    const stops = result.problems.filter((p) => p.blocking), codes = stops.map((p) => p.code), other = view === 'face' ? 'dtl' : 'face';
    app.innerHTML = `${bar()}
      <h1>${stops[0]?.title || 'This video can’t be analyzed'}</h1>
      <p class="lede">${stops[0]?.text || 'Try filming it again.'}</p>
      ${stops.slice(1).map((p) => `<div class="note">${mark('issue')}<div><strong>${p.title}</strong><span>${p.text}</span></div></div>`).join('')}
      <div class="stack">
        ${codes.includes('wrongView') ? `<button class="main" id="switch">Analyze as ${VIEW[other].toLowerCase()}</button>` : ''}
        ${codes.includes('wrongHand') ? '<button class="main" data-go="settings">Open settings</button>' : ''}
        <button class="${codes.includes('wrongView') || codes.includes('wrongHand') ? 'second' : 'main'}" data-go="source" data-arg='${JSON.stringify({ view })}'>Use another video</button>
      </div>
      <p class="mute small" style="margin-top:20px">SwingLab stops here instead of showing numbers it can’t stand behind.</p>`;
    $('#switch')?.addEventListener('click', () => go('working', { view: other, file, source, range }, { keep: false }));
  },

  async results({ id, fresh }, live) {
    const s = await S.getSwing(id);
    if (!live()) return;
    if (!s) return go('home', {}, { keep: false });
    swingNow = s;
    const pr = s.priorities.map((p) => [checkById[p], s.results.find((r) => r.id === p)]), t = s.tempo, notes = s.problems;
    app.innerHTML = `<div class="bar"><button data-go="home">${icon('back')}Home</button><strong>${VIEW[s.view]}</strong><button id="del" class="danger" aria-label="Delete this swing">${icon('trash')}</button></div>
      <h1>${pr.length ? (pr.length === 1 ? 'One thing to work on' : `${['', '', 'Two', 'Three'][pr.length]} things to work on`) : 'Nothing stands out'}</h1>
      <p class="mute" style="margin-top:6px">${when(s.date)}</p>
      ${pr.length ? `<ol class="prio" style="margin-top:18px">${pr.map(([c, r], i) => `<li><button class="head" data-check="${c.id}"><span class="n">${i + 1}</span><span class="name">${c.label}</span><span class="v t-${r.status}">${formatValue(c, r.value)}</span><span class="where">${E.POSITION_NAMES[c.position]}, target ${formatRange(c)}</span></button>${gauge(c, r)}<p>${verdict(c, r)}</p><button class="text" data-check="${c.id}">How to fix it</button></li>`).join('')}</ol>`
    : '<p class="lede">Every reading we could trust is inside its range. Check each position for the details, or film the other angle.</p>'}
      <h2>Position by position</h2>${strip(s)}
      <div class="stack" style="margin-top:12px"><button class="main" data-go="timeline" data-arg='${JSON.stringify({ id })}'>Open the timeline</button><button class="second" data-go="${s.source === 'live' ? 'live' : 'source'}" data-arg='${JSON.stringify({ view: s.view })}'>${s.source === 'live' ? 'Film another swing' : 'Analyze another swing'}</button></div>
      <h2>Tempo</h2><p><strong style="font-size:24px">${t.ratio.toFixed(1)} to 1</strong></p><p class="mute">Backswing time against downswing time. Most tour players fall between about 2.7 and 5.1 to 1, so use this to check you’re consistent, not to chase a number.</p><p class="mute small" style="margin-top:6px">${confidence(t.level)}${t.level === 'low' ? '. Slo-mo clips can change speed partway through, which shifts this.' : ''}</p>
      ${notes.length ? `<h2>About this video</h2>${notes.map((p) => `<div class="note">${mark('work')}<div><strong>${p.title}</strong><span>${p.text}</span></div></div>`).join('')}` : ''}
      <p class="mute small" style="margin-top:28px">Filmed at ${s.realFps} frames a second${s.timing.slow > 1 ? ', from a slo-mo clip' : ''}. SwingLab follows your body, not the club or ball, so it can’t tell you about clubface, club path or ball flight.</p>`;
    const del = $('#del'); let sure = false;
    del.addEventListener('click', async () => { if (!sure) { sure = true; del.textContent = 'Delete?'; setTimeout(() => { sure = false; if (del.isConnected) del.innerHTML = icon('trash'); }, 3000); return; } await S.deleteSwing(id); toast('Swing deleted'); go('home', {}, { keep: false }); });
    $$('.strip button').forEach((b) => b.addEventListener('click', () => go('timeline', { id, position: b.dataset.pos })));
    if (fresh) trail = [];
  },

  async timeline({ id, position, check }, live) {
    const [s, track, blob] = await Promise.all([S.getSwing(id), S.getTrack(id), S.getVideo(id)]);
    if (!live()) return;
    if (!s || !track) return back();
    swingNow = s;
    app.innerHTML = `${bar(VIEW[s.view])}
      <div class="stage" style="--aspect:${s.width}"><div class="box"><img alt="" src="${s.thumbs[position || 'address']}"><canvas></canvas></div><span class="now"></span></div>
      <div class="scrub" role="slider" tabindex="0" aria-label="Frame">${E.POSITIONS.map((p) => `<i data-p="${p}"></i>`).join('')}<b></b></div>
      <div class="play"><span class="frame"></span><button id="prev" aria-label="Back one frame">${icon('prev')}</button><button class="go" aria-label="Play in slow motion">${icon('play')}</button><button id="next" aria-label="Forward one frame">${icon('next')}</button><button class="speed" aria-label="Playback speed"></button></div>
      <div id="fix"></div>
      <div style="margin-top:14px">${strip(s)}</div>
      <div class="toggles">${[['skeleton', 'Skeleton'], ['angles', 'Angles'], ['lines', 'Lines']].map(([k, t]) => `<button data-layer="${k}">${t}</button>`).join('')}</div>
      <div id="checks"></div>`;
    const canvas = $('.stage canvas'), box = $('.stage .box'), rail = $('.scrub'), prefs = S.settings.read();
    const layers = { skeleton: true, angles: false, lines: true, ...prefs.layers };
    let pos = position || 'address', focus = check || null, i = s.pos[pos], clip = null, playing = false, raf, speed = prefs.speed || 4;
    const ratio = Math.min(3, devicePixelRatio || 1);
    const size = () => { const r = box.getBoundingClientRect(); canvas.width = r.width * ratio; canvas.height = r.height * ratio; paint(); };
    const x = canvas.getContext('2d');
    function paint() {
      const r = focus && s.results.find((m) => m.id === focus), atIt = r && i === s.pos[checkById[focus].position];
      x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, canvas.width, canvas.height); x.scale(canvas.height, canvas.height);
      const path = r && checkById[focus].draw === 'hand-path';
      drawOverlay(x, { frame: track[i], address: track[s.pos.address], track, index: i, pos: s.pos, view: s.view, hand: s.hand, width: s.width, unit: 1 / (canvas.height / ratio), ...layers, focus: atIt || path ? checkById[focus] : null, status: r?.level === 'low' ? 'unsure' : r?.status });
      const key = E.POSITIONS.find((p) => s.pos[p] === i);
      $('.stage .now').textContent = key ? E.POSITION_NAMES[key] : '';
      $('.frame').textContent = `${i + 1} of ${track.length}`;
      rail.querySelector('b').style.left = `${at(i)}%`; rail.setAttribute('aria-valuenow', i); rail.setAttribute('aria-valuemax', track.length - 1);
    }
    const t0 = track[0].t, t1 = track[track.length - 1].t, at = (k) => ((track[k].t - t0) / (t1 - t0)) * 100;
    const nearest = (t) => { let a = 0, b = track.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (track[m].t <= t) a = m; else b = m; } return t - track[a].t < track[b].t - t ? a : b; };
    const toVideo = latest(async (k) => { if (clip) await M.seek(clip.video, track[k].t); });
    function frame(k, quiet) { i = E.clamp(Math.round(k), 0, track.length - 1); paint(); toVideo(i); if (!quiet) offer(); }
    function offer() {
      const box2 = $('#fix'), key = E.POSITIONS.find((p) => s.pos[p] === i);
      if (key && key !== pos) return choose(key, false);
      if (i === s.pos[pos]) { box2.innerHTML = s.corrected[pos] ? '<p class="mute small" style="margin-top:10px">You set this position by hand.</p>' : ''; return; }
      const can = E.movePosition(s.pos, pos, i, track.length);
      box2.innerHTML = can ? `<div class="fix"><span>Move ${E.POSITION_NAMES[pos].toLowerCase()} to this frame?</span><button>Set as ${E.POSITION_NAMES[pos].toLowerCase()}</button></div>` : '';
      $('button', box2)?.addEventListener('click', async () => {
        s.pos = can; s.corrected = { ...s.corrected, [pos]: true };
        Object.assign(s, E.measure(track, s.pos, { view: s.view, hand: s.hand, heightIn: s.heightIn, realFps: s.realFps, quality: s.problems, corrected: s.corrected, timing: s.timing }));
        if (clip) s.thumbs = { ...s.thumbs, [pos]: await M.still(clip.video, track[i].t) };
        await S.saveSwing(s); refreshStrip(); ticks(); choose(pos, false); toast(`${E.POSITION_NAMES[pos]} moved. Numbers updated.`);
      });
    }
    const ticks = () => $$('.scrub i').forEach((k) => { k.style.left = `${at(s.pos[k.dataset.p])}%`; k.classList.toggle('on', k.dataset.p === pos); });
    function refreshStrip() { const old = $('.strip'), n = old.scrollLeft; old.outerHTML = strip(s, pos); $('.strip').scrollLeft = n; wireStrip(); }
    function wireStrip() { $$('.strip button').forEach((b) => { current(b, b.dataset.pos === pos); b.addEventListener('click', () => { focus = null; choose(b.dataset.pos); }); }); }
    function choose(p, move = true) {
      pos = p; stop();
      $$('.strip button').forEach((b) => current(b, b.dataset.pos === p));
      const b = $(`.strip [data-pos="${p}"]`), st = $('.strip'); st.scrollTo({ left: b.offsetLeft - st.clientWidth / 2 + b.clientWidth / 2, behavior: 'smooth' });
      const rs = s.results.filter((r) => r.position === p);
      if (!focus || checkById[focus]?.position !== p) focus = (rs.find((r) => r.status !== 'good' && r.level !== 'low') || rs[0])?.id || null;
      $('#checks').innerHTML = rs.length ? `<ul class="rows">${rs.map((r) => { const c = checkById[r.id], low = r.level === 'low'; return `<li><button class="check" data-check="${r.id}">${mark(low ? 'unsure' : r.status)}<h3>${c.label}</h3><span class="v t-${low ? 'unsure' : r.status}">${formatValue(c, r.value)}</span><span class="d">${low ? 'Too uncertain to judge.' : r.status === 'good' ? c.good : verdict(c, r)}</span><span class="d">${confidence(r.level)}. Target ${formatRange(c)}</span></button></li>`; }).join('')}</ul>` : '<p class="mute">The joints needed here weren’t clear enough to measure.</p>';
      ticks(); if (move) frame(s.pos[p]); else { paint(); offer(); }
    }
    function stop() { if (!playing) return; playing = false; cancelAnimationFrame(raf); clip?.video.pause(); $('.go').innerHTML = icon('play'); $('.go').setAttribute('aria-label', 'Play in slow motion'); }
    async function play() {
      if (!clip) return toast('The video is still opening');
      const a = s.pos.address, z = s.pos.finish;
      if (i < a - 2 || i >= z) { i = a; await M.seek(clip.video, track[a].t); }
      playing = true; focus = null; $('#fix').innerHTML = ''; $('.go').innerHTML = icon('pause'); $('.go').setAttribute('aria-label', 'Pause');
      clip.video.playbackRate = E.clamp(s.timing.slow / speed, 0.07, 8);
      try { await clip.video.play(); } catch { return stop(); }
      const tick = () => { if (!playing) return; i = nearest(clip.video.currentTime); paint(); if (clip.video.currentTime >= track[z].t || clip.video.ended) { stop(); frame(z); return; } raf = requestAnimationFrame(tick); };
      tick();
    }
    const SPEEDS = { 1: '1×', 4: '¼×', 8: '⅛×' };
    const speedText = () => { $('.speed').textContent = SPEEDS[speed]; };
    $('.speed').addEventListener('click', () => { speed = { 4: 8, 8: 1, 1: 4 }[speed]; S.settings.write({ speed }); speedText(); if (clip) clip.video.playbackRate = E.clamp(s.timing.slow / speed, 0.07, 8); });
    $('.go').addEventListener('click', () => (playing ? (stop(), frame(i)) : play()));
    $('#prev').addEventListener('click', () => { stop(); frame(i - 1); }); $('#next').addEventListener('click', () => { stop(); frame(i + 1); });
    const drag = (e) => { const b = rail.getBoundingClientRect(); frame(nearest(t0 + E.clamp((e.clientX - b.left) / b.width, 0, 1) * (t1 - t0))); };
    rail.addEventListener('pointerdown', (e) => { stop(); rail.setPointerCapture(e.pointerId); drag(e); });
    rail.addEventListener('pointermove', (e) => rail.hasPointerCapture(e.pointerId) && drag(e));
    rail.addEventListener('keydown', (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { stop(); frame(i + d); } });
    $$('[data-layer]').forEach((b) => { const k = b.dataset.layer; b.setAttribute('aria-pressed', layers[k]); b.addEventListener('click', () => { layers[k] = !layers[k]; b.setAttribute('aria-pressed', layers[k]); S.settings.write({ layers }); paint(); }); });
    const ro = new ResizeObserver(size); ro.observe(box);
    leave = () => { stop(); ro.disconnect(); clip?.close(); };
    speedText(); wireStrip(); choose(pos);
    if (blob) try {
      const c = await M.openClip(blob);
      if (!live()) return c.close();
      clip = c; c.video.classList.remove('offstage'); canvas.before(c.video); await M.seek(c.video, track[i].t); $('.stage img')?.remove(); toVideo(i);
    } catch { toast('The video couldn’t be opened. The stills still work.'); }
  },

  async history({ view = null, pick = null } = {}, live) {
    const all = await S.listSwings();
    if (!live()) return;
    const list = view ? all.filter((s) => s.view === view) : all, chosen = pick || [];
    app.innerHTML = `<h1>History</h1>
      ${all.length ? `<div class="choice" style="margin-top:16px">${[[null, 'All'], ['face', 'Face-on'], ['dtl', 'Down the line']].map(([v, t]) => `<button data-view="${v ?? ''}" aria-pressed="${v === view}">${t}</button>`).join('')}</div>` : ''}
      ${!all.length ? '<p class="lede">Swings you analyze are saved here, on this phone only.</p><div class="stack"><button class="main" data-go="view">Analyze a swing</button></div>' : ''}
      ${pick ? `<p class="lede">${chosen.length ? 'Now pick a second swing from the same angle.' : 'Pick two swings from the same angle.'}</p>` : all.length > 1 ? '<div class="stack" style="margin-top:8px"><button class="second" id="cmp">Compare two swings</button></div>' : ''}
      ${view && !pick ? '<div id="trend"></div>' : ''}
      ${list.length ? `<h2>${pick ? 'Choose swings' : 'Swings'}</h2>${swingRows(list, pick ? chosen : null)}` : all.length ? '<p class="lede">No swings from this angle yet.</p>' : ''}`;
    $$('[data-view]').forEach((b) => b.addEventListener('click', () => go('history', { view: b.dataset.view || null }, { keep: false })));
    $('#cmp')?.addEventListener('click', () => go('history', { view, pick: [] }, { keep: false }));
    if (pick) $$('.rows .row').forEach((b) => b.addEventListener('click', () => {
      const s = all.find((q) => q.id === b.dataset.id), next = chosen.includes(s.id) ? chosen.filter((k) => k !== s.id) : [...chosen, s.id];
      if (next.length === 2) return go('compare', { ids: next.sort((a, c) => all.find((q) => q.id === a).date - all.find((q) => q.id === c).date) });
      go('history', { view: next.length ? s.view : view, pick: next }, { keep: false });
    }));
    if ($('#trend')) trend($('#trend'), list);
  },

  async compare({ ids }, live) {
    const get = (id) => Promise.all([S.getSwing(id), S.getTrack(id), S.getVideo(id)]);
    const both = await Promise.all(ids.map(get));
    if (!live()) return;
    if (both.some((b) => !b[0])) return back();
    const [A, B] = both.map(([s, track, blob]) => ({ s, track, blob }));
    app.innerHTML = `${bar('Compare')}
      <div class="pair">${[A, B].map(({ s }) => `<div class="box" style="--aspect:${s.width}"><canvas></canvas><span class="tag">${when(s.date)}</span></div>`).join('')}</div>
      <div class="scrub" role="slider" tabindex="0" aria-label="Swing position">${E.POSITIONS.map((_, k) => `<i style="left:${(k / 8) * 100}%"></i>`).join('')}<b></b></div>
      <div class="play"><span></span><span></span><button class="go" aria-label="Play both in slow motion">${icon('play')}</button><span></span><span></span></div>
      <div class="strip text-only" style="margin-top:14px">${E.POSITIONS.map((p, k) => `<button data-k="${k}">${E.POSITION_NAMES[p]}</button>`).join('')}</div>
      <div id="table" style="margin-top:12px"></div>`;
    let g = 0, playing = false, raf; // 0 to 8: position 0 is address, 8 is finish, in step for both swings
    const boxes = $$('.pair .box');
    [A, B].forEach((q, n) => { q.box = boxes[n]; q.canvas = $('canvas', boxes[n]); });
    const spot = (q, v) => { const k = Math.min(7, Math.floor(v)), a = q.s.pos[E.POSITIONS[k]], b = q.s.pos[E.POSITIONS[k + 1]]; return Math.round(a + (b - a) * (v - k)); };
    for (const q of [A, B]) q.show = latest(async (k) => { if (q.clip) await M.seek(q.clip.video, q.track[k].t); });
    const draw = () => {
      for (const q of [A, B]) {
        const r = q.box.getBoundingClientRect(), d = Math.min(3, devicePixelRatio || 1), c = q.canvas, k = spot(q, g);
        if (c.width !== Math.round(r.width * d)) { c.width = r.width * d; c.height = r.height * d; }
        const x = c.getContext('2d'), tall = Math.min(c.height, c.width / q.s.width);
        x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height); x.translate((c.width - tall * q.s.width) / 2, (c.height - tall) / 2); x.scale(tall, tall);
        drawOverlay(x, { frame: q.track[k], address: q.track[q.s.pos.address], view: q.s.view, hand: q.s.hand, width: q.s.width, unit: d / tall, skeleton: true, lines: true });
        q.show(k);
      }
      const p = Math.round(g); $('.scrub b').style.left = `${(g / 8) * 100}%`; $('.scrub').setAttribute('aria-valuetext', E.POSITION_NAMES[E.POSITIONS[p]]);
      $$('.strip button').forEach((b) => current(b, +b.dataset.k === p));
    };
    let shown = -1;
    const table = () => {
      const p = Math.round(g); if (p === shown) return; shown = p;
      const name = E.POSITIONS[p], rows = CHECKS.filter((c) => c.view === A.s.view && c.position === name).map((c) => [c, ...[A, B].map((q) => q.s.results.find((r) => r.id === c.id))]);
      const cell = (c, r) => (r ? `<td class="t-${r.level === 'low' ? 'unsure' : r.status}">${formatValue(c, r.value)}</td>` : '<td class="mute">No reading</td>');
      $('#table').innerHTML = `<table><thead><tr><th>${E.POSITION_NAMES[name]}</th><th>Earlier</th><th>Later</th></tr></thead><tbody>${rows.map(([c, a, b]) => `<tr><td>${c.label}<small>Target ${formatRange(c)}</small></td>${cell(c, a)}${cell(c, b)}</tr>`).join('')}</tbody></table>`;
      const b = $(`.strip [data-k="${p}"]`), st = $('.strip'); st.scrollTo({ left: b.offsetLeft - st.clientWidth / 2 + b.clientWidth / 2, behavior: 'smooth' });
    };
    const set = (v) => { g = E.clamp(v, 0, 8); draw(); table(); };
    const halt = () => { playing = false; cancelAnimationFrame(raf); $('.go').innerHTML = icon('play'); };
    $('.go').addEventListener('click', () => {
      if (playing) return halt();
      playing = true; $('.go').innerHTML = icon('pause'); if (g >= 8) g = 0;
      let last = performance.now();
      const tick = (now) => { if (!playing) return; if (now - last > 55) { last = now; set(g + 0.06); } if (g >= 8) return halt(); raf = requestAnimationFrame(tick); };
      raf = requestAnimationFrame(tick);
    });
    $$('.strip button').forEach((b) => b.addEventListener('click', () => { halt(); set(+b.dataset.k); }));
    const rail = $('.scrub'), drag = (e) => { const b = rail.getBoundingClientRect(); set(((e.clientX - b.left) / b.width) * 8); };
    rail.addEventListener('pointerdown', (e) => { halt(); rail.setPointerCapture(e.pointerId); drag(e); }); rail.addEventListener('pointermove', (e) => rail.hasPointerCapture(e.pointerId) && drag(e));
    rail.addEventListener('keydown', (e) => { const d = { ArrowLeft: -0.1, ArrowRight: 0.1 }[e.key]; if (d) { halt(); set(g + d); } });
    leave = () => { halt(); A.clip?.close(); B.clip?.close(); };
    set(0);
    for (const q of [A, B]) if (q.blob) try { const c = await M.openClip(q.blob); if (!live()) return c.close(); q.clip = c; c.video.classList.remove('offstage'); q.canvas.before(c.video); draw(); } catch { /* the skeleton still shows */ }
  },

  async settings(_, live) {
    const s = S.settings.read(), [mb, swings] = await Promise.all([S.space(), S.listSwings()]);
    if (!live()) return;
    app.innerHTML = `<h1>Settings</h1>${profile(s)}
      <h2>Your data</h2><p class="mute">${swings.length} ${swings.length === 1 ? 'swing' : 'swings'} on this phone${mb ? `, using about ${mb < 1000 ? `${Math.round(mb)} MB` : `${(mb / 1000).toFixed(1)} GB`} with the app` : ''}. Deleting the SwingLab icon deletes them too, so save a backup now and then.</p>
      <div class="stack" style="margin-top:14px"><button class="second" id="save" ${swings.length ? '' : 'disabled'}>Save a backup</button><label class="second">Restore a backup<input type="file" id="load"></label></div>
      <h2>Phone check</h2><p class="mute">Tests what your camera and videos can really do in SwingLab. Run it once, on your phone.</p><div class="stack" style="margin-top:14px"><button class="second" data-go="check">Run the phone check</button></div>
      <h2>What SwingLab can’t see</h2><p class="mute">It tracks your body, not the club or ball. It won’t report clubface, club path, shaft lean, wrist angles, ball flight or ground pressure. Turn angles are estimates, and impact is worked out from your hands. Treat it as a second pair of eyes, not a replacement for a coach.</p>
      <h2>Privacy</h2><p class="mute">Videos and results never leave this phone. The only thing SwingLab ever downloads is the app and its pose model.</p>
      <p class="mute small" style="margin-top:24px">Version ${VERSION}</p><button class="text" id="update">Check for an app update</button>`;
    wireProfile();
    $('#save').addEventListener('click', async (e) => {
      const b = e.currentTarget; b.disabled = true; b.textContent = 'Preparing the backup';
      try {
        const file = new File([await S.makeBackup()], `SwingLab backup ${new Date().toLocaleDateString('en-CA')}.swinglab`, { type: 'application/octet-stream' });
        b.disabled = false; b.textContent = 'Choose where to save it';
        // A second tap, because iPhones only open the Share sheet straight from one.
        b.onclick = async (ev) => {
          ev.stopImmediatePropagation();
          if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); toast('Backup saved'); } catch (err) { if (err.name !== 'AbortError') toast('The backup couldn’t be shared'); } }
          else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); toast('Backup saved'); }
        };
      } catch (err) { b.disabled = false; b.textContent = 'Save a backup'; toast(`The backup failed. ${err.message}`); }
    }, { once: true });
    $('#load').addEventListener('change', async (e) => { const f = e.target.files[0]; if (!f) return; toast('Restoring'); try { const n = await S.readBackup(f); toast(`${n} ${n === 1 ? 'swing' : 'swings'} restored`); go('settings', {}, { keep: false }); } catch (err) { toast(err.message); } });
    $('#update').addEventListener('click', async () => {
      const reg = await navigator.serviceWorker?.getRegistration(); if (!reg) return location.reload();
      try { await reg.update(); } catch { return toast('No connection, so it couldn’t check'); }
      if (reg.installing || reg.waiting) { toast('Updating'); setTimeout(() => location.reload(), 2500); } else toast('You have the latest version');
    });
  },

  check() {
    app.innerHTML = `${bar('Phone check')}<h1>Phone check</h1><p class="lede">Three short tests. Nothing is sent anywhere. When they’re done, copy the results and paste them to Claude.</p>
      <h2>1. Live camera</h2><p class="mute">Records three seconds and measures the true frame rate.</p><video id="cam" playsinline muted style="width:120px;border-radius:12px;display:none;margin-top:12px"></video><div id="r1"></div><div class="stack" style="margin-top:12px"><button class="second" id="t1">Test the camera</button></div>
      <h2>2. A slo-mo upload</h2><p class="mute">Pick a Slo-mo clip of someone moving, ideally a swing. This shows whether every frame survives the upload.</p><div id="r2"></div><div class="stack" style="margin-top:12px"><label class="second">Choose a slo-mo clip<input type="file" accept="video/*" id="t2"></label></div>
      <h2>3. Pose tracking speed</h2><p class="mute">Runs on the same clip, straight after test 2.</p><div id="r3"></div>
      <div class="stack"><button class="main" id="copy" disabled>Copy the results</button></div>`;
    const log = { app: VERSION, phone: navigator.userAgent, homeScreen: installed };
    const rows = (el, o) => { el.innerHTML = `<dl class="kv" style="margin-top:12px">${Object.entries(o).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`; $('#copy').disabled = false; };
    const busy = (b, t) => { b.style.opacity = t ? 0.5 : 1; b.style.pointerEvents = t ? 'none' : ''; };
    $('#t1').addEventListener('click', async (e) => {
      const b = e.currentTarget, v = $('#cam'); busy(b, 1); v.style.display = 'block';
      try { const r = log.camera = await M.testCamera(v); rows($('#r1'), { 'Frame rate recorded': `${r.recorded} fps`, 'Frame rate reported': `${Math.round(r.reported)} fps (most allowed: ${r.max ? Math.round(r.max) : 'not given'})`, Picture: r.shape, 'Two recordings at once': r.pair ? 'Works' : 'Doesn’t work' }); }
      catch (err) { log.camera = err.message; rows($('#r1'), { Result: err.message }); }
      v.style.display = 'none'; busy(b, 0);
    });
    $('#t2').addEventListener('change', async (e) => {
      const f = e.target.files[0]; if (!f) return; const b = e.target.parentElement; busy(b, 1);
      $('#r2').innerHTML = '<p class="mute" style="margin-top:12px">Reading the clip</p>';
      try { const r = log.clip = await M.testClip(f); rows($('#r2'), { 'Frames a second in the file': r.fps, Length: `${r.seconds.toFixed(1)} s`, Picture: r.shape, Size: `${r.megabytes.toFixed(1)} MB`, 'Repeated frames': r.repeats === null ? 'Clip too short' : `${Math.round(r.repeats * 100)}%` }); }
      catch (err) { log.clip = err.message; rows($('#r2'), { Result: err.message }); }
      $('#r3').innerHTML = '<p class="mute" style="margin-top:12px">Timing the pose model</p>';
      try { const r = log.pose = await M.testPose(f); rows($('#r3'), Object.fromEntries(Object.entries(r).map(([k, v]) => [k === 'GPU' ? 'Graphics chip' : 'Main processor', `${v.ms.toFixed(0)} ms, person found in ${Math.round(v.found * 100)}%${v.ran !== k ? ' (not available, used the other)' : ''}`]))); }
      catch (err) { log.pose = err.message; rows($('#r3'), { Result: err.message }); }
      busy(b, 0);
    });
    $('#copy').addEventListener('click', async () => { const t = `SwingLab phone check\n${JSON.stringify(log, null, 1)}`; try { await navigator.clipboard.writeText(t); toast('Copied. Paste it to Claude.'); } catch { openSheet(`<h1>Results</h1><pre class="small" style="white-space:pre-wrap;user-select:text;-webkit-user-select:text">${esc(t)}</pre>`); } });
  },
};

// ───────────── shared pieces of screens ─────────────
async function finishSwing(r, { view, source, file, prefs }) {
  const swing = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, date: Date.now(), view, source, hand: prefs.hand, heightIn: prefs.heightIn, width: r.width, fps: r.fps, realFps: r.realFps,
    timing: r.timing, pos: r.pos, thumbs: r.thumbs, results: r.results, statuses: r.statuses, priorities: r.priorities, tempo: r.tempo, problems: r.problems, corrected: {},
  };
  try { await S.saveSwing(swing, r.track, file); } catch (e) {
    toast('Not enough room to keep the video, so only the numbers were saved');
    await S.saveSwing(swing, r.track, null);
  }
  go('results', { id: swing.id, fresh: true }, { keep: false });
}

const current = (b, on) => (on ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current'));
const strip = (s, now) => `<div class="strip">${E.POSITIONS.map((p) => `<button data-pos="${p}" ${p === now ? 'aria-current="true"' : ''}><span class="pic"><img alt="" src="${s.thumbs[p]}">${mark(s.statuses[p])}</span>${E.POSITION_NAMES[p]}</button>`).join('')}</div>`;
function swingRows(list, chosen) {
  return `<ul class="rows">${list.map((s) => {
    const c = checkById[s.priorities[0]];
    return `<li><button class="row" data-id="${s.id}" ${chosen ? `aria-pressed="${chosen.includes(s.id)}"` : `data-go="results" data-arg='${JSON.stringify({ id: s.id })}'`}><img alt="" src="${s.thumbs.top}"><span class="grow"><strong>${VIEW[s.view]}</strong><span>${when(s.date)}</span><span>${c ? `${c.label} ${IN[c.position]}` : 'Nothing stood out'}</span></span>${chosen ? '' : icon('chevron')}</button></li>`;
  }).join('')}</ul>`;
}

const profile = (s) => `<h2>You</h2>
  <p>I swing</p><div class="choice" id="hand">${[['right', 'Right-handed'], ['left', 'Left-handed']].map(([v, t]) => `<button data-v="${v}" aria-pressed="${s.hand === v}">${t}</button>`).join('')}</div>
  <p style="margin-top:16px"><label for="tall">My height</label></p><select id="tall" style="margin-top:8px">${[...Array(31).keys()].map((i) => i + 54).map((h) => `<option value="${h}" ${h === s.heightIn ? 'selected' : ''}>${Math.floor(h / 12)} ft ${h % 12} in (${Math.round(h * 2.54)} cm)</option>`).join('')}</select>
  <p class="mute small" style="margin-top:8px">Your height turns distances in the picture into inches. It applies to new swings.</p>`;
function wireProfile() {
  $$('#hand button').forEach((b) => b.addEventListener('click', () => { S.settings.write({ hand: b.dataset.v }); $$('#hand button').forEach((k) => k.setAttribute('aria-pressed', k === b)); }));
  $('#tall').addEventListener('change', (e) => S.settings.write({ heightIn: +e.target.value }));
}
const setupForm = (s, ready) => `${profile(s)}
  <h2>${ready ? 'Ready to go' : 'One download, then no more'}</h2><p class="mute" id="dlnote">${ready ? 'The pose model is already on this phone.' : `SwingLab needs its pose model, about ${Pose.DOWNLOAD_MB} MB. After that it works with no signal, and your videos never leave this phone.`}</p>
  <div class="meter" id="dl" hidden><i></i></div><div class="stack"><button class="main" id="begin">${ready ? 'Start' : 'Download and start'}</button></div>`;

/** One swing in a single picture: the club, 40 times on its way down and through. */
function heroArt() {
  const hand = S.settings.read().hand, pts = (t) => { const g = golferAt(t); return [project(g.wrL, 'face', hand), project(g.clubHead, 'face', hand)]; };
  const n = 44, shafts = [...Array(n).keys()].map((k) => { const t = 0.8 + (k / (n - 1)) * 0.72, [a, b] = pts(t); return `<path class="arc" style="opacity:${(0.1 + 0.5 * Math.sin((Math.PI * k) / n)).toFixed(2)}" d="M${a.map((q) => q.toFixed(3)).join(' ')}L${b.map((q) => q.toFixed(3)).join(' ')}"/>`; }).join('');
  return `<svg viewBox="-1.55 -2.5 3.1 2.6" aria-hidden="true"><path class="ground" d="M-1.55 0.02H1.55"/>${shafts}${figureShapes('face', TRUE_TIMES.impact, { hand, ball: false })}</svg>`;
}
/** The outline to stand in on the live camera. */
function guide(view, hand) {
  const g = golferAt(0), P = (k) => project(g[k], view, hand), feet = ['heL', 'heT', 'toL', 'toT'].map((k) => P(k)[0]), a = Math.min(...feet) - 0.07, b = Math.max(...feet) + 0.07, m = view === 'face' ? 0 : P('hipT')[0] - (hand === 'left' ? -0.11 : 0.11);
  return `<svg viewBox="-0.85 -1.86 1.7 1.98" preserveAspectRatio="xMidYMax meet">${figureShapes(view, 0, { hand, ball: true })}<rect class="box" x="${a.toFixed(2)}" y="-0.16" width="${(b - a).toFixed(2)}" height="0.22" rx="0.04"/><path class="plumb" d="M${m.toFixed(2)} -1.8V0.06"/></svg>`;
}
/** Phone placement, seen from above. */
function placement(view) {
  const left = S.settings.read().hand === 'left', face = view === 'face', f = left ? 'transform="translate(116 0) scale(-1 1)"' : '';
  return `<svg viewBox="0 0 116 150" role="img" aria-label="${face ? 'From above: the phone faces your chest' : 'From above: the phone is behind your hands, aimed at the target'}"><g ${f} fill="none" stroke="#f1f4ea" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    ${face ? `<path d="M14 60H102M95 54l7 6-7 6" stroke="#a3bab0"/><circle cx="58" cy="60" r="3" fill="#fff"/><ellipse cx="58" cy="36" rx="17" ry="7"/><circle cx="58" cy="36" r="6" fill="#f1f4ea"/><path d="M52 118L34 50M64 118L82 50" stroke="#8cc8ff" stroke-dasharray="3 5"/><rect x="50" y="122" width="16" height="6" rx="2" fill="#8cc8ff" stroke="#8cc8ff"/>`
    : `<path d="M74 138V18M68 25l6-7 6 7" stroke="#a3bab0"/><circle cx="74" cy="52" r="3" fill="#fff"/><ellipse cx="48" cy="52" rx="7" ry="17"/><circle cx="48" cy="52" r="6" fill="#f1f4ea"/><path d="M54 118L34 34M66 118L84 34" stroke="#8cc8ff" stroke-dasharray="3 5"/><rect x="52" y="122" width="16" height="6" rx="2" fill="#8cc8ff" stroke="#8cc8ff"/>`}</g></svg>`;
}

function trend(el, list) {
  const times = [...list].reverse(), ids = CHECKS.filter((c) => times.filter((s) => s.results.some((r) => r.id === c.id && r.level !== 'low')).length > 1);
  if (!ids.length) return;
  const worst = times[times.length - 1].priorities.find((p) => ids.some((c) => c.id === p)) || ids[0].id;
  el.innerHTML = `<h2>Over time</h2><select aria-label="Measurement">${ids.map((c) => `<option value="${c.id}" ${c.id === worst ? 'selected' : ''}>${E.POSITION_NAMES[c.position]}: ${c.label.toLowerCase()}</option>`).join('')}</select><div style="margin-top:16px"></div>`;
  const draw = () => {
    const c = checkById[$('select', el).value], pts = times.map((s) => s.results.find((r) => r.id === c.id && r.level !== 'low')).filter(Boolean), W = 335, H = 170;
    const hi0 = c.range[1] === 180 ? 180 : c.range[1] + c.margin, lo = Math.min(c.range[0] - c.margin, ...pts.map((p) => p.value)), hi = Math.max(hi0, ...pts.map((p) => p.value)), y = (v) => 12 + (1 - (v - lo) / (hi - lo)) * (H - 34), X = (k) => 10 + (k / Math.max(1, pts.length - 1)) * (W - 62);
    $('div', el).innerHTML = `<svg class="trend" viewBox="0 0 ${W} ${H}" role="img" aria-label="${c.label}, ${pts.length} swings, from ${formatValue(c, pts[0].value)} to ${formatValue(c, pts[pts.length - 1].value)}"><rect class="band" x="0" width="${W}" y="${y(c.range[1])}" height="${y(c.range[0]) - y(c.range[1])}" rx="4"/><path class="path" d="M${pts.map((p, k) => `${X(k).toFixed(1)} ${y(p.value).toFixed(1)}`).join('L')}"/>${pts.map((p, k) => `<circle cx="${X(k)}" cy="${y(p.value)}" r="${k === pts.length - 1 ? 6 : 4}" fill="${COLOR[p.status]}" stroke="#10211f" stroke-width="2"/>`).join('')}<text x="${X(pts.length - 1) + 11}" y="${y(pts[pts.length - 1].value) + 4}" style="fill:#f1f4ea;font-weight:700">${formatValue(c, pts[pts.length - 1].value)}</text><text x="0" y="${H - 2}">Shaded: target, ${formatRange(c)}. Oldest on the left.</text></svg>`;
  };
  $('select', el).addEventListener('change', draw); draw();
}

/** Run only the newest request, and never two at once. Keeps scrubbing smooth. */
function latest(fn) {
  let busy = false, next;
  const run = async (v) => { if (busy) { next = v; return; } busy = true; try { await fn(v); } catch { /* next one will do */ } busy = false; if (next !== undefined) { const n = next; next = undefined; run(n); } };
  return run;
}

// ───────────── start ─────────────
addEventListener('visibilitychange', () => { if (document.hidden && here?.name === 'live') back(); }); // iPhones stop the camera in the background
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
(async () => { go(S.settings.read().ready && (await Pose.modelReady()) ? 'home' : 'setup'); })();
