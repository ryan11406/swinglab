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
import { FINDER } from './clubfind.js';
import { swingStory, swingNarrative } from './story.js';
import { spark, swingDots, dayPlot, statusOf } from './charts.js';
import { ghostAt, stripPlace, stripFrame } from './ghost.js';
import { spokenCall, SetupWatcher, TOPICS, drillResult, drillStep, framing, phoneTilt, FramingHelp } from './coach.js';

const VERSION = '2.0.3';
// The version that last changed what's measured or its targets. Saved swings are only measured again when this moves on.
const MEASURES = '2.0.3';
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
  dots: '<g fill="currentColor" stroke="none"><circle cx="5" cy="12" r="2.2"/><circle cx="12" cy="12" r="2.2"/><circle cx="19" cy="12" r="2.2"/></g>', step: '<path d="M8 6l8 6-8 6z" fill="currentColor"/><path d="M19 6v12"/>', stepback: '<path d="M16 6l-8 6 8 6z" fill="currentColor"/><path d="M5 6v12"/>', layers: '<path d="M12 4l9 5-9 5-9-5z"/><path d="M4 13.5l8 4.5 8-4.5"/>', loop: '<path d="M4 12a8 8 0 0113.7-5.6L20 8M20 4v4h-4M20 12a8 8 0 01-13.7 5.6L4 16M4 20v-4h4"/>',
};
const icon = (n) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;
const mark = (s) => `<svg class="mark ${s}" viewBox="0 0 20 20" role="img" aria-label="${STATUS[s]}">${{
  good: '<circle cx="10" cy="10" r="9" fill="currentColor"/><path d="M6 10.4l2.8 2.8L14.2 7" fill="none" stroke="#0a1716" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  work: '<path d="M10 1.6l9 16.4H1z" fill="currentColor" stroke="currentColor" stroke-linejoin="round"/><path d="M10 7.5v5" stroke="#0a1716" stroke-width="2.2" stroke-linecap="round"/><circle cx="10" cy="15.2" r="1.2" fill="#0a1716"/>',
  issue: '<rect x="1.5" y="1.5" width="17" height="17" rx="4" fill="currentColor"/><path d="M6.8 6.8l6.4 6.4M13.2 6.8l-6.4 6.4" stroke="#0a1716" stroke-width="2.2" stroke-linecap="round"/>',
  unsure: '<circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="3 3"/>',
}[s]}</svg>`;
const confidence = (l) => { const n = { low: 1, medium: 2, high: 3 }[l]; return `<span class="conf" aria-hidden="true">${[1, 2, 3].map((i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>${l[0].toUpperCase() + l.slice(1)} confidence`; };
// Making a date formatter is slow, and long lists need hundreds of dates, so each kind is made once.
const dates = {}, dateText = (d, o) => (dates[JSON.stringify(o)] ||= new Intl.DateTimeFormat(undefined, o)).format(new Date(d));
const dayOf = (d) => { const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 864e5); return days === 0 ? 'Today' : days === 1 ? 'Yesterday' : dateText(d, { month: 'short', day: 'numeric' }); };
const when = (d) => `${dayOf(d)}, ${dateText(d, { hour: 'numeric', minute: '2-digit' })}`;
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
/** A short message at the bottom. act: { text, run } adds a button to it, like Undo, and gives you longer. */
const toast = (t, act = null) => {
  toastBox.textContent = t; toastBox.classList.toggle('acts', !!act); toastBox.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => toastBox.classList.remove('on', 'acts'), act ? 6000 : 2800);
  if (act) { const b = document.createElement('button'); b.textContent = act.text; b.addEventListener('click', () => { toastBox.classList.remove('on', 'acts'); act.run(); }, { once: true }); toastBox.append(b); }
};

/** Where a value sits against its range. */
function gauge(c, r) {
  const [lo, hi] = c.range, open = c.range[1] === 180, span = hi - lo, a = lo - Math.max(c.margin * 2.2, span * 0.4), b = open ? 180 : hi + Math.max(c.margin * 2.2, span * 0.4);
  const at = (v) => E.clamp(((v - a) / (b - a)) * 100, 1.5, 98.5);
  return `<div class="gauge t-${r.level === 'low' ? 'unsure' : r.status}" role="img" aria-label="${esc(formatValue(c, r.value))}, target ${esc(formatRange(c))}"><i style="left:${at(lo)}%;width:${at(hi) - at(lo)}%"></i><b style="left:${at(r.value)}%"></b></div>`;
}
// Measures every saved swing again from its stored joints (no video needed), once each time the measuring changes. Old and new swings
// then share the same checks and the same way of measuring, so trends compare like with like.
async function upgradeSwings() {
  if (S.settings.read().measuredWith === MEASURES) return;
  const swings = await S.listSwings();
  if (swings.length > 10) app.innerHTML = '<p class="mute" style="margin-top:40vh;text-align:center">Updating your saved swings</p>';
  for (const q of swings) {
    try { const tr = await S.getTrack(q.id); if (!tr) { const results = q.results.filter((r) => !checkById[r.id]?.retired); await S.patchSwings([q.id], { results, statuses: E.statuses(results), priorities: q.priorities.filter((p) => !checkById[p]?.retired) }); } else { Object.assign(q, remeasure(q, tr)); q.box = E.swingBox(tr, q.pos, q.width); await S.saveSwing(q, null, null); } } catch {}
  }
  S.settings.write({ measuredWith: MEASURES });
}

// ───────────── readings, and the pieces built from them ─────────────
/** The lettering for readings: narrow and heavy, like a leaderboard, so they can be big on a narrow screen. Already on every iPhone. */
const NUM = '"Avenir Next Condensed", "HelveticaNeue-CondensedBold", "Arial Narrow", "Roboto Condensed", -apple-system, system-ui, sans-serif';
const EDGE = 22; // pixels at the left edge that belong to swiping back
const PATHS = ['hand-path', 'plane']; // these follow the hands, so they're drawn on every frame
const stOf = (r) => (r.level === 'low' ? 'unsure' : r.status);
/** A value split so the number can be big and any word after it small: "3.5 in outside". */
const big = (c, v) => { const t = formatValue(c, v), m = /^(.*\S) (outside|inside|open|closed)$/.exec(t); return m ? `${m[1]}<i>${m[2]}</i>` : t; };
const reading = (c, r) => `<span class="num v t-${stOf(r)}">${big(c, r.value)}</span>`;
let swingUI = null; // the swing screen that's open: { id, show(check) }

/** Your chosen focus: your latest swings as dots against the target. */
function focusCard(real, f) {
  const swings = real.filter((q) => q.results.some((r) => r.id === f.id)).slice(0, 14).reverse(), c = checkFor(f.id, swings[swings.length - 1]?.club);
  if (!swings.length) return `<h2>Your focus</h2><p class="mute">${checkTitle(c)}. No ${VIEW[c.view].toLowerCase()} swings with this reading yet.</p>`;
  const pts = swings.map((q, k) => { const r = q.results.find((m) => m.id === f.id); return { id: q.id, n: k + 1, value: r.value, status: r.status, unsure: r.level === 'low' }; }), sure = pts.filter((p) => !p.unsure), good = sure.filter((p) => p.status === 'good').length;
  const k = T.changes(T.ofClub(real, c === checkFor(f.id, 'driver') && swings[swings.length - 1].club === 'driver' ? 'driver' : 'iron'), c.view, { club: swings[swings.length - 1].club || 'iron' }).find((q) => q.id === f.id);
  return `<h2>Your focus</h2><section class="plotcard first" data-plot="${f.id}"><button class="phead" data-go="trends" data-arg='${JSON.stringify({ view: c.view, metric: f.id, club: swings[swings.length - 1].club || 'iron' })}'><h3>${checkTitle(c)}</h3><p class="num">${good}<i>of ${sure.length} on target</i></p></button>
    ${swingDots(pts, c, { label: `${checkTitle(c)}, your last ${pts.length} swings`, numbers: false })}
    <p class="mute small">${!k || k.verdict === 'steady' ? `Your last ${pts.length} ${VIEW[c.view].toLowerCase()} swings, newest on the right.` : `<b class="${k.verdict === 'better' ? 't-good' : 't-work'}">${k.verdict === 'better' ? 'Better' : 'Worse'}.</b> Usually ${formatValue(c, k.now)} this week, ${formatValue(c, k.before)} the month before.`}</p></section>`;
}
/** One of your biggest misses as a row: how often, how far off, and where that sits against the target. */
function missRow(it, club, attrs) {
  const c = checkFor(it.id, club), st = it.issues * 2 >= it.misses ? 'issue' : 'work';
  return `<li><button class="fault" ${attrs}>${mark(st)}<strong>${checkTitle(c)}</strong><span class="num v t-${st}">${it.misses}<i>of ${it.n}</i></span>${gauge(c, { value: it.typical, status: st, level: 'medium' })}<small>Usually ${formatValue(c, it.typical)}${direction(c, it.typical) ? ` ${direction(c, it.typical)}` : ''}</small></button></li>`;
}
// Dots and days: a tap on a dot opens that swing; sliding along a chart of days reads each one out.
function wirePlots(live) {
  $$('[data-dot]').forEach((g) => { const open = () => live() && go('results', { id: g.dataset.dot, check: g.closest('[data-plot]')?.dataset.plot || null }); g.addEventListener('click', open); g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } }); });
}
/** A chart of days with a line under it that reads out the day you touch. One day on its own is just its number. */
function dayChart(days, c, fmt, label) {
  if (!days.length) return '';
  const tips = days.map((d) => `${new Date(d.day).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}: ${fmt(d.median)}, ${d.n} ${d.n === 1 ? 'swing' : 'swings'}`);
  if (days.length === 1) return `<p style="margin-top:8px"><span class="num big2">${esc(fmt(days[0].median))}</span> <span class="mute">from ${days[0].n} ${days[0].n === 1 ? 'swing' : 'swings'} on one day</span></p>`;
  return `<div class="daybox" data-tips="${esc(JSON.stringify(tips))}">${dayPlot(days, c, { fmt, label, judged: c.range[1] > c.range[0] && !!c.id })}<p class="tip small" role="status">${esc(tips[tips.length - 1])}</p></div>`;
}
function wireDays(root) {
  $$('.daybox', root).forEach((box) => {
    if (box.dataset.on) return; box.dataset.on = 1;
    const svg = $('svg', box), tips = JSON.parse(box.dataset.tips), xs = svg.dataset.x.split(' ').map(Number), W = svg.viewBox.baseVal.width;
    const at = (e) => { const b = svg.getBoundingClientRect(), x = ((e.clientX - b.left) / b.width) * W; let k = 0; xs.forEach((v, n) => { if (Math.abs(v - x) < Math.abs(xs[k] - x)) k = n; }); $('.tip', box).textContent = tips[k]; $('.at', svg).setAttribute('transform', `translate(${xs[k] - xs[xs.length - 1]} 0)`); };
    svg.addEventListener('pointerdown', (e) => { try { svg.setPointerCapture(e.pointerId); } catch { /* the finger's already up */ } at(e); }); svg.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'mouse') at(e); });
  });
}
/** A line to write down the feel you were working on. It sits beside what your body really did. */
const feelRow = (text, ask) => `<label class="feel"><span>Feel</span><input type="text" maxlength="140" enterkeyhint="done" autocomplete="off" placeholder="${esc(ask)}" value="${esc(text)}"></label>`;
function wireFeel(ids, then, key = 'note') {
  const box = $('.feel input'); if (!box) return;
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter') box.blur(); });
  box.addEventListener('change', async () => { const v = box.value.trim(); try { await S.patchSwings(ids, { [key]: v }); } catch { return toast('That didn’t save. Try again.'); } then?.(v); toast(v ? 'Feel saved' : 'Feel cleared'); });
}
/** Backswing against downswing, drawn to length. */
const tempoBar = (t) => `<div class="tempo"><p><span class="num big2">${t.ratio.toFixed(1)}</span> to 1</p>${t.level === 'low' ? '<p class="mute small"><span class="rough">Rough</span> Slo-mo clips can change speed partway through, which shifts this.</p>' : `<div class="tbar" role="img" aria-label="${t.back.toFixed(2)} seconds back, ${t.down.toFixed(2)} seconds down"><i style="flex:${t.back.toFixed(3)}">${t.back.toFixed(2)} s back</i><i style="flex:${t.down.toFixed(3)}"></i></div><p class="small" style="text-align:right">${t.down.toFixed(2)} s down</p>`}<p class="mute small">Most tour players are between 2.7 and 5.1 to 1. Being consistent matters more than the number.</p></div>`;
/** The nine positions as small pictures of you, each with its result. */
const film = (s) => E.POSITIONS.map((p) => `<button class="cell" data-pos="${p}" aria-label="${E.POSITION_NAMES[p]}: ${STATUS[s.statuses[p]]}"><span class="pic">${pic(s, p, 0.7)}</span>${mark(s.statuses[p])}</button>`).join('');
/** Deletes a swing straight away, and offers to bring it back for a few seconds. */
async function removeSwing(s, track, blob) {
  try { await S.deleteSwing(s.id); } catch { return toast('That didn’t work. Try again.'); }
  const left = s.batch && (await S.listSwings()).some((q) => q.batch === s.batch), p = trail[trail.length - 1];
  if (p && !(p.name === 'session' && !left) && !p.arg?.ids) back(); else go(left ? 'session' : 'home', left ? { batch: s.batch } : {}, { keep: false });
  toast('Swing deleted', { text: 'Undo', run: async () => { try { await S.saveSwing(s, track, blob); } catch { return toast('That didn’t work.'); } toast('It’s back'); if (['home', 'history', 'session', 'trends'].includes(here.name)) go(here.name, here.arg, { keep: false, y: scrollY }); } });
}
/** What each kind of line means, for whatever is drawn on this frame. */
function keyFor({ s, i, layers, guide, model, shown, path, pathPick, on, ghost }) {
  const keys = [], back = i > s.pos.address + 1, down = i > s.pos.top;
  if (ghost) keys.push(`<b style="color:${COLOR.ghost}">Yellow body</b>: ${ghost.long}, at the same point in the swing, made your size with the feet lined up at setup. <b style="color:${COLOR.sky}">Blue body</b>: you.`);
  if (guide?.club) keys.push(`<b style="color:#c49bff">Purple club</b>: a textbook ${s.club === 'driver' ? 'driver' : 'mid iron'}, held by the model’s hands (the dashed purple ring), grip at the ring and clubhead at the far end.${guide.note ? ` ${E.POSITION_NAMES[guide.position]}: ${guide.note}.` : ''} SwingLab can’t see your real club.`);
  if (guide?.zone) keys.push(`<b style="color:#8cc8ff">Blue wedge</b>: the plane zone, also called the slot. The top edge runs from the ball through your trail shoulder. The bottom edge follows your shaft line at setup, kept 9° to 12° below the top.${guide.ball ? ` Purple dot: ${guide.seen ? 'the ball' : 'about where the ball is'}.` : ''}`);
  if ((layers.club || (path && i > s.pos.backswing)) && model) { const t = model.timeOf(i); if (t > 0.02 && t <= TRUE_TIMES.follow) keys.push(`<b style="color:#c49bff">Purple band</b>: a model swing’s hand path, started from your hands at address and scaled to your size and posture, going back or coming down. <b style="color:#c49bff">Dashed purple ring</b>: where the model’s hands are at this point${t > TRUE_TIMES.top ? '' : ' in the backswing'}. Compare it with where your hands are.${t > TRUE_TIMES.top && s.view !== 'face' ? ' <b style="color:#5fe3d2">Teal band</b>: a good way down from your own top, wherever it is. Your real path, the solid teal line, should run between its edges.' : ''}`); }
  if ((path || (layers.lines && s.view !== 'face')) && back) keys.push(`<b style="color:#5fe3d2">Teal dashed curve</b>: your hands’ path going back.${down ? ` <b${path ? ` class="t-${stOf(pathPick.r)}"` : ' style="color:#5fe3d2"'}>Solid line</b>: your hands coming down. Turn on Model and judge it against the outlined teal band and the blue slot. The dashed line is only your own path going back: coming down more than 2 or 3 inches outside it is over the top, but if your backswing went out toward the ball, coming down inside it can still be steep.` : ''}`);
  if (on('d-pocket') && down) keys.push('<b style="color:#c49bff">Purple fan</b> (drop zone): the directions your hands travel from the top in a good “drop your hands to your trail pocket” move. It feels like straight down to your pocket, but your body’s turn carries your hands a little toward the ball, so the zone leans that way. The line and ring in the check’s color show where your hands actually went.');
  if (on('d-takehands')) keys.push('<b>Hands line</b>: from where your hands started to where they are on this frame. The number is the farthest out they get; tap the check to go to that frame.');
  if (on('d-slot')) keys.push('<b>Slot lines</b>: the two edges of the slot, from the ball up. The short line is how far your hands are from its middle.');
  if (on('d-chesthands')) keys.push('<b>White line</b>: up the middle of your chest, which from behind is your spine line. With your hands chest high coming down, they should still be behind it.');
  if (on('d-p2club')) keys.push(`<b>Club line</b>: ${s.shaft?.by === 'you' ? 'from the middle of your grip to where you marked the clubhead' : 'where SwingLab sees your shaft. If it isn’t on your club, mark the clubhead'}.`);
  if (on('d-takelift') || on('f-takelift')) keys.push('<b style="color:#c49bff">Purple dashed line</b>: the height your hands started from. They should go back with your turn before they climb.');
  if (layers.lines) keys.push(`<b style="color:#ff8fc7">Pink line</b>: where your hips were at address. <b>White line</b>: your spine${s.view !== 'face' && i !== s.pos.address ? ', dashed at address and solid now' : ''}.`);
  if (shown.length) keys.push(`In their result color: ${shown.map(({ r, c }) => `<b class="t-${stOf(r)}">${c.label}</b> (${STATUS[stOf(r)].toLowerCase()})`).join(', ')}.`);
  return keys.length ? keys : ['Nothing is drawn on this frame.'];
}

