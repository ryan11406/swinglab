// Trends over time. Pure math: no screen, no storage, so it can be tested.
//
// Only readings with medium or high confidence count. Better and worse are judged against
// each check's target range, not just whether a number went up or down.

import { CHECKS, checkById, checkFor } from './checks.js';
import { median, POSITIONS } from './engine.js';

const DAY = 864e5;
export const dayKey = (ms) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };

/** How far a value sits outside its target, in the check's own units. 0 inside. */
export function offTarget(check, v) {
  const [lo, hi] = check.range;
  return v < lo ? lo - v : v > hi ? v - hi : 0;
}

const sure = (s, id) => s.results.find((r) => r.id === id && r.level !== 'low');

/** One check's readings, oldest first: [{ date, value, status }]. */
export function readings(swings, id) {
  return swings.map((s) => ({ s, r: sure(s, id) })).filter((x) => x.r).sort((a, b) => a.s.date - b.s.date)
    .map(({ s, r }) => ({ date: s.date, value: r.value, status: r.status, id: s.id }));
}

/** Readings grouped by day: [{ day, median, lo, hi, n }]. lo and hi are the day's middle half, to show spread. */
export function byDay(points) {
  const days = new Map();
  for (const p of points) { const k = dayKey(p.date); if (!days.has(k)) days.set(k, []); days.get(k).push(p.value); }
  return [...days].sort((a, b) => a[0] - b[0]).map(([day, vs]) => {
    const s = [...vs].sort((a, b) => a - b), q = (f) => s[Math.min(s.length - 1, Math.max(0, Math.round(f * (s.length - 1))))];
    return { day, median: median(s), lo: q(0.25), hi: q(0.75), n: s.length };
  });
}

/** Middle-half spread of a set of values. */
export function spread(vs) {
  if (vs.length < 3) return NaN;
  const s = [...vs].sort((a, b) => a - b), q = (f) => s[Math.round(f * (s.length - 1))];
  return q(0.75) - q(0.25);
}

/**
 * What's changing. Compares the last `recent` days of practice with the `earlier` days before them.
 * Returns one row per check with enough data, sorted by how much it moved:
 * { id, before, now, change, verdict: 'better' | 'worse' | 'steady', steadier, nBefore, nNow }
 * `change` is in the check's units: positive means closer to the target.
 */
export function changes(swings, view, { recent = 7, earlier = 30, min = 3, club = 'iron' } = {}) {
  const mine = swings.filter((s) => s.view === view);
  if (!mine.length) return [];
  const last = Math.max(...mine.map((s) => s.date)), cut = dayKey(last) - (recent - 1) * DAY, start = cut - earlier * DAY;
  const out = [];
  for (const c0 of CHECKS) {
    if (c0.view !== view) continue;
    const c = checkFor(c0.id, club);
    const pts = readings(mine, c.id), now = pts.filter((p) => p.date >= cut), before = pts.filter((p) => p.date < cut && p.date >= start);
    if (now.length < min || before.length < min) continue;
    const mNow = median(now.map((p) => p.value)), mBefore = median(before.map((p) => p.value));
    const change = offTarget(c, mBefore) - offTarget(c, mNow), size = Math.abs(change) / c.margin;
    const sNow = spread(now.map((p) => p.value)), sBefore = spread(before.map((p) => p.value));
    out.push({
      id: c.id, before: mBefore, now: mNow, change, size,
      verdict: size < 0.25 ? 'steady' : change > 0 ? 'better' : 'worse',
      steadier: Number.isFinite(sNow) && Number.isFinite(sBefore) && sBefore > 0 ? (sBefore - sNow) / sBefore : null,
      nBefore: before.length, nNow: now.length,
    });
  }
  return out.sort((a, b) => b.size - a.size);
}

/** How consistent each check is across a set of swings: the middle-half spread compared with the check's margin. */
export function consistency(swings, view, min = 4, club = 'iron') {
  return CHECKS.filter((c) => c.view === view).map((c0) => {
    const c = checkFor(c0.id, club);
    const vs = readings(swings.filter((s) => s.view === view), c.id).map((p) => p.value);
    return vs.length >= min ? { id: c.id, spread: spread(vs), score: spread(vs) / c.margin, n: vs.length } : null;
  }).filter(Boolean).sort((a, b) => a.score - b.score);
}

