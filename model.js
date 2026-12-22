// The model golfer's hands and club, placed on a real golfer's picture. No browser code, so it can be tested.
import * as E from './engine.js';
import { golferAt, project, TRUE_TIMES } from './body.js';

const unit = (v) => { const n = Math.hypot(...v) || 1; return v.map((q) => q / n); };
/** The middle of the model's grip: about 3.5 in on from the wrist, between the way the forearm points and the way the club does. */
export function gripAt(t) {
  const g = golferAt(t), arm = unit(g.wrL.map((v, k) => v - g.elL[k])), club = unit(g.clubHead.map((v, k) => v - g.wrL[k])), d = unit(arm.map((v, k) => v + club[k]));
  return g.wrL.map((v, k) => v + 0.09 * d[k]);
}

/**
 * The moment the lead arm is level near a position, between frames: { i, y } with y the height of the lead shoulder then.
 * The frame picked for a position can be most of a frame late, several inches of hand movement at 30 frames a second.
 * Null when it doesn't happen within two frames, for example when the position was set by hand.
 */
export function levelMoment(track, hand, k) {
  const R = E.roles(hand), gap = (i) => track[i].p[R.LWr][1] - track[i].p[R.LSh][1];
  let best = null;
  for (let i = Math.max(1, k - 2); i <= Math.min(track.length - 1, k + 2); i++) {
    const a = gap(i - 1), b = gap(i); if (a * b > 0 || a === b) continue;
    const f = a / (a - b), at = i - 1 + f;
    if (!best || Math.abs(at - k) < Math.abs(best.i - k)) best = { i: at, y: track[i - 1].p[R.LSh][1] * (1 - f) + track[i].p[R.LSh][1] * f };
  }
  return best;
}

/**
 * The model's hand path on a swing: { back, down, own, at(t), wristAt(t), timeOf(frame) } in picture heights. It starts from the
 * golfer's hands at address. Sideways it's scaled by leg length. Up and down it's set so the model's wrists reach the
 * golfer's own lead shoulder when the lead arm is level, which is what level means whatever the build or posture. Frames
 * are matched by swing position, so at Top it shows the model's hands at the top. own is a good way down from the golfer's own top.
 */