// The written summary of a swing.
function storyHTML(s) {
  const st = swingStory(s), story = swingNarrative(s);
  return `${(story.length ? story : [st.headline]).map((t) => `<p style="margin-top:12px">${t}</p>`).join('')}
    ${s.view === 'dtl' && story.length ? '<p class="mute small" style="margin-top:10px">Path words (over the top, in-to-out) come from your hands. SwingLab can’t see the clubhead, so treat them as what your hands point to.</p>' : ''}
    <details class="keybox adv"><summary>Check by check</summary><p class="mute small" style="margin-top:4px">${st.headline}</p>
    ${st.phases.map((p) => `<h3 style="margin-top:16px">${p.title}</h3>
      ${p.good.length ? `<p style="margin-top:4px"><span class="t-good">Working:</span> ${p.good.join(', ')}.</p>` : ''}
      ${p.bad.map((t) => `<p style="margin-top:4px"><span class="t-work">Off:</span> ${t}</p>`).join('')}`).join('')}
    ${st.unsure ? `<p class="mute small" style="margin-top:12px">${st.unsure} ${st.unsure === 1 ? 'check was' : 'checks were'} too uncertain to judge and ${st.unsure === 1 ? 'is' : 'are'} left out.</p>` : ''}</details>`;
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
  app.className = ''; app.style.transform = ''; tabs.hidden = ['live', 'working', 'batch', 'setup', 'stick', 'trim'].includes(name);
  if (['live', 'working', 'batch', 'cleanup'].includes(name)) S.forget(); // these need the memory more
  if (['home', 'history', 'trends'].includes(name) || (name === 'settings' && !arg.page && !arg.advanced)) trail = [];
  const tab = (id, t, i) => `<button data-go="${id}" ${id === name ? 'aria-current="page"' : ''}>${icon(i)}${t}</button>`;
  tabs.innerHTML = `${tab('home', 'Home', 'home')}${tab('history', 'History', 'history')}<button data-go="source" class="film-it" aria-label="New swing" ${name === 'source' ? 'aria-current="page"' : ''}><i></i></button>${tab('trends', 'Trends', 'trends')}${tab('settings', 'Settings', 'gear')}`;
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
  else if (b.closest('#tabs') && b.dataset.go === here?.name && !here.arg?.page) scrollTo({ top: 0, behavior: 'smooth' }); // the tab you're on: back to the top
  else if (b.dataset.go) go(b.dataset.go, b.dataset.arg ? JSON.parse(b.dataset.arg) : {});
  else if (b.dataset.check) openCheck(b.dataset.check);
});
// Swipe in from the left edge to go back. iPhones only offer that in Safari, where screens have addresses; these don't.
{
  let from = null, dx = 0;
  const off = () => ['live', 'working', 'batch', 'setup', 'stick', 'trim'].includes(here?.name) || !sheet.hidden || !(trail.length || here?.name === 'results');
  document.addEventListener('touchstart', (e) => { const t = e.touches[0]; from = e.touches.length === 1 && t.clientX < EDGE && !off() ? { x: t.clientX, y: t.clientY } : null; dx = 0; }, { passive: true });
  document.addEventListener('touchmove', (e) => { if (!from) return; const t = e.touches[0]; dx = Math.max(0, t.clientX - from.x); if (Math.abs(t.clientY - from.y) > 40 && dx < 40) { from = null; app.style.transform = ''; return; } app.style.transform = dx > 6 ? `translateX(${dx * 0.6}px)` : ''; }, { passive: true });
  for (const n of ['touchend', 'touchcancel']) document.addEventListener(n, () => { if (!from) return; from = null; app.style.transform = ''; if (n === 'touchend' && dx > 90) { const b = $('.bar [data-back], .bar [data-go], .swinghead > button'); if (b) b.click(); else back(); } });
}
const bar = (title = '', right = '') => `<div class="bar"><button data-back aria-label="Back">${icon('back')}Back</button><strong>${title}</strong>${right || '<span style="width:60px"></span>'}</div>`;

function openSheet(html) {
  sheet.innerHTML = `<div class="panel" role="dialog" aria-modal="true"><button data-close class="shut" aria-label="Close">${icon('close')}</button>${html}</div>`;
  sheet.hidden = false; $('[data-close]', sheet).focus({ preventScroll: true });
  // Pull down from the top to close it, like any iPhone sheet.
  const panel = $('.panel', sheet); let y0 = null, dy = 0;
  panel.addEventListener('touchstart', (e) => { y0 = panel.scrollTop <= 0 ? e.touches[0].clientY : null; dy = 0; }, { passive: true });
  panel.addEventListener('touchmove', (e) => { if (y0 === null) return; dy = e.touches[0].clientY - y0; if (dy > 0 && panel.scrollTop <= 0) { panel.style.transform = `translateY(${dy}px)`; if (e.cancelable) e.preventDefault(); } else panel.style.transform = ''; }, { passive: false });
  panel.addEventListener('touchend', () => { if (y0 === null) return; y0 = null; if (dy > 110) closeSheet(); else panel.style.transform = ''; });
}
function closeSheet() { sheet.hidden = true; sheet.innerHTML = ''; }
sheet.addEventListener('click', (e) => { if (e.target === sheet || e.target.closest('[data-close]')) { e.stopPropagation(); closeSheet(); } });
addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });

