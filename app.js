import * as E from './engine.js';
import { checkFor, CLUBS, checkById, CHECKS, formatValue, formatRange, direction, checkTitle } from './checks.js';
import { golferAt, project, figureSVG, figureShapes, TRUE_TIMES } from './body.js';
import { drawOverlay, COLOR } from './overlay.js';
import { modelFor, guideFor } from './model.js';
import * as Pose from './pose.js';
import * as M from './media.js';
import * as S from './store.js';
import * as T from './trends.js';
import { drillSVG } from './drawings.js';
import { findStick } from './stickfind.js';
import { swingStory, swingNarrative } from './story.js';
import { spokenCall, SetupWatcher, TOPICS, drillResult, drillStep, framing, phoneTilt, FramingHelp } from './coach.js';

const VERSION = '1.44';
const app = document.getElementById('app'), tabs = document.getElementById('tabs'), sheet = document.getElementById('sheet'), toastBox = document.getElementById('toast');
const $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const VIEW = { face: 'Face-on', dtl: 'Down the line' };
const lower = (t) => t.charAt(0).toLowerCase() + t.slice(1);
const STATUS = { good: 'Good', work: 'Needs work', issue: 'Issue', unsure: 'Not sure' };
const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

// ───────────── small pieces ─────────────
const ICONS = {
  back: '<path d="M15 5l-7 7 7 7"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>', home: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>', history: '<path d="M4 6h16M4 12h16M4 18h10"/>', gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  play: '<path d="M8 5l11 7-11 7z" fill="currentColor"/>', pause: '<path d="M8 5v14M16 5v14" stroke-width="4"/>', prev: '<path d="M15 6l-6 6 6 6"/>', next: '<path d="M9 6l6 6-6 6"/>', flip: '<path d="M4 9a8 8 0 0114-3l2 2M20 4v4h-4M20 15a8 8 0 01-14 3l-2-2M4 20v-4h4"/>', trash: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>', trends: '<path d="M4 18l5-6 4 3 7-9"/><path d="M15 6h5v5"/>', film: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M10 9l5 3-5 3z" fill="currentColor"/>', camera: '<path d="M4 8h4l2-3h4l2 3h4v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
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
// A sound when analysis ends, for when you're setting up the next shot. Muted by the silent switch.
const sound = {
  on: () => S.settings.read().sound !== false,
  done() { if (this.on()) M.tone(660, 880, 1320); },
  fail() { if (this.on()) M.tone(520, 390); },
  tick() { if (this.on()) M.tone(990); },
};
// The voice: one short cue after each live swing, and one setup call before it.
const voiceOn = () => S.settings.read().voice !== false && M.voice.supported;
const callFor = (swing, told = []) => { const s = S.settings.read(); return spokenCall(swing, { told, body: s.voiceBody === true, fresh: s.voiceNew === true, mute: s.mute || [], max: s.voiceOne ? 1 : 3 }); };
const RATES = { slow: ['Slower', 0.8], normal: ['Normal', 1], fast: ['Faster', 1.2] }, VOLUMES = { low: ['Quiet', 0.4], mid: ['Medium', 0.7], full: ['Full', 1] };
/** Applies the screen and voice choices from Settings. */
function applyPrefs() {
  const s = S.settings.read();
  M.voice.rate = (RATES[s.voiceRate] || RATES.normal)[1]; M.voice.volume = (VOLUMES[s.voiceVolume] || VOLUMES.full)[1];
  document.documentElement.classList.toggle('outdoor', s.outdoor === true);
}
// Repeats what was said about a swing.
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-say]'); if (!b) return;
  if (!(await M.voice.say(b.dataset.say))) toast('The voice didn’t play. Check the silent switch and volume');
});
/** A reading that isn't solid gets one plain word. Everything else needs no label. */
const rough = (r) => (r.level === 'low' || r.shaky ? '<span class="rough">Rough</span> ' : '');
/** Starts the sounds and the voice. Call straight from a tap: iPhones allow neither without one. */
const unlockAudio = () => { M.unlockSound(); if (voiceOn()) M.voice.unlock(); };
/** Good and Bad buttons for a shot. Tap the lit one again to clear it. */
const shotButtons = (s, cls = '') => `<div class="shots ${cls}" data-shot-id="${s.id}" role="group" aria-label="How was the shot?">${[['good', 'Good'], ['bad', 'Bad']].map(([v, t]) => `<button data-shot="${v}" aria-pressed="${s.shot === v}">${t}</button>`).join('')}</div>`;
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-shot]'); if (!b) return;
  const box = b.closest('[data-shot-id]'), v = b.getAttribute('aria-pressed') === 'true' ? null : b.dataset.shot;
  try { await S.tagSwing(box.dataset.shotId, v); } catch { return toast('That didn’t save. Try again.'); }
  $$('[data-shot]', box).forEach((k) => k.setAttribute('aria-pressed', k.dataset.shot === v));
  if (swingNow?.id === box.dataset.shotId) swingNow.shot = v;
  box.dispatchEvent(new CustomEvent('shot', { detail: v }));
});
/** Keeps the screen on while work runs, because iPhones pause a page when the screen locks. Returns a release. */
function keepAwake() {
  let lock = null, on = true;
  const ask = () => navigator.wakeLock?.request('screen').then((l) => { if (on) lock = l; else l.release(); }).catch(() => {});
  const again = () => { if (on && !document.hidden) ask(); };
  ask(); document.addEventListener('visibilitychange', again);
  return () => { on = false; document.removeEventListener('visibilitychange', again); lock?.release?.(); };
}
let toastTimer;
const toast = (t) => { toastBox.textContent = t; toastBox.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => toastBox.classList.remove('on'), 2800); };

/** Where a value sits against its range. */
function gauge(c, r) {
  const [lo, hi] = c.range, open = c.range[1] === 180, span = hi - lo, a = lo - Math.max(c.margin * 2.2, span * 0.4), b = open ? 180 : hi + Math.max(c.margin * 2.2, span * 0.4);
  const at = (v) => E.clamp(((v - a) / (b - a)) * 100, 1.5, 98.5);
  return `<div class="gauge t-${r.level === 'low' ? 'unsure' : r.status}" role="img" aria-label="${esc(formatValue(c, r.value))}, target ${esc(formatRange(c))}"><i style="left:${at(lo)}%;width:${at(hi) - at(lo)}%"></i><b style="left:${at(r.value)}%"></b></div>`;
}
// Measures every saved swing again from its stored joints (no video needed), once per app version. Old and new swings
// then share the same checks and the same way of measuring, so trends compare like with like.
async function upgradeSwings() {
  if (S.settings.read().measuredWith === VERSION) return;
  const swings = await S.listSwings();
  if (swings.length > 10) app.innerHTML = '<p class="mute" style="margin-top:40vh;text-align:center">Updating your saved swings</p>';
  for (const q of swings) {
    try { const tr = await S.getTrack(q.id); if (tr) { Object.assign(q, remeasure(q, tr)); q.box = E.swingBox(tr, q.pos, q.width); await S.saveSwing(q, null, null); } } catch {}
  }
  S.settings.write({ measuredWith: VERSION });
}

// Your chosen focus on Home: the last few readings as dots, newest last.
function focusCard(swings) {
  const f = S.settings.read().focus, c0 = f && checkById[f];
  if (!c0) return '';
  swings = T.counted(swings);
  const pts = swings.map((s) => ({ s, r: s.results.find((m) => m.id === f && m.level !== 'low') })).filter((x) => x.r).slice(0, 10).reverse();
  const c = checkFor(f, pts[pts.length - 1]?.s.club), good = pts.filter((x) => x.r.status === 'good').length;
  return `<h2>Your focus</h2><button class="next" data-go="trends" data-arg='${JSON.stringify({ view: c.view, metric: f, club: pts[pts.length - 1]?.s.club || 'iron' })}'>
    <strong>${checkTitle(c)}</strong><strong>${pts.length ? `<span class="t-${pts[pts.length - 1].r.status}">${formatValue(c, pts[pts.length - 1].r.value)}</span>` : ''}</strong>
    <span class="p">${pts.length ? `<span class="dots">${pts.map((x) => `<i class="t-${x.r.status}"></i>`).join('')}</span> On target in ${good} of your last ${pts.length} ${VIEW[c.view].toLowerCase()} swings. Target ${formatRange(c)}.` : `No ${VIEW[c.view].toLowerCase()} swings with this reading yet.`}</span></button>`;
}

// Your chosen focus, on a swing's results.
function focusRow(s) {
  const f = S.settings.read().focus, r = f && s.results.find((m) => m.id === f);
  if (!r) return '';
  const c = checkFor(f, s.club), st = r.level === 'low' ? 'unsure' : r.status;
  return `<div class="card"><p class="mute small">Your focus</p><button class="next" data-check="${f}"><strong>${checkTitle(c)}</strong><strong class="t-${st}">${formatValue(c, r.value)}</strong><span class="p">${r.level === 'low' ? 'Too uncertain to judge on this swing.' : verdict(c, r)}</span></button></div>`;
}

// The written summary at the bottom of a swing's results.
function storyHTML(s) {
  const st = swingStory(s), story = swingNarrative(s);
  return `<details class="keybox adv sum"><summary>Swing summary</summary>
    ${story.length ? story.map((t) => `<p style="margin-top:10px">${t}</p>`).join('') : `<p class="lede">${st.headline}</p>`}
    ${s.view === 'dtl' && story.length ? '<p class="mute small" style="margin-top:8px">Path words (over the top, in-to-out) come from your hands. SwingLab can’t see the clubhead, so treat them as what your hands point to.</p>' : ''}
    <details class="keybox" style="margin-top:12px"><summary>Check by check</summary><p class="mute small" style="margin-top:4px">${st.headline}</p>
    ${st.phases.map((p) => `<h3 style="margin-top:16px">${p.title}</h3>
      ${p.good.length ? `<p style="margin-top:4px"><span class="t-good">Working:</span> ${p.good.join(', ')}.</p>` : ''}
      ${p.bad.map((t) => `<p style="margin-top:4px"><span class="t-work">Off:</span> ${t}</p>`).join('')}`).join('')}
    </details>
    ${st.unsure ? `<p class="mute small" style="margin-top:12px">${st.unsure} ${st.unsure === 1 ? 'check was' : 'checks were'} too uncertain to judge and ${st.unsure === 1 ? 'is' : 'are'} left out.</p>` : ''}</details>`;
}
/** Misses past the top three, one line each, so none of them disappears when a bigger one turns up. */
function alsoOff(s) {
  const ids = E.others(s); if (!ids.length) return '';
  return `<h2>Also off</h2><ul class="rows">${ids.map((id) => { const c = checkFor(id, s.club), r = s.results.find((m) => m.id === id); return `<li><button class="check" data-check="${id}">${mark(r.status)}<h3>${checkTitle(c)}</h3><span class="v t-${r.status}">${formatValue(c, r.value)}</span><span class="d">Target ${formatRange(c)}</span></button></li>`; }).join('')}</ul>`;
}
const unsureText = (c, s) => (c.aim && !s.stick ? 'Needs an alignment stick to judge.' : 'Too uncertain to judge.');
const verdict = (c, r) => (r.status === 'good' ? c.good : r.side === 'low' ? c.low : c.high);
const drillsFor = (c, r) => (r.status === 'good' ? [] : r.side === 'low' ? c.lowDrills : c.highDrills);

