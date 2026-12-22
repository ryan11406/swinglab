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
 * The model's hand path on a swing: { back, down, at(t), wristAt(t), timeOf(frame) } in picture heights. It starts from the
 * golfer's hands at address. Sideways it's scaled by leg length. Up and down it's set so the model's wrists reach the
 * golfer's own lead shoulder when the lead arm is level, which is what level means whatever the build or posture. Frames
 * are matched by swing position, so at Top it shows the model's hands at the top.
 */
export function modelFor(s, track) {
  const L = E.legLength(track), R = E.roles(s.hand), A = track[s.pos.address]?.p;
  if (!L || !A) return null;
  const on = (p) => project(p, s.view, s.hand), g0 = golferAt(0), m0 = on(g0.wrL), ms = on(g0.shT), k = L / 0.874;
  const mine = E.bestOf(A[R.LWr], A[R.TWr]), back = levelMoment(track, s.hand, s.pos.backswing), down = levelMoment(track, s.hand, s.pos.downswing);
  const rise = back ? (mine[1] - back.y) / (m0[1] - on(golferAt(TRUE_TIMES.backswing).wrL)[1]) : (mine[1] - A[R.TSh][1]) / (m0[1] - ms[1]);
  const ky = E.clamp(rise, 0.6 * k, 1.8 * k), put = (p) => { const m = on(p); return [mine[0] + k * (m[0] - m0[0]), mine[1] + ky * (m[1] - m0[1])]; };
  // The grip's few inches past the wrist don't stretch with the swing's height.
  const at = (t) => { const w = on(golferAt(t).wrL), g = on(gripAt(t)), q = put(golferAt(t).wrL); return [q[0] + k * (g[0] - w[0]), q[1] + k * (g[1] - w[1])]; };
  const span = (a, b) => Array.from({ length: 25 }, (_, n) => at(a + ((b - a) * n) / 24));
  const pos = { ...s.pos, ...(back ? { backswing: back.i } : {}), ...(down ? { downswing: down.i } : {}) };
  const order = E.POSITIONS.filter((p) => Number.isFinite(pos[p]));
  const timeOf = (f) => {
    if (f <= pos[order[0]]) return 0;
    for (let n = 1; n < order.length; n++) {
      const a = pos[order[n - 1]], b = pos[order[n]];
      if (f <= b) { const ta = TRUE_TIMES[order[n - 1]], tb = TRUE_TIMES[order[n]]; return b > a ? ta + ((tb - ta) * (f - a)) / (b - a) : tb; }
    }
    return TRUE_TIMES.finish;
  };
  return { back: span(0, TRUE_TIMES.top), down: span(TRUE_TIMES.top, TRUE_TIMES.impact), at, wristAt: (t) => put(golferAt(t).wrL), timeOf };
}

/** The textbook club at a frame, held by the model's hands. */
export function guideFor(s, track, i, model) {
  const guide = E.clubGuide({ track, pos: s.pos, view: s.view, hand: s.hand, heightIn: s.heightIn, index: i, club: s.club });
  // Held by the model's hands, not yours: it shows the whole ideal position.
  if (guide?.club && model) {
    const t = model.timeOf(i), at = model.at(t), dx = at[0] - guide.club.from[0], dy = at[1] - guide.club.from[1];
    // At address and impact the clubhead belongs on the ball, wherever the model's hands are.
    const onBall = ['address', 'impact'].includes(guide.position) && guide.ball;
    if (t <= TRUE_TIMES.follow) guide.club = { ...guide.club, from: at, to: onBall ? guide.ball : [guide.club.to[0] + dx, guide.club.to[1] + dy] };
  }
  return guide;
}
