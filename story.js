// A plain-language summary of one swing: what's working, what isn't, and how the pieces connect.
// Pure: no screen, no storage, so it can be tested. Low-confidence readings are left out.

import { checkFor, checkTitle } from './checks.js';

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
  const read = swing.results.filter((r) => !r.quiet), sure = read.filter((r) => r.level !== 'low');
  const unsure = read.length - sure.length;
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
    const steepBack = off('d-takehands', 'high') || off('d-takelift', 'high') || off('d-backplane', 'high') || off('d-topplane', 'high');
    const flatBack = off('d-backplane', 'low') || off('d-topplane', 'low');
    const overTop = off('d-ott', 'high') || off('d-path', 'high') || off('d-chesthands', 'high'), steepDown = off('d-slot', 'high');
    const insideDown = (get('d-ott') || get('d-path')) && !overTop && !steepDown;
    const standsUp = off('d-early', 'high') || off('d-downthrust', 'high') || off('d-impactposture', 'low'), creeps = off('d-topthrust', 'high');
    if (steepBack && overTop) links.push('Your hands go back steep and come down steeper: the backswing sets up the over-the-top move. Fixing the backswing makes the downswing easier to fix.');
    else if (steepBack && insideDown) links.push('Your hands go out and up going back, then drop back inside on the way down. That loop is why you aren’t coming over the top, but it’s a compensation, and it needs good timing.');
    else if (!steepBack && overTop) links.push('Your backswing is in a fine spot, but your hands are thrown out from the top. The over-the-top move starts in transition, not in the backswing.');
    else if (flatBack && !steepDown && (off('d-ott', 'low') || off('d-path', 'low') || off('d-slot', 'low'))) links.push('Your backswing is flat and your hands drop a long way under it coming down, so the club can get stuck behind you.');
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
    : issues.length >= 3 ? `${issues.length} clear faults and ${sure.length - misses.length} checks on target. Start with the first one in your list; the others often follow from it.`
    : `Mostly sound: ${sure.length - misses.length} of ${sure.length} checks on target, with ${misses.length === 1 ? 'one thing' : `${misses.length} things`} to tidy up.`;

  let first = null;
  const p = swing.priorities?.[0], r = p && get(p);
  if (r) {
    const c = checkFor(p, club), ds = r.side === 'low' ? c.lowDrills : c.highDrills;
    first = { label: checkTitle(c), drill: ds?.[0]?.name || null };
  }
  return { headline, phases, links, first, unsure };
}

/**
 * The swing told the way a coach would say it, in golf terms: inside or outside takeaway, steep or flat,
 * over the top or from the inside, early extension, sway, hang back. Returns paragraphs of plain text.
 * Clauses whose checks weren't read confidently are left out rather than guessed.
 */