// ───────────── moving between screens ─────────────
// Screens never touch the web address: iPhones ask for the camera again whenever it changes.
let leave = null, trail = [], here = null, turn = 0;
async function go(name, arg = {}, { keep = true, y = 0 } = {}) {
  closeSheet();
  if (here) here.y = scrollY; // so Back returns to the same place in a long list
  if (leave) { const f = leave; leave = null; try { f(); } catch { /* already gone */ } }
  if (keep && here) trail.push(here);
  here = { name, arg };
  const mine = ++turn;
  // The tabs stay in reach on every screen, except while filming, analyzing or marking something.
  app.className = ''; tabs.hidden = ['live', 'working', 'batch', 'setup', 'stick', 'trim'].includes(name);
  if (['home', 'history', 'trends', 'settings'].includes(name)) trail = [];
  tabs.innerHTML = [['home', 'Home', 'home'], ['history', 'History', 'history'], ['trends', 'Trends', 'trends'], ['settings', 'Settings', 'gear']].map(([id, t, i]) => `<button data-go="${id}" ${id === name ? 'aria-current="page"' : ''}>${icon(i)}${t}</button>`).join('');
  try { await SCREENS[name](arg, () => mine === turn); } catch (e) { if (mine === turn) trouble(e, name, arg); return; }
  if (mine === turn) { scrollTo(0, y); app.focus({ preventScroll: true }); }
}
/** A screen that couldn't open says so and offers a way on, instead of leaving a dead page. */
function trouble(e, name, arg) {
  app.className = '';
  app.innerHTML = `<h1>That didn’t open</h1><p class="lede">Your swings are still saved. Try again, and if it keeps happening, close SwingLab completely and reopen it.</p>
    <p class="mute small" style="margin-top:10px">${esc(e?.message || e)}</p>
    <div class="stack"><button class="main" id="again">Try again</button><button class="second" data-go="home">Home</button></div>`;
  $('#again').addEventListener('click', () => go(name, arg, { keep: false }));
}
/** The top-left button: back to the list you came from, or `other` when you got here some other way. */
const UP = { home: 'Home', history: 'History', trends: 'Trends', focus: 'What to work on', session: 'Session' };
const upButton = (from, other) => { const p = trail[trail.length - 1]; return p && from.includes(p.name) ? `<button data-back>${icon('back')}${UP[p.name]}</button>` : other; };
const HOME = `<button data-go="home">${icon('back')}Home</button>`;
const back = () => { const p = trail.pop(); if (p) go(p.name, p.arg, { keep: false, y: p.y }); else go('home', {}, { keep: false }); };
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
  const c = checkFor(id, swingNow?.club), r = swingNow?.results.find((m) => m.id === id);
  if (!r) return;
  const ds = drillsFor(c, r), low = r.level === 'low';
  openSheet(`
    <p class="mute">${E.POSITION_NAMES[c.position]}, ${VIEW[c.view].toLowerCase()}</p>
    <h1>${c.label}</h1>
    <p class="big t-${low ? 'unsure' : r.status}" style="margin-top:18px">${formatValue(c, r.value)}</p>
    <p class="mute" style="margin-top:6px">${direction(c, r.value) ? `${direction(c, r.value)[0].toUpperCase() + direction(c, r.value).slice(1)}. ` : ''}Target: ${formatRange(c)}</p>
    ${gauge(c, r)}
    ${c.aim ? `${rails(swingNow)}<p class="mute small">${swingNow.stick ? 'Measured against your alignment stick.' : 'No alignment stick was found, so this isn’t judged. If you used one, mark it.'}</p>
      <button class="text" id="stk" style="margin-top:4px">${swingNow.stick ? 'Change the alignment stick' : 'Mark your alignment stick'}</button>` : ''}
    <h3 style="margin-top:20px;display:flex;gap:8px;align-items:center">${mark(low ? 'unsure' : r.status)}${low ? 'Too uncertain to judge' : STATUS[r.status]}</h3>
    <p style="margin-top:6px">${low ? `The reading points to this: ${verdict(c, r)[0].toLowerCase() + verdict(c, r).slice(1)} But it isn’t reliable enough to act on.` : verdict(c, r)}</p>
    ${ds.length ? `<h2>How to fix it</h2>${ds.map((d) => `<div class="drill"><h3>${d.name}</h3>${drillSVG(d.key, swingNow.hand)}<p class="mute">${d.how}</p></div>`).join('')}` : ''}
    <h2>About this number</h2>
    <p class="mute">${c.about}</p>
    <p style="margin-top:12px">${confidence(r.level)}</p>
    <p class="mute small">${why(c, r)}</p>
    <p class="mute small" style="margin-top:8px">${c.source === 'tour' ? 'The target comes from published tour-player data, widened to allow for camera error.' : 'The target is a common coaching guideline, not measured tour data.'}</p>
    ${here.name === 'timeline' ? '' : `<button class="second" style="margin-top:20px" id="see">${icon('film')}See it on the video</button>`}
    ${r.status !== 'good' && !low && !swingNow.tour ? `<button class="second" style="margin-top:12px" data-go="drill" data-arg='${JSON.stringify({ id, side: r.side, club: swingNow.club || 'iron' })}'>Practice it with a streak</button>` : ''}
    <button class="text" style="margin-top:10px" id="pin">${S.settings.read().focus === id ? 'Stop focusing on this' : 'Make this my focus'}</button>
    <p class="mute small" style="margin-top:2px">Your focus is shown first on Home, on each swing and on the timeline.</p>`);
  $('#pin', sheet).addEventListener('click', () => {
    const on = S.settings.read().focus === id; S.settings.write({ focus: on ? null : id });
    toast(on ? 'Focus cleared' : `Focusing on ${c.label.toLowerCase()}`); closeSheet(); if (['results', 'home'].includes(here.name)) go(here.name, here.arg, { keep: false, y: scrollY });
  });
  $('#see', sheet)?.addEventListener('click', () => go('timeline', { id: swingNow.id, position: c.position, check: id }));
  $('#stk', sheet)?.addEventListener('click', () => { closeSheet?.(); go('stick', { id: swingNow.id }); });
}
function why(c, r) {
  const out = [];
  if (c.estimate) out.push('One camera can’t see depth, so this is worked out from an estimated 3D pose.');
  if (c.needsRate && swingNow.realFps < c.needsRate) out.push('This moves too fast for this video’s frame rate. Film in Slo-mo to get a better reading.');
  else if (['transition', 'downswing', 'impact', 'follow'].includes(c.position)) out.push(c.position === 'impact' ? (swingNow.hit && !swingNow.corrected?.impact ? 'Impact is set by when the ball leaves, which is as close as this video’s frame rate allows.' : 'Impact is estimated from your hands, because the ball leaving couldn’t be seen.') : 'This part of the swing is fast, so a frame either way changes the number.');
  if (c.trial) out.push('This check is new and hasn’t been tested against a tour player’s swing on your phone, so treat it as a hint.');
  if (r.shaky) out.push('This one is borderline: reading the swing a frame earlier or later changes the answer, so it’s never spoken.');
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
    await upgradeSwings(); await S.tidyVideos().catch(() => 0);
    const [swings, jobs, heavy] = await Promise.all([S.listSwings(), S.listJobs().catch(() => []), Pose.heavyReady()]), last = swings.find((q) => !q.tour && !q.warmup);
    if (!live()) return;
    const real = T.counted(swings);
    const p = last?.priorities[0], c = p && checkFor(p, last.club), r = p && last.results.find((m) => m.id === p), prefs = S.settings.read();
    const extra = prefs.keepVideos === undefined ? S.pickExtraVideos(swings, await S.videoKeys().catch(() => []), KEEP).length : 0; if (!live()) return;
    const offer = !heavy && !prefs.accuracyAsked && swings.length > 0;
    const fz = last ? T.focus(real, { club: last.club || 'iron' }) : { items: [] }, top = fz.items[0];
    const again = prefs.last && VIEW[prefs.last.view] && prefs.last, how = again && { session: 'Start a hands-free session', live: 'Film a swing', upload: 'Upload videos' }[again.mode];
    app.innerHTML = `
      <div class="hero ${swings.length ? 'brief' : ''}"><h1>SwingLab</h1>${heroArt()}</div>
      ${jobs.length ? `<div class="card"><h3>${jobs.length} ${jobs.length === 1 ? 'video' : 'videos'} didn’t finish analyzing</h3><p class="mute small">iOS closed SwingLab before it was done. Swings already finished were kept.</p>
        <div class="stack" style="margin-top:10px"><button class="main" id="resume">Finish ${jobs.length === 1 ? 'it' : 'them'}</button><button class="text" id="drop">Discard</button></div></div>` : ''}
      ${offer ? `<div class="card"><h3>More accurate tracking</h3><p class="mute small">A larger tracking model reads joints more reliably, especially when you’re small in the frame or partly hidden. It’s a one-time ${Pose.HEAVY_MB} MB download, and analysis takes about twice as long.</p>
        <div class="stack" style="margin-top:10px"><button class="second" data-go="settings" data-arg='{"advanced":true}'>Set it up in Settings</button><button class="text" id="later">Not now</button></div></div>` : ''}
      ${extra >= 3 && !offer ? `<div class="card"><h3>Keep only your latest ${KEEP} videos?</h3><p class="mute small">Every swing keeps its results, trends and key pictures. The ${extra} older videos are deleted now, and it stays that way as you add swings. Your best swing and tour players’ videos are always kept.</p>
        <div class="stack" style="margin-top:10px"><button class="second" id="keepnew">Delete ${extra} older videos</button><button class="text" id="keepall">Keep them all</button></div></div>` : ''}
      ${how ? `<div class="stack"><button class="main two" data-go="${again.mode === 'upload' ? 'source' : 'live'}" data-arg='${JSON.stringify({ view: again.view, session: again.mode === 'session' })}'>${how}<small>${VIEW[again.view]}, ${CLUBS[prefs.club || 'iron'].toLowerCase()}</small></button><button class="second" data-go="view">Change angle, club or method</button></div>`
    : '<div class="stack"><button class="main" data-go="view">Analyze a swing</button></div>'}
      ${focusCard(swings)}
      ${top ? `<h2>Your biggest misses</h2>${fz.items.map((it, k) => { const q = checkFor(it.id, last.club); return `<button class="next" data-go="focus" data-arg='${JSON.stringify({ club: last.club || 'iron' })}'><strong>${k + 1}. ${checkTitle(q)}</strong><strong class="t-${it.issues * 2 >= it.misses ? 'issue' : 'work'}">${it.misses}/${it.n}</strong><span class="p">Missed in ${it.misses} of ${it.n} ${VIEW[q.view].toLowerCase()} swings, usually ${formatValue(q, it.typical)}${direction(q, it.typical) ? ` ${direction(q, it.typical)}` : ''}</span></button>`; }).join('')}
        <div class="stack" style="margin-top:6px"><button class="second" data-go="focus" data-arg='${JSON.stringify({ club: last.club || 'iron' })}'>See drills for these</button></div>` : c ? `<h2>Work on this next</h2><button class="next" data-go="results" data-arg='${JSON.stringify({ id: last.id })}'><strong>${checkTitle(c)}</strong><strong class="t-${r.status}">${formatValue(c, r.value)}</strong><span class="p">${verdict(c, r)}</span></button>` : ''}
      ${swings.length ? `<h2>Recent</h2>${groupedRows(swings.filter((q) => !q.tour), 4)}` : `<h2>Two camera angles, two sets of checks</h2><p class="mute">Face-on shows sway, weight shift and head movement. Down the line shows posture, early extension and hand path. Film both to get the full picture.</p>`}`;
    $('#resume')?.addEventListener('click', () => {
      M.unlockSound();
      go('batch', { items: jobs.map((j) => ({ file: j.file, name: j.name, view: j.view, source: j.source, batch: j.batch, stick: j.stick, club: j.club, warmup: j.warmup, drill: j.drill, who: j.who, range: j.range, created: j.created, jobId: j.id })), autostart: true });
    });
    $('#drop')?.addEventListener('click', async () => { for (const j of jobs) dropJob(j.id); await S.clearJobs().catch(() => {}); go('home', {}, { keep: false }); });
    $('#keepnew')?.addEventListener('click', async () => { S.settings.write({ keepVideos: KEEP }); const n = await S.tidyVideos().catch(() => 0); const rest = await S.bigVideos(await S.listSwings()).catch(() => []); toast(`${n} older ${n === 1 ? 'video' : 'videos'} deleted`); if (rest.length && await M.canShrink()) go('cleanup', { shrink: true }); else go('home', {}, { keep: false }); });
    $('#keepall')?.addEventListener('click', () => { S.settings.write({ keepVideos: 'all' }); go('home', {}, { keep: false }); });
    $('#later')?.addEventListener('click', () => { S.settings.write({ accuracyAsked: true }); go('home', {}, { keep: false }); });
  },

  view() {
    const { hand, club = 'iron' } = S.settings.read();
    app.innerHTML = `${bar()}
      <h1>What are you hitting?</h1><p class="lede">Driver swings are set up differently: wider stance, more tilt, ball forward. SwingLab uses targets to match.</p>
      <div class="choice" id="club" style="margin-top:12px">${Object.entries(CLUBS).map(([k, t]) => `<button data-v="${k}" aria-pressed="${k === club}">${t}</button>`).join('')}</div>
      <h1 style="margin-top:26px">Where is the camera?</h1><p class="lede">Each angle has its own checks, so this choice matters.</p>
      <div class="views">
        <button data-go="source" data-arg='{"view":"face"}'>${figureSVG('face', 0, { hand, ball: true })}<strong>Face-on</strong><span>Camera faces your chest</span></button>
        <button data-go="source" data-arg='{"view":"dtl"}'>${figureSVG('dtl', 0, { hand, ball: true, box: hand === 'left' ? '-0.95 -1.95 1.5 2.02' : undefined })}<strong>Down the line</strong><span>Camera behind you, looking at the target</span></button>
      </div>`;
    $$('#club button').forEach((b) => b.addEventListener('click', () => { S.settings.write({ club: b.dataset.v }); $$('#club button').forEach((k) => k.setAttribute('aria-pressed', k === b)); }));
  },

  source({ view }) {
    const face = view === 'face';
    app.innerHTML = `${bar()}
      <h1>${VIEW[view]}</h1><p class="mute" style="margin-top:4px">${CLUBS[S.settings.read().club || 'iron']}. <button class="text" data-go="view" style="display:inline;padding:0;min-height:0">Change</button></p>
      <div class="place">${placement(view)}<ul>${(face
    ? ['Straight out from your chest, level with the ball', 'About 10 feet away, at hand height', 'Phone upright and still, whole body in view']
    : ['On the line through your hands, aimed at the target', 'About 10 feet behind, at hand height', 'Phone upright and still, whole body in view']).map((t) => `<li>${t}</li>`).join('')}</ul></div>
      <div class="stack">
        <label class="main">${icon('film')}Upload videos<input type="file" accept="video/*" id="file" multiple></label>
        <button class="second" data-go="live" data-arg='${JSON.stringify({ view })}'>${icon('camera')}Use the live camera</button>
        <button class="second" data-go="live" data-arg='${JSON.stringify({ view, session: true })}'>${icon('camera')}Hands-free session</button>
      </div>
      ${view === 'dtl' && voiceOn() && S.settings.read().voiceBody !== true ? `<div class="card" id="bodyoff"><h3>Hip and posture calls are off</h3><p class="mute small">Early extension and lost posture are measured and shown, but not spoken.</p><div class="stack"><button class="second" id="bodyon">Say them out loud too</button></div></div>` : ''}
      <details class="keybox tips"><summary>How hands-free sessions work</summary>
      <p class="mute small">Prop the phone up and keep hitting. Each swing is captured, analyzed and saved by itself, and you get one report for the session. One beep: ready. Two beeps: swing captured. Rising chime: analyzed and saved. Low tone: that swing couldn’t be used. With the voice on, it then says your biggest misses as short swing thoughts, or “Good swing”. If it isn’t sure, you only hear the chime.</p>
      <p class="mute small" style="margin-top:10px">Once you’re still at the ball, it tells you if your setup is clearly off: ${face ? 'stance width and spine tilt from this angle' : 'forward bend and knee flex from this angle, plus alignment once your stick has been found or marked'}.</p></details>
      <details class="keybox tips"><summary>Tips for better readings</summary>
      <p class="mute small">Fill the picture: you should take up about half its height or more. When you’re smaller than that, hand-path readings are too unsure to judge.</p>
      <p class="mute small" style="margin-top:10px">Pick one video to check its trim, or several to analyze them all in one go. SwingLab finds each swing and trims to it, and a clip with several swings is split up.</p>
      <p class="mute small" style="margin-top:10px">For the most accurate numbers, film with Slo-mo in the Camera app and upload it. The live camera runs at a lower frame rate, which is fine for quick checks between shots.</p>
      ${view === 'dtl' ? '<p class="mute small" style="margin-top:10px">To check your alignment, put the phone right behind you, looking straight down the line your clubface aims at. An alignment stick on that line helps, and SwingLab looks for it by itself. Without one, alignment is shown but not judged.</p>' : ''}</details>`;
    $('#bodyon')?.addEventListener('click', () => { S.settings.write({ voiceBody: true }); $('#bodyoff').remove(); toast('Hip and posture calls are on. Change it in Settings'); });
    $('#file').addEventListener('change', (e) => {
      const fs = [...e.target.files];
      if (fs.length) S.settings.write({ last: { view, mode: 'upload' } });
      if (fs.length === 1) go('trim', { view, file: fs[0] });
      else if (fs.length > 1) go('batch', { view, items: fs.map((f) => ({ file: f, name: f.name })) });
    });
  },

  async trim({ view, file, tour = null }, live) {
    app.innerHTML = `${bar('Choose the swing')}<p class="mute">Opening the video</p>`;
    let clip;
    try { clip = await M.openClip(file); } catch (e) {
      if (live()) app.innerHTML = `${bar()}<h1>That video won’t open</h1><p class="lede">${esc(e.message)} Try a clip from the Camera app.</p><div class="stack"><button class="main" data-back>Choose another</button></div>`;
      return;
    }
    if (!live()) return clip.close();
    let gone = false;
    leave = () => { gone = true; clip.close(); };
    const D = clip.duration, r = [0, D];
    app.innerHTML = `${bar('Choose the swing')}
      <div class="stage" style="--aspect:${clip.width / clip.height}"><div class="box"></div></div>
      <div class="trim"><div class="span"></div><button role="slider" aria-label="Start"></button><button role="slider" aria-label="End"></button></div>
      <p class="mute small" style="margin-top:10px;text-align:center" id="len"></p>
      <div id="found" role="status"><p class="mute small" style="margin-top:12px">Looking for your swing <span id="pct"></span></p><div class="meter"><i></i></div></div>
      <div class="stack"><button class="main" id="ok">Analyze this swing</button><button class="second" id="all" hidden></button></div>
      <p class="mute small" style="margin-top:14px">SwingLab trims to the swing for you. Drag the ends if you want a different part.</p>`;
    clip.video.classList.remove('offstage'); $('.box').append(clip.video);
    const knobs = $$('.trim button'), rail = $('.trim');
    const paint = () => {
      knobs.forEach((k, i) => { k.style.left = `${(r[i] / D) * 100}%`; k.setAttribute('aria-valuemin', 0); k.setAttribute('aria-valuemax', D.toFixed(1)); k.setAttribute('aria-valuenow', r[i].toFixed(1)); });
      $('.trim .span').style.cssText = `left:${(r[0] / D) * 100}%;width:${((r[1] - r[0]) / D) * 100}%`;
      $('#len').textContent = `${(r[1] - r[0]).toFixed(1)} seconds of ${D.toFixed(1)}`;
    };
    let scanning = true, scan = null, chosen = 0;
    const show = latest((t) => (scanning ? null : M.seek(clip.video, t)));
    const set = (i, t) => { const least = Math.min(1, D); r[i] = i ? E.clamp(t, r[0] + least, D) : E.clamp(t, 0, r[1] - least); paint(); show(r[i]); };
    knobs.forEach((k, i) => {
      k.addEventListener('pointerdown', (e) => { k.setPointerCapture(e.pointerId); });
      k.addEventListener('pointermove', (e) => { if (k.hasPointerCapture(e.pointerId)) { const b = rail.getBoundingClientRect(); set(i, ((e.clientX - b.left) / b.width) * D); } });
      k.addEventListener('keydown', (e) => { const d = { ArrowLeft: -0.1, ArrowRight: 0.1 }[e.key]; if (d) set(i, r[i] + d); });
    });
    paint();
    const start = (range) => { M.unlockSound(); go('working', { view, file, range, source: 'upload', scan, tour }, { keep: false }); };
    $('#ok').addEventListener('click', () => start([...r]));

    // Find the swing, or swings, and trim to it.
    try {
      scan = await M.scanClip(file, { clip, stopped: () => gone || !live(), step: (f) => { if (!gone) { $('#pct').textContent = `${Math.round(f * 100)}%`; $('#found .meter i').style.width = `${f * 100}%`; } } });
    } catch (e) { if (gone || !live() || e.stopped) return; scan = null; }
    if (gone || !live()) return;
    scanning = false;
    const sw = scan?.swings || [];
    const pick = (k) => {
      chosen = k; r[0] = sw[k].start; r[1] = sw[k].end; paint(); M.seek(clip.video, sw[k].top).catch(() => {});
      $$('#found [data-k]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.k === k));
    };
    if (!sw.length) {
      $('#found').innerHTML = '<p class="small" style="margin-top:12px">No full swing found automatically. Drag the ends in to leave one swing, with a second of stillness before it.</p>';
      await M.seek(clip.video, 0).catch(() => {});
      return;
    }
    $('#found').innerHTML = sw.length === 1
      ? '<p class="small t-good" style="margin-top:12px">Found your swing and trimmed to it.</p>'
      : `<p class="small t-good" style="margin-top:12px">Found ${sw.length} swings in this video.</p><div class="choice">${sw.map((_, k) => `<button data-k="${k}">Swing ${k + 1}</button>`).join('')}</div>`;
    $$('#found [data-k]').forEach((b) => b.addEventListener('click', () => pick(+b.dataset.k)));
    pick(sw.length - 1);
    if (sw.length > 1 && !tour) {
      const all = $('#all'); all.hidden = false; all.textContent = `Analyze all ${sw.length} swings`;
      all.addEventListener('click', () => { M.unlockSound(); go('batch', { view, items: [{ file, name: file.name || 'Video', scan }], autostart: true }, { keep: false }); });
    }
  },

  // session: hands-free. Every swing is captured, analyzed and saved without touching the phone, all in one session.
  // drill: { id, side, club }. A session that counts how many in a row are on target for one check.
  async live({ view, session = false, drill = null }) {
    session ||= !!drill;
    const prefs = S.settings.read(), hand = prefs.hand, club = prefs.club || 'iron', batch = session ? newId() : null, kept = [];
    let skipped = 0, lastNote = '', shots = 0, warm = false, streak = 0;
    const best = () => S.settings.read().streaks?.[drill.id] || 0;
    if (!drill) S.settings.write({ last: { view, mode: session ? 'session' : 'live' } });
    app.className = 'full';
    const box0 = () => $('.cam');
    app.innerHTML = `<div class="cam"><video playsinline muted></video><div class="guide">${guide(view, hand)}</div>
      <div class="headline">${session ? '<button id="end" aria-label="End the session" style="font-weight:700;padding:0 10px">Done</button>' : `<button data-back aria-label="Close camera">${icon('close')}</button>`}<p class="say" role="status">Starting the camera</p><button id="flip" aria-label="Switch camera">${icon('flip')}</button></div>
      ${view === 'dtl' ? '<canvas class="stickview" aria-hidden="true"></canvas>' : ''}
      <div class="camchips">${view === 'dtl' ? '<button id="stk" class="stickchip" aria-pressed="false">Stick: auto</button>' : ''}${drill ? '' : '<button id="warm" class="stickchip" aria-pressed="false">Warm-up: off</button>'}</div>
      ${drill ? `<div class="streak" role="status"><b>0</b><span>in a row<br>${esc(lower(checkTitle(checkById[drill.id])))}</span></div>` : ''}
      <div class="foot"><span id="rate"></span><button class="rec" aria-label="Record by hand" disabled><i></i></button><span id="tally">${drill ? `Best: ${best()}` : session ? 'Hands-free session' : 'Auto-detect is on'}</span></div>
      ${session ? '<div class="lastshot" hidden></div>' : ''}</div>`;
    if (session) box0().classList.add('session');
    const stickNow = () => (stickOff ? false : liveStick?.auto ? null : liveStick); // null: look for it in each swing
    let liveStick = null, stickOff = false, marking = false, liveHorizon = null; // an alignment stick, marked on the live picture
    const box = $('.cam'), video = $('video', box), say = $('.say'), rec = $('.rec'), cam = new M.Camera(video);
    let on = true, manual = false, facing = 'environment', lock, raf;
    const tell = (a, b = '') => { const html = `${a}${b ? `<small>${b}</small>` : ''}`; if (say.dataset.t !== html) { say.dataset.t = html; say.innerHTML = html; } };
    leave = () => { on = false; removeEventListener('devicemotion', feel); cancelAnimationFrame(raf); cam.close(); lock?.release?.(); M.voice.stop(); };
    unlockAudio();
    // iPhones can pause the camera picture while the phone is talking. Start it again straight away.
    const wake = () => { if (on && cam.stream && video.paused) video.play().catch(() => {}); };
    video.addEventListener('pause', wake);
    const speak = async (text) => { if (!voiceOn()) return false; const heard = await M.voice.say(text); wake(); if (on && !heard && !M.voice.unlocked) toast('Tap the screen once to turn the voice back on'); return heard; };
    // Any tap brings the sound and voice back after a trip to another app.
    box.addEventListener('click', () => { if (voiceOn() && !M.voice.unlocked) unlockAudio(); });
    const setup = new SetupWatcher({ view, hand, heightIn: prefs.heightIn, club, mute: prefs.mute || [] });
    let told = [], analyzing = null, last1 = null, reading = false, chimeAfter = false; // reading: the last swing's misses are being said, so setup waits its turn // last1: the last swing, for tagging, discarding and undo
    navigator.wakeLock?.request('screen').then((l) => { if (on) lock = l; else l.release(); }).catch(() => {});
    // How the phone is standing. iPhones ask for motion access, and only straight from a tap.
    let gravity = null; const helper = prefs.framing === false || !voiceOn() ? null : new FramingHelp();
    const feel = (e) => { gravity = e.accelerationIncludingGravity; };
    if (prefs.tilt && helper && window.DeviceMotionEvent) {
      const ask = DeviceMotionEvent.requestPermission ? DeviceMotionEvent.requestPermission().catch(() => 'denied') : Promise.resolve('granted');
      ask.then((a) => { if (on && a === 'granted') addEventListener('devicemotion', feel); });
    }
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
    let paused = false, watch = null, state = '';
    const tally = () => { if (drill) $('#tally').textContent = `Best: ${best()}`; else if (session) $('#tally').textContent = `${kept.length} saved${skipped ? `, ${skipped} skipped` : ''}${lastNote ? ` · ${lastNote}` : ''}`; };
    // In a session the camera stays up: analyze this swing while you tee up the next, then watch again.
    const look = (s) => { box.className = `cam live-${s}${session ? ' session' : ''}`; };
    const card = $('.lastshot');
    // The last swing: tag it, throw it away, or bring it back. Undo lasts until the next swing or Done.
    const paintLast = () => {
      if (!card) return;
      card.hidden = !last1;
      if (!last1) return;
      const { n, swing, state } = last1;
      card.innerHTML = state === 'gone' ? `<p>Swing ${n} discarded</p><button class="toss" data-undo>Undo</button>`
        : state === 'working' ? `<p>Analyzing swing ${n}</p><button class="toss" data-toss>Discard this swing</button>`
        : `<p>Swing ${n}${last1.note ? `: ${esc(last1.note)}` : ''}</p>${last1.more || ''}${last1.said ? `<button class="again" data-say="${esc(last1.said)}">Say it again</button>` : ''}${drill ? '' : shotButtons(swing)}<button class="toss" data-toss>Discard last swing</button>`;
      $('[data-shot-id]', card)?.addEventListener('shot', (e) => { swing.shot = e.detail; });
      $('[data-toss]', card)?.addEventListener('click', toss);
      $('[data-undo]', card)?.addEventListener('click', undo);
    };
    const recount = (l, k) => { if (drill && l.streak) { streak = l.streak[k]; $('.streak b').textContent = streak; } }; // discarding a swing undoes what it did to the streak
    const toss = async () => {
      const l = last1; if (!l || l.state === 'gone') return;
      M.voice.stop();
      if (l.state === 'working') { l.state = 'gone'; analyzing.off = true; paintLast(); return; } // the analysis stops at its next frame
      l.state = 'gone'; paintLast();
      try { await S.deleteSwing(l.swing.id); } catch { l.state = 'saved'; paintLast(); return toast('That didn’t work. Try again.'); }
      kept.splice(kept.indexOf(l.swing.id), 1); lastNote = ''; tally(); recount(l, 0);
    };
    const undo = async () => {
      const l = last1; if (!l || l.state !== 'gone') return;
      if (!l.swing) { // thrown away before it was analyzed: analyze it now
        if (paused && !analyzing?.off) return;
        await analyzing?.ended; if (!on || last1 !== l || paused) return;
        cam.unroll(); return another(l.blob, l.n, l.tail);
      }
      l.state = 'saved'; paintLast();
      if (!(await storeSwing(l.swing, l.track, l.blob).then(() => true, () => false))) { l.state = 'gone'; paintLast(); return toast('That didn’t work. Try again.'); }
      kept.push(l.swing.id); tally(); recount(l, 1); toast(`Swing ${l.n} is back`);
    };
    const another = async (blob, again = 0, tail = 0) => {
      const n = again || ++shots, mine = analyzing = { off: false }, before = told;
      let ended; mine.ended = new Promise((r) => { ended = r; });
      last1 = { n, blob, tail, state: 'working', swing: null }; const l = last1; paintLast();
      paused = true; rec.disabled = true; look('settle');
      tell(`Analyzing swing ${n}`, 'Set up your next ball');
      const job = { id: newId(), file: blob, name: `Session swing ${n}`, view, source: 'live', batch, stick: stickNow(), club, warmup: warm, drill: drill?.id || null, range: null, created: Date.now() };
      S.putJob(job).catch(() => {});
      try {
        const model = await accuracy();
        const res = await M.analyzeClip(blob, { live: true, tail, view, hand, heightIn: prefs.heightIn, stick: stickNow(), club, model, stopped: () => !on || mine.off, step: (f) => { if (on && !mine.off) tell(`Analyzing swing ${n}`, `${Math.round(f * 100)}% · set up your next ball`); } });
        if (!on) { if (mine.off) dropJob(job.id); return; }
        if (res.ok) {
          const swing = makeSwing(res, { view, source: 'live', prefs, batch, model, warmup: job.warmup, drill: job.drill });
          l.blob = res.video || blob; await storeSwing(swing, res.track, l.blob);
          // A stick found by itself: use it for the setup calls before the next swing, and look again each time in case the phone moves.
          if (chip && !marking && !stickOff && (!liveStick || liveStick.auto)) { liveStick = res.stick?.auto ? res.stick : null; setChip(); paintStick(); }
          if (mine.off) await S.deleteSwing(swing.id); // discarded in the last moment
          else {
            kept.push(swing.id); sound.done(); lastNote = ''; if (kept.length % 10 === 0) S.tidyVideos().catch(() => {});
            const was = streak, call = drill ? step(swing) : callFor(swing, before), p = res.priorities[0]; l.streak = [was, streak];
            Object.assign(l, { swing, track: res.track, state: 'saved', said: voiceOn() && call.text, note: call.note || call.text || (p ? checkById[p].label.toLowerCase() : 'nothing stood out'), more: drill ? call.more : shotNotes(swing, call.held) }); paintLast();
            if (call.text && voiceOn()) {
              reading = true;
              setTimeout(async () => { // after the chime
                try { if (on && last1 === l && l.state === 'saved' && state !== 'swing') await speak(call.text); } finally { reading = false; }
                if (on && chimeAfter && state === 'ready') M.tone(880); chimeAfter = false; // you were ready before it finished
              }, sound.on() ? 650 : 0);
            }
          }
        } else if (!mine.off) { skipped++; sound.fail(); last1 = null; paintLast(); lastNote = `last: ${(res.problems.find((q) => q.blocking)?.title || 'not usable').toLowerCase()}`; }
      } catch (e) {
        if (!on) { if (mine.off) dropJob(job.id); return; } // a discarded swing isn't offered again on Home
        if (!mine.off) { skipped++; sound.fail(); last1 = null; paintLast(); lastNote = 'last: couldn’t be read'; }
      }
      if (on) dropJob(job.id); // finished, one way or the other. If the session was closed mid-way, Home can finish it.
      tally();
      if (!on) return;
      told = []; setup.reset();
      watch?.reset(); state = ''; cam.roll(); rec.disabled = false; paused = false; ended();
    };
    // One swing in a drill: only the drill's check counts.
    const step = (swing) => {
      const c = checkFor(drill.id, club), r = swing.results.find((m) => m.id === drill.id), kind = drillResult(swing.results, drill.id, club), out = drillStep(streak, kind, { id: drill.id, side: r?.side });
      streak = out.streak; $('.streak b').textContent = streak;
      if (streak > best()) S.settings.write({ streaks: { ...S.settings.read().streaks, [drill.id]: streak } });
      return { text: out.text, note: { hit: 'on target', miss: 'missed', close: 'close, streak kept', unsure: 'couldn’t be sure, streak kept' }[kind], more: r ? `<p class="extra"><b class="t-${r.level === 'low' ? 'unsure' : r.status}">${formatValue(c, r.value)}</b>, target ${formatRange(c)}</p>` : '' };
    };
    const finish = (blob, tail = 0) => (session ? another(blob, 0, tail) : go('working', { view, file: blob, source: 'live', stick: stickNow(), club, told, warmup: warm, tail }, { keep: false }));
    $('#warm')?.addEventListener('click', (e) => { warm = !warm; const b = e.currentTarget; b.textContent = `Warm-up: ${warm ? 'on' : 'off'}`; b.setAttribute('aria-pressed', warm); b.classList.toggle('on', warm); toast(warm ? 'These swings stay out of Trends' : 'Swings count in Trends again'); });

    // Alignment stick: turn on, tap its near and far ends on the picture, and every swing is measured against it.
    const sv = $('.stickview'), chip = $('#stk');
    const fit = () => { // the video fills the screen and is cropped to fit, so map between screen and picture
      const W = video.clientWidth, H = video.clientHeight, vw = video.videoWidth || 1, vh = video.videoHeight || 1, sc = Math.max(W / vw, H / vh);
      return { W, H, vh, sc, ox: (W - vw * sc) / 2, oy: (H - vh * sc) / 2, flip: video.classList.contains('flip') };
    };
    const toScreen = ([x, y]) => { const m = fit(), sx = m.ox + x * m.vh * m.sc; return [m.flip ? m.W - sx : sx, m.oy + y * m.vh * m.sc]; };
    let loupeAt = null;
    const paintStick = (pts = liveStick ? [liveStick.a, liveStick.b] : []) => {
      if (!sv) return;
      const d = devicePixelRatio || 1, m = fit(); sv.width = m.W * d; sv.height = m.H * d;
      const g = sv.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, m.W, m.H);
      const mark = (offset = [0, 0], z = 1) => {
        const S2 = (q) => { const p = toScreen(q); return [(p[0] - offset[0]) * z + offset[0], (p[1] - offset[1]) * z + offset[1]]; };
        if (pts.length === 2) { // thin and dashed, so the real stick shows through
          g.strokeStyle = '#8cc8ff'; g.lineWidth = 2; g.setLineDash([9, 6]); g.beginPath(); g.moveTo(...S2(pts[0])); g.lineTo(...S2(pts[1])); g.stroke(); g.setLineDash([]);
        }
        for (const q of pts) {
          const [x, y] = S2(q); g.strokeStyle = '#8cc8ff'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 9, 0, 7); g.stroke();
          g.lineWidth = 1; g.beginPath(); g.moveTo(x - 15, y); g.lineTo(x - 4, y); g.moveTo(x + 4, y); g.lineTo(x + 15, y); g.moveTo(x, y - 15); g.lineTo(x, y - 4); g.moveTo(x, y + 4); g.lineTo(x, y + 15); g.stroke();
        }
      };
      if (marking && liveHorizon !== null) { // where the horizon is, from the tilt sensor or the picture
        const y = toScreen([0, liveHorizon])[1]; g.strokeStyle = 'rgba(241,244,234,0.6)'; g.lineWidth = 1.5; g.setLineDash([8, 8]); g.beginPath(); g.moveTo(0, y); g.lineTo(m.W, y); g.stroke(); g.setLineDash([]);
      }
      mark();
      if (loupeAt) { // three times closer, in the top corner away from your finger
        const [px, py] = toScreen(loupeAt), R = Math.min(120, m.W * 0.3), z = 3, lx = px < m.W / 2 ? m.W - R - 12 : R + 12, ly = py < m.H / 2 ? m.H - R - 230 : R + 120; // away from your finger and the controls
        g.save(); g.beginPath(); g.arc(lx, ly, R, 0, 7); g.clip();
        g.translate(lx - px * z, ly - py * z); g.scale(z, z);
        if (m.flip) { g.translate(m.W, 0); g.scale(-1, 1); }
        g.drawImage(video, m.ox, m.oy, video.videoWidth * m.sc, video.videoHeight * m.sc);
        g.restore(); g.save(); g.beginPath(); g.arc(lx, ly, R, 0, 7); g.clip();
        mark([px, py], z); // the marks, magnified the same way
        g.restore();
        g.strokeStyle = '#f1f4ea'; g.lineWidth = 2; g.beginPath(); g.arc(lx, ly, R, 0, 7); g.stroke();
      }
    };
    const setChip = () => { chip.textContent = liveStick ? (liveStick.auto ? 'Stick: found' : 'Stick: on') : stickOff ? 'Stick: off' : 'Stick: auto'; chip.setAttribute('aria-pressed', !!liveStick); chip.classList.toggle('on', !!liveStick); };
    const aspect = () => (video.videoWidth / video.videoHeight) || 9 / 16;
    chip?.addEventListener('click', () => {
      if (marking) return;
      if (liveStick) { liveStick = null; stickOff = true; setChip(); paintStick(); toast('Alignment won’t be judged without a stick'); return; }
      marking = true; if (card) card.hidden = true; const pts = [], layer = document.createElement('div'); layer.className = 'taplayer'; box.append(layer);
      let drag = -1, raf2 = 0;
      tell('Looking for your stick', 'Hold the phone still'); chip.textContent = 'Cancel';
      // The horizon: from the phone's tilt sensor if allowed, otherwise from the picture.
      liveHorizon = null;
      const sensor = () => new Promise((ok) => {
        const on = (e) => { removeEventListener('deviceorientation', on); ok(Number.isFinite(e.beta) ? 0.5 + E.FOCAL * Math.tan(((e.beta - 90) * Math.PI) / 180) : null); };
        addEventListener('deviceorientation', on); setTimeout(() => { removeEventListener('deviceorientation', on); ok(null); }, 800);
      });
      const askSensor = window.DeviceOrientationEvent?.requestPermission ? DeviceOrientationEvent.requestPermission().catch(() => 'denied') : Promise.resolve('granted');
      (async () => {
        const allowed = await askSensor;
        const tilt = allowed === 'granted' ? await sensor() : null;
        let found = null;
        try {
          const k = 640 / video.videoHeight, g = Object.assign(document.createElement('canvas'), { width: Math.round(video.videoWidth * k), height: 640 }).getContext('2d', { willReadFrequently: true });
          g.drawImage(video, 0, 0, g.canvas.width, g.canvas.height);
          found = findStick(g.getImageData(0, 0, g.canvas.width, g.canvas.height));
        } catch { found = null; }
        if (!marking) return;
        liveHorizon = tilt !== null && tilt > 0.05 && tilt < 0.95 ? tilt : found?.horizon ?? null;
        if (found?.found && !pts.length) pts.push(found.candidates[0].a, found.candidates[0].b);
        paintStick(pts); update();
        if (found?.found) tell('Found your stick', 'Check the dashed line sits on it, drag an end if not, then tap Use this stick');
      })();
      const done = (ok) => { marking = false; paintLast(); setup.reset(); layer.remove(); loupeAt = null; state = ''; chip.onclick = null; setChip(); paintStick(); if (ok) toast('Stick marked. Swing when ready'); };
      const valid = () => pts.length === 2 && Number.isFinite(E.stickAim({ a: pts[0], b: pts[1], h: liveHorizon ?? 0.5 }, { width: aspect(), hand }));
      const update = () => {
        if (pts.length < 2) tell(pts.length ? 'Now tap the far end' : 'Tap the near end of your stick', pts.length ? 'Further down the line, higher in the picture' : 'The end closest to the camera');
        else if (valid()) tell('Drag the ends to line it up', 'Then tap Use this stick');
        else tell('That doesn’t run away from the camera', 'Near end low in the picture, far end higher up');
        chip.textContent = valid() ? 'Use this stick' : 'Cancel';
      };
      chip.onclick = () => { if (!marking) return; if (valid()) { stickOff = false; liveStick = { a: pts[0], b: pts[1], h: liveHorizon ?? 0.5 }; done(true); } else done(false); };
      const toPicture = (e) => { const m = fit(), r = video.getBoundingClientRect(), sx0 = e.clientX - r.left, sx = m.flip ? m.W - sx0 : sx0; return [(sx - m.ox) / m.sc / m.vh, (e.clientY - r.top - m.oy) / m.sc / m.vh]; };
      const live2 = () => { if (!marking) return; paintStick(pts); if (loupeAt) raf2 = requestAnimationFrame(live2); }; // keep the magnifier moving with the video
      layer.addEventListener('pointerdown', (e) => {
        const q = toPicture(e), near = pts.map((p) => Math.hypot(p[0] - q[0], p[1] - q[1]));
        if (pts.length < 2 && !(pts.length && near[0] < 0.04)) { pts.push(q); drag = pts.length - 1; } else drag = near.indexOf(Math.min(...near));
        pts[drag] = loupeAt = q; layer.setPointerCapture(e.pointerId); cancelAnimationFrame(raf2); live2(); update();
      });
      layer.addEventListener('pointermove', (e) => { if (drag < 0) return; pts[drag] = loupeAt = toPicture(e); });
      const up = () => { drag = -1; loupeAt = null; cancelAnimationFrame(raf2); paintStick(pts); update(); };
      layer.addEventListener('pointerup', up); layer.addEventListener('pointercancel', up);
    });
    const refit = () => paintStick(), closeUp = leave;
    addEventListener('resize', refit); leave = () => { closeUp(); removeEventListener('resize', refit); };
    let manualStop;
    $('#end')?.addEventListener('click', () => { const ids = kept.length; leave(); leave = null; if (ids) go('session', { batch }, { keep: false }); else back(); });
    $('#flip').addEventListener('click', async () => { facing = facing === 'user' ? 'environment' : 'user'; await start(); });
    rec.addEventListener('click', async () => {
      unlockAudio();
      if (!manual) { manual = true; M.voice.stop(); rec.classList.add('on'); rec.setAttribute('aria-label', 'Stop recording'); cam.startManual(); look('swing'); tell('Recording', 'Tap again when you’ve finished your swing'); clearTimeout(manualStop); manualStop = setTimeout(() => { if (on && manual) rec.click(); }, 20000); }
      else { manual = false; clearTimeout(manualStop); rec.classList.remove('on'); rec.setAttribute('aria-label', 'Record by hand'); rec.disabled = true; tell('Got it'); const b = await cam.stopManual(); if (on) finish(b); }
    });
    try { tell('Getting ready', 'Loading swing detection'); await Pose.startPose(); } catch { tell('Auto-detect isn’t working', 'Use the red button to record'); return; }
    watch = new E.SwingWatcher(); const small = document.createElement('canvas');
    const SAY = { search: ['Step into the frame', 'Line up with the outline'], partial: ['Move back a little', 'Your head and feet need to be in view'], settle: ['Set up to the ball', 'Hold still for a moment'], ready: ['Swing when you’re ready'], swing: ['Recording'], done: ['Got it'] };
    let swungAt = 0, last = 0, busy = 0, shown = -1, frozen = 0, fixing = false;
    const loop = async (now) => {
      if (!on) return;
      raf = requestAnimationFrame(loop);
      if (manual || paused || marking || fixing || video.readyState < 2 || now - last < Math.max(45, busy * 1.6)) return; // leave the phone room to record smoothly
      // The same picture again means the camera has frozen. Never judge it: a frozen golfer looks perfectly still.
      if (video.currentTime === shown) {
        frozen ||= now; wake();
        if (now - frozen > 2500 && shown > 0 && !fixing) { fixing = true; tell('Restarting the camera'); await start(); watch.reset(); setup.reset(); state = ''; frozen = 0; fixing = false; }
        return;
      }
      shown = video.currentTime; frozen = 0;
      last = now;
      const k = 480 / Math.max(video.videoWidth, video.videoHeight); small.width = video.videoWidth * k; small.height = video.videoHeight * k;
      small.getContext('2d').drawImage(video, 0, 0, small.width, small.height);
      let f;
      try { f = Pose.detect(small, small.width, small.height); } catch { // the phone took the tracker away: start a new one
        fixing = true; tell('Restarting swing detection'); look('settle'); cam.hold(false);
        try { await Pose.restartPose(); } catch { if (on) tell('Auto-detect isn’t working', 'Use the red button to record'); return; }
        watch.reset(); setup.reset(); state = ''; fixing = false; return;
      }
      busy = performance.now() - now;
      const s = watch.push(now / 1000, f?.p, small.width / small.height);
      // Before the first swing, help you get in the picture. After that you know where to stand.
      if (helper && !shots && ['search', 'partial', 'settle'].includes(s)) {
        const wrong = framing(f?.p, small.width / small.height, watch.L) || phoneTilt(gravity || {});
        const help = !M.voice.speaking && helper.push(now / 1000, wrong); if (help) speak(help);
      }
      if (s === 'ready' && voiceOn() && !reading && !M.voice.speaking) { // still at the ball: say what's off, once, if it's clear. Never over the last swing's readout
        const said = setup.push(now / 1000, f?.p, f?.w, { width: small.width / small.height, stick: liveStick });
        if (said?.call) { told = [...told, said.call.id]; tell(said.call.text, 'Swing when you’re ready'); speak(said.call.text); }
        else if (said?.clear) { tell('Swing when you’re ready'); M.tone(880); }
      }
      if (s === state) return;
      if (state === 'ready') setup.lost();
      if (s === 'search' || s === 'partial') { setup.reset(); told = []; }
      if (s === 'swing') M.voice.stop(); // never talk through a swing
      state = s; tell(SAY[s][0], s === 'ready' && watch.L < 0.2 ? 'You’re small in the picture. Move the phone closer for clearer readings' : SAY[s][1]); look(s); cam.hold(s === 'swing' || s === 'done');
      chimeAfter = s === 'ready' && reading; if (s === 'ready' && !reading) M.tone(880);
      if (s === 'swing') swungAt = performance.now();
      if (s === 'done') {
        M.tone(660, 990); rec.disabled = true;
        if (!session) { on = false; cancelAnimationFrame(raf); }
        else paused = true;
        const tail = swungAt ? (performance.now() - swungAt) / 1000 + 3 : 0, b = await cam.take(); finish(b, tail);
      }
    };
    raf = requestAnimationFrame(loop);
  },

  async working(arg, live) {
    const { view, file, range, source, scan, stick = null, tour = null, warmup = false, tail = 0 } = arg, prefs = { ...S.settings.read(), ...tour }, model = await accuracy(), club = arg.club || prefs.club || 'iron';
    // Saved first, so if iOS closes SwingLab part way, Home offers to finish it.
    const job = { id: newId(), file, name: file.name || (source === 'live' ? 'Live swing' : 'Video'), view, source, batch: null, stick, club, warmup, who: tour, range: range || null, created: Date.now() };
    S.putJob(job).catch(() => {});
    app.className = 'full';
    app.innerHTML = `<div class="working"><canvas></canvas><div class="low"><h2 style="margin:0" id="what">Opening the video</h2><div class="meter"><i></i></div><p class="mute small">${sound.on() ? 'Keep SwingLab open. It’ll chime when it’s done.' : 'Keep SwingLab open until it’s done.'}</p><button class="text" data-go="source" data-arg='${JSON.stringify({ view })}'>Cancel</button></div></div>`;
    const release = keepAwake(); leave = () => { release(); dropJob(job.id); };
    const out = $('.working canvas'), x = out.getContext('2d'); let n = 0;
    let result;
    try {
      result = await M.analyzeClip(file, { live: source === 'live', tail, view, hand: prefs.hand, heightIn: prefs.heightIn, range, scan, stick, club, model, stopped: () => !live(), step: (f, text, frame, p) => {
        if (!live()) return;
        $('#what').textContent = text; $('.meter i').style.width = `${f * 100}%`;
        if (!frame || n++ % 2) return;
        if (out.width !== frame.width) { out.width = frame.width; out.height = frame.height; }
        x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(frame, 0, 0);
        if (p) { x.scale(out.height, out.height); drawOverlay(x, { frame: { p }, view, hand: prefs.hand, skeleton: true }); }
      } });
    } catch (e) {
      if (!live() || e.stopped) return;
      sound.fail();
      app.className = '';
      app.innerHTML = `${bar()}<h1>The analysis stopped</h1><p class="lede">${esc(e.message)}</p><div class="stack"><button class="main" data-go="source" data-arg='${JSON.stringify({ view })}'>Try again</button></div>`;
      return;
    }
    if (!live()) return;
    if (!result.ok) { sound.fail(); return go('refused', { ...arg, result }, { keep: false }); }
    sound.done();
    if (source === 'live' && voiceOn()) {
      const call = callFor({ ...result, view }, arg.told);
      if (call.text) setTimeout(() => M.voice.say(call.text), sound.on() ? 650 : 0); // after the chime
    }
    await finishSwing(result, { view, source, file: result.video || file, prefs, clip: range || null, model, warmup, tour: !!tour });
  },

  // Many videos, analyzed one after another. Each video can hold several swings.
  // The queue is saved as it goes, so if iOS closes SwingLab, Home offers to finish it.
  async batch({ view = null, items, autostart = false }, live) {
    const prefs = S.settings.read(), batch = newId();
    const rows = items.map((it, k) => ({ ...it, k, state: it.jobId ? 'Waiting to finish' : 'Waiting', done: [], skipped: [] }));
    const views = [...new Set(rows.map((r) => r.view || view))];
    app.innerHTML = `${bar(`${items.length} ${items.length === 1 ? 'video' : 'videos'}`)}
      <h1>${rows.some((r) => r.jobId) ? 'Finish analyzing' : 'Analyze them all'}</h1><p class="lede">${views.length === 1 ? `${VIEW[views[0]]}. ` : ''}Each video is searched for swings, and each swing is trimmed and analyzed. A video with three swings gives three results.</p>
      <canvas id="peek" style="display:none;width:100%;height:260px;object-fit:contain;border-radius:14px;background:#050d0c;margin-top:16px"></canvas>
      <div class="meter" id="all"><i></i></div><p class="mute small" id="sum" role="status"></p>
      <ul class="rows" id="list" style="margin-top:12px"></ul>
      <div class="stack"><button class="main" id="go">Start</button></div>
      <p class="mute small" style="margin-top:14px">${sound.on() ? 'It chimes after each swing and plays a longer chime at the end.' : ''} If you switch apps, it pauses and carries on when you come back. If iOS closes SwingLab, finish from Home.</p>`;
    const list = $('#list'), btn = $('#go'), peek = $('#peek'), px = peek.getContext('2d');
    const paint = () => {
      list.innerHTML = rows.map((r) => `<li><div class="row" style="display:block"><strong style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.name || `Video ${r.k + 1}`)}</strong><span class="mute small">${esc(r.state)}</span>${r.skipped.length ? `<span class="small t-work" style="display:block">${r.skipped.map(esc).join(' ')}</span>` : ''}</div></li>`).join('');
    };
    const say = (r, text) => { const el = $(`#list li:nth-child(${r.k + 1}) .mute`); if (el) el.textContent = text; };
    paint();
    let running = false, stopped = false, n = 0;
    const preview = (frame, p, v) => {
      if (!frame || n++ % 3) return;
      if (peek.width !== frame.width) { peek.width = frame.width; peek.height = frame.height; }
      px.setTransform(1, 0, 0, 1, 0, 0); px.drawImage(frame, 0, 0);
      if (p) { px.scale(peek.height, peek.height); drawOverlay(px, { frame: { p }, view: v, hand: prefs.hand, skeleton: true }); }
    };
    leave = () => { stopped = true; };
    const sessions = new Set();
    const run = async () => {
      running = true; stopped = false; btn.textContent = 'Stop'; peek.style.display = 'block';
      const release = keepAwake(); leave = () => { stopped = true; release(); };
      const halt = () => stopped || !live();
      const model = await accuracy();
      // Save the queue first, so nothing is lost if iOS closes the app part way.
      for (const r of rows) {
        if (r.jobId || halt()) continue;
        r.state = 'Saving the queue'; paint();
        const job = { id: newId(), file: r.file, name: r.name, view: r.view || view, source: r.source || 'upload', batch: r.batch === undefined ? batch : r.batch, stick: r.stick || null, club: r.club || prefs.club || 'iron', warmup: !!r.warmup, drill: r.drill || null, who: r.who || null, range: r.range || null, created: Date.now() + r.k };
        try { await S.putJob(job); r.jobId = job.id; } catch { /* no room: carry on without the safety net */ }
        Object.assign(r, { view: job.view, source: job.source, batch: job.batch, club: job.club }); r.state = 'Waiting'; paint();
      }
      for (const r of rows) {
        if (halt()) break;
        if (r.state.startsWith('Done')) continue;
        const v = r.view || view, prog = jobProgress(r.jobId);
        try {
          r.state = 'Finding swings'; paint();
          const scan = r.scan || await M.scanClip(r.file, { range: r.range || undefined, stopped: halt, step: (f, text, frame, p) => { say(r, `Finding swings ${Math.round(f * 100)}%`); preview(frame, p, v); } });
          r.scan = scan;
          if (!scan.swings.length) {
            r.state = 'No full swing found';
            r.skipped = [scan.coverage < 0.5
              ? `You were only found in ${Math.round(scan.coverage * 100)}% of this video. Backlighting, being small in the frame or someone else in view can cause this.`
              : 'You were tracked, but no complete swing from a still setup to the finish was found. If the swing is there, open this video on its own and drag the ends to it.'];
            if (r.jobId) dropJob(r.jobId);
            paint(); continue;
          }
          prog.videoId ||= newId();
          for (let w = 0; w < scan.swings.length; w++) {
            if (halt()) break;
            if (prog.done.includes(w)) continue; // finished before iOS closed the app
            const win = scan.swings[w], label = scan.swings.length > 1 ? `Swing ${w + 1} of ${scan.swings.length}` : 'Swing';
            const res = await M.analyzeClip(r.file, { live: r.source === 'live', view: v, hand: (r.who || prefs).hand, heightIn: (r.who || prefs).heightIn, range: [win.start, win.end], scan, stick: r.stick || null, club: r.club || prefs.club || 'iron', model, stopped: halt, step: (f, text, frame, p) => {
              say(r, `${label}: ${text.toLowerCase()} ${Math.round(f * 100)}%`);
              $('#all i').style.width = `${((rows.indexOf(r) + (w + f) / scan.swings.length) / rows.length) * 100}%`;
              preview(frame, p, v);
            } });
            if (!res.ok) r.skipped.push(`${label}: ${res.problems.find((q) => q.blocking)?.title || 'couldn’t be analyzed'}.`);
            else {
              // Order swings by when they happened in the video, so the history reads the right way round.
              const swing = makeSwing(res, { view: v, source: r.source || 'upload', prefs: { ...prefs, ...r.who }, warmup: r.warmup, drill: r.drill, tour: !!r.who, batch: r.batch, videoId: prog.videoId, clip: [win.start, win.end], date: (r.created || Date.now()) + w, model });
              // Each swing gets a small video of its own. When the phone can't make one, the swings share the whole recording.
              const saved = await storeSwing(swing, res.track, res.video || (prog.kept ? null : r.file));
              if (!res.video) prog.kept ||= saved; r.done.push(swing.id); sound.tick();
              if (r.batch) sessions.add(r.batch);
            }
            prog.done.push(w); saveProgress(r.jobId, prog);
          }
          if (!halt() && r.jobId) dropJob(r.jobId);
          r.state = halt() ? 'Paused' : `Done: ${r.done.length} ${r.done.length === 1 ? 'swing' : 'swings'}`;
        } catch (e) {
          r.state = e.stopped ? 'Paused' : e.message || 'This video can’t be read.';
          // A video that can't be opened never will be, so don't keep offering it. One that stopped responding can be retried.
          if (!e.stopped && !/stopped responding/.test(e.message || '')) dropJob(r.jobId);
        }
        paint();
      }
      release(); running = false;
      if (!live()) return;
      const total = rows.reduce((a, r) => a + r.done.length, 0);
      $('#all i').style.width = '100%';
      $('#sum').textContent = stopped ? `Paused. ${total} ${total === 1 ? 'swing' : 'swings'} saved. The rest can be finished from Home.` : `${total} ${total === 1 ? 'swing' : 'swings'} analyzed.`;
      if (!stopped) (total ? sound.done() : sound.fail());
      const one = sessions.size === 1 ? [...sessions][0] : null;
      btn.textContent = total ? 'See the results' : 'Back';
      btn.onclick = () => (total ? (one ? go('session', { batch: one }, { keep: false }) : go('history', {}, { keep: false })) : back());
    };
    btn.onclick = () => { if (running) { stopped = true; btn.textContent = 'Stopping'; return; } M.unlockSound(); run(); };
    if (autostart) run();
  },

  // One practice session: the swings from a bulk import, side by side.
  async session({ batch }, live) {
    await S.tidyVideos().catch(() => 0); const all = await S.listSwings();
    if (!live()) return;
    const swings = all.filter((s) => s.batch === batch).sort((a, b) => a.date - b.date);
    if (!swings.length) return go('history', {}, { keep: false });
    const sum = T.sessionSummary(swings);
    const rows = sum.checks.filter((c) => c.n >= 2 && checkById[c.id].when !== 'miss').map((c) => ({ ...c, check: checkFor(c.id, swings[0].club) }));
    const due = S.backupDue(all, S.settings.read().backedUp), warm = swings.every((q) => q.warmup), drilled = swings[0].drill && checkById[swings[0].drill];
    const club = swings[0].club || 'iron', miss = T.focus(swings, { club, min: Math.min(3, swings.length) }).items;
    const missRow = (it) => {
      const c = checkFor(it.id, club), was = T.before(T.counted(all), swings, it.id), rate = was && was.misses / was.n;
      const than = !was ? '' : rate - it.rate >= 0.2 ? `<span class="t-good">Less often than the month before (${was.misses} of ${was.n}).</span>` : it.rate - rate >= 0.2 ? `<span class="t-work">More often than the month before (${was.misses} of ${was.n}).</span>` : `About the same as the month before (${was.misses} of ${was.n}).`;
      return `<button class="next" data-go="timeline" data-arg='${JSON.stringify({ id: it.example, position: c.position, check: it.id })}'><strong>${checkTitle(c)}</strong><strong class="t-${it.issues * 2 >= it.misses ? 'issue' : 'work'}">${it.misses} of ${it.n}</strong><span class="p">Usually ${formatValue(c, it.typical)}${direction(c, it.typical) ? ` ${direction(c, it.typical)}` : ''}, target ${formatRange(c)}. ${than}</span></button>`;
    };
    app.innerHTML = `<div class="bar">${upButton(['history'], HOME)}<strong>Session</strong><span style="width:60px"></span></div>
      <h1>${swings.length} ${swings.length === 1 ? 'swing' : 'swings'}</h1><p class="mute" style="margin-top:6px">${when(swings[0].date)}${drilled ? `. Drill: ${lower(checkTitle(drilled))}, best streak ${S.settings.read().streaks?.[drilled.id] || 0}` : ''}</p>
      ${due ? `<div class="card"><h3>${due} swings aren’t backed up</h3><p class="mute small">Deleting the SwingLab icon would delete them. Keep a copy in Files or iCloud Drive.</p><div class="stack"><button class="second" id="save">Save a backup</button></div></div>` : ''}
      ${miss.length ? `<h2>Missed most</h2>${miss.map(missRow).join('')}<div class="stack" style="margin-top:6px"><button class="second" data-go="focus" data-arg='${JSON.stringify({ club })}'>Drills for your biggest misses</button></div>` : '<h2>Nothing stood out</h2><p class="mute">No swing had a confident reading outside its target.</p>'}
      <h2>Swings</h2><p class="mute small">Tag your good and bad shots to see what differs between them.</p>${swingRows(swings, null, true)}
      ${sum.tempo ? `<h2>Tempo</h2><p><strong style="font-size:22px">${sum.tempo.median.toFixed(1)} to 1</strong> <span class="mute">typical${Number.isFinite(sum.tempo.spread) ? `, varies by ${sum.tempo.spread.toFixed(1)}` : ''}</span></p>` : ''}
      ${swings.some((q) => q.view === 'dtl') ? `<h2>Alignment</h2><p class="mute small">${swings.some((q) => q.stick && !q.stick.auto) ? 'An alignment stick is marked for this session.' : swings.some((q) => q.stick) ? 'Your alignment stick was found automatically. Check it’s in the right place.' : 'No stick was found, so alignment isn’t judged. Had one down? Mark it once and every swing is measured against it.'}</p><div class="stack" style="margin-top:10px"><button class="second" data-go="stick" data-arg='${JSON.stringify({ id: swings.find((q) => q.view === 'dtl').id, all: true })}'>${swings.some((q) => q.stick) ? 'Check the alignment stick' : 'Mark your alignment stick'}</button></div>` : ''}
      ${rows.length ? `<details class="keybox adv"><summary>Every reading</summary><p class="mute small">The typical value, and how much it changed from swing to swing (the middle half of your swings).</p><table style="margin-top:8px"><thead><tr><th>Check</th><th>Typical</th><th>Varies</th></tr></thead><tbody>${rows.map((c) => `<tr><td>${c.check.label}<small>${E.POSITION_NAMES[c.check.position]}, target ${formatRange(c.check)}</small></td><td class="t-${T.offTarget(c.check, c.median) ? (T.offTarget(c.check, c.median) > c.check.margin ? 'issue' : 'work') : 'good'}">${formatValue(c.check, c.median)}</td><td class="mute">${Number.isFinite(c.spread) ? (c.check.aim ? `${Math.round(c.spread)}°` : formatValue({ ...c.check, aim: false, signed: false }, c.spread).replace(/^[+−]/, '')) : '–'}</td></tr>`).join('')}</tbody></table></details>` : ''}
      ${drilled ? '<p class="mute small" style="margin-top:18px">Drill swings stay out of Trends.</p>' : `<div class="setlist" style="margin-top:24px">${warmSwitch(warm, 'Leave this whole session out of Trends and your biggest misses')}</div>`}
      <div class="stack"><button class="second" data-go="trends" data-arg='${JSON.stringify({ view: swings[0].view })}'>See your trends</button><button class="second" data-go="shots" data-arg='${JSON.stringify({ view: swings[0].view, club })}'>Good shots vs. bad shots</button></div>`;
    wireBackup($('#save')); wireWarm(swings.map((q) => q.id));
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
    const [s, every] = await Promise.all([S.getSwing(id), S.listSwings()]);
    if (!live()) return;
    if (!s) return go('home', {}, { keep: false });
    const club = s.club || 'iron', mineBest = T.bestSwing(every, { view: s.view, club, hand: s.hand, not: s.id }), pro = proFor(every, s);
    swingNow = s;
    const pr = s.priorities.map((p) => [checkFor(p, s.club), s.results.find((r) => r.id === p)]), t = s.tempo, notes = s.problems;
    // A swing from a session goes back to that session's report, not home.
    const up = s.batch ? upButton(['session'], `<button data-go="session" data-arg='${JSON.stringify({ batch: s.batch })}'>${icon('back')}Session</button>`) : fresh ? HOME : upButton(['history'], HOME);
    app.innerHTML = `<div class="bar">${up}<strong>${VIEW[s.view]}${s.club === 'driver' ? ', driver' : ''}</strong><button id="del" class="danger" aria-label="Delete this swing">${icon('trash')}</button></div>
      <h1>${s.tour ? 'Tour player swing' : pr.length ? (pr.length === 1 ? 'One thing to work on' : `${['', '', 'Two', 'Three'][pr.length]} things to work on`) : 'Nothing stands out'}</h1>
      <p class="mute" style="margin-top:6px">${when(s.date)}</p>
      ${s.tour ? tourNote(s) : `<div class="shotrow"><span>How was the shot?</span>${shotButtons(s)}</div>
      ${storyHTML(s)}
      ${s.priorities[0] === S.settings.read().focus ? '' : focusRow(s)}`}
      ${pr.length ? `<ol class="prio">${pr.map(([c, r]) => `<li><button class="shotpic" data-see="${c.id}" aria-label="See ${esc(lower(checkTitle(c)))} on the video"><canvas data-fault="${c.id}"></canvas><span>${icon('play')}</span></button><div><button class="head" data-check="${c.id}"><span class="name">${checkTitle(c)}</span><span class="v t-${r.status}">${formatValue(c, r.value)}</span>${direction(c, r.value) ? `<span class="where">${direction(c, r.value)}</span>` : ''}<span class="where">Target ${formatRange(c)}</span></button>${gauge(c, r)}<button class="text" data-check="${c.id}">How to fix it</button></div><p>${verdict(c, r)}</p></li>`).join('')}</ol>`
    : '<p class="lede">Every reading we could trust is inside its range. Check each position for the details, or film the other angle.</p>'}
      ${alsoOff(s)}
      <h2>Position by position</h2>
      ${s.tour ? strip(s) : `<div class="choice" id="beside"><button data-v="me">Just me</button><button data-v="pro">Compare to a pro</button></div><div id="positions"></div>`}
      <div class="stack" style="margin-top:12px"><button class="main" data-go="timeline" data-arg='${JSON.stringify({ id })}'>Open the timeline</button><button class="second" data-go="${s.source === 'live' ? 'live' : 'source'}" data-arg='${JSON.stringify({ view: s.view })}'>${s.source === 'live' ? 'Film another swing' : 'Analyze another swing'}</button></div>
      ${s.tour ? '' : `<h2>Side by side</h2><div class="setlist">
        ${mineBest ? `<button class="setrow" data-go="compare" data-arg='${JSON.stringify({ ids: [mineBest.id, s.id], names: ['Your best', 'This swing'] })}'><span>With your best swing<small>${mineBest.best ? 'The one you marked' : 'Your cleanest shot tagged good'}, ${when(mineBest.date)}</small></span></button>` : ''}
        ${pro ? `<button class="setrow" data-go="compare" data-arg='${JSON.stringify({ ids: [pro.id, s.id], names: ['Pro', 'You'] })}'>With a pro</button>` : ''}
        <button class="setrow" data-go="tour" data-arg='${JSON.stringify({ view: s.view })}'>${pro ? 'Add another pro’s video' : 'Add a pro’s video'}</button></div>`}
      ${s.view === 'dtl' ? `<h2>Alignment</h2>${rails(s)}<p class="mute small">Feet, hips and shoulders seen from above, against ${s.stick ? `your alignment stick${s.stick.auto ? ', which was found automatically' : ''}` : 'the camera’s line'}. Parallel is the goal, like train tracks.${s.stick ? '' : ' Without a stick this depends on exactly where the phone pointed, so it’s shown but not judged.'}</p>
        <div class="stack" style="margin-top:10px"><button class="second" data-go="stick" data-arg='${JSON.stringify({ id: s.id })}'>${s.stick ? (s.stick.auto ? 'Check the alignment stick' : 'Change the alignment stick') : 'Mark your alignment stick'}</button></div>` : ''}
      <h2>Tempo</h2><p><strong style="font-size:24px">${t.ratio.toFixed(1)} to 1</strong></p>${t.level !== 'low' ? `<p class="small" style="margin-top:4px">${t.back.toFixed(2)} s back, ${t.down.toFixed(2)} s down</p>` : '<p class="small" style="margin-top:4px"><span class="rough">Rough</span> Slo-mo clips can change speed partway through, which shifts this.</p>'}<p class="mute" style="margin-top:4px">Most tour players are between 2.7 and 5.1 to 1. Being consistent matters more than the number.</p>
      ${t.handMph ? `<h2>Hand speed</h2><p><strong style="font-size:24px">${Math.round(t.handMph)} mph</strong></p><p class="mute">The fastest your hands moved on the way down. It’s your hands, not the clubhead, which moves several times faster. Use it to compare your own swings.</p>` : ''}
      ${notes.length ? `<h2>About this video</h2>${notes.map((p) => `<div class="note">${mark('work')}<div><strong>${p.title}</strong><span>${p.text}</span></div></div>`).join('')}` : ''}
      ${s.tour ? '' : `<h2>This swing</h2><div class="setlist">
        <button class="setrow" id="best">${s.best ? 'Your best swing. Tap to clear' : 'Make this my best swing'}</button>
        ${s.drill ? '' : warmSwitch(!!s.warmup, 'Leave it out of Trends and your biggest misses')}</div>`}
      <p class="mute small" style="margin-top:28px">Filmed at ${s.realFps} frames a second${s.timing.slow > 1 ? ', from a slo-mo clip' : ''}, tracked with ${s.model === 'heavy' ? 'high-accuracy' : 'standard'} tracking. SwingLab follows your body. The only thing it looks for on the club is where the shaft points at P2, so it can’t tell you about clubface, club path or ball flight.${s.took ? ` Analyzed in ${Math.round(s.took / 1000)} s${s.read === 'jumps' ? ', reading the video the slow way' : ''}.` : ''}</p>`;
    wireWarm([s.id]);
    $('#best')?.addEventListener('click', async () => {
      const others = every.filter((q) => q.best && q.view === s.view && (q.club || 'iron') === club && q.hand === s.hand && q.id !== s.id).map((q) => q.id);
      try { await S.patchSwings(others, { best: false }); await S.patchSwings([s.id], { best: !s.best }); } catch { return toast('That didn’t save. Try again.'); }
      toast(s.best ? 'Best swing cleared' : `Your best ${VIEW[s.view].toLowerCase()} ${CLUBS[club].toLowerCase()} swing`); go('results', { id }, { keep: false, y: scrollY });
    });
    $('#newcalls')?.addEventListener('click', () => { S.settings.write({ voiceNew: true }); $('#newcalls').remove(); toast('New checks will be spoken. Change it in Settings'); });
    $$('[data-see]').forEach((b) => b.addEventListener('click', () => { const c = checkById[b.dataset.see]; go('timeline', { id, position: c.position, check: c.id }); }));
    if (pr.length) drawFaults(s, live).catch(() => {});
    // A swing saved before SwingLab looked both ways for the club: look now, and show the results again if it's found.
    if (needsClub(s)) (async () => {
      const [track, blob] = await Promise.all([S.getTrack(id), S.videoFor(s)]); if (!track || !blob || !live()) return;
      const got = await lookForClub(s, track, blob, live); if (!got || !live()) return;
      const now = await S.getSwing(id); if (!now || !needsClub(now)) return;
      const changed = applyFound(now, track, got);
      await S.saveSwing(now, null, null); if (live() && changed) go('results', { id, fresh }, { keep: false, y: scrollY });
    })().catch(() => {});
    const del = $('#del'); let sure = false;
    del.addEventListener('click', async () => { if (!sure) { sure = true; del.textContent = 'Delete?'; setTimeout(() => { sure = false; if (del.isConnected) del.innerHTML = icon('trash'); }, 3000); return; } await S.deleteSwing(id); toast('Swing deleted'); go(s.batch ? 'session' : 'home', s.batch ? { batch: s.batch } : {}, { keep: false }); });
    // Position by position: on your own, or each one above a pro's. With no pro video yet, the model golfer stands in.
    const openAt = () => $$('.strip button').forEach((b) => b.addEventListener('click', () => (pro && S.settings.read().beside && !s.tour ? comparePro(s, pro, b.dataset.pos) : go('timeline', { id, position: b.dataset.pos }))));
    const positions = () => {
      const on = !!S.settings.read().beside, box = $('#positions'); $$('#beside button').forEach((b) => b.setAttribute('aria-pressed', (b.dataset.v === 'pro') === on));
      const x = $('.strip', box)?.scrollLeft || 0;
      box.innerHTML = on ? `${pairStrip(s, pro)}${pro ? '<p class="mute small">Tap a position to play both side by side.</p>' : `<p class="mute small">The bottom row is SwingLab’s model golfer. Add a pro’s video to compare with a real swing.</p><button class="text" data-go="tour" data-arg='${JSON.stringify({ view: s.view })}'>Add a pro’s video</button>`}` : strip(s);
      $('.strip', box).scrollLeft = x; openAt();
    };
    if (s.tour) openAt(); else { positions(); $$('#beside button').forEach((b) => b.addEventListener('click', () => { S.settings.write({ beside: b.dataset.v === 'pro' }); positions(); })); }
    if (fresh) trail = [];
  },

  async timeline({ id, position, check }, live) {
    const [s, track] = await Promise.all([S.getSwing(id), S.getTrack(id)]);
    const blob = s ? await S.videoFor(s) : null;
    if (!live()) return;
    if (!s || !track) return back();
    swingNow = s;
    app.innerHTML = `${bar(VIEW[s.view])}
      <div class="stage" style="--aspect:${s.width}"><div class="box"><img alt="" src="${s.thumbs[position || 'address']}"><canvas></canvas></div><span class="now"></span><button class="unzoom" id="unzoom" hidden aria-label="Zoom out">1×</button></div>
      <div class="scrub" role="slider" tabindex="0" aria-label="Frame">${E.POSITIONS.map((p) => `<i data-p="${p}"></i>`).join('')}<b></b></div>
      <div class="play"><span class="frame"></span><button id="prev" aria-label="Back one frame">${icon('prev')}</button><button class="go" aria-label="Play in slow motion">${icon('play')}</button><button id="next" aria-label="Forward one frame">${icon('next')}</button><button class="speed" aria-label="Playback speed"></button></div>
      ${blob ? '' : '<p class="mute small" style="margin-top:10px">This swing’s video was removed or didn’t fit on the phone. The key frames, skeleton and results are still here.</p>'}
      <div id="chips" class="chips" aria-label="Checks shown on the video"></div>
      <div id="fix"></div>
      <div style="margin-top:14px">${strip(s)}</div>
      ${s.tour ? '' : '<button class="text" id="topro">Compare this position to a pro</button>'}
      <div class="choice" id="mode" role="group" aria-label="What to draw">${[['misses', 'All misses'], ['focus', 'My focus'], ['clean', 'Clean']].map(([k, t]) => `<button data-mode="${k}">${t}</button>`).join('')}</div>
      <div class="toggles">${[['skeleton', 'Skeleton'], ['angles', 'Angles'], ['lines', 'Lines'], ['club', 'Model']].map(([k, t]) => `<button data-layer="${k}">${t}</button>`).join('')}</div>
      <details class="keybox" ${S.settings.read().keyOpen === false ? '' : 'open'}><summary>What the lines mean</summary><p class="mute small" id="guide" role="status"></p></details>
      <div id="checks"></div>`;
    const canvas = $('.stage canvas'), box = $('.stage .box'), rail = $('.scrub'), prefs = S.settings.read();
    // Off by default: the selected check draws what it needs. The chips add more.
    const layers = { skeleton: false, angles: false, lines: false, club: false, ...prefs.layers2 };
    // What's drawn without tapping: every miss, only your focus, or nothing. Clean starts with the extra lines off too.
    let mode = ['focus', 'clean'].includes(prefs.show) ? prefs.show : 'misses', bare = {};
    const on2 = () => (mode === 'clean' ? bare : layers);
    // Which checks are drawn: the misses at the position you're on, adjusted by your taps there. Moving to another
    // position starts fresh, except for checks you've chosen to Keep, which stay on for the whole video.
    const manual = new Map(check ? [[check, true]] : []), kept = new Set();
    const isPicked = (id) => {
      if (kept.has(id)) return true;
      if (manual.has(id)) return manual.get(id);
      const r = s.results.find((m) => m.id === id);
      if (!r || (r.quiet && !(r.under && r.id === S.settings.read().focus)) || mode === 'clean') return false;
      if (mode === 'focus') return id === S.settings.read().focus;
      if (r.id === 'd-takelift' && s.results.some((q) => q.id === 'd-takehands' && q.status !== 'good')) return false; // both follow the hands: one line is enough
      return r.position === pos && ((r.status !== 'good' && r.level !== 'low') || S.settings.read().focus === id);
    };
    let pos = position || 'address', i = s.pos[pos], clip = null, playing = false, raf, speed = prefs.speed || 4;
    const ratio = Math.min(3, devicePixelRatio || 1);
    // Zoom: pinch, drag to look around, double-tap to zoom in or back out. The box (video and overlay together) is
    // scaled; once a gesture settles the overlay is redrawn at the new size so lines stay sharp. Lines grow a little
    // with the zoom (by its square root), so they're easier to see without covering what they point at.
    let zoom = 1, tx = 0, ty = 0;
    const res = () => Math.min(ratio * zoom, Math.sqrt(1.2e7 / (box.offsetWidth * box.offsetHeight || 1))); // iOS caps canvas size
    const size = () => { canvas.width = box.offsetWidth * res(); canvas.height = box.offsetHeight * res(); paint(); };
    const perIn = E.legLength(track) / (0.491 * (s.heightIn || 70)); // picture heights per inch
    const model = modelFor(s, track);
    const lineUnit = () => Math.sqrt(zoom) / (box.offsetHeight * zoom);
    $('#topro')?.addEventListener('click', async () => { stop(); const pro = proFor(await S.listSwings(), s); if (!live()) return; if (pro) comparePro(s, pro, pos); else { toast('Add a pro’s video first'); go('tour', { view: s.view }); } });
    $('.keybox').addEventListener('toggle', (e) => S.settings.write({ keyOpen: e.target.open }));
    $('#chips').addEventListener('click', (e) => {
      const b = e.target.closest('[data-off]'); if (!b) return;
      const ids = b.dataset.off === '*' ? [...kept] : [b.dataset.off];
      for (const id of ids) {
        kept.delete(id); manual.set(id, false);
        const li = $(`#checks [data-pick="${id}"]`)?.closest('li'); if (li) { li.classList.remove('picked'); const k = $('[data-keep]', li); k.setAttribute('aria-pressed', false); k.textContent = 'Keep for the whole video'; }
      }
      paint();
    });
    const x = canvas.getContext('2d');
    function paint() {
      // While playing, step through the positions: each one's misses come up as the video reaches it, until the next.
      if (playing) { const sec = sectionAt(i); if (sec !== pos) enter(sec); }
      x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, canvas.width, canvas.height); x.scale(canvas.height, canvas.height);
      // Path checks (and Hands drop) stay drawn on every frame, not just their own position.
      const PATHS = ['hand-path', 'plane'], stOf = (r) => (r.level === 'low' ? 'unsure' : r.status);
      const shown = s.results.filter((r) => isPicked(r.id)).map((r) => ({ r, c: checkById[r.id] }))
        .filter(({ c, r }) => c && (c.draw === 'club-line' ? s.shaft?.to && Math.abs(i - s.shaft.i) <= 1 : i === s.pos[c.position] || i === r.i || (mode === 'focus' && c.id === S.settings.read().focus) || (c.position === pos && i >= s.pos[pos] && i < sectionEnd(pos)) || kept.has(c.id) || PATHS.includes(c.draw) || (c.draw === 'pocket' && i > s.pos.top))); // kept checks draw on every frame
      const pathPick = shown.find(({ c }) => PATHS.includes(c.draw)), path = !!pathPick, on = (id) => shown.some(({ c }) => c.id === id);
      const layers = on2(), guide = layers.club ? guideFor(s, track, i, model) : null;
      if (!blob) { // no video: the key frame stills, and the skeleton on every frame in between
        const at = E.POSITIONS.find((p) => (s.thumbAt?.[p] ?? s.pos[p]) === i), im = $('.stage img');
        if (im) { im.style.visibility = at ? '' : 'hidden'; if (at && im.dataset.p !== at) { im.dataset.p = at; im.src = s.thumbs[at]; } }
      }
      const base = { frame: track[i], address: track[s.pos.address], track, index: i, pos: s.pos, view: s.view, hand: s.hand, width: s.width, unit: lineUnit(), perIn, shaft: s.shaft, slot: on('d-slot') && s.ball ? E.clubGuide({ track, pos: s.pos, view: s.view, hand: s.hand, heightIn: s.heightIn, index: i, club: s.club, ball: s.ball }).zone : null };
      drawOverlay(x, { ...base, ...layers, skeleton: layers.skeleton || !blob, guide, pathShown: path, model: (layers.club || (path && i > s.pos.backswing)) && model ? { back: model.back, down: model.down, own: model.own, t: model.timeOf(i), now: model.at(model.timeOf(i)) } : null });
      for (const { r, c } of shown) drawOverlay(x, { ...base, focus: c, status: stOf(r) }); // each selected check in its result color
      // Every check that's on, from any position, as a chip you can turn off from here.
      const all = s.results.filter((r) => kept.has(r.id) && checkById[r.id]);
      const html = all.length ? `<span class="mute small">Kept</span>${all.map((r) => `<button class="chip t-${stOf(r)}" data-off="${r.id}" aria-label="Hide ${checkById[r.id].label}"><span>${checkById[r.id].label}${r.position !== pos ? ` · ${E.POSITION_NAMES[r.position]}` : ''}</span>${icon('close')}</button>`).join('')}${all.length > 1 ? '<button class="chip clear" data-off="*">Clear all</button>' : ''}` : '';
      const box3 = $('#chips'); if (box3.dataset.html !== html) { box3.dataset.html = html; box3.innerHTML = html; }
      // The key lists only what's drawn on this frame.
      const keys = [], back = i > s.pos.address + 1, down = i > s.pos.top;
      if (guide?.club) keys.push(`<b style="color:#c49bff">Purple club</b>: a textbook ${s.club === 'driver' ? 'driver' : 'mid iron'}, held by the model’s hands (the dashed purple ring), grip at the ring and clubhead at the far end.${guide.note ? ` ${E.POSITION_NAMES[guide.position]}: ${guide.note}.` : ''} SwingLab can’t see your real club.`);
      if (guide?.zone) keys.push(`<b style="color:#8cc8ff">Blue wedge</b>: the plane zone, also called the slot. The top edge runs from the ball through your trail shoulder. The bottom edge follows your shaft line at setup, kept 9° to 12° below the top.${guide.ball ? ` Purple dot: ${guide.seen ? 'the ball' : 'about where the ball is'}.` : ''}`);
      if ((layers.club || (path && i > s.pos.backswing)) && model) { const t = model.timeOf(i); if (t > 0.02 && t <= TRUE_TIMES.follow) keys.push(`<b style="color:#c49bff">Purple band</b>: a model swing’s hand path, started from your hands at address and scaled to your size and posture, going back or coming down. <b style="color:#c49bff">Dashed purple ring</b>: where the model’s hands are at this point${t > TRUE_TIMES.top ? '' : ' in the backswing'}. Compare it with where your hands are.${t > TRUE_TIMES.top && s.view !== 'face' ? ' <b style="color:#5fe3d2">Teal band</b>: a good way down from your own top, wherever it is. Your real path, the solid teal line, should run between its edges.' : ''}`); }
      const pathOn = path || (layers.lines && s.view !== 'face');
      if (pathOn && back) keys.push(`<b style="color:#5fe3d2">Teal dashed curve</b>: your hands’ path going back.${down ? ` <b${path ? ` class="t-${stOf(pathPick.r)}"` : ' style="color:#5fe3d2"'}>Solid line</b>: your hands coming down. Turn on Model and judge it against the outlined teal band and the blue slot. The dashed line is only your own path going back: coming down more than 2 or 3 inches outside it is over the top, but if your backswing went out toward the ball, coming down inside it can still be steep.` : ''}`);
      if (on('d-pocket') && i > s.pos.top) keys.push('<b style="color:#c49bff">Purple fan</b> (drop zone): the directions your hands travel from the top in a good “drop your hands to your trail pocket” move. It feels like straight down to your pocket, but your body’s turn carries your hands a little toward the ball, so the zone leans that way. The line and ring in the check’s color show where your hands actually went.');
      if (on('d-takehands')) keys.push('<b>Hands line</b>: from where your hands started to where they are on this frame. The number is the farthest out they get; tap the check to go to that frame.');
      if (on('d-slot')) keys.push('<b>Slot lines</b>: the two edges of the slot, from the ball up. The short line is how far your hands are from its middle.');
      if (on('d-chesthands')) keys.push('<b>White line</b>: up the middle of your chest, which from behind is your spine line. With your hands chest high coming down, they should still be behind it.');
      if (on('d-p2club')) keys.push(`<b>Club line</b>: ${s.shaft.by === 'you' ? 'from your hands to where you marked the clubhead' : 'where SwingLab sees your shaft. If it isn’t on your club, tap Mark the clubhead below'}.`);
      if (on('d-takelift') || on('f-takelift')) keys.push('<b style="color:#c49bff">Purple dashed line</b>: the height your hands started from. They should go back with your turn before they climb.');
      if (layers.lines) keys.push(`<b style="color:#ff8fc7">Pink line</b>: where your hips were at address. <b>White line</b>: your spine${s.view !== 'face' && i !== s.pos.address ? ', dashed at address and solid now' : ''}.`);
      if (shown.length) keys.push(`Selected checks, each in its result color: ${shown.map(({ r, c }) => `<b class="t-${stOf(r)}">${c.label}</b> (${STATUS[stOf(r)].toLowerCase()})`).join(', ')}.`);
      $('#guide').innerHTML = keys.map((k) => `<span style="display:block;margin-top:4px">${k}</span>`).join('');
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
        const was = s.pos[pos];
        s.pos = can; s.corrected = { ...s.corrected, [pos]: true };
        Object.assign(s, remeasure(s, track));
        if (clip) { s.thumbs = { ...s.thumbs, [pos]: await M.still(clip.video, track[i].t) }; if (s.thumbAt) delete s.thumbAt[pos]; }
        else s.thumbAt = { ...s.thumbAt, [pos]: s.thumbAt?.[pos] ?? was }; // the still belongs to the old frame
        await S.saveSwing(s); refreshStrip(); ticks(); choose(pos, false); toast(`${E.POSITION_NAMES[pos]} moved. Numbers updated.`);
      });
    }
    const ticks = () => $$('.scrub i').forEach((k) => { k.style.left = `${at(s.pos[k.dataset.p])}%`; k.classList.toggle('on', k.dataset.p === pos); });
    function refreshStrip() { const old = $('.strip'), n = old.scrollLeft; old.outerHTML = strip(s, pos); $('.strip').scrollLeft = n; wireStrip(); }
    function wireStrip() { $$('.strip button').forEach((b) => { current(b, b.dataset.pos === pos); b.addEventListener('click', () => choose(b.dataset.pos)); }); }
    function choose(p, move = true) {
      stop(); enter(p);
      ticks(); if (move) frame(s.pos[p]); else { paint(); offer(); }
    }
    // The section a frame belongs to: the last position at or before it.
    const sectionAt = (k) => E.POSITIONS.reduce((a, q) => (Number.isFinite(s.pos[q]) && s.pos[q] <= k ? q : a), 'address');
    const sectionEnd = (p) => { const n = E.POSITIONS.slice(E.POSITIONS.indexOf(p) + 1).find((q) => Number.isFinite(s.pos[q])); return n ? s.pos[n] : Infinity; };
    // Switch to a position's checks without moving the video: used by the strip and by playback as it passes each position.
    function enter(p) {
      if (p !== pos) manual.clear();
      pos = p;
      $$('.strip button').forEach((b) => current(b, b.dataset.pos === p));
      const b = $(`.strip [data-pos="${p}"]`), st = $('.strip'); st.scrollTo({ left: b.offsetLeft - st.clientWidth / 2 + b.clientWidth / 2, behavior: 'smooth' });
      const rs = E.shown(s, S.settings.read().focus).filter((r) => r.position === p);

      // On the timeline, tapping a check shows it on the video; "Details" opens its explanation and drills.
      $('#checks').innerHTML = rs.length ? `<p class="mute small" style="margin-top:14px">${{ misses: 'Misses are shown on the video.', focus: S.settings.read().focus ? 'Only your focus is shown on the video.' : 'You haven’t picked a focus yet. Open a check’s Details to choose one.', clean: 'Nothing is drawn on the video.' }[mode]} Tap any check to show or hide it here; tap Keep to leave it on as you move through the swing.</p><ul class="rows">${rs.map((r) => { const c = checkFor(r.id, s.club), low = r.level === 'low'; return `<li class="${isPicked(r.id) ? 'picked' : ''}"><button class="check" data-pick="${r.id}">${mark(low ? 'unsure' : r.status)}<h3>${c.label}</h3><span class="v t-${low ? 'unsure' : r.status}">${formatValue(c, r.value)}</span><span class="d">${low ? unsureText(c, s) : r.status === 'good' ? c.good : verdict(c, r)}</span><span class="d">${rough(r)}Target ${formatRange(c)}</span></button><span class="more"><button class="text" data-check="${r.id}">Details</button><button class="text keep" data-keep="${r.id}" aria-pressed="${kept.has(r.id)}">${kept.has(r.id) ? 'Kept for the whole video ✓' : 'Keep for the whole video'}</button></span></li>`; }).join('')}</ul>` : '<p class="mute">The joints needed here weren’t clear enough to measure.</p>';
      $$('#checks [data-keep]').forEach((b) => b.addEventListener('click', () => {
        const id = b.dataset.keep, on = !kept.has(id);
        if (on) kept.add(id); else { kept.delete(id); manual.set(id, false); }
        b.setAttribute('aria-pressed', on); b.textContent = on ? 'Kept for the whole video ✓' : 'Keep for the whole video';
        b.closest('li').classList.toggle('picked', isPicked(id)); paint();
      }));
      $$('#checks [data-pick]').forEach((b) => b.addEventListener('click', () => {
        const id = b.dataset.pick, now = !isPicked(id); manual.set(id, now); if (!now) kept.delete(id);
        const k = b.closest('li').querySelector('[data-keep]'); if (k && !now) { k.setAttribute('aria-pressed', false); k.textContent = 'Keep for the whole video'; }
        b.closest('li').classList.toggle('picked', now); paint();
        const spot = spotOf(checkById[id]); if (now && !['hand-path', 'plane', 'pocket'].includes(checkById[id].draw) && i !== spot) frame(spot);
      }));
      if (p === 'takeaway' && s.view === 'dtl') clubBox();
    }
    const spotOf = (c) => (c.draw === 'club-line' && s.shaft?.to ? s.shaft.i : s.results.find((q) => q.id === c.id)?.i ?? s.pos[c.position]);
    // At the takeaway, a link to mark the clubhead yourself: on the club's own row, or under the list when it isn't there.
    let marking = false;
    function clubBox() {
      $('#club2')?.remove();
      if (marking) {
        const box = document.createElement('div'); box.className = 'card'; box.id = 'club2';
        box.innerHTML = '<h3>Tap the clubhead</h3><p class="mute small">First step to where the shaft is level with the ground, then tap the clubhead on the video.</p><div class="stack"><button class="second">Cancel</button></div>';
        $('#checks').prepend(box); $('button', box).addEventListener('click', () => { marking = false; clubBox(); });
        return;
      }
      if ($('#checks [data-mark]')) return;
      const row = $('#checks [data-pick="d-p2club"]')?.closest('li').querySelector('.more'), link = document.createElement('button');
      link.className = 'text'; link.dataset.mark = ''; link.textContent = row ? 'Wrong? Mark the clubhead' : 'Club not flagged? Mark the clubhead';
      (row || $('#checks')).append(link);
      link.addEventListener('click', () => { stop(); marking = true; if (!s.shaft?.to) frame(s.pos.takeaway); clubBox(); $('.stage').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
    }
    async function setShaft(...found) {
      const was = s.pos.takeaway, wasHit = s.pos.impact; applyFound(s, track, found);
      try { await S.saveSwing(s, null, null); } catch { toast('That didn’t save. Try again.'); }
      if (!live()) return;
      refreshStrip(); ticks(); if (pos === 'takeaway' && i === was && s.pos.takeaway !== was) frame(s.pos.takeaway); if (pos === 'impact' && i === wasHit && s.pos.impact !== wasHit) frame(s.pos.impact); if (pos === 'takeaway' || pos === 'impact') enter(pos); paint();
    }
    async function markClub(x, y) {
      marking = false;
      const h = E.bestOf(track[i].p[E.roles(s.hand).LWr], track[i].p[E.roles(s.hand).TWr]);
      manual.set('d-p2club', true);
      await setShaft({ i, from: [h[0], h[1]], to: [x, y], inches: ((h[0] - x) * (s.hand === 'left' ? -1 : 1)) / perIn, by: 'you' }, clip ? await M.still(clip.video, track[i].t).catch(() => null) : null);
      toast('Clubhead marked');
    }
    function stop() { if (!playing) return; playing = false; cancelAnimationFrame(raf); clip?.video.pause(); $('.go').innerHTML = icon('play'); $('.go').setAttribute('aria-label', 'Play in slow motion'); }
    async function play() {
      if (!blob) return toast('This video isn’t on the phone any more. Step through the frames instead');
      if (!clip) return toast('The video is still opening');
      const a = s.pos.address, z = s.pos.finish;
      if (i < a - 2 || i >= z) { i = a; await M.seek(clip.video, track[a].t); }
      playing = true; $('#fix').innerHTML = ''; $('.go').innerHTML = icon('pause'); $('.go').setAttribute('aria-label', 'Pause');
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
    const pressed = () => { $$('[data-layer]').forEach((b) => b.setAttribute('aria-pressed', !!on2()[b.dataset.layer])); $$('#mode button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === mode)); };
    $$('[data-layer]').forEach((b) => b.addEventListener('click', () => { const l = on2(), k = b.dataset.layer; l[k] = !l[k]; if (mode !== 'clean') S.settings.write({ layers2: layers }); pressed(); paint(); }));
    $$('#mode button').forEach((b) => b.addEventListener('click', () => { mode = b.dataset.mode; bare = {}; manual.clear(); kept.clear(); S.settings.write({ show: mode }); pressed(); enter(pos); paint(); }));
    pressed();
    const ro = new ResizeObserver(size); ro.observe(box);
    {
      const stage = $('.stage'), pts = new Map();
      let pinch = null, settle, tap = null, lastTap = { t: 0, x: 0, y: 0 };
      const at = (e) => { const r = stage.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
      const place = () => {
        const bw = box.offsetWidth, bh = box.offsetHeight;
        if (zoom <= 1.01) { zoom = 1; tx = ty = 0; }
        tx = E.clamp(tx, bw - bw * zoom, 0); ty = E.clamp(ty, bh - bh * zoom, 0);
        box.style.transform = zoom > 1 ? `translate(${tx}px, ${ty}px) scale(${zoom})` : '';
        stage.classList.toggle('zoomed', zoom > 1); $('#unzoom').hidden = zoom === 1;
        clearTimeout(settle); settle = setTimeout(size, 140);
      };
      // Zoom to `to`, keeping the picture point under (fx, fy) where it is.
      const zoomAt = (to, fx, fy, from = { zoom, tx, ty }) => {
        const qx = (fx - box.offsetLeft - from.tx) / from.zoom, qy = (fy - box.offsetTop - from.ty) / from.zoom;
        zoom = E.clamp(to, 1, 5); tx = fx - box.offsetLeft - qx * zoom; ty = fy - box.offsetTop - qy * zoom; place();
      };
      stage.addEventListener('gesturestart', (e) => e.preventDefault()); // Safari's own page zoom
      stage.addEventListener('pointerdown', (e) => {
        if (e.target.closest('button')) return;
        const p = at(e); pts.set(e.pointerId, p); stage.setPointerCapture(e.pointerId);
        tap = pts.size === 1 ? { ...p, t: Date.now(), moved: false } : null;
        if (pts.size === 2) {
          const [a, b] = [...pts.values()];
          pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, c: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, from: { zoom, tx, ty } };
        }
      });
      stage.addEventListener('pointermove', (e) => {
        if (!pts.has(e.pointerId)) return;
        const p = at(e), old = pts.get(e.pointerId); pts.set(e.pointerId, p);
        if (tap && Math.hypot(p.x - tap.x, p.y - tap.y) > 8) tap.moved = true;
        if (pinch && pts.size >= 2) {
          const [a, b] = [...pts.values()], c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          const z = pinch.from.zoom * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d;
          zoomAt(z, pinch.c.x, pinch.c.y, pinch.from); tx += c.x - pinch.c.x; ty += c.y - pinch.c.y; place();
        } else if (zoom > 1 && pts.size === 1) { tx += p.x - old.x; ty += p.y - old.y; place(); }
      });
      const up = (e) => {
        if (!pts.delete(e.pointerId)) return;
        if (pts.size < 2) pinch = null;
        if (marking && tap && !tap.moved && pts.size === 0) {
          const h = box.offsetHeight; markClub((tap.x - box.offsetLeft - tx) / zoom / h, (tap.y - box.offsetTop - ty) / zoom / h);
        } else if (tap && !tap.moved && pts.size === 0 && Date.now() - tap.t < 300) {
          const quick = Date.now() - lastTap.t < 320 && Math.hypot(tap.x - lastTap.x, tap.y - lastTap.y) < 40;
          if (quick) { zoomAt(zoom > 1 ? 1 : 2.5, tap.x, tap.y); lastTap = { t: 0, x: 0, y: 0 }; } else lastTap = { t: Date.now(), x: tap.x, y: tap.y };
        }
        if (pts.size === 0) tap = null;
      };
      stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
      $('#unzoom').addEventListener('click', () => { zoom = 1; place(); });
    }
    leave = () => { stop(); ro.disconnect(); clip?.close(); };
    speedText(); wireStrip(); choose(pos);
    if (blob) try {
      const c = await M.openClip(blob);
      if (!live()) return c.close();
      clip = c; c.video.classList.remove('offstage'); canvas.before(c.video); await M.seek(c.video, track[i].t); $('.stage img')?.remove(); toVideo(i);
      // Not looked for yet: look now, on a second copy so the video on screen stays put.
      if (needsClub(s)) lookForClub(s, track, blob, live).then(async (got) => { if (got && live() && needsClub(s) && !marking) await setShaft(...got); }).catch(() => {});
    } catch { toast('The video couldn’t be opened. The stills still work.'); }
  },

  async history({ view = null, pick = null } = {}, live) {
    const all = await S.listSwings();
    if (!live()) return;
    const list = view ? all.filter((s) => s.view === view) : all, chosen = pick || [], tours = pick ? [] : list.filter((s) => s.tour);
    app.innerHTML = `<h1>History</h1>
      ${all.length ? `<div class="choice" style="margin-top:16px">${[[null, 'All'], ['face', 'Face-on'], ['dtl', 'Down the line']].map(([v, t]) => `<button data-view="${v ?? ''}" aria-pressed="${v === view}">${t}</button>`).join('')}</div>` : ''}
      ${!all.length ? '<p class="lede">Swings you analyze are saved here, on this phone only.</p><div class="stack"><button class="main" data-go="view">Analyze a swing</button></div>' : ''}
      ${pick ? `<p class="lede">${chosen.length ? 'Now pick a second swing from the same angle.' : 'Pick two swings from the same angle.'}</p>` : all.length > 1 ? '<button class="setrow" id="cmp">Compare two swings</button>' : ''}
      ${list.length ? `<h2>${pick ? 'Choose swings' : 'Swings and sessions'}</h2>${pick ? swingRows(list, chosen) : groupedRows(list.filter((s) => !s.tour))}${tours.length ? `<h2>Tour players</h2>${swingRows(tours)}` : ''}` : all.length ? '<p class="lede">No swings from this angle yet.</p>' : ''}`;
    $$('[data-view]').forEach((b) => b.addEventListener('click', () => go('history', { view: b.dataset.view || null }, { keep: false })));
    $('#cmp')?.addEventListener('click', () => go('history', { view, pick: [] }, { keep: false }));
    if (pick) $$('.rows .row').forEach((b) => b.addEventListener('click', () => {
      const s = all.find((q) => q.id === b.dataset.id), next = chosen.includes(s.id) ? chosen.filter((k) => k !== s.id) : [...chosen, s.id];
      if (next.length === 2) return go('compare', { ids: next.sort((a, c) => all.find((q) => q.id === a).date - all.find((q) => q.id === c).date) });
      go('history', { view: next.length ? s.view : view, pick: next }, { keep: false });
    }));
  },

  async compare({ ids, names = null, position = null }, live) {
    const get = async (id) => { const [s, track] = await Promise.all([S.getSwing(id), S.getTrack(id)]); return [s, track, s ? await S.videoFor(s) : null]; };
    const both = await Promise.all(ids.map(get));
    if (!live()) return;
    if (both.some((b) => !b[0] || !b[1])) return back();
    const [A, B] = both.map(([s, track, blob]) => ({ s, track, blob }));
    app.innerHTML = `${bar('Compare')}
      <div class="pair">${[A, B].map(({ s }) => `<div class="box"><img alt=""><canvas></canvas><span class="tag">${names ? names[ids.indexOf(s.id)] : when(s.date)}</span></div>`).join('')}</div>
      <div class="scrub" role="slider" tabindex="0" aria-label="Swing position">${E.POSITIONS.map((_, k) => `<i style="left:${(k / 8) * 100}%"></i>`).join('')}<b></b></div>
      <div class="play"><span></span><span></span><button class="go" aria-label="Play both in slow motion">${icon('play')}</button><span></span><span></span></div>
      <div class="strip text-only" style="margin-top:14px">${E.POSITIONS.map((p, k) => `<button data-k="${k}">${E.POSITION_NAMES[p]}</button>`).join('')}</div>
      <div class="toggles">${[['skeleton', 'Skeleton'], ['angles', 'Angles'], ['lines', 'Lines'], ['club', 'Model']].map(([k, t]) => `<button data-layer="${k}">${t}</button>`).join('')}</div>
      <p class="mute small" id="ckey" style="margin-top:6px"></p>
      <div id="table" style="margin-top:12px"></div>`;
    let g = 0, playing = false, raf; // 0 to 8: position 0 is address, 8 is finish, in step for both swings
    const boxes = $$('.pair .box');
    [A, B].forEach((q, n) => { q.box = boxes[n]; q.canvas = $('canvas', boxes[n]); q.img = $('img', boxes[n]); q.model = q.track && modelFor(q.s, q.track); });
    // Both golfers are cropped to the same size, with their feet in the same place, however each was filmed.
    let fit; const line = () => { fit = E.matchFrames([A, B].map(({ s, track }) => ({ track, pos: s.pos, box: E.swingBox(track, s.pos, s.width), ball: s.ball || null }))); $('.pair').style.setProperty('--shape', fit.shape); };
    line();
    const place = (q, n) => {
      const w = q.box.clientWidth, h = q.box.clientHeight, f = fit.views[n]; q.k = h / f.h; // screen pixels to one picture height
      for (const el of [q.img, q.clip?.video]) if (el) el.style.cssText = `width:${q.k * q.s.width}px;height:${q.k}px;left:${-f.x * q.k}px;top:${-f.y * q.k}px`;
      return { w, h, f };
    };
    const layers = { skeleton: false, angles: false, lines: false, club: false, ...S.settings.read().layers3 };
    const spot = (q, v) => { const k = Math.min(7, Math.floor(v)), a = q.s.pos[E.POSITIONS[k]], b = q.s.pos[E.POSITIONS[k + 1]]; return Math.round(a + (b - a) * (v - k)); };
    for (const q of [A, B]) q.show = latest(async (k) => { if (q.clip) await M.seek(q.clip.video, q.track[k].t); });
    const draw = () => {
      [A, B].forEach((q, n) => {
        const { w, h, f } = place(q, n), d = Math.min(3, devicePixelRatio || 1), c = q.canvas, i = spot(q, g), near = E.POSITIONS[Math.round(g)], still = q.s.pos[near] === i;
        if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); }
        // With no video, the saved still shows at each position, and the skeleton in between.
        if (q.img.dataset.p !== near) { q.img.dataset.p = near; q.img.src = q.s.thumbs[near]; }
        q.img.style.visibility = !q.clip && still ? '' : 'hidden';
        const x = c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height); x.scale(q.k * d, q.k * d); x.translate(-f.x, -f.y);
        const t = q.model?.timeOf(i);
        drawOverlay(x, { frame: q.track[i], address: q.track[q.s.pos.address], track: q.track, index: i, pos: q.s.pos, view: q.s.view, hand: q.s.hand, width: q.s.width, unit: 0.85 / q.k, perIn: E.legLength(q.track) / (0.491 * (q.s.heightIn || 70)),
          ...layers, skeleton: layers.skeleton || (!q.clip && !still), numbersOnly: true, guide: layers.club ? guideFor(q.s, q.track, i, q.model) : null, model: layers.club && q.model ? { back: q.model.back, down: q.model.down, own: q.model.own, t, now: q.model.at(t) } : null });
        q.show(i);
      });
      const p = Math.round(g); $('.scrub b').style.left = `${(g / 8) * 100}%`; $('.scrub').setAttribute('aria-valuetext', E.POSITION_NAMES[E.POSITIONS[p]]);
      $$('.strip button').forEach((b) => current(b, +b.dataset.k === p));
    };
    const keys = () => {
      $$('[data-layer]').forEach((b) => b.setAttribute('aria-pressed', layers[b.dataset.layer]));
      $('#ckey').innerHTML = [layers.lines && `<b style="color:${COLOR.hipline}">Pink</b>: hips at address. <b>White</b>: spine${A.s.view === 'dtl' ? `. <b style="color:${COLOR.path}">Teal</b>: hand path` : ''}.`, layers.club && `<b style="color:${COLOR.club}">Purple</b>: the model’s hands and club, sized to each golfer.${A.s.view === 'dtl' ? `${g > 3 && g < 7.5 ? ` <b style="color:${COLOR.path}">Teal band</b>: a good way down from each golfer’s own top. The solid teal line is where their hands really went.` : ''} <b style="color:${COLOR.sky}">Blue wedge</b>: the slot. Its top edge runs from the ball through the trail shoulder.` : ''}`].filter(Boolean).join(' ');
    };
    $$('[data-layer]').forEach((b) => b.addEventListener('click', () => { layers[b.dataset.layer] = !layers[b.dataset.layer]; S.settings.write({ layers3: layers }); keys(); draw(); }));
    keys();
    const ro = new ResizeObserver(() => draw()); ro.observe($('.pair'));
    let shown = -1;
    const table = () => {
      const p = Math.round(g); if (p === shown) return; shown = p; keys();
      const name = E.POSITIONS[p], rows = CHECKS.filter((c) => c.view === A.s.view && c.position === name).map((c) => [c, ...[A, B].map((q) => q.s.results.find((r) => r.id === c.id))]).filter(([c, a, b]) => ![a, b].some((r) => r?.under) && (c.when !== 'miss' || (a && !a.quiet) || (b && !b.quiet)));
      const cell = (c, r) => (r ? `<td class="t-${r.level === 'low' ? 'unsure' : r.status}">${formatValue(c, r.value)}</td>` : '<td class="mute">No reading</td>');
      $('#table').innerHTML = `<table><thead><tr><th>${E.POSITION_NAMES[name]}</th><th>${names?.[0] || 'Earlier'}</th><th>${names?.[1] || 'Later'}</th></tr></thead><tbody>${rows.map(([c, a, b]) => `<tr><td>${c.label}<small>Target ${formatRange(c)}</small></td>${cell(c, a)}${cell(c, b)}</tr>`).join('')}</tbody></table>`;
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
    leave = () => { halt(); ro.disconnect(); A.clip?.close(); B.clip?.close(); };
    set(Math.max(0, E.POSITIONS.indexOf(position)));
    for (const q of [A, B]) if (q.blob) try { const c = await M.openClip(q.blob); if (!live()) return c.close(); await M.seek(c.video, q.track[spot(q, g)].t); if (!live()) return c.close(); q.clip = c; c.video.classList.remove('offstage'); q.canvas.before(c.video); draw(); } catch { /* the skeleton still shows */ }
    // The club or the ball hasn't been looked for in one of these yet: look now, then line them up again.
    for (const q of [A, B]) if (q.blob && live() && needsClub(q.s)) try {
      const got = await lookForClub(q.s, q.track, q.blob, live); if (!live()) return; if (!got) continue;
      applyFound(q.s, q.track, got);
      await S.saveSwing(q.s, null, null); if (!live()) return;
      q.model = modelFor(q.s, q.track); q.img.dataset.p = ''; shown = -1; line(); set(g);
    } catch { /* the guides fall back to an estimate */ }
  },

  // Mark an alignment stick on the setup frame, so alignment is measured against it.
  async stick({ id, all = null }, live) {
    const s = await S.getSwing(id), track = s && await S.getTrack(id), blob = s && await S.videoFor(s);
    if (!live()) return;
    if (!s || !track) return back();
    const mates = s.batch ? (await S.listSwings()).filter((q) => q.batch === s.batch && q.view === 'dtl') : [s];
    let everyone = all ?? (mates.length > 1 && s.source === 'live');
    const pts = s.stick ? [s.stick.a, s.stick.b] : [];
    let horizon = Number.isFinite(s.stick?.h) ? s.stick.h : 0.5, auto = null, pick = 0, shown = pts.length ? 'saved' : ''; // where the line on screen came from: saved, found, another, or you
    app.innerHTML = `${bar('Alignment stick')}
      <p class="lede" style="margin-top:4px">Check the dashed line sits on your stick. If not, drag its ends. A magnifier shows what’s under your finger.</p>
      <div class="stage" style="--aspect:${s.width}"><div class="box"><canvas id="pic"></canvas></div></div>
      <p class="small" id="read" role="status" style="margin-top:10px;text-align:center"></p>
      <p class="mute small" id="auto" style="text-align:center"></p>
      <div class="stack" style="margin-top:4px"><button class="second" id="find">Find it automatically</button><button class="text" id="other" hidden>Not it? Try another line</button><button class="text" id="redo">Mark it by hand</button></div>
      ${mates.length > 1 ? `<div class="choice" id="who"><button data-v="one" aria-pressed="${!everyone}">This swing</button><button data-v="all" aria-pressed="${everyone}">All ${mates.length} in this session</button></div><p class="mute small">Use all if the camera and stick didn’t move during the session.</p>` : ''}
      <div class="stack"><button class="main" id="ok" disabled>Save</button>${s.stick ? '<button class="second" id="off">Remove the stick</button>' : ''}</div>
      <p class="mute small" style="margin-top:12px">The dashed level line is the horizon, where the ground would meet the sky far away. If the phone was tilted, it won’t be across the middle: drag it to the far edge of the range.</p>`;
    const cv = $('#pic'), cx = cv.getContext('2d'), H = 1000;
    cv.height = H; cv.width = Math.round(H * s.width);
    let img = null;
    if (blob) {
      try { const clip = await M.openClip(blob); try { await M.seek(clip.video, track[s.pos.address].t); img = document.createElement('canvas'); img.width = cv.width; img.height = cv.height; img.getContext('2d').drawImage(clip.video, 0, 0, cv.width, cv.height); } finally { clip.close(); } } catch { img = null; }
    }
    if (!img && s.thumbs?.address) img = await new Promise((ok) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = s.thumbs.address; });
    if (!live()) return;
    const stick = () => (pts.length === 2 ? { a: pts[0], b: pts[1], h: horizon } : null);
    // Look for the stick and the horizon. With the video, close up at three moments, the same way as when a swing is analyzed. Otherwise in the setup picture.
    const search = async () => {
      let close = null, whole = null;
      if (blob) try { const clip = await M.openClip(blob); try { close = await M.searchForStick(clip.video, track, s.pos, { hand: s.hand, width: s.width, stopped: () => !live() }); } finally { clip.close(); } } catch { close = null; }
      if (img && !close?.stick) try {
        const k = 640 / (img.height || img.naturalHeight), small = document.createElement('canvas');
        small.height = 640; small.width = Math.round((img.width || img.naturalWidth) * k);
        const g = small.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, small.width, small.height);
        whole = findStick(g.getImageData(0, 0, small.width, small.height), { pose: { p: track[s.pos.address].p, R: E.roles(s.hand) } });
      } catch { whole = null; }
      if (!close && !whole) return null;
      const stick = close?.stick || (whole?.found ? whole.candidates[0] : null), h = close?.stick?.h ?? close?.horizon ?? whole?.horizon ?? null, runs = (c) => Number.isFinite(E.stickAim({ ...c, h: h ?? 0.5 }, { width: s.width, hand: s.hand })), same = (c, d) => Math.hypot(c.a[0] - d.a[0], c.a[1] - d.a[1]) + Math.hypot(c.b[0] - d.b[0], c.b[1] - d.b[1]) < 0.03;
      const lines = []; for (const c of [stick, ...(close?.candidates || []), ...(whole?.candidates || [])]) if (c && runs(c) && !lines.some((d) => same(c, d) || same(c, { a: d.b, b: d.a }))) lines.push(c);
      return { found: !!stick && lines[0] === stick, lines, horizon: h };
    };
    const put = (c, from) => { pts.length = 0; pts.push(c.a, c.b); shown = from; };
    const say = () => {
      $('#auto').textContent = shown === 'saved' ? (s.stick.auto ? 'This is the stick SwingLab found. If the line sits on it, there’s nothing to do.' : 'Your saved stick is shown.')
        : shown === 'found' ? 'Found your stick. Check the line sits on it.' : shown === 'another' ? 'Here’s another line it saw.' : shown === 'none' && !pts.length ? 'Couldn’t pick out the stick for sure, so tap its two ends.' : '';
      if (auto && auto.horizon === null && shown !== 'saved') $('#auto').textContent += ' Couldn’t find the horizon: drag the level dashed line to the far edge of the range.';
      $('#other').hidden = !(auto && ['found', 'another', 'none'].includes(shown) && auto.lines.some((c) => c.a !== pts[0]));
    };
    const find = async () => {
      const b = $('#find'); b.disabled = true; b.textContent = 'Looking for your stick';
      auto ||= await search(); if (!live()) return;
      b.disabled = false; b.textContent = 'Find it automatically'; pick = 0;
      if (auto?.horizon != null) horizon = auto.horizon;
      if (auto?.found) put(auto.lines[0], 'found'); else { pts.length = 0; pick = -1; shown = 'none'; }
      draw();
    };
    let dragging = -1, loupe = null; // loupe: the point being dragged, shown magnified
    const u = (px) => px / H; // canvas pixels to picture heights
    const scene = (g) => { // everything drawn over the picture: horizon, stick line, points
      g.strokeStyle = 'rgba(241,244,234,0.7)'; g.lineWidth = u(1.5); g.setLineDash([u(8), u(8)]);
      g.beginPath(); g.moveTo(0, horizon); g.lineTo(s.width, horizon); g.stroke(); g.setLineDash([]);
      g.fillStyle = 'rgba(241,244,234,0.85)'; g.beginPath(); g.roundRect(s.width - u(46), horizon - u(9), u(40), u(18), u(9)); g.fill(); // grab handle
      g.strokeStyle = '#10211f'; g.lineWidth = u(1.5); g.beginPath(); g.moveTo(s.width - u(36), horizon - u(3)); g.lineTo(s.width - u(16), horizon - u(3)); g.moveTo(s.width - u(36), horizon + u(3)); g.lineTo(s.width - u(16), horizon + u(3)); g.stroke();
      if (pts.length === 2) {
        const [n, f] = pts[0][1] >= pts[1][1] ? pts : [pts[1], pts[0]], rise = n[1] - f[1];
        if (rise > 0.015 && f[1] > horizon) { // carried on to the horizon, faintly
          const vx = n[0] + ((f[0] - n[0]) * (n[1] - horizon)) / rise;
          g.strokeStyle = 'rgba(140,200,255,0.4)'; g.lineWidth = u(1.5); g.setLineDash([u(4), u(6)]);
          g.beginPath(); g.moveTo(f[0], f[1]); g.lineTo(vx, horizon); g.stroke();
        }
        // Thin and dashed, so the real stick shows through the gaps.
        g.strokeStyle = '#8cc8ff'; g.lineWidth = u(2.5); g.setLineDash([u(10), u(7)]);
        g.beginPath(); g.moveTo(...pts[0]); g.lineTo(...pts[1]); g.stroke();
      }
      g.setLineDash([]);
      pts.forEach((q, k) => { // a small ring with a gap in the middle, so the spot underneath stays visible
        g.strokeStyle = k ? '#8cc8ff' : '#f1f4ea'; g.lineWidth = u(2.5);
        g.beginPath(); g.arc(q[0], q[1], u(11), 0, 7); g.stroke();
        g.lineWidth = u(1.2); g.beginPath();
        g.moveTo(q[0] - u(18), q[1]); g.lineTo(q[0] - u(5), q[1]); g.moveTo(q[0] + u(5), q[1]); g.lineTo(q[0] + u(18), q[1]);
        g.moveTo(q[0], q[1] - u(18)); g.lineTo(q[0], q[1] - u(5)); g.moveTo(q[0], q[1] + u(5)); g.lineTo(q[0], q[1] + u(18)); g.stroke();
      });
    };
    const draw = () => {
      cx.setTransform(1, 0, 0, 1, 0, 0); cx.fillStyle = '#050d0c'; cx.fillRect(0, 0, cv.width, cv.height);
      if (img) cx.drawImage(img, 0, 0, cv.width, cv.height);
      cx.scale(H, H); scene(cx);
      if (loupe) { // three times closer, in the top corner away from your finger
        const z = 3, R = Math.min(0.2, s.width * 0.36), cxl = loupe[0] < s.width / 2 ? s.width - R - 0.015 : R + 0.015, cyl = loupe[1] < 0.5 ? 1 - R - 0.015 : R + 0.015; // away from your finger
        cx.save(); cx.beginPath(); cx.arc(cxl, cyl, R, 0, 7); cx.clip();
        cx.fillStyle = '#050d0c'; cx.fillRect(cxl - R, cyl - R, 2 * R, 2 * R);
        cx.translate(cxl - loupe[0] * z, cyl - loupe[1] * z); cx.scale(z, z);
        if (img) cx.drawImage(img, 0, 0, s.width, 1);
        scene(cx); cx.restore();
        cx.strokeStyle = '#f1f4ea'; cx.lineWidth = u(2); cx.beginPath(); cx.arc(cxl, cyl, R, 0, 7); cx.stroke();
      }
      const a = E.stickAim(stick(), { width: s.width, hand: s.hand }); say();
      $('#read').textContent = pts.length < 2 ? (pts.length ? 'Now tap the far end.' : 'Tap the end of the stick nearest the camera.')
        : Number.isFinite(a) ? `Your stick points ${Math.abs(a) < 0.5 ? 'straight down the camera’s line' : `${Math.abs(a).toFixed(0)}° ${a > 0 ? 'left' : 'right'} of the camera’s line`}. Drag either end to fine-tune.`
        : 'Those points don’t run away from the camera. Put the near end low in the picture and the far end higher up.';
      $('#ok').disabled = !Number.isFinite(a);
    };
    draw(); if (!img && !blob) $('#find').hidden = true; else if (!pts.length) find();
    cv.style.touchAction = 'none'; // dragging a point mustn't scroll the page
    const at = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.height, (e.clientY - r.top) / r.height]; };
    let movingHorizon = false;
    cv.addEventListener('pointerdown', (e) => {
      const q = at(e), near = pts.map((p) => Math.hypot(p[0] - q[0], p[1] - q[1]));
      // Near the dashed level line, and not near a stick end: move the horizon.
      if (Math.abs(q[1] - horizon) < 0.025 && !near.some((d) => d < 0.04)) { movingHorizon = true; cv.setPointerCapture(e.pointerId); return; }
      if (pts.length < 2 && !(pts.length && near[0] < 0.04)) { pts.push(q); dragging = pts.length - 1; }
      else { dragging = near.indexOf(Math.min(...near)); if (near[dragging] > 0.07) { dragging = -1; return; } } // grab an end. A stray touch elsewhere, like trying to scroll, changes nothing
      shown = 'you'; pts[dragging] = q; loupe = q; cv.setPointerCapture(e.pointerId); draw();
    });
    cv.addEventListener('pointermove', (e) => {
      if (movingHorizon) { horizon = Math.min(0.97, Math.max(0.05, at(e)[1])); draw(); return; }
      if (dragging < 0) return; pts[dragging] = loupe = at(e); draw();
    });
    const drop = () => { dragging = -1; loupe = null; movingHorizon = false; draw(); };
    $('#find').addEventListener('click', find);
    $('#other').addEventListener('click', () => { if (!auto?.lines.length) return; pick = (pick + 1) % auto.lines.length; put(auto.lines[pick], pick === 0 && auto.found ? 'found' : 'another'); draw(); });
    cv.addEventListener('pointerup', drop); cv.addEventListener('pointercancel', drop);
    $('#redo').addEventListener('click', () => { pts.length = 0; shown = 'you'; draw(); });
    $$('#who button').forEach((b) => b.addEventListener('click', () => { everyone = b.dataset.v === 'all'; $$('#who button').forEach((k) => k.setAttribute('aria-pressed', k === b)); }));
    const apply = async (value) => {
      for (const q of everyone ? mates : [s]) {
        const tr = q.id === s.id ? track : await S.getTrack(q.id);
        if (!tr) continue;
        q.stick = value; Object.assign(q, remeasure(q, tr));
        await S.saveSwing(q, null, null);
      }
      toast(value ? `Stick saved${everyone && mates.length > 1 ? ` for ${mates.length} swings` : ''}` : 'Stick removed'); back();
    };
    $('#ok').addEventListener('click', () => apply(stick()));
    $('#off')?.addEventListener('click', () => apply(null));
  },

  async focus(arg = {}, live) {
    const every = T.counted(await S.listSwings());
    if (!live()) return;
    const club = arg.club || every[0]?.club || 'iron', f = T.focus(every, { club }), hand = every[0]?.hand || 'right';
    const when = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    const chips = `<div class="choice" style="margin-top:16px" id="fc">${Object.entries(CLUBS).map(([k, t]) => `<button data-v="${k}" aria-pressed="${k === club}">${t}</button>`).join('')}</div>`;
    let body;
    if (!f.items.length) {
      body = `<p class="lede">${f.n < 3 ? `This needs at least 3 ${CLUBS[club].toLowerCase()} swings from the last month. Analyze a few more and it fills in.` : `Nothing is missing often enough to single out in your last ${f.n} ${CLUBS[club].toLowerCase()} swings. Nice work.`}</p>`;
    } else {
      const shown = new Set();
      body = `<p class="lede">Your biggest misses in the last ${f.n} ${CLUBS[club].toLowerCase()} swings${f.n > 1 ? ` (${when(f.from)}${T.dayKey(f.from) !== T.dayKey(f.to) ? ` to ${when(f.to)}` : ''})` : ''}.</p>
      ${f.items.map((it, k) => {
        const c = checkFor(it.id, club), st = it.issues * 2 >= it.misses ? 'issue' : 'work', r = { status: st, side: it.side };
        const ds = drillsFor(c, r), fresh = ds.filter((d) => !shown.has(d.key)), again = ds.filter((d) => shown.has(d.key));
        ds.forEach((d) => shown.add(d.key));
        return `<section class="miss">
          <h2 style="margin-top:2px">${k + 1}. ${checkTitle(c)}</h2>
          <p><strong class="t-${st}">Missed in ${it.misses} of ${it.n} ${VIEW[c.view].toLowerCase()} swings</strong></p>
          <p class="mute">Usually ${formatValue(c, it.typical)}${direction(c, it.typical) ? ` ${direction(c, it.typical)}` : ''}, target ${formatRange(c)}</p>
          ${gauge(c, { value: it.typical, status: st, level: 'medium' })}
          ${it.trend ? `<p class="small ${it.trend === 'better' ? 't-good' : 't-work'}" style="margin-top:4px">${it.trend === 'better' ? 'Missing less often in your newer swings.' : 'Missing more often in your newer swings.'}</p>` : ''}
          <p style="margin-top:8px">${verdict(c, r)}</p>
          ${fresh.map((d, n) => { const body = `${drillSVG(d.key, hand)}<p class="mute">${d.how}</p>`; return n ? `<details class="keybox drill"><summary>Another drill: ${lower(d.name)}</summary>${body}</details>` : `<div class="drill"><h3>${d.name}</h3>${body}</div>`; }).join('')}
          ${again.length ? `<p class="mute small" style="margin-top:8px">Also helps: ${again.map((d) => d.name).join(', ')}, above.</p>` : ''}
          <button class="second" style="margin-top:12px" data-go="drill" data-arg='${JSON.stringify({ id: it.id, side: it.side, club })}'>Practice it with a streak</button>
          <button class="text" data-ex="${it.example}" data-check="${it.id}" data-pos="${c.position}">See it in your latest swing</button>
        </section>`;
      }).join('')}
      <p class="mute small" style="margin-top:16px">Ranked by how often you miss, by how much, and how much it matters. When two are close, the earlier one in the swing comes first, since it often causes later ones. Only readings SwingLab was reasonably sure of are counted. Some targets are coaching guidelines rather than tour data; tap a check in any swing to see which.</p>`;
    }
    app.innerHTML = `${bar('')}<h1>What to work on</h1>${chips}${body}`;
    $$('#fc button').forEach((b) => b.addEventListener('click', () => go('focus', { club: b.dataset.v }, { keep: false })));
    $$('[data-ex]').forEach((b) => b.addEventListener('click', () => go('timeline', { id: b.dataset.ex, position: b.dataset.pos, check: b.dataset.check })));
  },

  // What differs between the shots you tagged good and the ones you tagged bad.
  async shots({ view = 'dtl', club = 'iron' } = {}, live) {
    const every = T.counted(await S.listSwings());
    if (!live()) return;
    const d = T.shotDifferences(every, { view, club }), need = T.SHOTS_NEEDED;
    const what = `${VIEW[view].toLowerCase()} ${CLUBS[club].toLowerCase()} swings`;
    app.innerHTML = `${bar()}<h1>Good shots vs. bad shots</h1>
      <div class="choice" style="margin-top:16px" id="sc">${Object.entries(CLUBS).map(([k, t]) => `<button data-v="${k}" aria-pressed="${k === club}">${t}</button>`).join('')}</div>
      <div class="choice" id="sv">${[['face', 'Face-on'], ['dtl', 'Down the line']].map(([v, t]) => `<button data-v="${v}" aria-pressed="${v === view}">${t}</button>`).join('')}</div>
      <p style="margin-top:16px"><strong>${d.good} good, ${d.bad} bad</strong> <span class="mute">tagged so far</span></p>
      ${!d.enough ? `<p class="lede">Too early to compare. This needs at least ${need} good and ${need} bad ${what}, because a few swings can differ by luck. Tag shots on each swing’s results, in a session’s list, or in hands-free mode.</p>`
    : !d.compared ? `<p class="lede">You’ve tagged enough shots, but no reading was clear in ${need} of each. Filming closer usually fixes that.</p>`
    : !d.items.length ? '<p class="lede">No reading differs by more than your normal swing-to-swing variation. What separates these shots may be something SwingLab can’t see, like the clubface.</p>'
    : `<p class="lede">These readings were different on your good shots, by more than they normally vary.</p>
        <table style="margin-top:12px"><thead><tr><th>Typical reading</th><th>Good</th><th>Bad</th></tr></thead><tbody>${d.items.map((it) => { const c = checkFor(it.id, club); return `<tr><td>${checkTitle(c)}<small>Target ${formatRange(c)}. ${it.nGood} good, ${it.nBad} bad</small></td><td>${formatValue(c, it.good)}</td><td>${formatValue(c, it.bad)}</td></tr>`; }).join('')}</tbody></table>
        <p class="mute small" style="margin-top:12px">A difference isn’t proof of a cause. It can also come from filming on different days or from a different spot.</p>`}
      <p class="mute small" style="margin-top:16px">Only readings SwingLab was reasonably sure of are compared. Alignment is compared only between swings with a marked stick.</p>`;
    $$('#sc button').forEach((b) => b.addEventListener('click', () => go('shots', { view, club: b.dataset.v }, { keep: false })));
    $$('#sv button').forEach((b) => b.addEventListener('click', () => go('shots', { view: b.dataset.v, club }, { keep: false })));
  },

  async trends(arg = {}, live) {
    let { view = null, metric = null, span = 90, club = null } = arg;
    const every = T.counted(await S.listSwings());
    if (!live()) return;
    club ||= every[0]?.club || 'iron';
    const all = T.ofClub(every, club); // irons and driver have different targets, so they're tracked apart
    view ||= all[0]?.view || every[0]?.view || 'face';
    const since = span ? Date.now() - span * 864e5 : 0, mine = all.filter((s) => s.view === view), inSpan = mine.filter((s) => s.date >= since);
    const days = new Set(mine.map((s) => T.dayKey(s.date))).size;
    const head = `<h1>Trends</h1>
      <div class="picks"><div class="choice" id="tc">${Object.entries(CLUBS).map(([k, t]) => `<button data-v="${k}" aria-pressed="${k === club}">${t}</button>`).join('')}</div>
      <div class="choice" id="tv">${[['face', 'Face-on'], ['dtl', 'Down the line']].map(([v, t]) => `<button data-v="${v}" aria-pressed="${v === view}">${t}</button>`).join('')}</div></div>
      <div class="setlist"><button class="setrow" data-go="focus" data-arg='${JSON.stringify({ club: club || 'iron' })}'>Biggest misses and drills</button><button class="setrow" data-go="shots" data-arg='${JSON.stringify({ view, club: club || 'iron' })}'>Good shots vs. bad shots</button></div>`;
    if (mine.length < 2) {
      app.innerHTML = `${head}<p class="lede">Trends need a few ${VIEW[view].toLowerCase()} swings, ideally across several days. Bulk-import a practice session to get started.</p><div class="stack"><button class="main" data-go="source" data-arg='${JSON.stringify({ view })}'>Analyze swings</button></div>`;
      $$('#tv button').forEach((b) => b.addEventListener('click', () => go('trends', { view: b.dataset.v, club }, { keep: false })));
      $$('#tc button').forEach((b) => b.addEventListener('click', () => go('trends', { view, club: b.dataset.v }, { keep: false })));
      return;
    }
    const ch = T.changes(all, view, { club }), better = ch.filter((c) => c.verdict === 'better'), worse = ch.filter((c) => c.verdict === 'worse');
    const options = CHECKS.filter((c) => c.view === view && T.readings(inSpan, c.id, false, c.id === S.settings.read().focus).length >= 2).map((c) => checkFor(c.id, club));
    const latestTop = mine[0].priorities[0];
    metric = metric && options.some((c) => c.id === metric) ? metric : (worse[0]?.id || (options.some((c) => c.id === latestTop) ? latestTop : options[0]?.id));
    const changeRow = (c) => {
      const k = checkFor(c.id, club);
      return `<li><button class="check" data-metric="${c.id}">${mark(c.verdict === 'better' ? 'good' : 'work')}<h3>${checkTitle(k)}</h3><span class="v ${c.verdict === 'better' ? 't-good' : 't-work'}">${c.verdict === 'better' ? 'Better' : 'Worse'}</span><span class="d">${formatValue(k, c.before)} → ${formatValue(k, c.now)}. Target ${formatRange(k)}.${c.steadier !== null && Math.abs(c.steadier) > 0.25 ? ` ${c.steadier > 0 ? 'More consistent' : 'Less consistent'} too.` : ''}</span><span class="d">${c.nNow} recent swings against ${c.nBefore} before</span></button></li>`;
    };
    const cons = T.consistency(inSpan, view, 4, club).filter((c) => Number.isFinite(c.score));
    const statOf = (c, v) => { const off = T.offTarget(c, v); return off === 0 ? 'good' : off <= c.margin ? 'work' : 'issue'; };
    // Latest reading of each check, misses first, in swing order within each list.
    const latest = options.map((c) => { const dd = T.byDay(T.readings(inSpan, c.id, false, true)), last = dd[dd.length - 1]; return { c, dd, last, st: statOf(c, last.median) }; });
    const trow = ({ c, dd, last, st }) => `<li><button class="trow" data-metric="${c.id}" aria-expanded="false"><span><strong>${c.label}</strong><small>${E.POSITION_NAMES[c.position]}</small></span>${dd.length > 1 ? spark(dd, c, st) : gauge(c, { value: last.median, status: st, level: 'medium' })}<span class="v t-${st}">${formatValue(c, last.median)}</span></button><div class="tchart" hidden></div></li>`;
    const rowsOff = latest.filter((q) => q.st !== 'good').map(trow).join(''), fine = latest.filter((q) => q.st === 'good' && q.c.when !== 'miss'), rowsOn = fine.map(trow).join('');
    const tempoDays = T.tempoByDay(inSpan), speedDays = T.byDay(inSpan.filter((s) => s.tempo?.handMph).map((s) => ({ date: s.date, value: s.tempo.handMph })));
    app.innerHTML = `${head}
      <p class="mute small">${mine.length} swings over ${days} ${days === 1 ? 'day' : 'days'}. Only readings SwingLab is reasonably sure of are counted.</p>
      <h2>What’s changing</h2>
      ${ch.length ? `${better.length || worse.length ? `<ul class="rows">${[...worse, ...better].slice(0, 6).map(changeRow).join('')}</ul>` : ''}
        <p class="mute small" style="margin-top:10px">Your last 7 days of practice compared with the month before.${ch.filter((c) => c.verdict === 'steady').length ? ` ${ch.filter((c) => c.verdict === 'steady').length} other checks are holding steady.` : ''}</p>`
    : '<p class="mute">This needs at least 3 swings in your last 7 days of practice and 3 in the month before. Keep going and it fills in.</p>'}
      <h2>Over time</h2>
      <div class="choice" id="span">${[[30, '30 days'], [90, '90 days'], [0, 'All']].map(([v, t]) => `<button data-v="${v}" aria-pressed="${v === span}">${t}</button>`).join('')}</div>
      ${options.length ? `<p class="mute small">${days > 1 ? 'The line is your daily typical reading, the shaded band is the target, and the dot is your latest day.' : 'The bar is the target range and the marker is your typical reading. Practice on another day and trend lines appear.'} Tap a row for the full chart.</p>
        ${rowsOff ? `<h3 class="tgroup">Off target</h3><ul class="trows">${rowsOff}</ul>` : ''}
        ${rowsOn ? `<details class="keybox adv onlist" ${rowsOff ? '' : 'open'}><summary>On target, ${fine.length}</summary><ul class="trows">${rowsOn}</ul></details>` : ''}`
    : '<p class="mute">Not enough confident readings in this period yet.</p>'}
      ${tempoDays.length ? `<h2>Tempo</h2>${dayChart(tempoDays, { band: [2.7, 5.1], fmt: (v) => `${v.toFixed(1)}:1`, label: 'Tempo' })}<p class="mute small">${tempoDays.length > 1 ? 'Shaded: the range most tour players fall in.' : 'Most tour players are between 2.7 and 5.1 to 1.'} Consistency matters more than the number.</p>` : ''}
      ${speedDays.length ? `<h2>Hand speed</h2>${dayChart(speedDays, { fmt: (v) => `${Math.round(v)} mph`, label: 'Hand speed' })}<p class="mute small">From slo-mo clips only. Hands, not the clubhead.</p>` : ''}
      ${cons.length >= 4 ? `<h2>Most and least consistent</h2><p class="mute small">How much each reading moves from swing to swing, compared with how much room its target allows.</p>
        <table style="margin-top:8px"><tbody>${[...cons.slice(0, 2), ...cons.slice(-2).reverse()].map((c, i) => `<tr><td>${checkById[c.id].label}<small>${E.POSITION_NAMES[checkById[c.id].position]}</small></td><td class="${i < 2 ? 't-good' : 't-work'}">${i < 2 ? 'Steady' : 'Varies'}</td></tr>`).join('')}</tbody></table>` : ''}`;
    $$('#tv button').forEach((b) => b.addEventListener('click', () => go('trends', { view: b.dataset.v, span, club }, { keep: false })));
    $$('#tc button').forEach((b) => b.addEventListener('click', () => go('trends', { view, span, club: b.dataset.v }, { keep: false })));
    $$('#span button').forEach((b) => b.addEventListener('click', () => go('trends', { view, metric, span: +b.dataset.v, club }, { keep: false })));
    // Open a measurement's full chart in place, so the list keeps its scroll position.
    const open = (id, scroll = false) => {
      const row = $(`.trow[data-metric="${id}"]`); if (!row) return;
      const fold = row.closest('details'); if (fold) fold.open = true;
      const box = row.nextElementSibling, opening = row.getAttribute('aria-expanded') !== 'true';
      $$('.trow[aria-expanded="true"]').forEach((r) => { r.setAttribute('aria-expanded', 'false'); r.nextElementSibling.hidden = true; });
      if (!opening) return;
      const c = checkFor(id, club), dd = T.byDay(T.readings(inSpan, id, false, true));
      box.innerHTML = `${dayChart(dd, { band: c.range[1] === 180 ? [c.range[0], 180] : c.range, fmt: (v) => formatValue(c, v), label: c.label, status: (v) => statOf(c, v) })}
        <p class="mute small">${dd.length > 1 ? `Each dot is a day’s typical reading, with a bar for how much it varied. Shaded: the target, ${formatRange(c)}.` : `Target ${formatRange(c)}. The chart starts with your second day.`}</p>`;
      box.hidden = false; row.setAttribute('aria-expanded', 'true');
      if (scroll) row.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    $$('.trow').forEach((b) => b.addEventListener('click', () => open(b.dataset.metric)));
    $$('button.check[data-metric]').forEach((b) => b.addEventListener('click', () => open(b.dataset.metric, true)));
    if (metric && arg?.metric) open(metric, true);
  },

  async settings({ advanced = false } = {}, live) {
    const s = S.settings.read(), [mb, swings, heavy] = await Promise.all([S.space(), S.listSwings(), Pose.heavyReady()]);
    if (!live()) return;
    const high = s.accuracy !== 'standard' && heavy;
    const toggle = (key, on, name, about) => `<button class="setrow switch" role="switch" data-set="${key}" aria-checked="${on}"><span>${name}<small>${about}</small></span><i></i></button>`;
    app.innerHTML = `<h1>Settings</h1>${profile(s)}
      <h2>Voice and sound</h2>
      <div class="setlist">${M.voice.supported ? `${toggle('voice', s.voice !== false, 'Voice', 'On the live camera, says what’s clearly off in your setup and after each swing')}
        ${toggle('framing', s.framing !== false, 'Help getting in the picture', 'Before your first swing, says if your head or feet are out of view or you’re too far away')}
        ${toggle('tilt', s.tilt === true, 'Phone tilt', 'Says if the phone is leaning. iOS asks for motion access when you open the camera')}
        ${toggle('voiceBody', s.voiceBody === true, 'Hip and posture calls', 'Early extension and lost posture, down the line. The tracking may be biased here, so check a tour player’s swing isn’t flagged for them first')}
        ${toggle('voiceNew', s.voiceNew === true, 'New checks', 'Club at P2, hands lifting, hands in the slot and hands past your chest. Shown but not spoken until you turn this on. Check a tour player’s swing first')}` : '<p class="small">This browser can’t speak, so you’ll hear chimes only.</p>'}
        ${toggle('sound', s.sound !== false, 'Chime', 'When an analysis finishes. Take the phone off silent to hear it')}</div>
      ${M.voice.supported ? `<p style="margin-top:16px">Misses to say after a swing</p><div class="choice" id="vn"><button data-v="off" aria-pressed="${!s.voiceOne}">Up to 3</button><button data-v="on" aria-pressed="${!!s.voiceOne}">Just the biggest</button></div>
        <p style="margin-top:16px">Speed</p><div class="choice" data-pick="voiceRate">${Object.entries(RATES).map(([k, [t]]) => `<button data-v="${k}" aria-pressed="${k === (s.voiceRate || 'normal')}">${t}</button>`).join('')}</div>
        <p style="margin-top:16px">Volume, compared with your phone’s</p><div class="choice" data-pick="voiceVolume">${Object.entries(VOLUMES).map(([k, [t]]) => `<button data-v="${k}" aria-pressed="${k === (s.voiceVolume || 'full')}">${t}</button>`).join('')}</div>
        <details class="keybox adv"><summary>What gets called out</summary><p class="mute small">Turn off a topic to keep it quiet. It’s still measured and shown.</p><div class="setlist">${Object.entries(TOPICS).map(([k, [t]]) => `<button class="setrow switch" role="switch" data-topic="${k}" aria-checked="${!(s.mute || []).includes(k)}"><span>${t}</span><i></i></button>`).join('')}</div></details>` : ''}
      <div class="pairs">${M.voice.supported ? '<button class="second" id="vtest">Test the voice</button>' : ''}<button class="second" id="test">Test the chime</button></div>
      <h2>Screen</h2><div class="setlist">${toggle('outdoor', s.outdoor === true, 'Outdoor mode', 'Black background, brighter colors and bigger buttons for bright sun')}</div>
      <h2>Your swings</h2><p class="mute">${swings.length} ${swings.length === 1 ? 'swing' : 'swings'} on this phone${mb ? `, using about ${mb < 1000 ? `${Math.round(mb)} MB` : `${(mb / 1000).toFixed(1)} GB`}` : ''}. Deleting the SwingLab icon deletes them too, so save a backup now and then.</p>
      <p style="margin-top:16px">Keep videos for</p><div class="choice" id="keepv">${[[15, 'Latest 15'], [50, 'Latest 50'], ['all', 'All swings']].map(([v, t]) => `<button data-v="${v}" aria-pressed="${String(s.keepVideos ?? 'all') === String(v)}">${t}</button>`).join('')}</div><p class="mute small">Older swings keep their results, trends and key pictures. Your best swing and tour players always keep their video.</p>
      <div class="setlist" style="margin-top:12px"><button class="setrow" id="save" ${swings.length ? '' : 'disabled'}>Save a backup</button><label class="setrow">Restore a backup<input type="file" id="load"></label><button class="setrow" data-go="cleanup" ${swings.length ? '' : 'disabled'}>Free up space</button><button class="setrow" data-go="tour" data-arg='{"view":"dtl"}'>Add a tour player video</button></div>
      <details class="keybox adv"><summary>What SwingLab can’t see</summary><p class="mute">It tracks your body, not the club or ball. The one exception is the takeaway, down the line, where it looks for your shaft pointing too far inside or outside. It won’t report clubface, club path, shaft lean, wrist angles, ball flight or ground pressure. Turn angles are estimates, and impact is worked out from your hands. Treat it as a second pair of eyes, not a replacement for a coach.</p></details>
      <details class="keybox adv"><summary>Privacy</summary><p class="mute">Videos and results never leave this phone. The only thing SwingLab ever downloads is the app and its pose model.</p></details>
      <details class="keybox adv" id="adv" ${advanced ? 'open' : ''}><summary>Advanced</summary>
      <h2>Tracking accuracy</h2><p class="mute">High accuracy uses a larger tracking model and reads every frame of the swing. It’s better at finding your joints when you’re small in the picture or partly hidden. Analysis takes about twice as long.</p>
      <div class="choice" id="acc" style="margin-top:12px"><button data-v="high" aria-pressed="${high}">High accuracy</button><button data-v="standard" aria-pressed="${!high}">Standard</button></div>
      <p class="mute small" id="accnote" role="status">${heavy ? (high ? 'Recommended. The high-accuracy model is on this phone.' : 'The high-accuracy model is on this phone, ready when you want it.') : `High accuracy needs a one-time ${Pose.HEAVY_MB} MB download. Best on Wi-Fi.`}</p>
      <div class="meter" id="accbar" hidden><i></i></div>
      <h2>Help improve detection</h2><p class="mute">Shares the joint positions SwingLab found in each swing, plus its results, but no videos. Attach the file in your chat with Claude to tune detection on your real swings.</p>
      <div class="stack" style="margin-top:14px"><button class="second" id="data" ${swings.length ? '' : 'disabled'}>Share swing data</button></div>
      <h2>Phone check</h2><p class="mute">Tests what your camera and videos can really do in SwingLab. Run it once, on your phone.</p><div class="stack" style="margin-top:14px"><button class="second" data-go="check">Run the phone check</button></div>
      </details>
      <p class="mute small" style="margin-top:24px">Version ${VERSION}</p><button class="text" id="update">Check for an app update</button>`;
    wireProfile();
    $$('#acc button').forEach((b) => b.addEventListener('click', async () => {
      const want = b.dataset.v, note = $('#accnote');
      S.settings.write({ accuracyAsked: true });
      if (want === 'standard') { S.settings.write({ accuracy: 'standard' }); $$('#acc button').forEach((k) => k.setAttribute('aria-pressed', k === b)); note.textContent = 'Standard tracking. Faster, a little less reliable.'; return; }
      if (!(await Pose.heavyReady())) {
        $$('#acc button').forEach((k) => (k.disabled = true)); $('#accbar').hidden = false;
        try {
          await Pose.downloadHeavy((f) => { $('#accbar i').style.width = `${f * 100}%`; note.textContent = `Downloading the high-accuracy model: ${Math.round(f * 100)}%`; });
        } catch (e) {
          $$('#acc button').forEach((k) => (k.disabled = false)); $('#accbar').hidden = true;
          note.textContent = `The download didn’t finish (${e.message}). Check your connection and try again.`; return;
        }
        $$('#acc button').forEach((k) => (k.disabled = false)); $('#accbar').hidden = true;
      }
      S.settings.write({ accuracy: 'high' }); $$('#acc button').forEach((k) => k.setAttribute('aria-pressed', k === b));
      note.textContent = 'High accuracy is on for new analyses.';
    }));
    $$('[data-set]').forEach((b) => b.addEventListener('click', () => {
      const key = b.dataset.set, on = b.getAttribute('aria-checked') !== 'true';
      S.settings.write({ [key]: on }); b.setAttribute('aria-checked', on);
      if (key === 'voice' && !on) M.voice.stop();
      if (key === 'outdoor') applyPrefs();
      if (key === 'tilt' && on) window.DeviceMotionEvent?.requestPermission?.().then((a) => { if (a !== 'granted') toast('Motion access is off, so tilt can’t be checked'); }).catch(() => {});
      if (key === 'sound' && on) { M.unlockSound(); sound.done(); }
    }));
    $$('[data-topic]').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.topic, on = b.getAttribute('aria-checked') !== 'true', now = S.settings.read().mute || [];
      S.settings.write({ mute: on ? now.filter((q) => q !== k) : [...now, k] }); b.setAttribute('aria-checked', on);
    }));
    $$('[data-pick] button').forEach((b) => b.addEventListener('click', () => {
      const box = b.closest('[data-pick]'); S.settings.write({ [box.dataset.pick]: b.dataset.v }); applyPrefs();
      $$('button', box).forEach((k) => k.setAttribute('aria-pressed', k === b)); M.voice.say('Drop to your pocket');
    }));
    $$('#keepv button').forEach((b) => b.addEventListener('click', async () => {
      const v = b.dataset.v === 'all' ? 'all' : +b.dataset.v, apply = async () => { S.settings.write({ keepVideos: v }); const n = await S.tidyVideos().catch(() => 0); closeSheet(); await go('settings', {}, { keep: false, y: scrollY }); if (n) toast(`${n} older ${n === 1 ? 'video' : 'videos'} deleted`); };
      const n = v === 'all' ? 0 : S.pickExtraVideos(swings, await S.videoKeys(), v).length; if (!n) return apply();
      openSheet(`<h1>Delete ${n} older ${n === 1 ? 'video' : 'videos'}?</h1><p class="lede">Only your latest ${v} swings will keep a video from now on. This can’t be undone. Results, trends and key pictures are kept.</p><div class="stack"><button class="main" id="yes">Delete ${n === 1 ? 'it' : 'them'}</button><button class="second" data-close>Cancel</button></div>`);
      $('#yes', sheet).addEventListener('click', apply);
    }));
    $$('#vn button').forEach((b) => b.addEventListener('click', () => { S.settings.write({ voiceOne: b.dataset.v === 'on' }); $$('#vn button').forEach((k) => k.setAttribute('aria-pressed', k === b)); }));
    $('#vtest')?.addEventListener('click', async () => { if (!(await M.voice.say('Drop to your pocket'))) toast('The voice didn’t play. Check the silent switch and volume, then try again'); });
    if (advanced) $('#adv').scrollIntoView();
    $('#test').addEventListener('click', () => { M.unlockSound(); M.tone(660, 880, 1320); toast('If you heard nothing, check the silent switch and volume'); });
    $('#data').addEventListener('click', async (e) => {
      const b = e.currentTarget; b.disabled = true; b.textContent = 'Preparing';
      try {
        const file = await S.makeDataExport(VERSION);
        b.disabled = false; b.textContent = `Share it (${Math.max(1, Math.round(file.size / 1e5) / 10)} MB)`;
        b.onclick = async (ev) => { ev.stopImmediatePropagation(); await shareFile(file, 'Swing data shared'); };
      } catch (err) { b.disabled = false; b.textContent = 'Share swing data'; toast(`That didn’t work. ${err.message}`); }
    }, { once: true });
    wireBackup($('#save'));
    $('#load').addEventListener('change', async (e) => { const f = e.target.files[0]; if (!f) return; toast('Restoring'); try { const { total, added } = await S.readBackup(f); S.settings.write({ measuredWith: null }); toast(added ? `${added} ${added === 1 ? 'swing' : 'swings'} restored` : `All ${total} swings were already here`); go('settings', {}, { keep: false }); } catch (err) { toast(err.message); } });
    $('#update').addEventListener('click', async () => {
      const reg = await navigator.serviceWorker?.getRegistration(); if (!reg) return location.reload();
      try { await reg.update(); } catch { return toast('No connection, so it couldn’t check'); }
      if (reg.installing || reg.waiting) { toast('Updating'); setTimeout(() => location.reload(), 2500); } else toast('You have the latest version');
    });
  },

  // Practice one check: its drill, then swings that count how many in a row are on target.
  async drill({ id, side, club = null }) {
    const s = S.settings.read(), c = checkFor(id, club || s.club || 'iron'), ds = side === 'low' ? c.lowDrills : c.highDrills, best = s.streaks?.[id] || 0;
    const fast = ['transition', 'downswing', 'impact', 'follow'].includes(c.position);
    app.innerHTML = `${bar('Practice')}<h1>${checkTitle(c)}</h1>
      <p class="lede">Hit shots and see how many in a row you can keep on target: ${formatRange(c)}.</p>
      <p style="margin-top:16px">${best ? `<strong style="font-size:34px">${best}</strong> <span class="mute">in a row is your best</span>` : '<span class="mute">No streak yet.</span>'}</p>
      <div class="stack"><button class="main" id="start">Start, ${VIEW[c.view].toLowerCase()}</button></div>
      <h2>The drill</h2>${(ds || []).map((d, n) => { const body = `${drillSVG(d.key, s.hand)}<p class="mute">${d.how}</p>`; return n ? `<details class="keybox drill"><summary>Another drill: ${lower(d.name)}</summary>${body}</details>` : `<div class="drill"><h3>${d.name}</h3>${body}</div>`; }).join('')}
      <h2>How it counts</h2><p class="mute">Rehearse the drill between shots, then make a full swing for the camera. A clear hit adds one and a clear miss starts you over. If SwingLab isn’t sure, or it’s just over the line, your streak stays where it is.</p>
      ${fast ? '<p class="mute small" style="margin-top:10px">This check is in the fast part of the swing, so the live camera will be unsure more often. Fill the picture as much as you can.</p>' : ''}
      <p class="mute small" style="margin-top:10px">Drill swings are saved as a session but stay out of Trends.</p>`;
    $('#start').addEventListener('click', () => { S.settings.write({ club: club || s.club || 'iron' }); go('live', { view: c.view, drill: { id, side } }, { keep: false }); });
  },

  // Bring in a tour player's swing: to compare with, and to check that the readings hold up.
  async tour({ view = 'dtl' } = {}) {
    const s = S.settings.read(), who = { hand: s.hand, heightIn: 72 };
    let v = view;
    app.innerHTML = `${bar()}<h1>Add a tour player video</h1>
      <p class="lede">Use it side by side with your swings. It’s also the best test of SwingLab: a check that flags a good tour swing shouldn’t be trusted much on yours.</p>
      <p style="margin-top:18px">Camera angle</p><div class="choice" id="tvw">${Object.entries(VIEW).map(([k, t]) => `<button data-v="${k}" aria-pressed="${k === v}">${t}</button>`).join('')}</div>
      <p style="margin-top:14px">They swing</p><div class="choice" id="th">${[['right', 'Right-handed'], ['left', 'Left-handed']].map(([k, t]) => `<button data-v="${k}" aria-pressed="${k === who.hand}">${t}</button>`).join('')}</div>
      <p class="field"><label for="tt">Their height</label><select id="tt">${[...Array(19).keys()].map((i) => i + 62).map((h) => `<option value="${h}" ${h === who.heightIn ? 'selected' : ''}>${Math.floor(h / 12)} ft ${h % 12} in</option>`).join('')}</select></p>
      <div class="stack"><label class="main">${icon('film')}Choose the video<input type="file" accept="video/*" id="file"></label></div>
      <h2>Pick a good one</h2><ul class="plain"><li>Whole body in view, head to feet, for the whole swing</li><li>Filmed straight down the line or straight face-on, from a camera that doesn’t move</li><li>No cuts, text or lines drawn over the player</li><li>${CLUBS[s.club || 'iron']}, to match the club you’ve picked</li></ul>
      <p class="mute small" style="margin-top:14px">It stays on your phone and out of your Trends.</p>`;
    const choose = (box, f) => $$(`${box} button`).forEach((b) => b.addEventListener('click', () => { f(b.dataset.v); $$(`${box} button`).forEach((k) => k.setAttribute('aria-pressed', k === b)); }));
    choose('#tvw', (k) => { v = k; }); choose('#th', (k) => { who.hand = k; });
    $('#file').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) go('trim', { view: v, file: f, tour: { ...who, heightIn: +$('#tt').value } }); });
  },

  // Delete old videos, keep everything worked out from them.
  async cleanup({ days = 30, shrink = false } = {}, live) {
    app.innerHTML = `${bar('Free up space')}<p class="mute">Adding up your videos</p>`;
    const [swings, videos] = await Promise.all([S.listSwings(), S.listVideos()]), big = await M.canShrink() ? await S.bigVideos(swings) : null;
    if (!live()) return;
    const mb = (b) => (b < 1e6 && b ? 'under 1 MB' : b < 1e9 ? `${Math.round(b / 1e6)} MB` : `${(b / 1e9).toFixed(1)} GB`), all = videos.reduce((n, v) => n + v.size, 0);
    const AGES = [[14, '2 weeks'], [30, '1 month'], [90, '3 months']], plan = S.pickOldVideos(swings, videos, days), age = AGES.find((a) => a[0] === days)[1];
    const count = `${plan.keys.length} ${plan.keys.length === 1 ? 'video' : 'videos'}`;
    app.innerHTML = `${bar()}<h1>Free up space</h1>
      <p class="lede">Your videos take up ${mb(all)}.</p>
      ${!big ? '' : big.length ? `<div class="card"><h3>Shrink ${big.length} ${big.length === 1 ? 'swing' : 'swings'}</h3><p class="mute small" id="shr" role="status">Keeps just the swing from each video, in a much smaller file. You can still play them and everything else stays the same. New swings are already saved this way.</p><div class="meter" id="shm" hidden><i></i></div><div class="stack"><button class="main" id="shrink">Shrink them</button></div></div>` : '<p class="mute small" style="margin-top:10px">Every swing is already saved as a small video.</p>'}
      <h2>Or delete old videos</h2><p class="mute">Keeps the results, key frames, skeleton and trends. You lose video playback for those swings.</p>
      <p style="margin-top:14px">Analyzed more than this long ago</p><div class="choice" id="age">${AGES.map(([d, t]) => `<button data-v="${d}" aria-pressed="${d === days}">${t}</button>`).join('')}</div>
      <p style="margin-top:18px">${plan.keys.length ? `<strong style="font-size:24px">Frees ${mb(plan.bytes)}</strong><br><span class="mute">${count}, covering ${plan.swings} ${plan.swings === 1 ? 'swing' : 'swings'}.</span>` : `<span class="mute">No videos were analyzed more than ${age} ago.</span>`}</p>
      <div class="stack"><button class="second" id="wipe" ${plan.keys.length ? '' : 'disabled'}>Delete ${plan.keys.length ? count : 'videos'}</button><button class="second" data-go="settings">Back to Settings</button></div>
      <p class="mute small" style="margin-top:14px">Want to keep the videos somewhere? Save a backup in Settings first.</p>`;
    let going = false;
    $('#shrink')?.addEventListener('click', async (e) => {
      const b = e.currentTarget, note = $('#shr'); if (going) { going = false; b.disabled = true; b.textContent = 'Stopping'; return; }
      going = true; b.textContent = 'Stop'; $('#shm').hidden = false; const release = keepAwake(); leave = () => { going = false; release(); };
      let done = 0, failed = 0;
      for (const s of big) {
        if (!going || !live()) break;
        note.textContent = `Shrinking ${done + failed + 1} of ${big.length}. Keep SwingLab open. You can stop and carry on later.`; $('#shm i').style.width = `${((done + failed) / big.length) * 100}%`;
        try {
          const [now, track, blob] = await Promise.all([S.getSwing(s.id), S.getTrack(s.id), S.videoFor(s)]);
          if (!now || !track || !blob) { failed++; continue; }
          const got = await M.shrink(blob, track, { stopped: () => !going || !live() }); if (!going || !live()) break;
          if (got) { await S.keepSmall(now, got.track, got.video); done++; } else { if (!now.videoId) await S.patchSwings([s.id], { small: true }); failed++; } // already small, or this phone can't: left as it was
        } catch { failed++; }
      }
      release(); going = false; if (!live()) return;
      const after = (await S.listVideos()).reduce((n, v) => n + v.size, 0); if (!live()) return;
      await go('cleanup', { days }, { keep: false }); toast(done ? `Freed ${mb(Math.max(0, all - after))}` : 'Those videos couldn’t be made smaller');
    });
    if (shrink) $('#shrink')?.click();
    $$('#age button').forEach((b) => b.addEventListener('click', () => go('cleanup', { days: +b.dataset.v }, { keep: false })));
    $('#wipe').addEventListener('click', () => {
      openSheet(`<h1>Delete ${count}?</h1><p class="lede">This frees ${mb(plan.bytes)} and can’t be undone. Results and key frames for ${plan.swings === 1 ? 'the swing' : `all ${plan.swings} swings`} are kept.</p><div class="stack"><button class="main" id="yes">Delete ${count}</button><button class="second" data-close>Cancel</button></div>`);
      $('#yes', sheet).addEventListener('click', async (e) => {
        e.currentTarget.disabled = true;
        try { await S.deleteVideos(plan.keys); } catch { closeSheet(); return toast('That didn’t work. Nothing was deleted.'); }
        closeSheet(); await go('cleanup', { days }, { keep: false }); toast(`Freed ${mb(plan.bytes)}`);
      });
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
/** Everything a swing's numbers depend on, re-worked out after a position is moved or a stick is marked. */
const remeasure = (s, track) => E.measure(track, s.pos, { view: s.view, hand: s.hand, heightIn: s.heightIn, width: s.width, stick: s.stick || null, shaft: s.shaft || null, ball: s.ball || null, club: s.club || 'iron', realFps: s.realFps, quality: s.problems, corrected: s.hit?.sure && s.pos.impact === s.hit.i ? { ...s.corrected, impact: true } : s.corrected, timing: s.timing });
// Progress on a saved job: which swings in the video are finished. Kept apart from the job so the video isn't rewritten.
const jobProgress = (id) => { try { return { done: [], ...JSON.parse(localStorage.getItem(`swinglab-job-${id}`) || '{}') }; } catch { return { done: [] }; } };
const saveProgress = (id, prog) => { if (id) try { localStorage.setItem(`swinglab-job-${id}`, JSON.stringify(prog)); } catch { /* full */ } };
const dropJob = (id) => { if (!id) return; S.deleteJob(id).catch(() => {}); try { localStorage.removeItem(`swinglab-job-${id}`); } catch { /* fine */ } };
/** Which tracker to analyze with: the high-accuracy one when chosen and downloaded. */
const accuracy = async () => (S.settings.read().accuracy !== 'standard' && await Pose.heavyReady() ? 'heavy' : 'full');
/** How many of your newest swings keep their video, unless you choose otherwise. */
const KEEP = 15;
const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
function makeSwing(r, { view, source, prefs, batch = null, videoId = null, clip = null, date = Date.now(), model = 'full', warmup = false, drill = null, tour = false }) {
  return {
    id: newId(), date, view, source, hand: prefs.hand, heightIn: prefs.heightIn, width: r.width, fps: r.fps, realFps: r.realFps,
    timing: r.timing, pos: r.pos, thumbs: r.thumbs, results: r.results, statuses: r.statuses, priorities: r.priorities, tempo: r.tempo, problems: r.problems, corrected: {},
    box: E.swingBox(r.track, r.pos, r.width), detect: r.detect, batch, videoId: r.video ? null : videoId, clip: r.video ? null : clip, ...(r.video ? { small: true } : {}), took: r.took, read: r.read, stick: r.stick || null, shaft: r.shaft || null, ...(r.ball === undefined ? {} : { ball: r.ball, ...(r.ball ? { hit: r.hit ?? null } : {}) }), model, club: r.club || 'iron',
    ...(warmup || drill ? { warmup: true } : {}), ...(drill ? { drill } : {}), ...(tour ? { tour: true } : {}),
  };
}
/** Saves a swing. Returns false when only the numbers fitted. */
async function storeSwing(swing, track, video) {
  try { await S.saveSwing(swing, track, video); return true; } catch {
    await S.saveSwing(swing, track, null); return false;
  }
}
async function finishSwing(r, opts) {
  const swing = makeSwing(r, opts);
  if (!(await storeSwing(swing, r.track, opts.file))) toast('Not enough room to keep the video, so only the numbers were saved');
  go('results', { id: swing.id, fresh: true }, { keep: false });
}

/** The club hasn't been looked for on both sides, or timed when it's on line, yet. Marks you made are kept. */
const needsShaft = (s) => !s.shaft || (s.shaft.by !== 'you' && (!s.shaft.both || (s.shaft.none && !s.shaft.timed && s.view !== 'face')));
/** The same, or the ball or the moment it left hasn't been looked for. */
const needsClub = (s) => needsShaft(s) || (s.view !== 'face' && (s.ball === undefined || (s.ball && s.hit === undefined)));
/** Saves where the club was seen on a swing, moves the takeaway to where the shaft is level, and works out the numbers again. */
function applyClub(s, track, shaft, thumb) {
  s.shaft = shaft;
  const pos = E.atShaft(s.pos, shaft, track.length, shaft.by === 'you' ? {} : s.corrected);
  if (pos !== s.pos && thumb) { s.thumbs = { ...s.thumbs, takeaway: thumb }; if (s.thumbAt) delete s.thumbAt.takeaway; }
  if (shaft.by === 'you') s.corrected = { ...s.corrected, takeaway: true };
  s.pos = pos; Object.assign(s, remeasure(s, track)); s.box = E.swingBox(track, s.pos, s.width);
}
/** Puts what was found in the video on the swing: the club, the ball and the moment it left. Returns true if anything changed. */
function applyFound(s, track, [shaft, thumb, ball, hit, hitThumb]) {
  if (ball !== undefined) s.ball = ball; if (hit !== undefined) s.hit = hit;
  const pos = E.atHit(s.pos, hit, track.length, s.corrected), moved = pos.impact !== s.pos.impact; s.pos = pos;
  if (moved && hitThumb) { s.thumbs = { ...s.thumbs, impact: hitThumb }; if (s.thumbAt) delete s.thumbAt.impact; }
  if (shaft) applyClub(s, track, shaft, thumb); else if (ball || moved) { Object.assign(s, remeasure(s, track)); s.box = E.swingBox(track, s.pos, s.width); }
  return !!ball || moved || Number.isFinite(shaft?.i);
}
/** Looks for the club, the ball and when it left in a saved swing's video, whichever hasn't been. Resolves to what applyFound takes, or null. */
async function lookForClub(s, track, blob, live) {
  const c = await M.openClip(blob);
  try {
    const how = { view: s.view, hand: s.hand, heightIn: s.heightIn, stopped: () => !live() };
    const f = needsShaft(s) ? await M.findClub(c.video, track, s.pos, { ...how, slow: s.timing?.slow || 1, club: s.club || 'iron' }) : null; if (!live()) return null;
    const ball = s.view === 'face' ? undefined : s.ball ?? (await M.findBall(c.video, track, s.pos, how).catch(() => false));
    const hit = !ball ? undefined : s.hit !== undefined ? s.hit : await M.ballLeft(c.video, track, s.pos, ball, { ...how, realFps: s.realFps }).catch(() => null); if (!live()) return null;
    const to = E.atHit(s.pos, hit, track.length, s.corrected).impact;
    return f || ball !== undefined ? [f, f && Number.isFinite(f.i) ? await M.still(c.video, track[f.i].t) : null, ball, hit, to !== s.pos.impact ? await M.still(c.video, track[to].t) : null] : null;
  } finally { c.close(); }
}
const warmSwitch = (on, about) => `<button class="setrow switch" role="switch" id="warmup" aria-checked="${on}"><span>Warm-up<small>${about}</small></span><i></i></button>`;
function wireWarm(ids) {
  $('#warmup')?.addEventListener('click', async (e) => {
    const b = e.currentTarget, on = b.getAttribute('aria-checked') !== 'true';
    try { await S.patchSwings(ids, { warmup: on }); } catch { return toast('That didn’t save. Try again.'); }
    b.setAttribute('aria-checked', on); if (swingNow && ids.includes(swingNow.id)) swingNow.warmup = on;
  });
}
/** Save a backup in two taps, because iPhones only open the Share sheet straight from one. */
function wireBackup(b) {
  b?.addEventListener('click', async () => {
    b.disabled = true; b.textContent = 'Preparing the backup'; const at = Date.now();
    try {
      const file = new File([await S.makeBackup()], `SwingLab backup ${new Date().toLocaleDateString('en-CA')}.swinglab`, { type: 'application/octet-stream' });
      b.disabled = false; b.textContent = 'Choose where to save it';
      b.onclick = async (ev) => { ev.stopImmediatePropagation(); if (await shareFile(file, 'Backup saved')) S.settings.write({ backedUp: at }); };
    } catch (err) { b.disabled = false; b.textContent = 'Save a backup'; toast(`The backup failed. ${err.message}`); }
  }, { once: true });
}
/** On a tour player's swing: what was flagged, and what that says about the readings. */
function tourNote(s) {
  const sure = s.results.filter((r) => r.level !== 'low'), off = sure.filter((r) => !r.quiet && !r.shaky && r.status !== 'good').map((r) => checkFor(r.id, s.club)), aim = off.filter((c) => c.aim), real = off.filter((c) => !c.aim);
  const fresh = CHECKS.filter((c) => c.view === s.view && c.trial), seen = fresh.filter((c) => sure.some((r) => r.id === c.id)), ok = seen.length >= fresh.length - 1 && !real.some((c) => c.trial);
  return `<div class="card"><h3>${real.length ? `Flagged for ${real.length} ${real.length === 1 ? 'thing' : 'things'}` : 'Not flagged for anything'}</h3>
    <p class="mute small">${real.length ? `${real.map((c) => checkTitle(c)).join(', ')}. If this is a good swing filmed straight on, go easy on ${real.length === 1 ? 'that reading' : 'those readings'} in your own swings.` : 'That’s what you’d hope for from a good swing, so these readings look trustworthy from this angle.'}${aim.length ? ' Alignment isn’t counted, because it depends on where that camera stood.' : ''}</p>
    ${ok && S.settings.read().voiceNew !== true ? `<p class="small" style="margin-top:10px">The new checks (${seen.map((c) => lower(c.label)).join(', ')}) came out clean here.</p><div class="stack"><button class="second" id="newcalls">Say them out loud on my swings</button></div>` : ''}</div>`;
}

/** Under a hands-free swing: how your focus went, and misses that were clear but not spoken. */
function shotNotes(s, held = []) {
  const f = S.settings.read().focus, c = f && checkFor(f, s.club), r = c?.view === s.view && s.results.find((m) => m.id === f), out = [];
  if (r) out.push(r.level === 'low' ? `Focus: ${lower(c.label)} wasn’t clear` : `Focus: ${lower(c.label)} <b class="t-${r.status}">${formatValue(c, r.value)}</b>, target ${formatRange(c)}`);
  const names = [...new Map(held.map((id) => [checkById[id].family, lower(checkById[id].label)])).values()];
  if (names.length && voiceOn()) out.push(`Also missed, not spoken: ${names.join(', ')}`);
  return out.map((t) => `<p class="extra">${t}</p>`).join('');
}

/** A key frame, cropped to you instead of the whole range. shape: width over height of the space it fills. */
function pic(s, name, shape = 0.74) {
  const c = E.cropTo(s.box, shape, s.width), pc = (v) => `${(v * 100).toFixed(1)}%`;
  return `<img alt="" src="${s.thumbs[name]}" style="width:${pc(s.width / c.w)};height:${pc(1 / c.h)};left:${pc(-c.x / c.w)};top:${pc(-c.y / c.h)}">`;
}
/**
 * Draws a miss on the frame it happened in: your body, and the check's line in its result color. Uses the saved still at
 * once, then swaps in a sharp frame from the video if it's still on the phone.
 */
async function drawFaults(s, live) {
  const track = await S.getTrack(s.id); if (!live() || !track) return;
  const spots = $$('canvas[data-fault]').map((cv) => {
    const c = checkFor(cv.dataset.fault, s.club), r = s.results.find((m) => m.id === c.id);
    const at = c.position === 'transition' && c.draw === 'hand-path' ? 'downswing' : c.position; // the path is only there once the hands have come down
    return { cv, c, r, at, index: r.i ?? s.pos[at] };
  });
  const paint = ({ cv, c, r, index }, img) => {
    const W = cv.clientWidth, H = cv.clientHeight, d = Math.min(3, devicePixelRatio || 1); if (!W) return;
    cv.width = W * d; cv.height = H * d;
    const x = cv.getContext('2d'), k = E.cropTo(s.box, W / H, s.width), iw = img.videoWidth || img.naturalWidth, ih = img.videoHeight || img.naturalHeight;
    x.drawImage(img, (k.x / s.width) * iw, k.y * ih, (k.w / s.width) * iw, k.h * ih, 0, 0, cv.width, cv.height);
    x.scale(cv.height / k.h, cv.height / k.h); x.translate(-k.x, -k.y);
    drawOverlay(x, { frame: track[index], address: track[s.pos.address], track, index, pos: s.pos, view: s.view, hand: s.hand, width: k.x + k.w, unit: (k.h / H) * 0.85, perIn: E.legLength(track) / (0.491 * (s.heightIn || 70)), focus: c, status: r.status, shaft: s.shaft, plain: true });
  };
  await Promise.all(spots.map((q) => new Promise((ok) => { const im = new Image(); im.onload = () => { if (live()) paint(q, im); ok(); }; im.onerror = ok; im.src = s.thumbs[q.at]; })));
  const blob = live() && await S.videoFor(s); if (!blob || !live()) return;
  let clip; try { clip = await M.openClip(blob); for (const q of spots) { if (!live()) break; await M.seek(clip.video, track[q.index].t); if (live()) paint(q, clip.video); } } catch { /* the stills are there already */ } finally { clip?.close(); }
}

const current = (b, on) => (on ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current'));
const strip = (s, now) => `<div class="strip">${E.POSITIONS.map((p) => `<button data-pos="${p}" ${p === now ? 'aria-current="true"' : ''}><span class="pic">${pic(s, p)}${mark(s.statuses[p])}</span>${E.POSITION_NAMES[p]}</button>`).join('')}</div>`;
/** The pro to hold a swing up against: same angle, and the same club and hand when there's a choice. Newest first. */
function proFor(every, s) {
  const mine = every.filter((q) => q.tour && q.view === s.view && q.id !== s.id), fit = (q) => (q.hand === s.hand) * 2 + ((q.club || 'iron') === (s.club || 'iron'));
  return mine.sort((a, b) => fit(b) - fit(a) || b.date - a.date)[0] || null;
}
const comparePro = (s, pro, position) => go('compare', { ids: [pro.id, s.id], names: ['Pro', 'You'], position });
/** Every position twice: yours on top, the pro's (or the model golfer) below. */
const pairStrip = (s, pro) => `<div class="strip two">${E.POSITIONS.map((p) => `<button data-pos="${p}"><span class="pic">${pic(s, p)}<b>You</b>${mark(s.statuses[p])}</span><span class="pic">${pro ? pic(pro, p) : figureSVG(s.view, TRUE_TIMES[p], { hand: s.hand, box: s.view === 'face' ? '-0.75 -2.2 1.5 2.27' : `${s.hand === 'left' ? -0.8 : -0.72} -2.2 1.5 2.27` })}<b>${pro ? 'Pro' : 'Model'}</b></span>${E.POSITION_NAMES[p]}</button>`).join('')}</div>`;
/** Swings and sessions, newest first. A session's swings collapse into one row that opens its report. */
function groupedRows(list, max = Infinity) {
  const seen = new Set(), items = [];
  for (const s of list) {
    if (!s.batch) { items.push({ s }); continue; }
    if (seen.has(s.batch)) continue;
    seen.add(s.batch); items.push({ batch: s.batch, swings: list.filter((q) => q.batch === s.batch) });
  }
  return `<ul class="rows">${items.slice(0, max).map((it) => {
    if (it.s) return swingRows([it.s]).replace(/^<ul class="rows">|<\/ul>$/g, '');
    const sw = it.swings, top = T.sessionSummary(sw).top[0], first = sw[sw.length - 1];
    return `<li><button class="row" data-go="session" data-arg='${JSON.stringify({ batch: it.batch })}'><span class="pic">${pic(first, 'top')}</span><span class="grow"><strong>${first.drill ? 'Drill' : sw.every((q) => q.warmup) ? 'Warm-up' : 'Session'}, ${sw.length} ${sw.length === 1 ? 'swing' : 'swings'}</strong><span>${VIEW[first.view]}, ${when(first.date)}</span><span>${top ? `Came up most: ${lower(checkTitle(checkById[top.id]))}` : 'Nothing stood out'}</span></span>${icon('chevron')}</button></li>`;
  }).join('')}</ul>`;
}
function swingRows(list, chosen, tags = false) {
  return `<ul class="rows">${list.map((s, k) => {
    const c = checkById[s.priorities[0]], miss = c ? checkTitle(c) : 'Nothing stood out', shot = !tags && s.shot ? `, ${s.shot} shot` : '';
    // In a session every swing shares the angle and day, so its number and main miss say more.
    const text = tags ? `<strong>Swing ${k + 1}</strong><span>${miss}</span>` : `<strong>${s.tour ? 'Tour player, ' + lower(VIEW[s.view]) : VIEW[s.view]}${s.club === 'driver' ? ', driver' : ''}</strong><span>${when(s.date)}${shot}${s.warmup && !s.tour ? ', warm-up' : ''}${s.best ? ', your best' : ''}</span><span>${s.tour ? 'Side by side and checking' : miss}</span>`;
    return `<li${tags ? ' class="tagged"' : ''}><button class="row" data-id="${s.id}" ${chosen ? `aria-pressed="${chosen.includes(s.id)}"` : `data-go="results" data-arg='${JSON.stringify({ id: s.id })}'`}><span class="pic">${pic(s, 'top')}</span><span class="grow">${text}</span>${chosen || tags ? '' : icon('chevron')}</button>${tags ? shotButtons(s, 'mini') : ''}</li>`;
  }).join('')}</ul>`;
}

const profile = (s) => `<h2>You</h2>
  <div class="choice" id="hand" role="group" aria-label="I swing">${[['right', 'Right-handed'], ['left', 'Left-handed']].map(([v, t]) => `<button data-v="${v}" aria-pressed="${s.hand === v}">${t}</button>`).join('')}</div>
  <p class="field"><label for="tall">Height</label><select id="tall">${[...Array(31).keys()].map((i) => i + 54).map((h) => `<option value="${h}" ${h === s.heightIn ? 'selected' : ''}>${Math.floor(h / 12)} ft ${h % 12} in (${Math.round(h * 2.54)} cm)</option>`).join('')}</select></p>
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

/** Share sheet where there is one, a download where there isn't. iPhones need it straight from a tap. */
async function shareFile(file, done) {
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); toast(done); } catch (err) { if (err.name !== 'AbortError') toast('The file couldn’t be shared'); return false; } }
  else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); toast(done); }
  return true;
}

/** Train tracks, seen from above: the aim line, and feet, hips and shoulders against it. */
function rails(s) {
  const get = (id) => s.results.find((r) => r.id === id);
  const lines = [['d-shoulders', 'Shoulders'], ['d-hips', 'Hips'], ['d-feet', 'Feet']].map(([id, name]) => ({ name, r: get(id), c: checkFor(id, s.club) })).filter((q) => q.r);
  if (!lines.length) return '';
  const flip = s.hand === 'left' ? -1 : 1, W = 300, rowH = 40, H = 30 + lines.length * rowH;
  // Drawn as columns, target at the top: the aim line on the right, body lines to its left.
  const top = 18, bot = H - 10, aimX = W - 50;
  const col = (k) => 40 + k * 62;
  const body = lines.map((q, k) => {
    // Open points left of the target for a right-handed golfer, so the top of the line leans left.
    const deg = q.r.value, a = (-deg * Math.PI) / 180 * flip, x = col(k), half = (bot - top) / 2;
    const dx = Math.sin(a) * half, color = q.r.level === 'low' ? COLOR.unsure : COLOR[q.r.status];
    return `<path d="M${(x - dx).toFixed(1)} ${bot}L${(x + dx).toFixed(1)} ${top}" stroke="${color}" stroke-width="5" stroke-linecap="round"/>
      <text x="${x}" y="${H + 14}" text-anchor="middle" style="fill:#f1f4ea;font-weight:650">${q.name}</text>
      <text x="${x}" y="${H + 30}" text-anchor="middle" style="fill:${color}">${formatValue(q.c, q.r.value)}</text>`;
  }).join('');
  return `<svg class="trend" viewBox="0 -4 ${W} ${H + 40}" style="height:auto;margin-top:14px" role="img" aria-label="${lines.map((q) => `${q.name} ${formatValue(q.c, q.r.value)}`).join(', ')}">
    <path d="M${aimX} ${bot}L${aimX} ${top}" stroke="#8cc8ff" stroke-width="5" stroke-linecap="round"/><path d="M${aimX - 7} ${top + 9}L${aimX} ${top}L${aimX + 7} ${top + 9}" stroke="#8cc8ff" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <text x="${aimX}" y="${H + 14}" text-anchor="middle" style="fill:#8cc8ff;font-weight:650">${s.stick ? 'Your stick' : 'Aim line'}</text><text x="${aimX}" y="${H + 30}" text-anchor="middle">${s.stick ? 'marked' : 'camera line'}</text>
    ${body}</svg>`;
}

/** A tiny trend line for a list row: daily typical values, with the target band behind. */
function spark(days, c, status = 'chalk') {
  const W = 92, H = 30, vals = days.map((d) => d.median), band = c.range[1] === 180 ? [c.range[0], Math.max(...vals, c.range[0]) + 1] : c.range;
  let lo = Math.min(...vals, band[0]), hi = Math.max(...vals, band[1]);
  const pad = (hi - lo) * 0.1 || 1; lo -= pad; hi += pad;
  const y = (v) => 2 + (1 - (v - lo) / (hi - lo)) * (H - 4), x = (k) => (days.length === 1 ? W - 6 : 3 + (k / (days.length - 1)) * (W - 9));
  const last = days[days.length - 1];
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" aria-hidden="true"><rect class="band" x="0" width="${W}" y="${y(band[1]).toFixed(1)}" height="${Math.max(1, y(band[0]) - y(band[1])).toFixed(1)}" rx="2"/>
    ${days.length > 1 ? `<path d="M${days.map((d, k) => `${x(k).toFixed(1)} ${y(d.median).toFixed(1)}`).join('L')}" fill="none" stroke="${COLOR.chalk}" stroke-width="1.6" stroke-linejoin="round" opacity="0.8"/>` : ''}
    <circle cx="${x(days.length - 1).toFixed(1)}" cy="${y(last.median).toFixed(1)}" r="3.6" fill="${COLOR[status] || COLOR.chalk}" stroke="#10211f" stroke-width="1.2"/></svg>`;
}

/** A small chart of daily values: dot for the typical value, bar for the middle half. Shaded band is the target. */
function dayChart(days, { band = null, fmt = (v) => v.toFixed(1), label = '', status = () => 'chalk' } = {}) {
  if (!days.length) return '';
  if (days.length === 1) return `<p style="margin-top:10px"><strong style="font-size:22px">${esc(fmt(days[0].median))}</strong> <span class="mute">from ${days[0].n} ${days[0].n === 1 ? 'swing' : 'swings'} on one day</span></p>`;
  const W = 335, H = 180, vals = days.flatMap((d) => [d.lo, d.hi, d.median]).concat(band ? band : []);
  let lo = Math.min(...vals), hi = Math.max(...vals); if (hi - lo < 1e-6) { lo -= 1; hi += 1; } const pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
  const y = (v) => 12 + (1 - (v - lo) / (hi - lo)) * (H - 44), X = (k) => (days.length === 1 ? W / 2 - 20 : 14 + (k / (days.length - 1)) * (W - 74));
  const d0 = new Date(days[0].day), d1 = new Date(days[days.length - 1].day), dfmt = (d) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const last = days[days.length - 1];
  return `<svg class="trend" viewBox="0 0 ${W} ${H}" style="height:${H}px" role="img" aria-label="${esc(label)}: ${days.length} days, latest ${esc(fmt(last.median))}">
    ${band ? `<rect class="band" x="0" width="${W}" y="${y(Math.min(hi, band[1]))}" height="${Math.max(0, y(Math.max(lo, band[0])) - y(Math.min(hi, band[1])))}" rx="4"/>` : ''}
    ${days.length > 1 ? `<path class="path" style="opacity:0.55" d="M${days.map((d, k) => `${X(k).toFixed(1)} ${y(d.median).toFixed(1)}`).join('L')}"/>` : ''}
    ${days.map((d, k) => `${d.n > 1 ? `<path d="M${X(k).toFixed(1)} ${y(d.lo).toFixed(1)}V${y(d.hi).toFixed(1)}" stroke="${COLOR[status(d.median)] || COLOR.chalk}" stroke-width="3" stroke-linecap="round" opacity="0.6"/>` : ''}<circle cx="${X(k).toFixed(1)}" cy="${y(d.median).toFixed(1)}" r="${k === days.length - 1 ? 6 : 4.5}" fill="${COLOR[status(d.median)] || COLOR.chalk}" stroke="#10211f" stroke-width="2"/>`).join('')}
    <text x="${X(days.length - 1) + 11}" y="${y(last.median) + 4}" style="fill:#f1f4ea;font-weight:700">${esc(fmt(last.median))}</text>
    <text x="0" y="${H - 4}">${dfmt(d0)}</text>${days.length > 1 ? `<text x="${W - 60}" y="${H - 4}" text-anchor="end">${dfmt(d1)}</text>` : ''}
  </svg>`;
}

/** Run only the newest request, and never two at once. Keeps scrubbing smooth. */
function latest(fn) {
  let busy = false, next;
  const run = async (v) => { if (busy) { next = v; return; } busy = true; try { await fn(v); } catch { /* next one will do */ } busy = false; if (next !== undefined) { const n = next; next = undefined; run(n); } };
  return run;
}

// ───────────── start ─────────────
applyPrefs();
addEventListener('visibilitychange', () => { if (document.hidden && here?.name === 'live') back(); }); // iPhones stop the camera in the background
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
(async () => { go(S.settings.read().ready && (await Pose.modelReady()) ? 'home' : 'setup'); })();