/** A session's summary: what came up most and how each check averaged. */
export function sessionSummary(swings) {
  const count = new Map();
  for (const s of swings) for (const p of s.priorities.slice(0, 1)) count.set(p, (count.get(p) || 0) + 1);
  const top = [...count].sort((a, b) => b[1] - a[1]).map(([id, n]) => ({ id, n }));
  const views = [...new Set(swings.map((s) => s.view))];
  const checks = [];
  for (const view of views) for (const c of CHECKS.filter((k) => k.view === view)) {
    const vs = readings(swings, c.id).map((p) => p.value);
    if (vs.length) checks.push({ id: c.id, median: median(vs), spread: spread(vs), n: vs.length });
  }
  const tempos = swings.filter((s) => s.tempo?.level !== 'low' && Number.isFinite(s.tempo?.ratio)).map((s) => s.tempo.ratio);
  return { top, checks, tempo: tempos.length ? { median: median(tempos), spread: spread(tempos), n: tempos.length } : null };
}

/** Tempo by day, from swings whose timing can be trusted. */
export function tempoByDay(swings) {
  return byDay(swings.filter((s) => s.tempo?.level !== 'low' && Number.isFinite(s.tempo?.ratio)).map((s) => ({ date: s.date, value: s.tempo.ratio })));
}

export const checkName = (id) => checkById[id]?.label || id;

/** One club's swings. Swings from before the club was recorded count as iron. */
export const ofClub = (swings, club) => swings.filter((s) => (s.club || 'iron') === club);

/**
 * The biggest misses across recent swings, for "What to work on".
 * Looks at one club's swings from the last `days` days of practice (at most `max` swings), both camera angles.
 * Each check is scored by how often it misses, how far, how much it matters, and how early in the swing it is
 * (earlier faults tend to cause later ones). One per family, so three faces of the same fault don't crowd the list.
 * Returns { items: [{ id, n, misses, issues, rate, severity, side, typical, score, trend, example }], n, from, to }.
 * trend: 'better' | 'worse' | null, from the newer half of the readings against the older half.
 */
export function focus(swings, { club = 'iron', days = 30, max = 60, min = 3, top = 3 } = {}) {
  const mine = ofClub(swings, club).sort((a, b) => b.date - a.date);
  if (!mine.length) return { items: [], n: 0 };
  const cut = dayKey(mine[0].date) - days * DAY, use = mine.filter((s) => s.date >= cut).slice(0, max);
  const rows = [];
  for (const c0 of CHECKS) {
    const c = checkFor(c0.id, club);
    const rs = use.map((s) => ({ s, r: s.results.find((r) => r.id === c.id && r.level !== 'low') })).filter((x) => x.r);
    if (rs.length < min) continue;
    const miss = rs.filter((x) => x.r.status !== 'good');
    if (!miss.length) continue;
    const lows = miss.filter((x) => x.r.side === 'low').length, side = lows * 2 >= miss.length ? 'low' : 'high';
    const same = miss.filter((x) => x.r.side === side), rate = miss.length / rs.length;
    const severity = miss.reduce((a, x) => a + Math.min(x.r.severity, 2.5), 0) / miss.length;
    const half = Math.floor(rs.length / 2), rateOf = (xs) => xs.filter((x) => x.r.status !== 'good').length / xs.length;
    const shift = rs.length >= 6 ? rateOf(rs.slice(half)) - rateOf(rs.slice(0, half)) : 0; // older minus newer: positive is fewer misses now
    rows.push({
      id: c.id, family: c.family, n: rs.length, misses: miss.length, issues: miss.filter((x) => x.r.status === 'issue').length,
      rate, severity, side, typical: median(same.map((x) => x.r.value)),
      score: rate * severity * c.weight * (1.16 - 0.02 * POSITIONS.indexOf(c.position)),
      trend: shift >= 0.2 ? 'better' : shift <= -0.2 ? 'worse' : null,
      example: same[0].s.id, // the most recent swing that shows it
    });
  }
  const seen = new Set();
  const items = rows.sort((a, b) => b.score - a.score).filter((r) => !seen.has(r.family) && seen.add(r.family)).slice(0, top);
  return { items, n: use.length, from: use[use.length - 1].date, to: use[0].date };
}