export function swingNarrative(swing) {
  const sure = swing.results.filter((r) => r.level !== 'low' && !r.quiet);
  const get = (id) => sure.find((r) => r.id === id);
  const has = (...ids) => ids.some((id) => get(id));
  const off = (id, side) => { const r = get(id); return !!r && r.status !== 'good' && (!side || r.side === side); };
  const ok = (...ids) => ids.every((id) => get(id)?.status === 'good');
  const out = [];
  const join = (xs) => list(xs.filter(Boolean));

  if (swing.view === 'dtl') {
    // Setup
    const aim = [['shoulders', 'd-shoulders'], ['hips', 'd-hips'], ['feet', 'd-feet']].filter(([, id]) => off(id)).map(([n, id]) => `${n} ${get(id).side === 'high' ? 'open' : 'closed'}`);
    const posture = has('d-bend', 'd-knee') ? (ok('d-bend', 'd-knee') ? 'a good athletic posture' : 'a posture that needs a look (see Setup below)') : null;
    if (posture || has('d-shoulders', 'd-hips', 'd-feet')) {
      out.push(`You set up in ${posture || 'your usual posture'}${aim.length ? `, with your ${join(aim)} to your target line` : has('d-shoulders', 'd-hips', 'd-feet') ? ', lined up square' : ''}.${aim.some((a) => a.startsWith('shoulders open')) ? ' Open shoulders make an out-to-in, over-the-top swing more likely.' : ''}`);
    }
    // Going back
    // Hands, not the club: hands that push out usually leave the clubhead behind them, inside. So never "an outside takeaway".
    const out1 = off('d-takehands', 'high'), lifts = off('d-takelift', 'high');
    const take = !has('d-takehands') ? null : out1 ? 'out' : off('d-takehands', 'low') ? 'in' : 'straight';
    const steep = off('d-backplane', 'high') || off('d-topplane', 'high'), flat = off('d-backplane', 'low') || off('d-topplane', 'low');
    const plane = !has('d-backplane', 'd-topplane') ? null : steep ? 'swing up steep, with your arms lifting above your shoulder line' : flat ? 'swing around flat, with your hands low and behind you' : 'swing up on plane';
    const lostBack = off('d-takepost') || off('d-backposture') || off('d-topposture'), creep = off('d-topthrust', 'high');
    if (take || plane) {
      const extra = creep ? ', and your hips already start creeping toward the ball' : lostBack ? ', and your posture changes on the way up' : has('d-backposture', 'd-topposture') ? ', and you keep your posture' : '';
      const start = { out: `Your hands push out toward the ball${lifts ? ' and lift' : ''} in the takeaway`, in: 'Your hands pull inside, in behind you, in the takeaway', straight: lifts ? 'Your hands lift in the takeaway instead of going back with your turn' : 'Your hands start back nearly straight' }[take];
      out.push(`${take ? start : 'Going back you'}${plane ? `${take ? ', and you ' : ' '}${plane}` : ''}${extra}.${off('d-p2club', 'high') ? ' By the time the shaft is level, the club is too far inside, wrapped behind you.' : off('d-p2club', 'low') ? ' By the time the shaft is level, the club is well outside, picked up over the ball instead of turned back.' : ''}`);
    }
    // Coming down
    if (has('d-ott', 'd-path', 'd-pocket', 'd-chesthands', 'd-slot')) {
      const chest = off('d-chesthands', 'high'), ott = off('d-ott', 'high') || off('d-path', 'high'), drop = off('d-ott', 'low') || off('d-path', 'low'), path = has('d-ott', 'd-path');
      const pk = !has('d-pocket') ? null : off('d-pocket', 'high') ? 'out' : off('d-pocket', 'low') ? 'down' : 'pocket';
      const loop = (take === 'out' || steep) && path && !ott && !chest && !off('d-slot', 'high');
      const parts = [];
      // The first move down: the "drop your hands to your trail pocket" feel.
      if (pk === 'pocket') parts.push('Your first move from the top drops your hands toward your trail pocket, the move that shallows the club.');
      if (pk === 'out') parts.push('Your first move from the top sends your hands out at the ball instead of dropping them to your trail pocket, so the club starts to steepen.');
      if (pk === 'down') parts.push('From the top your hands fall straight down, even behind your trail pocket.');
      if (path) {
        if (ott) parts.push(`${pk === 'out' ? 'They keep working out and' : pk ? 'Even so, your hands' : 'From the top your hands'} come down above the way they went up: over the top. That points to an out-to-in path, the usual source of pulls and slices.`);
        else if (off('d-slot', 'high')) parts.push('Your hands come down no further out than they went up, but they’re still above the slot, out toward the ball, so the club comes down steep.');
        else if (drop) parts.push(`${pk ? 'They' : 'From the top you drop your hands and they'} end up a long way under your backswing, shallowing it a lot. That points to an in-to-out path; this much drop can get the club stuck behind you, with blocks and hooks.`);
        else parts.push(pk === 'out' ? 'Even so, by the time your lead arm is level they’re back under the way they went up, so you aren’t over the top.'
          : pk ? 'They come down just under the way they went up, so you swing from the inside rather than over the top.'
          : 'From the top you drop your hands into the slot, just under the way they went up, so the club shallows a little and you swing from the inside instead of over the top.');
      }
      if (!path && has('d-slot')) parts.push(off('d-slot', 'high') ? 'Coming down, your hands are above the slot, out toward the ball, so the club comes down steep.' : off('d-slot', 'low') ? 'Coming down, your hands drop well under the slot, behind you, where the club can get stuck.' : 'Coming down, your hands are in the slot, with room to swing from the inside.');
      if (chest) parts.push('With your hands still chest high they’re already past your chest line, out toward the ball, which is a sign of coming over the top.');
      if (loop) parts.push(`That makes it a loop: ${take === 'out' ? 'out and up' : 'up steep'} going back, then dropping back inside coming down. It saves you from coming over the top, but it’s a compensation that needs good timing.`);
      if (take === 'in' && (ott || chest)) parts.push('Whipping it inside and then coming over the top is one of the most common patterns in golf.');
      out.push(parts.join(' '));
    }
    // Impact
    const ee = off('d-early', 'high') || off('d-downthrust', 'high'), standUp = off('d-impactposture', 'low');
    if (has('d-early', 'd-downthrust', 'd-impactposture')) {
      out.push(ee || standUp ? `Through impact you ${ee ? 'push your hips toward the ball' : ''}${ee && standUp ? ' and ' : ''}${standUp ? 'stand up out of your posture' : ''}: early extension. Your arms run out of room, your hands get pushed out and up, and you have to time it with your hands. Thin, heeled and shanked shots usually come from this.`
        : 'Through impact you hold your posture and keep your hips back: no early extension.');
    }
    if (has('d-balance', 'd-follow')) out.push(ok('d-balance', 'd-follow') ? 'You stay in posture through the ball and finish balanced.' : off('d-balance') ? `You finish ${get('d-balance').side === 'low' ? 'falling back away from the ball' : 'tipping toward the ball'}.` : 'You spring up out of your posture right after impact.');
  } else {
    // Face-on
    if (has('f-spine', 'f-stance')) out.push(`At address ${ok('f-spine', 'f-stance') ? 'your spine tilt and stance width are good' : 'your setup needs a look (see Setup below)'}.`);
    const sway = off('f-sway', 'low') || off('f-topsway', 'low'), reverse = off('f-takehead', 'high') || off('f-topsway', 'high') || off('f-sway', 'high');
    const fold = off('f-toparm', 'low');
    if (has('f-sway', 'f-topsway', 'f-takehead', 'f-toparm')) {
      out.push(`Going back you ${sway ? 'sway off the ball, sliding your hips away from the target instead of turning' : reverse ? 'shift toward the target instead of loading your trail side: a reverse pivot' : 'turn around a steady center without swaying'}${fold ? ', and your lead arm folds at the top' : has('f-toparm') ? ', keeping your lead arm wide' : ''}.`);
    }
    if (has('f-lead', 'f-downhip', 'f-impacthip', 'f-downhead', 'f-impacthead')) {
      const armsFirst = off('f-lead', 'low'), hang = off('f-downhip', 'low') || off('f-impacthip', 'low'), slide = off('f-downhip', 'high') || off('f-impacthip', 'high');
      const lunge = off('f-downhead', 'high') || off('f-impacthead', 'high'), fallBack = off('f-downhead', 'low') || off('f-impacthead', 'low');
      const bits = [armsFirst && 'your arms start the downswing before your hips, which throws the club outside and over the top', hang && 'you hang back on your trail side', slide && 'your hips slide toward the target more than they turn', lunge && 'your head lunges toward the target, which steepens the swing', fallBack && 'your head falls back behind the ball'];
      out.push(bits.some(Boolean) ? `Coming down, ${join(bits)}.` : 'Coming down your hips lead, get onto your lead side and your head stays behind the ball, just as it should.');
    }
    if (has('f-impactarm', 'f-lift', 'f-extend')) {
      const bits = [off('f-impactarm', 'low') && 'a chicken wing (bent lead elbow)', off('f-lift', 'high') && 'standing up out of the shot', off('f-lift', 'low') && 'squatting into the ball', off('f-extend', 'low') && 'a trail arm that stays bent instead of extending'];
      out.push(bits.some(Boolean) ? `Through impact there’s ${join(bits)}.` : 'Through impact your arms stay long and you hold your height.');
    }
    if (has('f-finish')) out.push(ok('f-finish') ? 'You finish on your lead side.' : get('f-finish').side === 'low' ? 'Your weight never fully gets through: you finish back between your feet.' : 'You finish past your lead foot, a sign of sliding or losing balance.');
  }
  const t = swing.tempo;
  if (t && t.level !== 'low' && Number.isFinite(t.ratio)) out.push(t.ratio < 2.7 ? `Your tempo is quick (${t.ratio.toFixed(1)} to 1).` : t.ratio > 5.1 ? `Your tempo is slow back and fast down (${t.ratio.toFixed(1)} to 1).` : `Your tempo (${t.ratio.toFixed(1)} to 1) is in the tour range.`);
  return out;
}