let swingNow = null; // the swing on screen
function openCheck(id) {
  const c = checkFor(id, swingNow?.club), r = swingNow?.results.find((m) => m.id === id);
  if (!r) return;
  const ds = drillsFor(c, r), low = r.level === 'low';
  openSheet(`
    <h1>${c.label}</h1><p class="mute">${E.POSITION_NAMES[c.position]}, ${VIEW[c.view].toLowerCase()}</p>
    <p class="num huge t-${low ? 'unsure' : r.status}">${big(c, r.value)}</p>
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
    ${swingUI?.id === swingNow.id ? '' : `<button class="second" style="margin-top:20px" id="see">${icon('film')}See it on the video</button>`}
    ${r.status !== 'good' && !low && !swingNow.tour ? `<button class="main" style="margin-top:20px" data-go="drill" data-arg='${JSON.stringify({ id, side: r.side, club: swingNow.club || 'iron' })}'>Practice it with a streak</button>` : ''}
    <button class="text" style="margin-top:10px" id="pin">${S.settings.read().focus === id ? 'Stop focusing on this' : 'Make this my focus'}</button>
    <p class="mute small" style="margin-top:2px">Your focus is shown first on Home, on each swing and on the timeline.</p>`);
  $('#pin', sheet).addEventListener('click', () => {
    const on = S.settings.read().focus === id; S.settings.write({ focus: on ? null : id });
    toast(on ? 'Focus cleared' : `Focusing on ${c.label.toLowerCase()}`); closeSheet(); if (['results', 'timeline', 'home'].includes(here.name)) go(here.name, here.arg, { keep: false, y: scrollY });
  });
  $('#see', sheet)?.addEventListener('click', () => go('results', { id: swingNow.id, check: id }));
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
    const [swings, jobs, heavy] = await Promise.all([S.listSwings(), S.listJobs().catch(() => []), Pose.heavyReady()]), last = swings.find((q) => !q.tour);
    if (!live()) return;
    const real = T.counted(swings), prefs = S.settings.read(), club = last?.club || 'iron';
    const extra = prefs.keepVideos === undefined ? S.pickExtraVideos(swings, await S.videoKeys().catch(() => []), KEEP).length : 0; if (!live()) return;
    const offer = !heavy && !prefs.accuracyAsked && swings.length > 0;
    const again = prefs.last && VIEW[prefs.last.view] && prefs.last, how = again && { session: 'Start a hands-free session', live: 'Film a swing', upload: 'Upload videos' }[again.mode];
    const p = last?.priorities[0], c = p && checkFor(p, club), r = p && last.results.find((m) => m.id === p), mates = last?.batch ? swings.filter((q) => q.batch === last.batch) : [];
    const fz = last ? T.focus(real, { club }) : { items: [] }, f = prefs.focus && checkById[prefs.focus], misses = fz.items.filter((it) => !f || checkById[it.id].family !== f.family);
    const start = `<div class="start"><button class="main ${how ? 'two' : ''}" ${how ? `data-go="${again.mode === 'upload' ? 'source' : 'live'}" data-arg='${JSON.stringify({ view: again.view, session: again.mode === 'session' })}'` : 'data-go="source"'}>${how ? `${how}<small>${VIEW[again.view]}, ${CLUBS[prefs.club || 'iron'].toLowerCase()}</small>` : 'Analyze a swing'}</button>${how ? `<button class="second" data-go="source" aria-label="Change the angle, club or method">${icon('gear')}</button>` : ''}</div>`;
    app.innerHTML = `${last ? `<button class="last" data-go="results" data-arg='${JSON.stringify({ id: last.id, ...(p ? { check: p } : {}) })}'><canvas data-hero ${p ? `data-fault="${p}"` : 'data-still="top"'}></canvas>
        <span class="brand">SwingLab</span><span class="lasttext"><small>${mates.length > 1 ? `Latest of ${mates.length} swings, ` : 'Latest swing, '}${when(last.date)}</small><strong>${c ? c.label : 'Nothing stood out'}</strong>${c ? `<b class="num t-${r.status}">${big(c, r.value)}</b>` : ''}</span></button>`
      : `<div class="hero"><h1>SwingLab</h1>${heroArt()}</div>`}
      ${start}
      ${jobs.length ? `<div class="card"><h3>${jobs.length} ${jobs.length === 1 ? 'video' : 'videos'} didn’t finish analyzing</h3><p class="mute small">iOS closed SwingLab before it was done. Swings already finished were kept.</p>
        <div class="stack" style="margin-top:10px"><button class="main" id="resume">Finish ${jobs.length === 1 ? 'it' : 'them'}</button><button class="text" id="drop">Discard</button></div></div>` : ''}
      ${offer ? `<div class="card"><h3>More accurate tracking</h3><p class="mute small">A larger tracking model reads joints more reliably, especially when you’re small in the frame or partly hidden. It’s a one-time ${Pose.HEAVY_MB} MB download, and analysis takes about twice as long.</p>
        <div class="stack" style="margin-top:10px"><button class="second" data-go="settings" data-arg='{"page":"tracking"}'>Set it up in Settings</button><button class="text" id="later">Not now</button></div></div>` : ''}
      ${extra >= 3 && !offer ? `<div class="card"><h3>Keep only your latest ${KEEP} videos?</h3><p class="mute small">Every swing keeps its results, trends and key pictures. The ${extra} older videos are deleted now, and it stays that way as you add swings. Your best swing and tour players’ videos are always kept.</p>
        <div class="stack" style="margin-top:10px"><button class="second" id="keepnew">Delete ${extra} older videos</button><button class="text" id="keepall">Keep them all</button></div></div>` : ''}
      ${f ? focusCard(real, f) : ''}
      ${misses.length ? `<h2>${f ? 'Also missing' : 'Your biggest misses'}</h2><ul class="faults">${misses.map((it) => missRow(it, club, `data-go="focus" data-arg='${JSON.stringify({ club, open: it.id })}'`)).join('')}</ul>` : ''}
      ${swings.length ? `<h2>Recent</h2>${groupedRows(swings.filter((q) => !q.tour), 4)}` : '<h2>Two camera angles, two sets of checks</h2><p class="mute">Face-on shows sway, weight shift and head movement. Down the line shows posture, early extension and hand path. Film both to get the full picture.</p>'}`;
    if (last) drawFaults(last, live).catch(() => {});
    wirePlots(live);
    $('#resume')?.addEventListener('click', () => {
      M.unlockSound();
      go('batch', { items: jobs.map((j) => ({ file: j.file, name: j.name, view: j.view, source: j.source, batch: j.batch, stick: j.stick, club: j.club, warmup: j.warmup, drill: j.drill, who: j.who, range: j.range, created: j.created, jobId: j.id })), autostart: true });
    });
    $('#drop')?.addEventListener('click', async () => { for (const j of jobs) dropJob(j.id); await S.clearJobs().catch(() => {}); go('home', {}, { keep: false }); });
    $('#keepnew')?.addEventListener('click', async () => { S.settings.write({ keepVideos: KEEP }); const n = await S.tidyVideos().catch(() => 0); const rest = await S.bigVideos(await S.listSwings()).catch(() => []); toast(`${n} older ${n === 1 ? 'video' : 'videos'} deleted`); if (rest.length && await M.canShrink()) go('cleanup', { shrink: true }); else go('home', {}, { keep: false }); });
    $('#keepall')?.addEventListener('click', () => { S.settings.write({ keepVideos: 'all' }); go('home', {}, { keep: false }); });
    $('#later')?.addEventListener('click', () => { S.settings.write({ accuracyAsked: true }); go('home', {}, { keep: false }); });
  },

  // Everything to choose before a swing, on one screen: angle, club, then how to capture it.
  view(arg) { return SCREENS.source(arg); },
  source({ view = null } = {}) {
    const prefs = S.settings.read(), hand = prefs.hand; let club = prefs.club || 'iron'; view ||= VIEW[prefs.last?.view] ? prefs.last.view : 'dtl';
    const face = view === 'face', arg = (o) => JSON.stringify({ view, ...o });
    app.innerHTML = `${bar('New swing')}
      <div class="views" role="group" aria-label="Where the camera is">
        <button data-v="face" aria-pressed="${face}">${figureSVG('face', 0, { hand, ball: true })}<strong>Face-on</strong><span>Camera faces your chest</span></button>
        <button data-v="dtl" aria-pressed="${!face}">${figureSVG('dtl', 0, { hand, ball: true, box: hand === 'left' ? '-0.95 -1.95 1.5 2.02' : undefined })}<strong>Down the line</strong><span>Behind you, facing the target</span></button></div>
      <div class="choice" id="club" role="group" aria-label="Club">${Object.entries(CLUBS).map(([k, t]) => `<button data-v="${k}" aria-pressed="${k === club}">${t}</button>`).join('')}</div>
      <div class="ways">
        <button data-go="live" data-arg='${arg({ session: true })}'>${icon('loop')}<span><strong>Hands-free session</strong><small>Prop the phone up and keep hitting</small></span>${icon('chevron')}</button>
        <button data-go="live" data-arg='${arg()}'>${icon('camera')}<span><strong>One swing</strong><small>Film it, then see its results</small></span>${icon('chevron')}</button>
        <label>${icon('film')}<span><strong>Upload videos</strong><small>Slo-mo reads best. Pick one or many</small></span>${icon('chevron')}<input type="file" accept="video/*" id="file" multiple></label></div>
      <h2>Where to put the phone</h2><div class="place">${placement(view)}<ul>${(face
    ? ['Straight out from your chest, level with the ball', 'About 10 feet away, at hand height', 'Upright and still, whole body in view']
    : ['On the line through your hands, aimed at the target', 'About 10 feet behind, at hand height', 'Upright and still, whole body in view']).map((t) => `<li>${t}</li>`).join('')}</ul></div>
      ${!face && voiceOn() && prefs.voiceBody !== true ? `<div class="card" id="bodyoff"><h3>Hip and posture calls are off</h3><p class="mute small">Early extension and lost posture are measured and shown, but not spoken.</p><div class="stack"><button class="second" id="bodyon">Say them out loud too</button></div></div>` : ''}
      <details class="keybox adv tips"><summary>How hands-free sessions work</summary>
      <p class="mute small">Each swing is captured, analyzed and saved by itself, and you get one report for the session. One beep: ready. Two beeps: swing captured. Rising chime: analyzed and saved. Low tone: that swing couldn’t be used. The result then fills the screen, big enough to read from the ball, and with the voice on it says your biggest misses as short swing thoughts, or “Good swing”. If it isn’t sure, you only hear the chime.</p>
      <p class="mute small" style="margin-top:10px">Once you’re still at the ball, it tells you if your setup is clearly off: ${face ? 'stance width and spine tilt from this angle' : 'forward bend and knee flex from this angle, plus alignment once your stick has been found or marked'}.</p></details>
      <details class="keybox adv tips"><summary>Tips for better readings</summary>
      <p class="mute small">Fill the picture: you should take up about half its height or more. When you’re smaller than that, hand-path readings are too unsure to judge.</p>
      <p class="mute small" style="margin-top:10px">For the most accurate numbers, film with Slo-mo in the Camera app and upload it. The live camera runs at a lower frame rate, which is fine for quick checks between shots. SwingLab finds each swing and trims to it, and a clip with several swings is split up.</p>
      <p class="mute small" style="margin-top:10px">Driver swings use their own targets: a wider stance, more tilt, the head further back.</p>
      ${face ? '' : '<p class="mute small" style="margin-top:10px">To check your alignment, put the phone right behind you, looking straight down the line your clubface aims at. An alignment stick on that line helps, and SwingLab looks for it by itself. Without one, alignment is shown but not judged.</p>'}</details>`;
    $$('.views button').forEach((b) => b.addEventListener('click', () => { if (b.dataset.v !== view) go('source', { view: b.dataset.v }, { keep: false, y: scrollY }); }));
    $$('#club button').forEach((b) => b.addEventListener('click', () => { S.settings.write({ club: b.dataset.v }); $$('#club button').forEach((k) => k.setAttribute('aria-pressed', k === b)); }));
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
      <div class="stage plain" style="--aspect:${clip.width / clip.height}"><div class="box"></div></div>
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
      ${session ? '<button class="readout" hidden></button><div class="lastshot" hidden></div>' : ''}</div>`;
    if (session) box0().classList.add('session');
    const stickNow = () => (stickOff ? false : liveStick?.auto ? null : liveStick); // null: look for it in each swing
    let liveStick = null, stickOff = false, marking = false, liveHorizon = null; // an alignment stick, marked on the live picture
    const box = $('.cam'), video = $('video', box), say = $('.say'), rec = $('.rec'), cam = new M.Camera(video);
    let on = true, manual = false, facing = 'environment', lock, raf;
    const tell = (a, b = '') => { const html = `${a}${b ? `<small>${b}</small>` : ''}`; if (say.dataset.t !== html) { say.dataset.t = html; say.innerHTML = html; } };
    leave = () => { on = false; clearTimeout(boardTimer); removeEventListener('devicemotion', feel); cancelAnimationFrame(raf); cam.close(); lock?.release?.(); M.voice.stop(); };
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
        : `<p>Swing ${n}${last1.note ? `: ${esc(last1.note)}` : ''}</p>${last1.more || ''}${runDots(swing)}${last1.said ? `<button class="again" data-say="${esc(last1.said)}">Say it again</button>` : ''}${drill ? '' : shotButtons(swing)}<button class="toss" data-toss>Discard last swing</button>`;
      $('[data-shot-id]', card)?.addEventListener('shot', (e) => { swing.shot = e.detail; });
      $('[data-toss]', card)?.addEventListener('click', toss);
      $('[data-undo]', card)?.addEventListener('click', undo);
    };
    // The result, filling the screen in lettering you can read from the ball. It goes once you've had time to read it and are set up for the
    // next one, at once when you swing, or with a tap.
    const board = $('.readout'); let boardUntil = 0, boardTimer;
    const wipe = () => { clearTimeout(boardTimer); if (board && !board.hidden) { board.hidden = true; board.innerHTML = ''; } };
    const wipeSoon = () => { clearTimeout(boardTimer); boardTimer = setTimeout(wipe, Math.max(0, boardUntil - performance.now())); };
    board?.addEventListener('click', wipe);
    const post = (swing, track, lines, tone) => { // lines: [{ text, value }]. tone: the color they're in
      if (!board || !lines.length) return;
      const id = lines[0].id && swing.results.some((r) => r.id === lines[0].id) ? lines[0].id : null;
      board.innerHTML = `<canvas ${id ? `data-fault="${id}"` : 'data-still="impact"'}></canvas><span class="lines t-${tone}">${lines.map((l) => `<span class="line">${esc(l.text)}</span>`).join('')}${lines[0].value ? `<span class="sub">${lines[0].value}</span>` : ''}</span>`;
      board.hidden = false; boardUntil = performance.now() + 6000; const box = $('.lines', board);
      // As big as fits between the words at the top and the card at the bottom. The longest word decides.
      const top = $('.say', $('.cam')).getBoundingClientRect().bottom + 14, room = card.getBoundingClientRect().top - top - 14; board.style.paddingTop = `${top}px`; box.style.maxHeight = `${room}px`;
      let a = 24, b = 170; while (b - a > 1) { const m = (a + b) >> 1; box.style.fontSize = `${m}px`; if (box.scrollHeight <= room && box.scrollWidth <= box.clientWidth) a = m; else b = m; } box.style.cssText = `font-size:${a}px;min-height:${room}px`;
      const q = faultAt(swing, id, 'impact'), im = new Image(); im.onload = () => { const cv = $('canvas', board); if (cv) paintFault(cv, swing, track, q, im); }; im.src = swing.thumbs[q.at];
    };
    // Each swing so far as a dot, for your focus, or whatever the drill counts.
    const watching = drill?.id || (checkById[prefs.focus]?.view === view ? prefs.focus : null), run = new Map();
    const runDots = (swing) => {
      const on = kept.map((k) => run.get(k)).filter(Boolean).slice(-12), r = !drill && watching && swing.results.find((q) => q.id === watching);
      return `<p class="run">${watching && !drill ? `<small>${esc(checkById[watching].label)}</small><b class="num t-${r ? stOf(r) : 'unsure'}">${r && r.level !== 'low' ? big(checkFor(watching, club), r.value) : 'unclear'}</b>` : ''}${on.length > 1 ? `<span class="dots">${on.map((st) => `<i class="t-${st}"></i>`).join('')}</span>` : ''}</p>`;
    };
    const recount = (l, k) => { if (drill && l.streak) { streak = l.streak[k]; $('.streak b').textContent = streak; } }; // discarding a swing undoes what it did to the streak
    const toss = async () => {
      const l = last1; if (!l || l.state === 'gone') return;
      M.voice.stop(); wipe();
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
      last1 = { n, blob, tail, state: 'working', swing: null }; const l = last1; paintLast(); wipe();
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
            { const w = watching && swing.results.find((r) => r.id === watching); run.set(swing.id, w ? stOf(w) : p ? swing.results.find((r) => r.id === p).status : 'good'); }
            let show1 = null, headline = '';
            if (drill) { const kind = drillResult(swing.results, drill.id, club), r = swing.results.find((q) => q.id === drill.id), c = checkFor(drill.id, club); if (kind !== 'unsure') show1 = () => post(swing, res.track, [{ id: drill.id, text: call.text, value: r && r.level !== 'low' ? formatValue(c, r.value) : '' }], { hit: 'good', miss: 'issue' }[kind] || 'chalk'); }
            else { // The screen shows every clear miss, including the kinds that aren't spoken. It's held to the same bar.
              const s2 = S.settings.read(), seen = spokenCall(swing, { body: true, fresh: true, mute: s2.mute || [], max: s2.voiceOne ? 1 : 3 }), r = seen.id && swing.results.find((q) => q.id === seen.id);
              headline = seen.all?.[0].text || ''; if (seen.kind !== 'quiet') show1 = () => post(swing, res.track, seen.kind === 'good' ? [{ text: seen.text }] : seen.all.map((m, k) => ({ id: m.id, text: m.text, value: k ? '' : `${checkById[m.id].label} ${formatValue(checkFor(m.id, club), r.value)}` })), seen.kind === 'good' ? 'good' : r.status);
            }
            Object.assign(l, { swing, track: res.track, state: 'saved', said: voiceOn() && call.text, note: call.note || headline || call.text || (p ? checkById[p].label.toLowerCase() : 'nothing stood out'), more: drill ? call.more : '' }); paintLast(); show1?.();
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
      if (s === 'swing') { M.voice.stop(); wipe(); } // never talk through a swing, or cover it
      if (s === 'ready') wipeSoon();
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

  // One practice session: what you missed most, swing by swing, and every swing at the same position.
  async session({ batch, at = null }, live) {
    await S.tidyVideos().catch(() => 0); const all = await S.listSwings();
    if (!live()) return;
    const swings = all.filter((s) => s.batch === batch).sort((a, b) => a.date - b.date);
    if (!swings.length) return go('history', {}, { keep: false });
    const sum = T.sessionSummary(swings), club = swings[0].club || 'iron', views = [...new Set(swings.map((q) => q.view))];
    const rows = sum.checks.filter((c) => c.n >= 2 && checkById[c.id].when !== 'miss').map((c) => ({ ...c, check: checkFor(c.id, club) }));
    const due = S.backupDue(all, S.settings.read().backedUp), warm = swings.every((q) => q.warmup), drilled = swings[0].drill && checkById[swings[0].drill];
    const miss = T.focus(swings, { club, min: Math.min(3, swings.length) }).items, f = S.settings.read().focus;
    const missCard = (it) => {
      const c = checkFor(it.id, club), was = T.before(T.counted(all), swings, it.id), rate = was && was.misses / was.n;
      const than = !was ? '' : rate - it.rate >= 0.2 ? `<span class="t-good">Less often than the month before (${was.misses} of ${was.n}).</span>` : it.rate - rate >= 0.2 ? `<span class="t-work">More often than the month before (${was.misses} of ${was.n}).</span>` : `About the same as the month before (${was.misses} of ${was.n}).`;
      const pts = swings.filter((q) => q.view === c.view).map((q) => { const r = q.results.find((m) => m.id === it.id); return { id: q.id, n: swings.indexOf(q) + 1, value: r?.value, status: r?.status, unsure: !r || r.level === 'low' }; });
      return `<section class="plotcard" data-plot="${it.id}"><div class="phead"><h3>${checkTitle(c)}${it.id === f ? ' <span class="tag">Your focus</span>' : ''}</h3><p class="num t-${it.issues * 2 >= it.misses ? 'issue' : 'work'}">${it.misses}<i>of ${it.n} missed</i></p></div>${swingDots(pts, c, { label: checkTitle(c) })}<p class="mute small">Usually ${formatValue(c, it.typical)}${direction(c, it.typical) ? ` ${direction(c, it.typical)}` : ''}. ${than}</p></section>`;
    };
    let where = at || (miss[0] ? checkById[miss[0].id].position : 'impact');
    app.innerHTML = `<div class="bar">${upButton(['history'], HOME)}<strong>${drilled ? 'Drill' : warm ? 'Warm-up' : 'Session'}</strong><span style="width:60px"></span></div>
      <h1>${swings.length} ${swings.length === 1 ? 'swing' : 'swings'}</h1><p class="mute" style="margin-top:4px">${views.map((v) => VIEW[v]).join(' and ')}${club === 'driver' ? ', driver' : ''}, ${when(swings[0].date)}${drilled ? `. Drill: ${lower(checkTitle(drilled))}, best streak ${S.settings.read().streaks?.[drilled.id] || 0}` : ''}</p>
      ${feelRow(swings[0].feel || '', 'What were you feeling?')}
      ${due ? `<div class="card"><h3>${due} swings aren’t backed up</h3><p class="mute small">Deleting the SwingLab icon would delete them. Keep a copy in Files or iCloud Drive.</p><div class="stack"><button class="second" id="save">Save a backup</button></div></div>` : ''}
      ${miss.length ? `<h2>Missed most</h2><p class="mute small">A dot for each swing, in order. The green band is the target. Tap a dot to see that swing.</p>${miss.map(missCard).join('')}<button class="second" style="margin-top:14px" data-go="focus" data-arg='${JSON.stringify({ club })}'>Drills for your biggest misses</button>` : '<h2>Nothing stood out</h2><p class="mute">No swing had a confident reading outside its target.</p>'}
      <h2>Every swing at</h2><div class="scroller" id="where">${E.POSITIONS.map((p) => `<button data-v="${p}">${E.POSITION_NAMES[p]}</button>`).join('')}</div><p class="mute small" id="again" role="status"></p><div class="wall" id="wall"></div>
      ${sum.tempo ? `<h2>Tempo</h2><p><span class="num big2">${sum.tempo.median.toFixed(1)}</span> to 1 <span class="mute">typical${Number.isFinite(sum.tempo.spread) ? `, varies by ${sum.tempo.spread.toFixed(1)}` : ''}</span></p>` : ''}
      <div class="setlist" style="margin-top:28px">
        ${views.includes('dtl') ? `<button class="setrow" data-go="stick" data-arg='${JSON.stringify({ id: swings.find((q) => q.view === 'dtl').id, all: true })}'><span>${swings.some((q) => q.stick) ? 'Check the alignment stick' : 'Mark your alignment stick'}<small>${swings.some((q) => q.stick && !q.stick.auto) ? 'Marked for this session' : swings.some((q) => q.stick) ? 'Found automatically. Check it’s in the right place' : 'None was found, so alignment isn’t judged. Mark it once for every swing'}</small></span></button>` : ''}
        <button class="setrow" data-go="trends" data-arg='${JSON.stringify({ view: swings[0].view, club })}'>See your trends</button><button class="setrow" data-go="shots" data-arg='${JSON.stringify({ view: swings[0].view, club })}'>Good shots vs. bad shots</button>
        ${drilled ? '' : warmSwitch(warm, 'Leave this whole session out of Trends and your biggest misses')}</div>
      ${drilled ? '<p class="mute small" style="margin-top:12px">Drill swings stay out of Trends.</p>' : ''}
      ${rows.length ? `<details class="keybox adv"><summary>Every reading</summary><p class="mute small">The typical value, and how much it changed from swing to swing (the middle half of your swings).</p><table style="margin-top:8px"><thead><tr><th>Check</th><th>Typical</th><th>Varies</th></tr></thead><tbody>${rows.map((c) => `<tr><td>${c.check.label}<small>${E.POSITION_NAMES[c.check.position]}, target ${formatRange(c.check)}</small></td><td class="t-${statusOf(c.check, c.median)}">${formatValue(c.check, c.median)}</td><td class="mute">${Number.isFinite(c.spread) ? (c.check.aim ? `${Math.round(c.spread)}°` : formatValue({ ...c.check, aim: false, io: false, signed: false }, c.spread).replace(/^[+−]/, '')) : '–'}</td></tr>`).join('')}</tbody></table></details>` : ''}`;
    const wall = () => {
      $$('#where button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === where));
      $('#wall').innerHTML = swings.map((q, k) => { const st = q.statuses[where]; return `<div class="tile"><button data-go="results" data-arg='${JSON.stringify({ id: q.id, position: where, tab: 'here' })}' aria-label="Swing ${k + 1}, ${STATUS[st]}"><span class="pic">${pic(q, where, 0.63)}<b>${k + 1}</b>${mark(st)}</span></button>${shotButtons(q, 'mini')}</div>`; }).join('');
      $$('#wall [data-shot-id]').forEach((b) => b.addEventListener('shot', (e) => { const q = swings.find((k) => k.id === b.dataset.shotId); if (q) q.shot = e.detail; }));
    };
    $$('#where button').forEach((b) => b.addEventListener('click', () => { where = b.dataset.v; here.arg = { batch, at: where }; wall(); }));
    wall(); { const b = $('#where [aria-pressed="true"]'), w = $('#where'); w.scrollLeft = b.offsetLeft - w.clientWidth / 2 + b.clientWidth / 2; }
    // Swings saved before the club finder last changed: look again, one at a time, so every swing here is judged the same way.
    (async () => {
      const old = swings.filter((q) => q.view === 'dtl' && needsShaft(q)), has = new Set(old.length ? await S.videoKeys() : []), todo = old.filter((q) => has.has(q.videoId || q.id)); let changed = false;
      for (const [n, q] of todo.entries()) {
        if (!live()) return; $('#again').textContent = `Looking for the club again: ${n + 1} of ${todo.length}`;
        try {
          const [track, blob] = await Promise.all([S.getTrack(q.id), S.videoFor(q)]); if (!track || !blob || !live()) continue;
          const got = await lookForClub(q, track, blob, live); if (!live()) return; const now = got && await S.getSwing(q.id); if (!now || !needsShaft(now)) continue;
          applyFound(now, track, got); await S.saveSwing(now, null, null); Object.assign(q, now); changed = true; if (live()) wall();
        } catch { /* leave this one as it was */ }
      }
      if (live() && todo.length) { if (changed) go('session', { batch, at: where }, { keep: false, y: scrollY }); else $('#again').textContent = ''; }
    })();
    wirePlots(live); wireBackup($('#save')); wireWarm(swings.map((q) => q.id)); wireFeel(swings.map((q) => q.id), null, 'feel');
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

  // One swing: the video with everything drawn on it, the nine positions to slide through, and what to work on underneath.
  // position, check and tab say where to open it. Without them it opens on your biggest miss.
  async results({ id, fresh = false, position = null, check = null, tab = null, spirit = null }, live) {
    const [s, every, track] = await Promise.all([S.getSwing(id), S.listSwings(), S.getTrack(id)]), blob = s && track ? await S.videoFor(s) : null;
    if (!live()) return;
    if (!s) return go('home', {}, { keep: false });
    swingNow = s;
    const club = s.club || 'iron', prefs = S.settings.read(), focusId = () => S.settings.read().focus, up = trail[trail.length - 1];
    const upTo = fresh || !(up || s.batch) ? 'data-go="home"' : up ? 'data-back' : `data-go="session" data-arg='${JSON.stringify({ batch: s.batch })}'`;
    if (!track) { // the joints are missing: the pictures and numbers still are what they were
      app.innerHTML = `<div class="bar"><button ${upTo} aria-label="Back">${icon('back')}Back</button><strong>${VIEW[s.view]}</strong><span style="width:60px"></span></div>${strip(s)}<ul class="faults" style="margin-top:12px">${E.shown(s).map((r) => { const c = checkFor(r.id, club); return `<li><button class="fault" data-check="${r.id}">${mark(r.level === 'low' ? 'unsure' : r.status)}<strong>${checkTitle(c)}</strong>${reading(c, r)}</button></li>`; }).join('')}</ul>`;
      return;
    }
    const mineBest = s.tour ? null : T.bestSwing(every, { view: s.view, club, hand: s.hand, not: s.id }), pro = s.tour ? null : proFor(every, s);
    // Flip through the session, or through every swing from this angle, without losing your place in the swing.
    const mates = s.tour ? [] : every.filter((q) => (s.batch ? q.batch === s.batch : !q.tour && q.view === s.view)).sort((a, b) => a.date - b.date), at0 = mates.findIndex((q) => q.id === id);
    // What's drawn without tapping: every miss, only your focus, or nothing. Clean starts with the extra lines off too.
    let mode = ['focus', 'clean'].includes(prefs.show) ? prefs.show : 'misses', bare = {};
    let solo = check || (!position && mode === 'misses' && !s.tour && s.priorities[0]) || null; // the one check you're looking at, drawn on its own
    let pos = position || (solo ? checkById[solo].position : 'address'), opened = solo;
    tab = tab || (s.tour ? 'here' : 'misses');
    const name = s.tour ? 'Tour player' : s.batch ? `Swing ${at0 + 1} of ${mates.length}` : VIEW[s.view];
    app.className = 'swing';
    app.innerHTML = `<div class="player"><div class="stage"><div class="backdrop" style="background-image:url(${s.thumbs[pos]})"></div><div class="box"><img alt="" src="${s.thumbs[pos]}"><canvas></canvas></div>
        <header class="swinghead"><button ${upTo} aria-label="Back">${icon('back')}</button>
          <div class="flip">${mates.length > 1 ? `<button id="older" aria-label="Earlier swing" ${at0 ? '' : 'disabled'}>${icon('back')}</button>` : ''}<p><strong>${name}</strong><small>${s.batch || s.tour ? `${VIEW[s.view]}, ${dayOf(s.date)}` : when(s.date)}${s.club === 'driver' ? ', driver' : ''}</small></p>${mates.length > 1 ? `<button id="newer" aria-label="Later swing" ${at0 < mates.length - 1 ? '' : 'disabled'}>${icon('chevron')}</button>` : ''}</div>
          <button id="more" aria-label="Share, compare and more">${icon('dots')}</button></header>
        <button class="unzoom" id="unzoom" hidden aria-label="Zoom out">1×</button><div id="fix" role="status"></div></div>
      <div class="film" role="group" aria-label="The nine positions. Slide along them to move through the swing">${film(s)}<b></b></div></div>
      <div class="ctl"><button class="go" aria-label="Play in slow motion">${icon('play')}</button><p class="where"><strong></strong><small></small></p><button id="prev" aria-label="Back one frame">${icon('stepback')}</button><button id="next" aria-label="Forward one frame">${icon('step')}</button><button class="speed" aria-label="Playback speed"></button><button id="draw" aria-label="What’s drawn" aria-expanded="${!!prefs.linesOpen}">${icon('layers')}</button></div>
      <div class="under">
        <div id="lines" ${prefs.linesOpen ? '' : 'hidden'}><div class="choice" id="mode" role="group" aria-label="What to draw">${[['misses', 'All misses'], ['focus', 'My focus'], ['clean', 'Clean']].map(([k, t]) => `<button data-mode="${k}">${t}</button>`).join('')}</div>
          <div class="toggles">${[['skeleton', 'Skeleton'], ['angles', 'Angles'], ['lines', 'Lines'], ['club', 'Model']].map(([k, t]) => `<button data-layer="${k}">${t}</button>`).join('')}${s.tour ? '' : '<button id="ghost">Ghost</button>'}</div>
          <details class="keybox" ${prefs.keyOpen ? 'open' : ''}><summary>What the lines mean</summary><p class="mute small" id="guide"></p></details></div>
        <div id="chips" class="chips" aria-label="Kept on for the whole video"></div>
        ${blob ? '' : '<p class="mute small" style="margin-top:10px">This swing’s video isn’t on the phone any more. The key pictures, skeleton and results are.</p>'}
        <div class="choice" id="pages" role="group" aria-label="What to show">${s.tour ? '' : '<button data-tab="misses">Misses</button>'}<button data-tab="here"></button><button data-tab="summary">Summary</button></div>
        <div id="pane"></div></div>`;
    const stage = $('.stage'), box = $('.stage .box'), canvas = $('canvas', box), rail = $('.film');
    // Off by default: the check you're on draws what it needs. The buttons add more.
    const layers = { skeleton: false, angles: false, lines: false, club: false, ...prefs.layers2 }, on2 = () => (mode === 'clean' ? bare : layers);
    // Which checks are drawn: the one you tapped, or else the misses at the position you're on, adjusted by your taps there. Moving to
    // another position starts fresh, except for checks you've chosen to keep, which stay on for the whole video.
    const manual = new Map(), kept = new Set(), res0 = (k) => s.results.find((m) => m.id === k);
    const isPicked = (k) => {
      if (kept.has(k)) return true;
      if (solo) return k === solo;
      if (manual.has(k)) return manual.get(k);
      const r = res0(k);
      if (!r || (r.quiet && !(r.under && r.id === focusId())) || mode === 'clean') return false;
      if (mode === 'focus') return k === focusId();
      if (k === 'd-takelift' && s.results.some((q) => q.id === 'd-takehands' && q.status !== 'good')) return false; // both follow the hands: one line is enough
      return r.position === pos && ((r.status !== 'good' && r.level !== 'low') || focusId() === k);
    };
    const spotOf = (c) => (c.draw === 'club-line' && s.shaft?.to ? s.shaft.i : c.draw === 'hand-path' && c.position === 'transition' ? s.pos.downswing : res0(c.id)?.i ?? s.pos[c.position]); // the path is only there once the hands have come down
    let i = solo ? spotOf(checkById[solo]) : s.pos[pos], clip = null, playing = false, raf, speed = prefs.speed || 4, ghost = null, marking = false;
    const ratio = Math.min(3, devicePixelRatio || 1), perIn = E.legLength(track) / (0.491 * (s.heightIn || 70)); // picture heights per inch
    const model = modelFor(s, track);

    // ── The picture, cropped to you. Pinch or double-tap to zoom, drag to look around once zoomed. The box holds the whole picture, with the
    // video and the overlay in it. Once a gesture settles the overlay is redrawn at the new size, so lines stay sharp. Lines grow a little with
    // the zoom (by its square root), so they're easier to see without covering what they point at.
    let zoom = 1, tx = 0, ty = 0, base = { x: 0, y: 0, w: 1, h: 1 }, least = 1;
    const dpr = () => Math.min(ratio * zoom, Math.sqrt(1.2e7 / (base.w * base.h || 1))); // iOS caps canvas size
    const hold = (p, size, room) => (size <= room ? (room - size) / 2 : E.clamp(p, room - size, 0));
    const fitPicture = () => {
      const W = stage.clientWidth, H = stage.clientHeight; if (!W || !H) return;
      let [x0, y0, x1, y1] = s.box || [0, 0, s.width, 1]; if (s.ball) { x0 = Math.min(x0, s.ball[0] - 0.02); x1 = Math.max(x1, s.ball[0] + 0.02); y1 = Math.max(y1, s.ball[1] + 0.02); }
      const head = $('.swinghead').offsetHeight * 0.8, whole = Math.min(H, W / s.width), k = E.clamp(Math.min((H - head - 8) / (y1 - y0), W / (x1 - x0)), whole * 0.8, whole * 4); // a golfer who fills the picture is shrunk a little, to keep clear of the buttons
      base = { w: k * s.width, h: k, x: hold(W / 2 - ((x0 + x1) / 2) * k, k * s.width, W), y: k <= H ? H - k : hold(H - 8 - y1 * k, k, H) }; least = Math.min(1, whole / k); zoom = 1; tx = ty = 0;
      box.style.cssText = `left:${base.x}px;top:${base.y}px;width:${base.w}px;height:${base.h}px`; $('#unzoom').hidden = true; size();
    };
    const size = () => { canvas.width = base.w * dpr(); canvas.height = base.h * dpr(); paint(); };
    let settle;
    const place = () => {
      const W = stage.clientWidth, H = stage.clientHeight; if (Math.abs(zoom - 1) < 0.02) { zoom = 1; tx = ty = 0; }
      else { tx = hold(base.x + tx, base.w * zoom, W) - base.x; ty = hold(base.y + ty, base.h * zoom, H) - base.y; }
      box.style.transform = zoom === 1 ? '' : `translate(${tx}px, ${ty}px) scale(${zoom})`; stage.classList.toggle('zoomed', zoom > 1); $('#unzoom').hidden = zoom === 1;
      clearTimeout(settle); settle = setTimeout(size, 140);
    };
    // Zoom to `to`, keeping the picture point under (fx, fy) where it is.
    const zoomAt = (to, fx, fy, from = { zoom, tx, ty }) => { const qx = (fx - base.x - from.tx) / from.zoom, qy = (fy - base.y - from.ty) / from.zoom; zoom = E.clamp(to, least, 6); tx = fx - base.x - qx * zoom; ty = fy - base.y - qy * zoom; place(); };

    const x = canvas.getContext('2d');
    function paint() {
      // While playing, step through the positions: each one's misses come up as the video reaches it, until the next.
      if (playing) { const sec = sectionAt(i); if (sec !== pos) enter(sec, false); }
      x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, canvas.width, canvas.height); x.scale(canvas.height, canvas.height);
      // Path checks (and Hands drop) stay drawn on every frame, not just their own position.
      const shown = s.results.filter((r) => isPicked(r.id)).map((r) => ({ r, c: checkById[r.id] }))
        .filter(({ c, r }) => c && (c.draw === 'club-line' ? s.shaft?.to && Math.abs(i - s.shaft.i) <= 1 : c.id === solo || i === s.pos[c.position] || i === r.i || (mode === 'focus' && c.id === focusId()) || (c.position === pos && i >= s.pos[pos] && i < sectionEnd(pos)) || kept.has(c.id) || PATHS.includes(c.draw) || (c.draw === 'pocket' && i > s.pos.top)));
      const pathPick = shown.find(({ c }) => PATHS.includes(c.draw)), path = !!pathPick, on = (k) => shown.some(({ c }) => c.id === k);
      const layers = on2(), guide = layers.club ? guideFor(s, track, i, model) : null;
      if (!clip) { // no video, or not open yet: the key pictures, and the skeleton on every frame in between
        const p = E.POSITIONS.find((q) => (s.thumbAt?.[q] ?? s.pos[q]) === i), im = $('img', box);
        if (im) { im.style.visibility = p || blob ? '' : 'hidden'; if (p && im.dataset.p !== p) { im.dataset.p = p; im.src = s.thumbs[p]; } }
      }
      const o = { frame: track[i], address: track[s.pos.address], track, index: i, pos: s.pos, view: s.view, hand: s.hand, width: s.width, unit: Math.sqrt(zoom) / (base.h * zoom), perIn, shaft: s.shaft, slot: on('d-slot') && s.ball ? E.clubGuide({ track, pos: s.pos, view: s.view, hand: s.hand, heightIn: s.heightIn, index: i, club: s.club, ball: s.ball }).zone : null };
      drawOverlay(x, { ...o, ...layers, skeleton: layers.skeleton || !blob, ghost: ghost ? ghostAt({ track, pos: s.pos, hand: s.hand }, ghost, i) : null, guide, pathShown: path, model: (layers.club || (path && i > s.pos.backswing)) && model ? { back: model.back, down: model.down, own: model.own, t: model.timeOf(i), now: model.at(model.timeOf(i)) } : null });
      for (const { r, c } of shown) drawOverlay(x, { ...o, focus: c, status: stOf(r) }); // each check in its result color
      if (!$('#lines').hidden) $('#guide').innerHTML = keyFor({ s, i, layers, guide, model, shown, path, pathPick, on, ghost }).map((k) => `<span style="display:block;margin-top:4px">${k}</span>`).join('');
      const key = E.POSITIONS.find((p) => s.pos[p] === i);
      $('.where strong').textContent = E.POSITION_NAMES[key || pos]; $('.where small').textContent = key ? 'Key frame' : `${i + 1} of ${track.length}`;
      $('b', rail).style.left = `${stripPlace(s.pos, i, track.length) * 100}%`;
    }
    const nearest = (t) => { let a = 0, b = track.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (track[m].t <= t) a = m; else b = m; } return t - track[a].t < track[b].t - t ? a : b; };
    const toVideo = latest(async (k) => { if (clip) await M.seek(clip.video, track[k].t); });
    // The section a frame belongs to: the last position at or before it.
    const sectionAt = (k) => E.POSITIONS.reduce((a, q) => (Number.isFinite(s.pos[q]) && s.pos[q] <= k ? q : a), 'address');
    const sectionEnd = (p) => { const n = E.POSITIONS.slice(E.POSITIONS.indexOf(p) + 1).find((q) => Number.isFinite(s.pos[q])); return n ? s.pos[n] : Infinity; };
    const remember = () => { if (live()) here.arg = { id, position: pos, check: solo, tab, spirit: ghost?.short || null }; }; // so Back, and flipping to another swing, keep your place
    function frame(k) { i = E.clamp(Math.round(k), 0, track.length - 1); paint(); toVideo(i); }
    /** Slide anywhere in the swing: the position you're on follows along. */
    function slide(k) { stop(); $('#fix').innerHTML = ''; i = E.clamp(Math.round(k), 0, track.length - 1); const sec = sectionAt(i); if (sec !== pos) enter(sec); paint(); toVideo(i); }
    /** One frame at a time stays on the position you're on, so you can move that position to a better frame. */
    function nudge(d) {
      stop(); frame(i + d); const key = E.POSITIONS.find((p) => s.pos[p] === i), bar = $('#fix'); if (key && key !== pos) { enter(key); paint(); }
      const can = i === s.pos[pos] ? null : E.movePosition(s.pos, pos, i, track.length); bar.innerHTML = can ? `<div class="fix"><span>Move ${E.POSITION_NAMES[pos].toLowerCase()} to this frame?</span><button>Move it</button></div>` : '';
      $('button', bar)?.addEventListener('click', async () => {
        const was = s.pos[pos], moved = pos; s.pos = can; s.corrected = { ...s.corrected, [pos]: true }; Object.assign(s, remeasure(s, track));
        if (clip) { s.thumbs = { ...s.thumbs, [pos]: await M.still(clip.video, track[i].t) }; if (s.thumbAt) { s.thumbAt = { ...s.thumbAt }; delete s.thumbAt[pos]; } }
        else s.thumbAt = { ...s.thumbAt, [pos]: s.thumbAt?.[pos] ?? was }; // the still belongs to the old frame
        await S.saveSwing(s); if (!live()) return; bar.innerHTML = ''; refilm(); pane(); paint(); toast(`${E.POSITION_NAMES[moved]} moved. Numbers updated`);
      });
    }
    const refilm = () => { $$('.cell', rail).forEach((b) => b.remove()); rail.insertAdjacentHTML('afterbegin', film(s)); light(); };
    const light = () => { $$('.cell', rail).forEach((b) => current(b, b.dataset.pos === pos)); $$('[data-row]').forEach((li) => li.classList.toggle('on', isPicked(li.dataset.row))); };
    // Switch to a position's checks without moving the video: used by the pictures, and by playback as it passes each position.
    function enter(p, tapped = true) {
      if (p !== pos) { manual.clear(); if (solo && checkById[solo].position !== p) solo = null; }
      pos = p; $('[data-tab="here"]').textContent = E.POSITION_NAMES[p]; if (tab === 'here') pane(); else light(); if (tapped) remember();
    }
    function choose(p) { stop(); solo = null; opened = null; $('#fix').innerHTML = ''; enter(p); frame(s.pos[p]); if (tab !== 'here') light(); }
    /** Go to one check and draw only that. */
    function show(k) { const c = checkById[k]; stop(); $('#fix').innerHTML = ''; manual.clear(); solo = k; pos = c.position; opened = k; if (mode === 'clean') { mode = 'misses'; pressed(); } enter(pos); frame(spotOf(c)); if (tab !== 'here') pane(); light(); remember(); }

    // ── Under the video
    const row = (r, where) => {
      const c = checkFor(r.id, club), low = r.level === 'low', st = low ? 'unsure' : r.status, open = opened === r.id, way = direction(c, r.value), off = r.status !== 'good' && !low;
      return `<li data-row="${r.id}" class="${isPicked(r.id) ? 'on' : ''}"><button class="fault" data-pick="${r.id}" aria-expanded="${open}">${mark(st)}<strong>${c.label}</strong>${reading(c, r)}${gauge(c, r)}<small>${r.id === focusId() ? '<b>Your focus.</b> ' : ''}${rough(r)}${where ? `${E.POSITION_NAMES[c.position]}, target` : 'Target'} ${formatRange(c)}</small></button>
        ${open ? `<div class="open"><p>${low ? unsureText(c, s) : verdict(c, r)}</p>${way && !low ? `<p class="mute small">That’s ${formatValue(c, r.value).replace(/^[+−]/, '')} ${way}.</p>` : ''}<div class="acts"><button data-check="${r.id}">${off ? 'How to fix it' : 'About this check'}</button>${off && !s.tour ? `<button data-go="drill" data-arg='${JSON.stringify({ id: r.id, side: r.side, club })}'>Practice it</button>` : ''}<button data-keep="${r.id}" aria-pressed="${kept.has(r.id)}">${kept.has(r.id) ? 'Kept on' : 'Keep it drawn'}</button>${r.id === 'd-p2club' ? `<button data-mark>${s.shaft?.by === 'you' ? 'Mark it again' : 'Wrong? Mark the clubhead'}</button>${s.shaft?.by === 'you' ? `<button data-auto>${blob ? 'Find it automatically' : 'Remove your mark'}</button>` : ''}` : ''}</div></div>` : ''}</li>`;
    };
    const list = (rs, where) => `<ul class="faults">${rs.map((r) => row(r, where)).join('')}</ul>`;
    const PANES = {
      misses() {
        const f = focusId(), fr = f && res0(f), top = s.priorities.map(res0), also = E.others(s).map(res0), rest = E.shown(s, f).filter((r) => !top.includes(r) && !also.includes(r) && r !== fr);
        const fine = rest.filter((r) => r.level !== 'low'), hazy = rest.filter((r) => r.level === 'low'), feel = s.note || '';
        return `${fr && !top.includes(fr) ? list([fr], true) : ''}${top.length ? list(top, true) : '<p class="lede">Nothing stands out. Every reading SwingLab was sure of is on target.</p>'}
          ${also.length ? `<h2>Also off</h2>${list(also, true)}` : ''}
          ${fine.length ? `<details class="keybox adv" data-fold="fine"><summary>On target, ${fine.length}</summary>${list(fine, true)}</details>` : ''}${hazy.length ? `<details class="keybox adv" data-fold="hazy"><summary>Too unsure to judge, ${hazy.length}</summary>${list(hazy, true)}</details>` : ''}
          <div class="shotrow"><span>How was the shot?</span>${shotButtons(s)}</div>
          ${feelRow(feel, 'What were you feeling?')}
          <div class="pairs"><button class="second" data-versus="best">Beside my best</button><button class="second" data-versus="pro">Beside a pro</button></div>`;
      },
      here() {
        const rs = E.shown(s, focusId()).filter((r) => r.position === pos);
        return `${s.tour ? tourNote(s) : ''}${rs.length ? list(rs, false) : '<p class="lede">The joints needed here weren’t clear enough to measure.</p>'}${s.corrected[pos] ? '<p class="mute small" style="margin-top:12px">You set this position by hand.</p>' : ''}
          ${pos === 'takeaway' && s.view === 'dtl' && !rs.some((r) => r.id === 'd-p2club') ? `<div class="card"><h3>Club at P2</h3><p class="mute small">${s.shaft?.none && Number.isFinite(s.shaft.i) ? 'It looks on line: the club points at the camera here, so there’s nothing to measure.' : E.clubCut(s.shaft, s.width || 9 / 16, 1 / perIn) ? 'The club runs out of the side of the picture here, so it can’t be judged. Film from a little further back.' : 'The club couldn’t be picked out on this swing, so it isn’t judged.'}</p><div class="stack"><button class="second" data-mark>Mark the clubhead</button></div></div>` : ''}`;
      },
      summary() {
        const t = s.tempo, notes = s.problems, slow = s.timing.slow > 1;
        return `${storyHTML(s)}
          <h2>Tempo</h2>${tempoBar(t)}
          ${t.handMph ? `<h2>Hand speed</h2><p><span class="num big2">${Math.round(t.handMph)}</span> mph</p><p class="mute small">The fastest your hands moved on the way down. It’s your hands, not the clubhead. Use it to compare your own swings.</p>` : ''}
          ${s.view === 'dtl' ? `<h2>Alignment</h2>${rails(s)}<p class="mute small">Seen from above, against ${s.stick ? `your alignment stick${s.stick.auto ? ', which was found automatically' : ''}. Parallel is the goal.` : 'the camera’s line. Without a stick this depends on exactly where the phone pointed, so it’s shown but not judged.'}</p>
            <button class="second" style="margin-top:12px" data-go="stick" data-arg='${JSON.stringify({ id })}'>${s.stick ? (s.stick.auto ? 'Check the alignment stick' : 'Change the alignment stick') : 'Mark your alignment stick'}</button>` : ''}
          ${s.tour ? '' : `<h2>${pro ? 'You and a pro' : 'You and the model'}</h2>${pairStrip(s, pro)}${pro ? '<p class="mute small">Tap a position to play both side by side.</p>' : `<p class="mute small">The bottom row is SwingLab’s model golfer.</p><button class="text" data-go="tour" data-arg='${JSON.stringify({ view: s.view })}'>Add a pro’s video</button>`}`}
          ${notes.length ? `<h2>About this video</h2>${notes.map((p) => `<div class="note">${mark('work')}<div><strong>${p.title}</strong><span>${p.text}</span></div></div>`).join('')}` : ''}
          <p class="mute small" style="margin-top:28px">Filmed at ${s.realFps} frames a second${slow ? ', from a slo-mo clip' : ''}, tracked with ${s.model === 'heavy' ? 'high-accuracy' : 'standard'} tracking${s.took ? `, analyzed in ${Math.round(s.took / 1000)} s${s.read === 'jumps' ? ', reading the video the slow way' : ''}` : ''}. SwingLab follows your body. The only thing it looks for on the club is where the shaft points at P2, so it can’t tell you about clubface, club path or ball flight.</p>`;
      },
    };
    const folds = new Set();
    function pane() {
      $$('#pages button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tab === tab)); $('[data-tab="here"]').textContent = E.POSITION_NAMES[pos];
      $('#pane').innerHTML = PANES[tab](); $$('#pane [data-fold]').forEach((d) => { d.open = folds.has(d.dataset.fold); d.addEventListener('toggle', () => (d.open ? folds.add(d.dataset.fold) : folds.delete(d.dataset.fold))); });
      wireFeel([id], (v) => { s.note = v; }); $$('#pane .strip.two button').forEach((b) => b.addEventListener('click', () => (pro ? comparePro(s, pro, b.dataset.pos) : (tab = 'here', choose(b.dataset.pos), scrollTo({ top: 0, behavior: 'smooth' })))));
      $('#newcalls')?.addEventListener('click', () => { S.settings.write({ voiceNew: true }); $('#newcalls').remove(); toast('New checks will be spoken. Change it in Settings'); });
    }
    const versus = (who) => {
      if (who === 'pro') { if (pro) return comparePro(s, pro, pos); toast('Add a pro’s video first'); return go('tour', { view: s.view }); }
      if (mineBest) return go('compare', { ids: [mineBest.id, id], names: ['Your best', 'This swing'], position: pos });
      toast('Tag a shot Good, or mark a best swing, and it’ll be here');
    };
    const chips = () => { const on = [...kept]; $('#chips').innerHTML = on.length ? `<span class="mute small">Kept on</span>${on.map((k) => `<button class="chip t-${stOf(res0(k))}" data-off="${k}" aria-label="Stop drawing ${esc(checkById[k].label)}"><span>${checkById[k].label}</span>${icon('close')}</button>`).join('')}` : ''; };
    $('#chips').addEventListener('click', (e) => { const b = e.target.closest('[data-off]'); if (!b) return; kept.delete(b.dataset.off); if (solo === b.dataset.off) solo = null; manual.set(b.dataset.off, false); chips(); pane(); paint(); });
    $('#pages').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (!b) return; tab = b.dataset.tab; if (tab === 'here') { solo = null; opened = null; } pane(); paint(); remember(); });
    $('#pane').addEventListener('click', (e) => {
      const b = e.target.closest('[data-pick],[data-keep],[data-versus],[data-mark],[data-auto]'); if (!b) return;
      if (b.dataset.versus) return versus(b.dataset.versus);
      if (b.dataset.mark !== undefined) return askClub();
      if (b.dataset.auto !== undefined) return autoClub(b);
      const k = b.dataset.pick || b.dataset.keep;
      if (b.dataset.keep) { if (kept.has(k)) kept.delete(k); else { kept.add(k); toast('Drawn on the whole video. Tap × above to stop'); } chips(); pane(); paint(); return; }
      if (opened === k && isPicked(k)) { opened = null; if (solo === k) solo = null; manual.set(k, false); pane(); paint(); return; } // tap again to put it away
      show(k);
    });

    // ── Marking the clubhead by hand, at the takeaway
    function askClub() {
      stop(); marking = true; pos = 'takeaway'; enter(pos); if (!s.shaft?.to) frame(s.pos.takeaway); scrollTo({ top: 0, behavior: 'smooth' });
      $('#fix').innerHTML = '<div class="fix"><span>Step to where the shaft is level, then tap the clubhead</span><button>Cancel</button></div>'; $('#fix button').addEventListener('click', () => { marking = false; $('#fix').innerHTML = ''; });
    }
    async function setShaft(...found) {
      const was = s.pos.takeaway, wasHit = s.pos.impact, at = i; applyFound(s, track, found);
      try { await S.saveSwing(s, null, null); } catch { toast('That didn’t save. Try again.'); }
      if (!live()) return;
      refilm(); if (solo && !res0(solo)) solo = null; pane(); if ((at === was && s.pos.takeaway !== was) || (at === wasHit && s.pos.impact !== wasHit)) frame(at === was ? s.pos.takeaway : s.pos.impact); else paint();
    }
    // What a mark changes, so it can be put back.
    const clubNow = () => Object.fromEntries(['shaft', 'pos', 'corrected', 'thumbs', 'thumbAt', 'results', 'statuses', 'priorities', 'tempo', 'detect', 'box'].map((k) => [k, s[k]]));
    const settle1 = async () => {
      try { await S.saveSwing(s, null, null); } catch { toast('That didn’t save. Try again.'); }
      if (!live()) return; refilm(); if (solo && !res0(solo)) solo = null; if (opened && !res0(opened)) opened = null; if (pos === 'takeaway') frame(solo ? spotOf(checkById[solo]) : s.pos.takeaway); pane(); paint();
    };
    const undoClub = (was) => ({ text: 'Undo', run: async () => { if (!live()) return; Object.assign(s, was); await settle1(); toast('Put back how it was'); } });
    /** Drops your mark and looks for the club in the video again. With no video left, it just drops the mark. */
    async function autoClub(b) {
      stop(); const was = clubNow(); b.disabled = true; if (blob) b.textContent = 'Looking for the club';
      let found = null, thumb = null, next = null;
      const guess = E.findPositions(track, s.view, s.hand)?.takeaway, start = (Number.isFinite(guess) && E.movePosition(s.pos, 'takeaway', guess, track.length)) || s.pos; // where the takeaway was before you marked it
      try {
        if (blob) {
          const c = await M.openClip(blob);
          try {
            found = await M.findClub(c.video, track, start, { view: s.view, hand: s.hand, heightIn: s.heightIn, slow: s.timing?.slow || 1, club, stopped: () => !live() }); if (!live()) return;
            next = E.atShaft(start, found, track.length); if (next.takeaway !== s.pos.takeaway) thumb = await M.still(c.video, track[next.takeaway].t);
          } finally { c.close(); }
        }
      } catch { if (live()) { pane(); toast('The video couldn’t be read. Your mark is still there'); } return; }
      if (!live()) return;
      if (blob && !found) { pane(); return toast('You’re too small in the picture to pick out the club. Your mark is still there'); }
      if (!next) next = start;
      s.corrected = { ...s.corrected }; delete s.corrected.takeaway;
      if (thumb) { s.thumbs = { ...s.thumbs, takeaway: thumb }; if (s.thumbAt) { s.thumbAt = { ...s.thumbAt }; delete s.thumbAt.takeaway; } }
      else if (next.takeaway !== s.pos.takeaway) s.thumbAt = { ...s.thumbAt, takeaway: s.thumbAt?.takeaway ?? s.pos.takeaway }; // the picture belongs to the old frame
      s.pos = next; s.shaft = found || { none: true, both: true, timed: true, v: FINDER }; Object.assign(s, remeasure(s, track)); s.box = E.swingBox(track, s.pos, s.width); await settle1(); if (!live()) return;
      toast(!blob ? 'Your mark is gone' : found.to ? (!res0('d-p2club') && E.clubCut(found, s.width || 9 / 16, 1 / perIn) ? 'The club runs out of the picture, so it isn’t judged' : 'Found the club') : Number.isFinite(found.i) ? 'The club looks on line' : 'It couldn’t pick out the club, so it isn’t judged', undoClub(was));
    }
    async function markClub(px, py) {
      const was = clubNow(); marking = false; $('#fix').innerHTML = ''; const h = E.bestOf(track[i].p[E.roles(s.hand).LWr], track[i].p[E.roles(s.hand).TWr]);
      await setShaft({ i, from: [h[0], h[1]], to: [px, py], inches: ((h[0] - px) * (s.hand === 'left' ? -1 : 1)) / perIn, by: 'you' }, clip ? await M.still(clip.video, track[i].t).catch(() => null) : null);
      if (live()) { if (res0('d-p2club')) show('d-p2club'); toast('Clubhead marked', undoClub(was)); }
    }

    // ── Playing. It loops, stopping for a moment on the finish, until you pause it.
    function stop() { if (!playing) return; playing = false; cancelAnimationFrame(raf); clearTimeout(again); clip?.video.pause(); $('.go').innerHTML = icon('play'); $('.go').setAttribute('aria-label', 'Play in slow motion'); }
    let again;
    async function play() {
      if (!blob) return toast('This video isn’t on the phone any more. Slide along the pictures instead');
      if (!clip) return toast('The video is still opening');
      const a = s.pos.address, z = s.pos.finish; solo = null; manual.clear(); $('#fix').innerHTML = '';
      if (i < a - 2 || i >= z) { i = a; await M.seek(clip.video, track[a].t); }
      playing = true; $('.go').innerHTML = icon('pause'); $('.go').setAttribute('aria-label', 'Pause');
      const roll = async () => {
        if (!playing || !live()) return;
        clip.video.playbackRate = E.clamp(s.timing.slow / speed, 0.07, 8); try { await clip.video.play(); } catch { return stop(); }
        const tick = () => { if (!playing) return; i = nearest(clip.video.currentTime); paint(); if (clip.video.currentTime >= track[z].t || clip.video.ended) { clip.video.pause(); i = z; paint(); again = setTimeout(async () => { if (!playing) return; await M.seek(clip.video, track[a].t).catch(() => {}); roll(); }, 700); return; } raf = requestAnimationFrame(tick); };
        tick();
      };
      roll();
    }
    const toggle = () => (playing ? (stop(), frame(i), pane(), remember()) : play());
    const SPEEDS = { 1: '1×', 4: '¼×', 8: '⅛×' }, speedText = () => { $('.speed').textContent = SPEEDS[speed]; };
    $('.speed').addEventListener('click', () => { speed = { 4: 8, 8: 1, 1: 4 }[speed]; S.settings.write({ speed }); speedText(); if (clip) clip.video.playbackRate = E.clamp(s.timing.slow / speed, 0.07, 8); });
    $('.go').addEventListener('click', toggle); $('#prev').addEventListener('click', () => nudge(-1)); $('#next').addEventListener('click', () => nudge(1));

    // ── What's drawn
    const pressed = () => { $$('[data-layer]').forEach((b) => b.setAttribute('aria-pressed', !!on2()[b.dataset.layer])); $$('#mode button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === mode)); const g = $('#ghost'); if (g) { g.setAttribute('aria-pressed', !!ghost); g.textContent = ghost ? `Ghost: ${ghost.short}` : 'Ghost'; } };
    $('#draw').addEventListener('click', (e) => { const p = $('#lines'); p.hidden = !p.hidden; e.currentTarget.setAttribute('aria-expanded', !p.hidden); S.settings.write({ linesOpen: !p.hidden }); paint(); });
    $('.keybox', $('#lines')).addEventListener('toggle', (e) => S.settings.write({ keyOpen: e.target.open }));
    $$('[data-layer]').forEach((b) => b.addEventListener('click', () => { const l = on2(), k = b.dataset.layer; l[k] = !l[k]; if (mode !== 'clean') S.settings.write({ layers2: layers }); pressed(); paint(); }));
    $$('#mode button').forEach((b) => b.addEventListener('click', () => { mode = b.dataset.mode; bare = {}; solo = null; manual.clear(); kept.clear(); S.settings.write({ show: mode }); pressed(); chips(); pane(); paint(); if (mode === 'focus' && !focusId()) toast('Open a check, then How to fix it, to make it your focus'); }));
    // The ghost: another swing's body over yours at the same moment. Off, then your best swing, then a pro.
    const spirits = [mineBest && { q: mineBest, short: 'best', long: `your best swing, ${dayOf(mineBest.date)}` }, pro && { q: pro, short: 'pro', long: 'the pro’s swing' }].filter(Boolean);
    const haunt = async (n) => { const g = spirits[n]; ghost = null; if (g) { const t = await S.getTrack(g.q.id); if (!live()) return; if (t) ghost = { ...g, n, track: t, pos: g.q.pos, hand: g.q.hand }; } pressed(); paint(); remember(); };
    $('#ghost')?.addEventListener('click', () => (spirits.length ? haunt(ghost ? ghost.n + 1 : 0) : toast('Tag a shot Good, mark a best swing or add a pro’s video first')));

    // ── Sliding: along the pictures, or sideways anywhere on the video
    rail.addEventListener('click', (e) => { const b = e.target.closest('.cell'); if (b && !slid) choose(b.dataset.pos); });
    rail.addEventListener('keydown', (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); nudge(d); } });
    let slid = false, from = null;
    rail.addEventListener('pointerdown', (e) => { slid = false; from = e.clientX; });
    rail.addEventListener('pointermove', (e) => { if (from === null || (!slid && Math.abs(e.clientX - from) < 7)) return; if (!slid) { slid = true; try { rail.setPointerCapture(e.pointerId); } catch { /* the finger's already up */ } } const b = rail.getBoundingClientRect(); slide(stripFrame(s.pos, (e.clientX - b.left) / b.width, track.length)); });
    for (const n of ['pointerup', 'pointercancel']) rail.addEventListener(n, () => { from = null; if (slid) remember(); });
    {
      const pts = new Map(); let pinch = null, tap = null, last = { t: 0, x: 0, y: 0 }, drag = null, once1;
      const at = (e) => { const r = stage.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
      stage.addEventListener('gesturestart', (e) => e.preventDefault()); // Safari's own page zoom
      stage.addEventListener('pointerdown', (e) => {
        if (e.target.closest('button')) return;
        const p = at(e); pts.set(e.pointerId, p); stage.setPointerCapture(e.pointerId); tap = pts.size === 1 ? { ...p, t: Date.now(), moved: false } : null; drag = pts.size === 1 && e.clientX > EDGE ? { x: p.x, i } : null;
        if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, c: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, from: { zoom, tx, ty } }; }
      });
      stage.addEventListener('pointermove', (e) => {
        if (!pts.has(e.pointerId)) return;
        const p = at(e), old = pts.get(e.pointerId); pts.set(e.pointerId, p); if (tap && Math.hypot(p.x - tap.x, p.y - tap.y) > 8) tap.moved = true;
        if (pinch && pts.size >= 2) {
          const [a, b] = [...pts.values()], c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          zoomAt((pinch.from.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.d, pinch.c.x, pinch.c.y, pinch.from); tx += c.x - pinch.c.x; ty += c.y - pinch.c.y; place();
        } else if (zoom > 1 && pts.size === 1) { tx += p.x - old.x; ty += p.y - old.y; place(); }
        else if (drag && tap?.moved && !marking) { const k = drag.i + ((p.x - drag.x) / stage.clientWidth) * (s.pos.finish - s.pos.address) * 0.9; if (Math.round(k) !== i) slide(k); }
      });
      const lift = (e) => {
        if (!pts.delete(e.pointerId)) return;
        if (pts.size < 2) pinch = null;
        if (tap && !tap.moved && !pts.size && e.type === 'pointerup') {
          if (marking) markClub((tap.x - base.x - tx) / zoom / base.h, (tap.y - base.y - ty) / zoom / base.h);
          else if (Date.now() - tap.t < 300) {
            clearTimeout(once1); const { x: a, y: b } = tap;
            if (Date.now() - last.t < 320 && Math.hypot(a - last.x, b - last.y) < 40) { zoomAt(zoom > 1 ? 1 : 2.5, a, b); last = { t: 0, x: 0, y: 0 }; } else { last = { t: Date.now(), x: a, y: b }; once1 = setTimeout(() => { if (live() && blob) toggle(); }, 330); } // one tap plays or pauses, two zoom
          }
        } else if (tap?.moved) remember();
        if (!pts.size) tap = drag = null;
      };
      stage.addEventListener('pointerup', lift); stage.addEventListener('pointercancel', lift);
      $('#unzoom').addEventListener('click', () => { zoom = 1; place(); });
    }

    // ── Other swings, sharing and the rest
    const flip = (d) => { const q = mates[at0 + d]; if (q) go('results', { id: q.id, position: pos, check: q.results.some((r) => r.id === solo) ? solo : null, tab, spirit: ghost?.short || null }, { keep: false }); };
    $('#older')?.addEventListener('click', () => flip(-1)); $('#newer')?.addEventListener('click', () => flip(1));
    $('#more').addEventListener('click', () => {
      stop(); const go1 = (n, arg) => `data-go="${n}" data-arg='${JSON.stringify(arg)}'`;
      openSheet(`<h1>${name}</h1><p class="mute">${when(s.date)}</p><div class="setlist">
        <button class="setrow" data-act="picture"><span>Share this picture<small>${E.POSITION_NAMES[pos]}, with what’s drawn on it</small></span></button>
        ${blob ? '<button class="setrow" data-act="clip"><span>Share a slow-motion clip<small>The swing with your lines drawn, stopping on the miss</small></span></button>' : ''}
        ${s.tour ? '' : `<button class="setrow" data-act="best"><span>Beside my best swing${mineBest ? `<small>${mineBest.best ? 'The one you marked' : 'Your cleanest shot tagged good'}, ${dayOf(mineBest.date)}</small>` : ''}</span></button><button class="setrow" data-act="pro">${pro ? 'Beside a pro' : 'Add a pro’s video'}</button>
        <button class="setrow switch" role="switch" id="best" aria-checked="${!!s.best}"><span>My best swing<small>The one others are held up against</small></span><i></i></button>${s.drill ? '' : warmSwitch(!!s.warmup, 'Leave it out of Trends and your biggest misses')}`}
        ${s.view === 'dtl' ? `<button class="setrow" ${go1('stick', { id })}>Alignment stick</button>` : ''}
        ${s.batch ? `<button class="setrow" ${go1('session', { batch: s.batch })}>The whole session</button>` : ''}
        <button class="setrow danger" data-act="del">Delete this swing</button></div>`);
      wireWarm([id]);
      $('#best', sheet)?.addEventListener('click', async (e) => {
        const b = e.currentTarget, on = !s.best, others = every.filter((q) => q.best && q.view === s.view && (q.club || 'iron') === club && q.hand === s.hand && q.id !== id).map((q) => q.id);
        try { await S.patchSwings(others, { best: false }); await S.patchSwings([id], { best: on }); } catch { return toast('That didn’t save. Try again.'); }
        s.best = on; b.setAttribute('aria-checked', on);
      });
      $$('[data-act]', sheet).forEach((b) => b.addEventListener('click', async () => {
        const act = b.dataset.act;
        if (act === 'best' || act === 'pro') { closeSheet(); return versus(act); }
        if (act === 'del') { closeSheet(); return removeSwing(s, track, blob); }
        shareSwing(act);
      }));
    });
    /** Draws one frame for sharing: your picture cropped to the shape, what's on screen now, and what it says. */
    const card = (g, W, H, picture, k, { picks, layers: l, words }) => {
      const c = E.cropTo(s.box, W / H, s.width), big = H / c.h; g.save(); g.fillStyle = '#071210'; g.fillRect(0, 0, W, H);
      g.save(); g.scale(big, big); g.translate(-c.x, -c.y); picture(g);
      const o = { frame: track[k], address: track[s.pos.address], track, index: k, pos: s.pos, view: s.view, hand: s.hand, width: c.x + c.w, unit: 2 / big, perIn, shaft: s.shaft, slot: picks.some((r) => r.id === 'd-slot') && s.ball ? E.clubGuide({ track, pos: s.pos, view: s.view, hand: s.hand, heightIn: s.heightIn, index: k, club: s.club, ball: s.ball }).zone : null };
      drawOverlay(g, { ...o, ...l, ghost: ghost ? ghostAt({ track, pos: s.pos, hand: s.hand }, ghost, k) : null, guide: l.club ? guideFor(s, track, k, model) : null, model: l.club && model ? { back: model.back, down: model.down, own: model.own, t: model.timeOf(k), now: model.at(model.timeOf(k)) } : null });
      for (const r of picks) drawOverlay(g, { ...o, focus: checkById[r.id], status: stOf(r) });
      g.restore();
      const u = W / 393, fade = (a, b, y, h) => { const f = g.createLinearGradient(0, y, 0, y + h); f.addColorStop(0, a); f.addColorStop(1, b); g.fillStyle = f; g.fillRect(0, y, W, h); };
      fade('#071210cc', '#07121000', 0, 90 * u); g.fillStyle = '#f1f4ea'; g.textBaseline = 'alphabetic'; g.font = `700 ${22 * u}px -apple-system, system-ui, sans-serif`; g.fillText(words[0], 18 * u, 40 * u);
      const lines = words.slice(1); if (lines.length) { fade('#07121000', '#071210e6', H - (70 + 46 * lines.length) * u, (70 + 46 * lines.length) * u); lines.forEach(([t, v, st], n) => { const y = H - (24 + 44 * (lines.length - 1 - n)) * u; g.fillStyle = '#f1f4ea'; g.font = `650 ${21 * u}px -apple-system, system-ui, sans-serif`; g.fillText(t, 18 * u, y); g.fillStyle = COLOR[st]; g.font = `800 ${34 * u}px ${NUM}`; g.textAlign = 'right'; g.fillText(v, W - 18 * u, y + 2 * u); g.textAlign = 'left'; }); }
      g.restore();
    };
    const sayings = (rs) => rs.slice(0, 3).map((r) => { const c = checkFor(r.id, club); return [c.label, formatValue(c, r.value), stOf(r)]; });
    async function shareSwing(kind) {
      const drawn = () => s.results.filter((r) => isPicked(r.id) && r.level !== 'low'), day = new Date(s.date).toLocaleDateString('en-CA');
      openSheet(`<h1>${kind === 'clip' ? 'Slow-motion clip' : 'Picture'}</h1><div class="sharebox"><canvas></canvas></div><p class="mute small" id="shnote" role="status">${kind === 'clip' ? 'Making your clip. Keep SwingLab open.' : ''}</p><div class="meter" id="shm" ${kind === 'clip' ? '' : 'hidden'}><i></i></div><div class="stack" style="margin-top:14px"><button class="main" id="send" disabled>${kind === 'clip' ? 'Getting it ready' : 'Share'}</button></div>`);
      const cv = $('.sharebox canvas', sheet), send = $('#send', sheet), open = () => cv.isConnected && live(); let file = null;
      try {
        if (kind === 'picture') {
          cv.width = 1080; cv.height = 1920; const rs = drawn(), src = clip?.video; if (src) await M.seek(src, track[i].t);
          const img = src || await new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = s.thumbs[pos]; });
          card(cv.getContext('2d'), 1080, 1920, (g) => g.drawImage(img, 0, 0, s.width, 1), i, { picks: rs, layers: on2(), words: [E.POSITION_NAMES[E.POSITIONS.find((p) => s.pos[p] === i) || pos], ...sayings(rs)] });
          const b = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.92)); file = new File([b], `Swing ${day} ${E.POSITION_NAMES[pos]}.jpg`, { type: 'image/jpeg' });
        } else {
          // A quarter of true speed, holding for a moment on each of the misses that are drawn (or your biggest).
          const W = 720, H = 1280, rs = drawn().length ? drawn() : s.priorities.slice(0, 1).map(res0), stops = new Map(rs.map((r) => [spotOf(checkById[r.id]), 0])), a = s.pos.address, z = s.pos.finish, fps = 30, span = (track[z].t - track[a].t) / s.timing.slow * 4, order = [];
          let done = -1; for (let n = 0; n <= span * fps; n++) { const k = nearest(track[a].t + (n / fps / 4) * s.timing.slow); for (const f of stops.keys()) if (f > done && f <= k) for (let h = 0; h < fps * 1.3; h++) order.push(f); order.push(k); done = Math.max(done, k); } for (let h = 0; h < 12; h++) order.push(z);
          cv.width = W; cv.height = H; const big = cv.getContext('2d'); let n = 0;
          const got = await M.makeClip(blob, track, order, { width: W, height: H, fps, stopped: () => !open(), step: (f) => { const b = $('#shm i', sheet); if (b) b.style.width = `${f * 100}%`; }, paint: (g, picture, k, vw) => {
            const sec = sectionAt(k), on = rs.filter((r) => { const c = checkById[r.id], f = spotOf(c); return k === f || PATHS.includes(c.draw) || (k > f && k < sectionEnd(c.position)); });
            card(g, W, H, (q) => { q.save(); q.scale(s.width / vw, s.width / vw); picture(q); q.restore(); }, k, { picks: on, layers: on2(), words: [E.POSITION_NAMES[sec], ...sayings(on.filter((r) => k >= spotOf(checkById[r.id])))] }); if (n++ % 6 === 0) big.drawImage(g.canvas, 0, 0, W, H);
          } });
          if (!open()) return; if (!got) throw new Error('This phone can’t make video files. Share a picture instead.'); file = new File([got], `Swing ${day}.mp4`, { type: 'video/mp4' });
        }
      } catch (e) { if (open()) $('#shnote', sheet).textContent = e.message || 'That didn’t work. Try again.'; return; }
      if (!open()) return; if (kind === 'clip') { $('#shnote', sheet).textContent = `Ready, ${(file.size / 1e6).toFixed(1)} MB. Save Video puts it in Photos.`; $('#shm', sheet).hidden = true; }
      send.disabled = false; send.textContent = 'Share'; send.addEventListener('click', () => shareFile(file, 'Shared'));
    }

    // Reading down the list, the tab bar slides out of the way. It's back as soon as you scroll up.
    let wasY = scrollY; const scrolled = () => { const y = scrollY, end = y > document.documentElement.scrollHeight - innerHeight - 40; if (Math.abs(y - wasY) < 6) return; tabs.classList.toggle('away', y > wasY && y > 40 && !end); wasY = y; };
    addEventListener('scroll', scrolled, { passive: true });
    const ro = new ResizeObserver(() => fitPicture()); ro.observe(stage);
    leave = () => { removeEventListener('scroll', scrolled); tabs.classList.remove('away'); stop(); ro.disconnect(); clip?.close(); if (swingUI?.id === id) swingUI = null; };
    swingUI = { id, show }; if (fresh) trail = [];
    speedText(); pressed(); pane(); light(); fitPicture(); remember();
    if (spirit) haunt(spirits.findIndex((g) => g.short === spirit)).catch(() => {}); // still on after flipping to another swing
    if (blob) M.openClip(blob).then(async (c) => {
      if (!live()) return c.close();
      c.video.classList.remove('offstage'); $('canvas', box).before(c.video); await M.seek(c.video, track[i].t); if (!live()) return c.close(); clip = c; $('img', box)?.remove(); toVideo(i);
      // Not looked for the club, the ball or the moment it left yet: look now, on a second copy so the video on screen stays put.
      if (needsClub(s)) { const got = await lookForClub(s, track, blob, live); if (got && live() && needsClub(s) && !marking) await setShaft(...got); }
    }).catch(() => { if (live() && !clip) toast('The video couldn’t be opened. The pictures still work'); });
  },
  // The old name for the same screen, still used by links to one position or check.
  timeline(arg, live) { return SCREENS.results(arg, live); },

  async history({ view = null, pick = null, tag = null } = {}, live) {
    const all = await S.listSwings();
    if (!live()) return;
    const list = all.filter((s) => (!view || s.view === view) && (!tag || pick || (tag === 'driver' ? s.club === 'driver' : s.shot === tag))), chosen = pick || [], tours = pick ? [] : list.filter((s) => s.tour), mine = list.filter((s) => !s.tour);
    const months = new Map(); if (!pick) for (const s of mine) { const d = new Date(s.date), k = dateText(d, { month: 'long', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) }); if (!months.has(k)) months.set(k, []); months.get(k).push(s); }
    app.innerHTML = `<h1>History</h1>
      ${all.length ? `<div class="choice" style="margin-top:16px" role="group" aria-label="Camera angle">${[[null, 'All'], ['face', 'Face-on'], ['dtl', 'Down the line']].map(([v, t]) => `<button data-view="${v ?? ''}" aria-pressed="${v === view}">${t}</button>`).join('')}</div>` : ''}
      ${!all.length ? '<p class="lede">Swings you analyze are saved here, on this phone only.</p><div class="stack"><button class="main" data-go="source">Analyze a swing</button></div>' : ''}
      ${pick ? `<p class="lede">${chosen.length ? 'Now pick a second swing from the same angle.' : 'Pick two swings from the same angle.'}</p><button class="text" id="nopick">Cancel</button>` : all.length > 1 ? `<div class="scroller">${[['good', 'Good shots'], ['bad', 'Bad shots'], ...(all.some((s) => s.club === 'driver') ? [['driver', 'Driver']] : [])].map(([k, t]) => `<button data-tag="${k}" aria-pressed="${tag === k}">${t}</button>`).join('')}<button id="cmp">Compare two</button></div>` : ''}
      ${pick ? swingRows(list, chosen) : [...months].map(([m, ss]) => `<h2>${m}</h2>${tag ? swingRows(ss) : groupedRows(ss)}`).join('')}
      ${tours.length ? `<h2>Tour players</h2>${swingRows(tours)}` : ''}${all.length && !list.length ? `<p class="lede">No ${tag === 'driver' ? 'driver swings' : tag ? `shots tagged ${tag}` : 'swings'}${view ? ' from this angle' : ''} yet.</p>` : ''}`;
    $$('[data-view]').forEach((b) => b.addEventListener('click', () => go('history', { view: b.dataset.view || null, tag, ...(pick ? { pick: [] } : {}) }, { keep: false })));
    $$('[data-tag]').forEach((b) => b.addEventListener('click', () => go('history', { view, tag: tag === b.dataset.tag ? null : b.dataset.tag }, { keep: false })));
    $('#cmp')?.addEventListener('click', () => go('history', { view, pick: [] }, { keep: false }));
    $('#nopick')?.addEventListener('click', () => go('history', { view }, { keep: false }));
    if (pick) $$('.rows .row').forEach((b) => b.addEventListener('click', () => {
      const s = all.find((q) => q.id === b.dataset.id), next = chosen.includes(s.id) ? chosen.filter((k) => k !== s.id) : [...chosen, s.id];
      if (next.length === 2) return go('compare', { ids: next.sort((a, c) => all.find((q) => q.id === a).date - all.find((q) => q.id === c).date) });
      go('history', { view: next.length ? s.view : view, pick: next }, { keep: false, y: scrollY });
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
      const name = E.POSITIONS[p], rows = CHECKS.filter((c) => c.view === A.s.view && c.position === name && !c.retired).map((c) => [c, ...[A, B].map((q) => q.s.results.find((r) => r.id === c.id))]).filter(([c, a, b]) => ![a, b].some((r) => r?.under) && (c.when !== 'miss' || (a && !a.quiet) || (b && !b.quiet)));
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
      <div class="stage plain" style="--aspect:${s.width}"><div class="box"><canvas id="pic"></canvas></div></div>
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
    const club = arg.club || every[0]?.club || 'iron', f = T.focus(every, { club }), hand = every[0]?.hand || 'right', shown = new Set(), mine = S.settings.read().focus;
    const day = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), open = f.items.some((it) => it.id === arg.open) ? arg.open : f.items[0]?.id;
    app.innerHTML = `${bar('')}<h1>What to work on</h1><div class="choice" style="margin-top:16px" id="fc" role="group" aria-label="Club">${Object.entries(CLUBS).map(([k, t]) => `<button data-v="${k}" aria-pressed="${k === club}">${t}</button>`).join('')}</div>
      ${!f.items.length ? `<p class="lede">${f.n < 3 ? `This needs at least 3 ${CLUBS[club].toLowerCase()} swings from the last month. Analyze a few more and it fills in.` : `Nothing is missing often enough to single out in your last ${f.n} ${CLUBS[club].toLowerCase()} swings. Nice work.`}</p>`
    : `<p class="mute small" style="margin-bottom:12px">From your last ${f.n} swings${f.n > 1 ? `, ${day(f.from)}${T.dayKey(f.from) !== T.dayKey(f.to) ? ` to ${day(f.to)}` : ''}` : ''}.</p>
      ${f.items.map((it) => {
        const c = checkFor(it.id, club), st = it.issues * 2 >= it.misses ? 'issue' : 'work', r = { status: st, side: it.side }, ds = drillsFor(c, r), fresh = ds.filter((d) => !shown.has(d.key)), again = ds.filter((d) => shown.has(d.key)); ds.forEach((d) => shown.add(d.key));
        return `<details class="work" ${it.id === open ? 'open' : ''}><summary><span><strong>${checkTitle(c)}</strong><small>Usually ${formatValue(c, it.typical)}, target ${formatRange(c)}</small></span><b class="num t-${st}">${it.misses}<i>of ${it.n}</i></b></summary>
          ${gauge(c, { value: it.typical, status: st, level: 'medium' })}
          ${it.trend ? `<p class="small ${it.trend === 'better' ? 't-good' : 't-work'}" style="margin-top:4px">${it.trend === 'better' ? 'Missing less often in your newer swings.' : 'Missing more often in your newer swings.'}</p>` : ''}
          <p style="margin-top:8px">${verdict(c, r)}</p>
          ${fresh.map((d, n) => { const body = `${drillSVG(d.key, hand)}<p class="mute">${d.how}</p>`; return n ? `<details class="keybox drill"><summary>Another drill: ${lower(d.name)}</summary>${body}</details>` : `<h3 style="margin-top:18px">${d.name}</h3>${body}`; }).join('')}
          ${again.length ? `<p class="mute small" style="margin-top:8px">Also helps: ${again.map((d) => d.name).join(', ')}, above.</p>` : ''}
          <button class="main" style="margin-top:16px" data-go="drill" data-arg='${JSON.stringify({ id: it.id, side: it.side, club })}'>Practice it with a streak</button>
          <div class="acts"><button data-ex="${it.example}" data-see="${it.id}">See it in your latest swing</button>${mine === it.id ? '' : `<button data-focus="${it.id}">Make it my focus</button>`}</div></details>`;
      }).join('')}
      <p class="mute small" style="margin-top:20px">Ranked by how often you miss, by how much, and how much it matters. When two are close, the earlier one in the swing comes first, since it often causes later ones. Only readings SwingLab was reasonably sure of are counted. Some targets are coaching guidelines rather than tour data; tap a check in any swing to see which.</p>`}`;
    $$('#fc button').forEach((b) => b.addEventListener('click', () => go('focus', { club: b.dataset.v }, { keep: false })));
    $$('.work').forEach((d) => d.addEventListener('toggle', () => { if (d.open) $$('.work').forEach((o) => { if (o !== d) o.open = false; }); }));
    $$('[data-ex]').forEach((b) => b.addEventListener('click', () => go('results', { id: b.dataset.ex, check: b.dataset.see })));
    $$('[data-focus]').forEach((b) => b.addEventListener('click', () => { S.settings.write({ focus: b.dataset.focus }); b.remove(); toast(`Focusing on ${lower(checkById[b.dataset.focus].label)}`); }));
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
    const all = T.ofClub(every, club), focusId = S.settings.read().focus; // irons and driver have different targets, so they're tracked apart
    view ||= checkById[metric]?.view || (all.some((s) => s.view === checkById[focusId]?.view) && checkById[focusId].view) || all[0]?.view || every[0]?.view || 'face';
    const since = span ? Date.now() - span * 864e5 : 0, mine = all.filter((s) => s.view === view), inSpan = mine.filter((s) => s.date >= since);
    const head = `<h1>Trends</h1>
      <div class="picks"><div class="choice" id="tc" role="group" aria-label="Club">${Object.entries(CLUBS).map(([k, t]) => `<button data-v="${k}" aria-pressed="${k === club}">${t}</button>`).join('')}</div>
      <div class="choice" id="tv" role="group" aria-label="Camera angle">${[['face', 'Face-on'], ['dtl', 'Down the line']].map(([v, t]) => `<button data-v="${v}" aria-pressed="${v === view}">${t}</button>`).join('')}</div></div>`;
    const links = `<div class="setlist" style="margin-top:28px"><button class="setrow" data-go="focus" data-arg='${JSON.stringify({ club })}'>Biggest misses and drills</button><button class="setrow" data-go="shots" data-arg='${JSON.stringify({ view, club })}'>Good shots vs. bad shots</button></div>`;
    const wirePicks = () => {
      $$('#tv button').forEach((b) => b.addEventListener('click', () => go('trends', { view: b.dataset.v, span, club }, { keep: false })));
      $$('#tc button').forEach((b) => b.addEventListener('click', () => go('trends', { view, span, club: b.dataset.v }, { keep: false })));
    };
    if (mine.length < 2) {
      app.innerHTML = `${head}<p class="lede">Trends need a few ${VIEW[view].toLowerCase()} swings, ideally across several days. Bulk-import a practice session to get started.</p><div class="stack"><button class="main" data-go="source" data-arg='${JSON.stringify({ view })}'>Analyze swings</button></div>${links}`;
      return wirePicks();
    }
    const ch = new Map(T.changes(all, view, { club }).map((c) => [c.id, c])), read = (id) => T.byDay(T.readings(inSpan, id, false, true));
    const options = CHECKS.filter((c) => c.view === view && T.readings(inSpan, c.id, false, c.id === focusId).length >= 2).map((c) => checkFor(c.id, club)), has = (id) => options.some((c) => c.id === id);
    const top = T.focus(all, { club }).items.map((q) => q.id).find(has);
    metric = has(metric) ? metric : has(focusId) ? focusId : top || options[0]?.id;
    const latest = options.map((c) => { const dd = read(c.id), last = dd[dd.length - 1]; return { c, dd, last, st: statusOf(c, last.median) }; });
    const moved = (id) => { const v = ch.get(id)?.verdict; return v === 'better' || v === 'worse' ? `<b class="${v === 'better' ? 't-good' : 't-work'}">${v === 'better' ? 'Better' : 'Worse'}.</b> ` : ''; };
    const trow = ({ c, dd, last, st }) => `<li><button class="trow" data-metric="${c.id}"><span><strong>${c.label}</strong><small>${moved(c.id)}${E.POSITION_NAMES[c.position]}</small></span>${dd.length > 1 ? spark(dd, c, st) : gauge(c, { value: last.median, status: st, level: 'medium' })}${reading(c, { value: last.median, status: st, level: 'medium' })}</button></li>`;
    const off = latest.filter((q) => q.st !== 'good'), fine = latest.filter((q) => q.st === 'good' && q.c.when !== 'miss');
    const cons = T.consistency(inSpan, view, 4, club).filter((c) => Number.isFinite(c.score)), tempoDays = T.tempoByDay(inSpan), speedDays = T.byDay(inSpan.filter((s) => s.tempo?.handMph).map((s) => ({ date: s.date, value: s.tempo.handMph })));
    const days = new Set(inSpan.map((s) => T.dayKey(s.date))).size;
    app.innerHTML = `${head}<div id="main"></div>
      <div class="choice" id="span" role="group" aria-label="How far back">${[[30, '30 days'], [90, '90 days'], [0, 'All']].map(([v, t]) => `<button data-v="${v}" aria-pressed="${v === span}">${t}</button>`).join('')}</div>
      <p class="mute small">${inSpan.length} swings over ${days} ${days === 1 ? 'day' : 'days'}. Only readings SwingLab is reasonably sure of count. Better and worse compare your last 7 days of practice with the month before.</p>
      ${off.length ? `<h2>Off target</h2><ul class="trows">${off.map(trow).join('')}</ul>` : ''}
      ${fine.length ? `<details class="keybox adv" ${off.length ? '' : 'open'}><summary>On target, ${fine.length}</summary><ul class="trows">${fine.map(trow).join('')}</ul></details>` : ''}
      ${options.length ? '' : '<p class="lede">Not enough confident readings in this period yet.</p>'}
      ${tempoDays.length ? `<h2>Tempo</h2>${dayChart(tempoDays, { range: [2.7, 5.1], margin: 0.4 }, (v) => `${v.toFixed(1)} to 1`, 'Tempo')}<p class="mute small">${tempoDays.length > 1 ? 'Shaded: the range most tour players fall in.' : 'Most tour players are between 2.7 and 5.1 to 1.'} Consistency matters more than the number.</p>` : ''}
      ${speedDays.length ? `<h2>Hand speed</h2>${dayChart(speedDays, { range: [0, 0], margin: 2 }, (v) => `${Math.round(v)} mph`, 'Hand speed')}<p class="mute small">From slo-mo clips only. Hands, not the clubhead.</p>` : ''}
      ${cons.length >= 4 ? `<details class="keybox adv"><summary>Most and least consistent</summary><p class="mute small">How much each reading moves from swing to swing, compared with how much room its target allows.</p>
        <table style="margin-top:8px"><tbody>${[...cons.slice(0, 2), ...cons.slice(-2).reverse()].map((c, i) => `<tr><td>${checkById[c.id].label}<small>${E.POSITION_NAMES[checkById[c.id].position]}</small></td><td class="${i < 2 ? 't-good' : 't-work'}">${i < 2 ? 'Steady' : 'Varies'}</td></tr>`).join('')}</tbody></table></details>` : ''}${links}`;
    // The big chart at the top. Tap any row to put that check in it.
    const main = (id) => {
      const c = id && checkFor(id, club); if (!c) return $('#main').remove();
      const dd = read(id), k = ch.get(id), last = dd[dd.length - 1]; if (!dd.length) return;
      const feels = [...new Map(T.ofClub(every, club).filter((s) => s.feel && s.batch && s.view === view && s.date >= since).map((s) => [s.batch, s])).values()].sort((a, b) => b.date - a.date).slice(0, 5)
        .map((s) => ({ s, rs: T.readings(mine.filter((q) => q.batch === s.batch), id, false, true) })).filter((q) => q.rs.length);
      const say = !k ? (dd.length < 2 ? 'Practice on another day and the line starts.' : 'Better or worse shows once there are 3 recent swings and 3 from the month before.') : k.verdict === 'steady' ? `Holding steady, ${formatValue(c, k.before)} before and ${formatValue(c, k.now)} now.` : `<b class="${k.verdict === 'better' ? 't-good' : 't-work'}">${k.verdict === 'better' ? 'Better' : 'Worse'}.</b> Usually ${formatValue(c, k.now)} now, ${formatValue(c, k.before)} the month before.${k.steadier !== null && Math.abs(k.steadier) > 0.25 ? ` ${k.steadier > 0 ? 'More' : 'Less'} consistent too.` : ''}`;
      $('#main').innerHTML = `<div class="plotcard first"><div class="phead"><h3>${checkTitle(c)}${id === focusId ? ' <span class="tag">Your focus</span>' : ''}</h3>${reading(c, { value: last.median, status: statusOf(c, last.median), level: 'medium' })}</div>${dayChart(dd, c, (v) => formatValue(c, v), c.label)}<p>${say}</p>
        ${feels.length ? `<h3 style="margin-top:18px">What you were feeling</h3><ul class="feels">${feels.map(({ s, rs }) => { const v = E.median(rs.map((r) => r.value)); return `<li><button data-go="session" data-arg='${JSON.stringify({ batch: s.batch })}'><span>${esc(s.feel)}<small>${dayOf(s.date)}, ${rs.length} ${rs.length === 1 ? 'swing' : 'swings'}</small></span>${reading(c, { value: v, status: statusOf(c, v), level: 'medium' })}</button></li>`; }).join('')}</ul>` : ''}</div>`;
      $$('.trow').forEach((b) => b.setAttribute('aria-pressed', b.dataset.metric === id)); wireDays($('#main')); here.arg = { view, metric: id, span, club };
    };
    main(metric); wirePicks(); $$('#app > .days, #app .days').forEach((b) => wireDays(b.parentElement));
    $$('#span button').forEach((b) => b.addEventListener('click', () => go('trends', { view, metric: here.arg.metric, span: +b.dataset.v, club }, { keep: false, y: scrollY })));
    $$('.trow').forEach((b) => b.addEventListener('click', () => { main(b.dataset.metric); scrollTo({ top: 0, behavior: 'smooth' }); }));
  },

  // Settings: who you are and the few things worth one tap, then a page for each of the rest.
  async settings({ page = null, advanced = false } = {}, live) {
    page ||= advanced ? 'tracking' : null;
    const s = S.settings.read(), [mb, swings, heavy] = await Promise.all([S.space(), S.listSwings(), Pose.heavyReady()]);
    if (!live()) return;
    const high = s.accuracy !== 'standard' && heavy, size = mb ? (mb < 1000 ? `${Math.round(mb)} MB` : `${(mb / 1000).toFixed(1)} GB`) : '', here1 = (p) => go('settings', { page: p }, { keep: false, y: scrollY });
    const toggle = (key, on, name, about) => `<button class="setrow switch" role="switch" data-set="${key}" aria-checked="${on}"><span>${name}<small>${about}</small></span><i></i></button>`;
    const to = (p, name, about) => `<button class="setrow" data-go="settings" data-arg='${JSON.stringify({ page: p })}'><span>${name}<small>${about}</small></span></button>`;
    const pick3 = (key, set, cur) => `<div class="choice" data-pick="${key}">${Object.entries(set).map(([k, [t]]) => `<button data-v="${k}" aria-pressed="${k === cur}">${t}</button>`).join('')}</div>`;
    const PAGES = {
      voice: () => `${bar('Voice and sound')}
        <div class="setlist">${M.voice.supported ? `${toggle('voice', s.voice !== false, 'Voice', 'Says what’s clearly off in your setup and after each swing')}
          ${toggle('voiceBody', s.voiceBody === true, 'Hip and posture calls', 'Early extension and lost posture, down the line. The tracking may be biased here, so check a tour player’s swing isn’t flagged for them first')}
          ${toggle('voiceNew', s.voiceNew === true, 'New checks', 'Club at P2, hands lifting, hands in the slot and hands past your chest. Check a tour player’s swing first')}
          ${toggle('framing', s.framing !== false, 'Help getting in the picture', 'Before your first swing, says if your head or feet are out of view or you’re too far away')}
          ${toggle('tilt', s.tilt === true, 'Phone tilt', 'Says if the phone is leaning. iOS asks for motion access when you open the camera')}` : '<p class="small">This browser can’t speak, so you’ll hear chimes only.</p>'}
          ${toggle('sound', s.sound !== false, 'Chime', 'When an analysis finishes. Take the phone off silent to hear it')}</div>
        ${M.voice.supported ? `<h3 class="sub">Misses to say after a swing</h3><div class="choice" id="vn"><button data-v="off" aria-pressed="${!s.voiceOne}">Up to 3</button><button data-v="on" aria-pressed="${!!s.voiceOne}">Just the biggest</button></div>
          <h3 class="sub">Speed</h3>${pick3('voiceRate', RATES, s.voiceRate || 'normal')}<h3 class="sub">Volume, compared with your phone’s</h3>${pick3('voiceVolume', VOLUMES, s.voiceVolume || 'full')}
          <h3 class="sub">What gets called out</h3><p class="mute small">Turn off a topic to keep it quiet. It’s still measured and shown.</p><div class="setlist">${Object.entries(TOPICS).map(([k, [t]]) => `<button class="setrow switch" role="switch" data-topic="${k}" aria-checked="${!(s.mute || []).includes(k)}"><span>${t}</span><i></i></button>`).join('')}</div>` : ''}
        <div class="pairs">${M.voice.supported ? '<button class="second" id="vtest">Test the voice</button>' : ''}<button class="second" id="test">Test the chime</button></div>`,
      storage: () => `${bar('Storage and backup')}<p class="lede" style="margin-top:4px">${swings.length} ${swings.length === 1 ? 'swing' : 'swings'} on this phone${size ? `, using about ${size}` : ''}. Deleting the SwingLab icon deletes them too, so save a backup now and then.</p>
        <div class="setlist"><button class="setrow" id="save" ${swings.length ? '' : 'disabled'}>Save a backup</button><label class="setrow">Restore a backup<input type="file" id="load"></label><button class="setrow" data-go="cleanup" ${swings.length ? '' : 'disabled'}>Free up space</button></div>
        <h3 class="sub">Keep videos for</h3><div class="choice" id="keepv">${[[15, 'Latest 15'], [50, 'Latest 50'], ['all', 'All swings']].map(([v, t]) => `<button data-v="${v}" aria-pressed="${String(s.keepVideos ?? 'all') === String(v)}">${t}</button>`).join('')}</div><p class="mute small">Older swings keep their results, trends and key pictures. Your best swing and tour players always keep their video.</p>`,
      tracking: () => `${bar('Tracking')}<h2 style="margin-top:4px">Accuracy</h2><p class="mute">High accuracy uses a larger tracking model and reads every frame of the swing. It’s better at finding your joints when you’re small in the picture or partly hidden. Analysis takes about twice as long.</p>
        <div class="choice" id="acc" style="margin-top:12px"><button data-v="high" aria-pressed="${high}">High accuracy</button><button data-v="standard" aria-pressed="${!high}">Standard</button></div>
        <p class="mute small" id="accnote" role="status">${heavy ? (high ? 'Recommended. The high-accuracy model is on this phone.' : 'The high-accuracy model is on this phone, ready when you want it.') : `High accuracy needs a one-time ${Pose.HEAVY_MB} MB download. Best on Wi-Fi.`}</p>
        <div class="meter" id="accbar" hidden><i></i></div>
        <h2>Help improve detection</h2><p class="mute">Shares the joint positions SwingLab found in each swing, plus its results, but no videos. Attach the file in your chat with Claude to tune detection on your real swings.</p>
        <div class="stack" style="margin-top:14px"><button class="second" id="data" ${swings.length ? '' : 'disabled'}>Share swing data</button></div>
        <h2>Phone check</h2><p class="mute">Tests what your camera and videos can really do in SwingLab. Run it once, on your phone.</p><div class="stack" style="margin-top:14px"><button class="second" data-go="check">Run the phone check</button></div>`,
      about: () => `${bar('About SwingLab')}<h2 style="margin-top:4px">What it can’t see</h2><p class="mute">It tracks your body, not the club or ball. The one exception is the takeaway, down the line, where it looks for your shaft pointing too far inside or outside. It won’t report clubface, club path, shaft lean, wrist angles, ball flight or ground pressure. Turn angles are estimates, and impact is worked out from your hands unless the ball can be seen leaving. Treat it as a second pair of eyes, not a replacement for a coach.</p>
        <h2>Privacy</h2><p class="mute">Videos and results never leave this phone unless you share them yourself. The only thing SwingLab ever downloads is the app and its pose model.</p>`,
    };
    const voiceSays = !M.voice.supported ? 'Chimes only' : s.voice === false ? 'Voice off' : `Voice on, ${s.voiceOne ? 'the biggest miss' : 'up to 3 misses'}${s.voiceBody === true ? '' : ', hip and posture calls off'}`;
    app.innerHTML = page ? PAGES[page]() : `<h1>Settings</h1>${profile(s)}
      <div class="setlist" style="margin-top:26px">${toggle('outdoor', s.outdoor === true, 'Outdoor mode', 'Black background, brighter colors and bigger buttons for bright sun')}
        ${to('voice', 'Voice and sound', voiceSays)}
        ${to('storage', 'Storage and backup', `${swings.length} ${swings.length === 1 ? 'swing' : 'swings'}${size ? `, ${size}` : ''}${S.backupDue(swings, s.backedUp) ? `, ${S.backupDue(swings, s.backedUp)} not backed up` : ''}`)}
        ${to('tracking', 'Tracking', `${high ? 'High accuracy' : 'Standard'}, swing data and phone check`)}
        <button class="setrow" data-go="tour" data-arg='{"view":"dtl"}'><span>Add a tour player video<small>To compare with, and to test SwingLab’s readings</small></span></button>
        ${to('about', 'About SwingLab', 'What it can’t see, and privacy')}</div>
      <p class="mute small" style="margin-top:24px">Version ${VERSION}</p><button class="text" id="update">Check for an app update</button>`;
    if (!page) wireProfile();
    $$('#acc button').forEach((b) => b.addEventListener('click', async () => {
      const want = b.dataset.v, note = $('#accnote');
      S.settings.write({ accuracyAsked: true });
      if (want === 'standard') { S.settings.write({ accuracy: 'standard' }); $$('#acc button').forEach((k) => k.setAttribute('aria-pressed', k === b)); note.textContent = 'Standard tracking. Faster, a little less reliable.'; return; }
      if (!(await Pose.heavyReady())) {
        $$('#acc button').forEach((k) => (k.disabled = true)); $('#accbar').hidden = false;
        try {
          await Pose.downloadHeavy((f) => { if (!$('#accbar')) return; $('#accbar i').style.width = `${f * 100}%`; note.textContent = `Downloading the high-accuracy model: ${Math.round(f * 100)}%`; });
        } catch (e) {
          if (!live()) return; $$('#acc button').forEach((k) => (k.disabled = false)); $('#accbar').hidden = true;
          note.textContent = `The download didn’t finish (${e.message}). Check your connection and try again.`; return;
        }
        S.settings.write({ accuracy: 'high' }); if (!live()) return toast('High accuracy is on for new analyses');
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
      const v = b.dataset.v === 'all' ? 'all' : +b.dataset.v, apply = async () => { S.settings.write({ keepVideos: v }); const n = await S.tidyVideos().catch(() => 0); closeSheet(); await here1('storage'); if (n) toast(`${n} older ${n === 1 ? 'video' : 'videos'} deleted`); };
      const n = v === 'all' ? 0 : S.pickExtraVideos(swings, await S.videoKeys(), v).length; if (!n) return apply();
      openSheet(`<h1>Delete ${n} older ${n === 1 ? 'video' : 'videos'}?</h1><p class="lede">Only your latest ${v} swings will keep a video from now on. This can’t be undone. Results, trends and key pictures are kept.</p><div class="stack"><button class="main" id="yes">Delete ${n === 1 ? 'it' : 'them'}</button><button class="second" data-close>Cancel</button></div>`);
      $('#yes', sheet).addEventListener('click', apply);
    }));
    $$('#vn button').forEach((b) => b.addEventListener('click', () => { S.settings.write({ voiceOne: b.dataset.v === 'on' }); $$('#vn button').forEach((k) => k.setAttribute('aria-pressed', k === b)); }));
    $('#vtest')?.addEventListener('click', async () => { if (!(await M.voice.say('Drop to your pocket'))) toast('The voice didn’t play. Check the silent switch and volume, then try again'); });
    $('#test')?.addEventListener('click', () => { M.unlockSound(); M.tone(660, 880, 1320); toast('If you heard nothing, check the silent switch and volume'); });
    $('#data')?.addEventListener('click', async (e) => {
      const b = e.currentTarget; b.disabled = true; b.textContent = 'Preparing';
      try {
        const file = await S.makeDataExport(VERSION);
        b.disabled = false; b.textContent = `Share it (${Math.max(1, Math.round(file.size / 1e5) / 10)} MB)`;
        b.onclick = async (ev) => { ev.stopImmediatePropagation(); await shareFile(file, 'Swing data shared'); };
      } catch (err) { b.disabled = false; b.textContent = 'Share swing data'; toast(`That didn’t work. ${err.message}`); }
    }, { once: true });
    wireBackup($('#save'));
    $('#load')?.addEventListener('change', async (e) => { const f = e.target.files[0]; if (!f) return; toast('Restoring'); try { const { total, added } = await S.readBackup(f); S.settings.write({ measuredWith: null }); applyPrefs(); toast(added ? `${added} ${added === 1 ? 'swing' : 'swings'} restored` : `All ${total} swings were already here`); here1('storage'); } catch (err) { toast(err.message); } });
    $('#update')?.addEventListener('click', async () => {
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

/** The club hasn't been looked for yet, or not by the finder as it is now. Marks you made are kept. */
const needsShaft = (s) => !s.shaft || (s.shaft.by !== 'you' && s.shaft.v !== FINDER);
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
  const track = await S.getTrack(s.id); if (!live()) return;
  const spots = $$('canvas[data-fault], canvas[data-still]').map((cv) => ({ cv, ...faultAt(s, cv.dataset.fault || null, cv.dataset.still) }));
  await Promise.all(spots.map((q) => new Promise((ok) => { const im = new Image(); im.onload = () => { if (live()) paintFault(q.cv, s, track, q, im); ok(); }; im.onerror = ok; im.src = s.thumbs[q.at]; })));
  const blob = live() && track && await S.videoFor(s); if (!blob || !live()) return;
  let clip; try { clip = await M.openClip(blob); for (const q of spots) { if (!live()) break; await M.seek(clip.video, track[q.index].t); if (live()) paintFault(q.cv, s, track, q, clip.video); } } catch { /* the stills are there already */ } finally { clip?.close(); }
}
/** Where a miss is best seen: its check, reading, position and frame. Without a check, just a position. */
function faultAt(s, id, still = 'top') {
  if (!id) return { c: null, r: null, at: still, index: s.pos[still] };
  const c = checkFor(id, s.club), r = s.results.find((m) => m.id === id), at = c.position === 'transition' && c.draw === 'hand-path' ? 'downswing' : c.position; // the path is only there once the hands have come down
  return { c, r, at, index: r?.i ?? s.pos[at] };
}
/** A crop for a big picture with words along the bottom: your head near the top, whatever else fits. */
function bodyCrop(p, shape, width) {
  const on = p.filter((q) => q[2] > 0.3), ys = on.map((q) => q[1]), xs = on.map((q) => q[0]), top = Math.min(...ys), tall = Math.max(...ys) - top, h = Math.min(Math.max(tall * 1.15, 0.2), width / shape, 1), w = h * shape;
  return { x: E.clamp((Math.min(...xs) + Math.max(...xs)) / 2 - w / 2, 0, width - w), y: E.clamp(top - 0.2 * h, 0, 1 - h), w, h };
}
/** One picture of you with a miss drawn on it. The canvas's own size on screen decides the crop. */
function paintFault(cv, s, track, { c, r, index }, img) {
  const W = cv.clientWidth, H = cv.clientHeight, d = Math.min(3, devicePixelRatio || 1); if (!W) return;
  cv.width = W * d; cv.height = H * d;
  const x = cv.getContext('2d'), k = cv.dataset.hero === undefined || !track ? E.cropTo(s.box, W / H, s.width) : bodyCrop(track[index].p, W / H, s.width), iw = img.videoWidth || img.naturalWidth, ih = img.videoHeight || img.naturalHeight;
  x.imageSmoothingQuality = 'high'; x.drawImage(img, (k.x / s.width) * iw, k.y * ih, (k.w / s.width) * iw, k.h * ih, 0, 0, cv.width, cv.height);
  if (!c || !r || !track) return;
  x.scale(cv.height / k.h, cv.height / k.h); x.translate(-k.x, -k.y);
  drawOverlay(x, { frame: track[index], address: track[s.pos.address], track, index, pos: s.pos, view: s.view, hand: s.hand, width: k.x + k.w, unit: (k.h / H) * (W > 200 ? 1.1 : 0.85), perIn: E.legLength(track) / (0.491 * (s.heightIn || 70)), focus: c, status: stOf(r), shaft: s.shaft, plain: true });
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
  const seen = new Set(), items = [], f = S.settings.read().focus;
  for (const s of list) {
    if (!s.batch) { items.push({ s }); continue; }
    if (seen.has(s.batch)) continue;
    seen.add(s.batch); items.push({ batch: s.batch, swings: list.filter((q) => q.batch === s.batch) });
  }
  return `<ul class="rows">${items.slice(0, max).map((it) => {
    if (it.s) return swingRows([it.s]).replace(/^<ul class="rows">|<\/ul>$/g, '');
    const sw = it.swings, top = T.sessionSummary(sw).top[0], first = sw[sw.length - 1], kind = first.drill ? 'drill' : sw.every((q) => q.warmup) ? 'warm-up' : '';
    // How your focus went, swing by swing, says more than the commonest miss.
    const dots = f ? [...sw].reverse().map((q) => q.results.find((r) => r.id === f)).filter(Boolean).slice(-16).map((r) => `<i class="t-${stOf(r)}"></i>`).join('') : '';
    return `<li><button class="row" data-go="session" data-arg='${JSON.stringify({ batch: it.batch })}'><span class="pic">${pic(first, 'top')}</span><span class="grow"><strong>${dayOf(first.date)}, ${sw.length} ${sw.length === 1 ? 'swing' : 'swings'}</strong><span>${VIEW[first.view]}${kind ? `, ${kind}` : ''}${first.feel ? `. “${esc(first.feel)}”` : ''}</span><span>${dots ? `<span class="dots" role="img" aria-label="${esc(checkById[f].label)}, swing by swing">${dots}</span>` : top ? `Most: ${lower(checkById[top.id].label)}` : 'Nothing stood out'}</span></span>${icon('chevron')}</button></li>`;
  }).join('')}</ul>`;
}
function swingRows(list, chosen) {
  return `<ul class="rows">${list.map((s) => {
    const c = checkById[s.priorities[0]], miss = c ? c.label : 'Nothing stood out', bits = [VIEW[s.view], s.club === 'driver' && 'driver', s.shot && `${s.shot} shot`, s.warmup && !s.tour && 'warm-up', s.best && 'your best'].filter(Boolean).join(', ');
    return `<li><button class="row" data-id="${s.id}" ${chosen ? `aria-pressed="${chosen.includes(s.id)}"` : `data-go="results" data-arg='${JSON.stringify({ id: s.id })}'`}><span class="pic">${pic(s, 'top')}</span><span class="grow"><strong>${s.tour ? 'Tour player' : when(s.date)}</strong><span>${bits}</span><span>${s.tour ? dayOf(s.date) : s.note ? `“${esc(s.note)}”` : miss}</span></span>${chosen ? '' : icon('chevron')}</button></li>`;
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

/** Train tracks, seen from above: the aim line, and feet and shoulders against it. */
function rails(s) {
  const get = (id) => s.results.find((r) => r.id === id);
  const lines = [['d-shoulders', 'Shoulders'], ['d-feet', 'Feet']].map(([id, name]) => ({ name, r: get(id), c: checkFor(id, s.club) })).filter((q) => q.r);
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