export function modelFor(s, track) {
  const L = E.legLength(track), R = E.roles(s.hand), A = track[s.pos.address]?.p;
  if (!L || !A) return null;
  const on = (p) => project(p, s.view, s.hand), g0 = golferAt(0), m0 = on(g0.wrL), ms = on(g0.shT), k = L / 0.874;
  const mine = E.bestOf(A[R.LWr], A[R.TWr]), back = levelMoment(track, s.hand, s.pos.backswing), down = levelMoment(track, s.hand, s.pos.downswing);
  const rise = back ? (mine[1] - back.y) / (m0[1] - on(golferAt(TRUE_TIMES.backswing).wrL)[1]) : (mine[1] - A[R.TSh][1]) / (m0[1] - ms[1]);
  const ky = E.clamp(rise, 0.6 * k, 1.8 * k), put = (p) => { const m = on(p); return [mine[0] + k * (m[0] - m0[0]), mine[1] + ky * (m[1] - m0[1])]; };
  // Coming down it's checked again with the lead arm level: the wrists at the golfer's own lead shoulder, which is often lower
  // than it was going back, and as far from the feet as a tour player's, however far away the hands were set at address.
  const toes = (a, b) => (s.view !== 'face' ? ((s.hand === 'left' ? Math.min : Math.max)(a, b)) : 0), w1 = down && put(golferAt(TRUE_TIMES.downswing).wrL);
  const reach = s.view !== 'face' ? (mine[0] - toes(A[R.LTo][0], A[R.TTo][0])) - k * (m0[0] - toes(on(g0.toL)[0], on(g0.toT)[0])) : 0;
  const fix = [-E.clamp(reach, -0.12 * L, 0.12 * L), down ? E.clamp(down.y - w1[1], -0.3 * L, 0.3 * L) : 0];
  const share = (t) => { const a = TRUE_TIMES.top, b = TRUE_TIMES.downswing, c = TRUE_TIMES.impact, u = t <= b ? (t - a) / (b - a) : (c - t) / (c - b), v = E.clamp(u, 0, 1); return v * v * (3 - 2 * v); };
  // Sideways, tour players' hands are where they are against their feet, not against how far away the golfer happened to set up. So
  // the correction builds up from the takeaway to the lead arm level, holds over the top, and is gone again by impact.
  const side = (t) => { const v = E.clamp(t <= TRUE_TIMES.downswing ? (t - TRUE_TIMES.takeaway) / (TRUE_TIMES.backswing - TRUE_TIMES.takeaway) : (TRUE_TIMES.impact - t) / (TRUE_TIMES.impact - TRUE_TIMES.downswing), 0, 1); return v * v * (3 - 2 * v); };
  const wrist = (t) => { const q = put(golferAt(t).wrL); return [q[0] + side(t) * fix[0], q[1] + share(t) * fix[1]]; };
  // The grip's few inches past the wrist don't stretch with the swing's height.
  const at = (t) => { const w = on(golferAt(t).wrL), g = on(gripAt(t)), q = wrist(t); return [q[0] + k * (g[0] - w[0]), q[1] + k * (g[1] - w[1])]; };
  const span = (a, b) => Array.from({ length: 25 }, (_, n) => at(a + ((b - a) * n) / 24));
  // A second way down, the golfer's own: from their top, wherever that is, to where the model's hands are at impact. It bends in
  // a little from a straight line, most of it early. Measured by eye on seven tour swings filmed down the line (McIlroy twice, Homa,
  // Scott, Morikawa, Fleetwood, Hovland): the middle one bent in about 1 in. Five stay inside this band, one of McIlroy's just leaves it low down, and Hovland's goes out.
  const own = () => {
    if (!track[s.pos.top] || s.view === 'face') return null;
    const a = E.handPath(track, s.pos, s.hand)[s.pos.top], b = at(TRUE_TIMES.impact), dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy) || 1, bow = (0.0436 * L * (s.hand === 'left' ? -1 : 1)) / n;
    return Array.from({ length: 25 }, (_, q) => { const u = q / 24, v = bow * Math.sin(Math.PI * u ** 0.9); return [a[0] + u * dx - v * dy, a[1] + u * dy + v * dx]; });
  };
  // The frame for each level position can be a little before or after level. Show the model with its lead arm as far past
  // level as yours is there, so its hands aren't left hanging at level while yours have moved on.
  const pos = s.pos, order = E.POSITIONS.filter((p) => Number.isFinite(pos[p])), TIMES = { ...TRUE_TIMES };
  for (const [name, reach] of [['backswing', 0.1], ['downswing', 0.05]]) {
    const q = track[pos[name]]?.p; if (!q || !(name === 'backswing' ? back : down)) continue;
    const drop = (q[R.LWr][1] - q[R.LSh][1]) / L, off = (t) => { const g = golferAt(t); return Math.abs((on(g.wrL)[1] - on(g.shL)[1]) / 0.874 - drop); };
    for (let d = -reach; d <= reach + 1e-9; d += 0.002) if (off(TRUE_TIMES[name] + d) < off(TIMES[name])) TIMES[name] = TRUE_TIMES[name] + d;
  }
  const timeOf = (f) => {
    if (f <= pos[order[0]]) return 0;
    for (let n = 1; n < order.length; n++) {
      const a = pos[order[n - 1]], b = pos[order[n]];
      if (f <= b) { const ta = TIMES[order[n - 1]], tb = TIMES[order[n]]; return b > a ? ta + ((tb - ta) * (f - a)) / (b - a) : tb; }
    }
    return TRUE_TIMES.finish;
  };
  return { back: span(0, TRUE_TIMES.top), down: span(TRUE_TIMES.top, TRUE_TIMES.impact), own: own(), at, wristAt: wrist, timeOf };
}

/** The textbook club at a frame, held by the model's hands. */
export function guideFor(s, track, i, model) {
  const guide = E.clubGuide({ track, pos: s.pos, view: s.view, hand: s.hand, heightIn: s.heightIn, index: i, club: s.club, ball: s.ball || null });
  // Held by the model's hands, not yours: it shows the whole ideal position.
  if (guide?.club && model) {
    const t = model.timeOf(i), at = model.at(t), dx = at[0] - guide.club.from[0], dy = at[1] - guide.club.from[1];
    // At address and impact the clubhead belongs on the ball, wherever the model's hands are.
    const onBall = ['address', 'impact'].includes(guide.position) && guide.ball;
    let to = onBall ? guide.club.to : [guide.club.to[0] + dx, guide.club.to[1] + dy];
    // With the lead arm level, either way, the shaft points down at the ball from the model's hands, not from wherever yours are.
    if (s.view !== 'face' && ['backswing', 'downswing'].includes(guide.position)) { const a = [at[0] - guide.ball[0], at[1] - guide.ball[1]], n = Math.hypot(...a) || 1, len = Math.hypot(guide.club.to[0] - guide.club.from[0], guide.club.to[1] - guide.club.from[1]); to = [at[0] + (a[0] / n) * len, at[1] + (a[1] / n) * len]; }
    if (t <= TRUE_TIMES.follow) guide.club = { ...guide.club, from: at, to };
  }
  return guide;
}
