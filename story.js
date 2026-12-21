// A plain-language summary of one swing: what's working, what isn't, and how the pieces connect.
// Pure: no screen, no storage, so it can be tested. Low-confidence readings are left out.

import { checkFor } from './checks.js';

const PHASES = [
  ['Setup', ['address']],
  ['Going back', ['takeaway', 'backswing', 'top']],
  ['Coming down', ['transition', 'downswing', 'impact']],
  ['Finish', ['follow', 'finish']],
];
const AT = { address: 'at address', takeaway: 'in the takeaway', backswing: 'in the backswing', top: 'at the top', transition: 'in transition', downswing: 'in the downswing', impact: 'at impact', follow: 'in the follow-through', finish: 'at the finish' };

const lower = (t) => t.charAt(0).toLowerCase() + t.slice(1);
const list = (xs) => (xs.length < 3 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/**
 * swing: { view, club, results: [{ id, position, status, side, level, severity }], priorities, tempo }
 * Returns { headline, phases: [{ title, good: [text], bad: [text] }], links: [text], first: { label, drill } | null, unsure }.
 */
export function swingStory(swing) {
  const club = swing.club || 'iron';
  const sure = swing.results.filter((r) => r.level !== 'low');
  const unsure = swing.results.length - sure.length;
  const get = (id) => sure.find((r) => r.id === id);
  const off = (id, side) => { const r = get(id); return !!r && r.status !== 'good' && (!side || r.side === side); };
  const fine = (id) => get(id)?.status === 'good';

  const phases = PHASES.map(([title, positions]) => {
    const rs = sure.filter((r) => positions.includes(r.position));
    const name = (r) => { const c = checkFor(r.id, club), repeat = rs.filter((q) => checkFor(q.id, club).label === c.label).length > 1; return `${lower(c.label)}${repeat ? ` ${AT[r.position]}` : ''}`; };
    // A check that's good at every position in this phase is named once: "posture held", not three times.
    const label = (r) => checkFor(r.id, club).label, allGood = (r) => rs.filter((q) => label(q) === label(r)).every((q) => q.status === 'good');
    const good = [...new Set(rs.filter((r) => r.status === 'good').map((r) => (allGood(r) ? lower(label(r)) : name(r))))];
    const bad = rs.filter((r) => r.status !== 'good').sort((a, b) => (b.status === 'issue') - (a.status === 'issue') || b.severity - a.severity)
      .slice(0, 2).map((r) => { const c = checkFor(r.id, club); return r.side === 'low' ? c.low : c.high; });
    return { title, good, bad, n: rs.length };
  }).filter((p) => p.n);

  // How the pieces fit together. Only patterns the readings clearly show.
  const links = [];
  if (swing.view === 'dtl') {
    const steepBack = off('d-takehands', 'high') || off('d-backplane', 'high') || off('d-topplane', 'high');
    const flatBack = off('d-backplane', 'low') || off('d-topplane', 'low');
    const overTop = off('d-ott', 'high') || off('d-path', 'high');
    const insideDown = get('d-ott') && !off('d-ott', 'high');
    const standsUp = off('d-early', 'high') || off('d-downthrust', 'high') || off('d-impactposture', 'low'), creeps = off('d-topthrust', 'high');
    if (steepBack && overTop) links.push('Your hands go back steep and come down steeper: the backswing sets up the over-the-top move. Fixing the backswing makes the downswing easier to fix.');
    else if (steepBack && insideDown) links.push('Your hands go out and up going back, then drop back inside on the way down. That loop is why you aren’t coming over the top, but it’s a compensation, and it needs good timing.');
    else if (!steepBack && overTop) links.push('Your backswing is in a fine spot, but your hands are thrown out from the top. The over-the-top move starts in transition, not in the backswing.');
    else if (flatBack && off('d-ott', 'low')) links.push('Your backswing is flat and your hands drop a long way under it coming down, so the club can get stuck behind you.');
    if (standsUp) links.push('Your hips move toward the ball and you stand up on the way down. That takes away the room your arms need, pushes your hands out and up, and is a common cause of thin, heeled and shanked shots.');
    else if (creeps) links.push('Your hips already start moving toward the ball in the backswing. That uses up the room your arms need on the way down, and it often turns into standing up through impact.');
    if (standsUp && insideDown && steepBack) links.push('Those two go together: dropping the club inside with no room in front of you is what makes standing up so costly.');
  } else {
    const sways = off('f-sway', 'low') || off('f-topsway', 'low');
    const hangs = off('f-downhip', 'low') || off('f-impacthip', 'low');
    if (sways && hangs) links.push('Your hips slide away from the target going back and don’t get back to your lead side coming down. You end up hitting from your trail side.');
    else if (sways) links.push('Your hips slide away from the target going back instead of turning. You recover on the way down, but it costs consistency.');
    else if (hangs) links.push('Your backswing pivot is fine, but your hips hang back coming down, so the low point of the swing ends up behind the ball.');
    if (off('f-takehead', 'high') || off('f-topsway', 'high')) links.push('Your weight moves toward the target going back. That’s the start of a reverse pivot.');
  }
  const t = swing.tempo;
  if (t && t.level !== 'low' && Number.isFinite(t.ratio)) {
    links.push(t.ratio < 2.7 ? `Your tempo is quick, ${t.ratio.toFixed(1)} to 1. Most tour players are between 2.7 and 5.1 to 1, usually near 3.`
      : t.ratio > 5.1 ? `Your tempo is slow back and fast down, ${t.ratio.toFixed(1)} to 1, slower than most tour players (2.7 to 5.1 to 1).`
      : `Your tempo, ${t.ratio.toFixed(1)} to 1, is in the tour range.`);
  }

  const misses = sure.filter((r) => r.status !== 'good'), issues = misses.filter((r) => r.status === 'issue');
  const headline = !sure.length ? 'SwingLab couldn’t read this swing clearly enough to sum it up.'
    : !misses.length ? 'A clean swing by every check SwingLab could read.'
    : issues.length >= 3 ? `${issues.length} clear faults and ${sure.length - misses.length} checks on target. Start with the one under Start here; the others often follow from it.`
    : `Mostly sound: ${sure.length - misses.length} of ${sure.length} checks on target, with ${misses.length === 1 ? 'one thing' : `${misses.length} things`} to tidy up.`;

  let first = null;
  const p = swing.priorities?.[0], r = p && get(p);
  if (r) {
    const c = checkFor(p, club), ds = r.side === 'low' ? c.lowDrills : c.highDrills;
    first = { label: `${c.label} ${AT[c.position]}`, drill: ds?.[0]?.name || null };
  }
  return { headline, phases, links, first, unsure };
}
