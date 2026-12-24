// Draws the skeleton, angles and reference lines over a video frame.
import { roles, mid, jointAngle, bestOf, gripOf, handPath, curve, clubFrom } from './engine.js';

// Green, amber, red and grey mean a check's result, and only ever mark the check you've selected.
// Every reference line has a color of its own, none of them a result color.
export const COLOR = { chalk: '#f1f4ea', sky: '#8cc8ff', good: '#7fd69a', work: '#f5bd55', issue: '#ff7f6b', unsure: '#9db5ab',
  club: '#c49bff', hipline: '#ff8fc7', path: '#5fe3d2', ghost: '#ffffff', ghostFill: 'rgba(255,255,255,.42)' };
let ghostLayer = null;

/**
 * ctx is already scaled so that 1 unit is one picture height.
 * o: { frame, address, track, index, pos, view, hand, skeleton, angles, lines, focus: check, status, ghost: joints from ghostAt }
 */
export function drawOverlay(ctx, o) {
  const { frame, view, hand } = o, R = roles(hand), p = frame.p, s = hand === 'left' ? -1 : 1, u = o.unit || 0.0035;
  const P = (k, f = frame) => f.p[R[k]];
  const hip = (f = frame) => mid(P('LHip', f), P('THip', f)), chest = (f = frame) => mid(P('LSh', f), P('TSh', f));
  const head = (f = frame) => mid(P('LEar', f), P('TEar', f)), hands = (f = frame) => bestOf(P('LWr', f), P('TWr', f));
  // The wrists are what's tracked and measured. For showing a path beside the model's, carry on along the forearm to the grip.
  const grip = (f = frame) => gripOf(f.p, R);
  // The hands' path between two frames, steadied: tracking is shaky where the hands blur.
  const way = (a, b) => curve(handPath(o.track, o.pos, hand).slice(a, b + 1)), onPath = () => (o.track && o.pos ? handPath(o.track, o.pos, hand)[o.index] : null) || grip();
  ctx.lineCap = ctx.lineJoin = 'round';
  const line = (pts, color, w = 1, dash = [], alpha = 1) => {
    ctx.save(); ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineWidth = w * u * 1.4; ctx.setLineDash(dash.map((d) => d * u));
    ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.stroke(); ctx.restore();
  };
  const under = (pts, w) => line(pts, '#06110f', w + 1.6, [], 0.45);
  const strong = (pts, color, w = 2) => { under(pts, w); line(pts, color, w); };
  const dot = (q, color, r = 2.2) => { ctx.fillStyle = '#06110f80'; ctx.beginPath(); ctx.arc(q[0], q[1], (r + 0.7) * u, 0, 7); ctx.fill(); ctx.fillStyle = color; ctx.beginPath(); ctx.arc(q[0], q[1], r * u, 0, 7); ctx.fill(); };
  // Text is drawn in real pixels: browsers can't set type at a fraction of a pixel and scale it up.
  const used = []; // where labels already are, so they never sit on each other
  const label = (text, x, y, color) => {
    if (o.plain || (o.numbersOnly && !text.endsWith('°'))) return; // small pictures: lines only, or lines and angles
    const m = ctx.getTransform(), px = m.a * u;
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.font = `700 ${12.5 * px}px -apple-system, system-ui, sans-serif`; ctx.textBaseline = 'middle';
    const w = ctx.measureText(text).width + 9 * px, right = Math.min(m.e + m.a * (o.width || 1), ctx.canvas.width), tall = 19 * px;
    const X = Math.min(Math.max(m.e + m.a * x, Math.max(m.e, 0) + 2 * px), right - w - 2 * px); let Y = m.f + m.a * y;
    for (let n = 0; n < 4; n++) { const hit = used.find((q) => X < q[0] + q[2] && q[0] < X + w && Math.abs(Y - q[1]) < tall); if (!hit) break; Y = hit[1] + tall + 2 * px; }
    used.push([X, Y, w]);
    ctx.fillStyle = '#0a1917e6'; ctx.beginPath(); ctx.roundRect(X, Y - 9.5 * px, w, tall, 6 * px); ctx.fill();
    ctx.fillStyle = color; ctx.fillText(text, X + 4.5 * px, Y + 0.6 * px); ctx.restore();
  };
  // A hollow ring: marks a spot without hiding what's under it.
  const ring = (q, color, r = 5) => { for (const [w, col] of [[3.4, '#06110fb3'], [1.8, color]]) { ctx.strokeStyle = col; ctx.lineWidth = w * u; ctx.beginPath(); ctx.arc(q[0], q[1], r * u, 0, 7); ctx.stroke(); } };
  const extend = (a, b, k0, k1) => [[a[0] - (b[0] - a[0]) * k0, a[1] - (b[1] - a[1]) * k0], [b[0] + (b[0] - a[0]) * k1, b[1] + (b[1] - a[1]) * k1]];
  const plumb = (x, color, alpha = 0.9) => line([[x, 0.02], [x, 0.98]], color, 1.1, [4, 4], alpha);
  const A = o.address || frame;

  if (o.ghost) {
    // Another swing's body at the same moment, as one see-through shape. A bright rim with a dark line around it keeps it clear over a pale
    // shirt and at night alike. It's put together on its own layer, so where limbs cross it doesn't get denser and the rim only runs round the outside.
    const q = (k) => o.ghost[R[k]], w = Math.hypot(q('LSh')[0] - q('LHip')[0], q('LSh')[1] - q('LHip')[1]) * 0.2, on = (...ks) => ks.every((k) => q(k)?.[2] > 0.2);
    const cv = (ghostLayer ||= document.createElement('canvas')), W = ctx.canvas.width, H = ctx.canvas.height; if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const g = cv.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); g.setTransform(ctx.getTransform()); g.lineCap = g.lineJoin = 'round';
    const path = new Path2D(), go = (...pts) => pts.forEach((v, i) => (i ? path.lineTo(v[0], v[1]) : path.moveTo(v[0], v[1])));
    for (const k of ['L', 'T']) { if (on(k + 'Sh', k + 'El', k + 'Wr')) go(q(k + 'Sh'), q(k + 'El'), q(k + 'Wr')); if (on(k + 'Hip', k + 'Kn', k + 'An')) go(q(k + 'Hip'), q(k + 'Kn'), q(k + 'An')); if (on(k + 'He', k + 'To')) go(q(k + 'He'), q(k + 'To')); }
    const [a, b, c2, d2] = ['LSh', 'TSh', 'THip', 'LHip'].map(q), m1 = mid(a, b), along = (p1, p2, f) => [p1[0] + (p2[0] - p1[0]) * f, p1[1] + (p2[1] - p1[1]) * f]; for (let n = 0; n <= 5; n++) go(along(a, b, n / 5), along(d2, c2, n / 5)); go(a, b); go(d2, c2);
    const h = mid(q('LEar'), q('TEar')); go(m1, h); path.moveTo(h[0] + w * 0.35, h[1]); path.arc(h[0], h[1], w * 0.35, 0, 7);
    const stroke = (color, width, mode = 'source-over') => { g.globalCompositeOperation = mode; g.strokeStyle = color; g.lineWidth = width; g.stroke(path); };
    stroke('#06110f', w + 4.2 * u); stroke(COLOR.ghost, w + 1.6 * u); stroke('#000', w - 1.6 * u, 'destination-out'); stroke(COLOR.ghostFill, w - 1.2 * u, 'destination-over');
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.drawImage(cv, 0, 0); ctx.restore();
  }
  if (o.guide) {
    // Club guide: where a textbook club would be, drawn from your hands. Behind everything else.
    const g = o.guide, gold = COLOR.club;
    if (g.zone) {
      const [b0, e1, e2] = g.zone;
      ctx.save(); ctx.globalAlpha = 0.16; ctx.fillStyle = COLOR.sky; ctx.beginPath(); ctx.moveTo(...b0); ctx.lineTo(...e1); ctx.lineTo(...e2); ctx.closePath(); ctx.fill(); ctx.restore();
      line([b0, e1], COLOR.sky, 1.1, [5, 4], 0.85); line([b0, e2], COLOR.sky, 1.1, [5, 4], 0.85);
    }
    if (g.club) {
      // Grip: solid and thick at your hands. Shaft: dashed. Clubhead: a solid head at the far end.
      const [h, t] = [g.club.from, g.club.to], L = Math.hypot(t[0] - h[0], t[1] - h[1]) || 1e-6, d = [(t[0] - h[0]) / L, (t[1] - h[1]) / L];
      const gripEnd = [h[0] + d[0] * Math.min(L * 0.3, 11 * g.perIn), h[1] + d[1] * Math.min(L * 0.3, 11 * g.perIn)];
      if (!g.club.endOn) { under([h, t], 2.4); line([gripEnd, t], gold, 2, [6, 4]); }
      if (g.club.full) { under([h, gripEnd], 5); line([h, gripEnd], gold, 5); }
      // The head: a short blade across the end of the shaft, wider and rounder for a driver.
      // Seen end on, there's no shaft to see, and the blade stands on its heel.
      const n = g.club.toe || [-d[1], d[0]], w = (g.kind === 'driver' ? 4.5 : 3) * g.perIn, back = (g.kind === 'driver' ? 1.6 : 0.6) * g.perIn;
      // The blade's thickness goes back along the shaft's line, or up from the ground when it's sitting on it.
      const b = g.club.toe && !g.club.endOn ? [0, -2.4] : d;
      const toe = [t[0] + n[0] * w, t[1] + n[1] * w], heel = [t[0] - n[0] * w * 0.25, t[1] - n[1] * w * 0.25];
      ctx.save(); ctx.fillStyle = gold; ctx.strokeStyle = '#06110f'; ctx.lineWidth = u * 1.2;
      ctx.beginPath(); ctx.moveTo(...heel); ctx.lineTo(...toe); ctx.lineTo(toe[0] + b[0] * back, toe[1] + b[1] * back); ctx.lineTo(heel[0] + b[0] * back, heel[1] + b[1] * back * (b === d ? 1 : 0.6)); ctx.closePath();
      if (g.kind === 'driver') { ctx.beginPath(); ctx.ellipse((heel[0] + toe[0]) / 2 + d[0] * back / 2, (heel[1] + toe[1]) / 2 + d[1] * back / 2, w * 0.7, back + w * 0.15, Math.atan2(n[1], n[0]), 0, 7); }
      ctx.fill(); ctx.stroke(); ctx.restore();
      if (!g.club.full && !g.club.endOn) dot(t, gold, 2.2); // short stubs: the club points at or away from the camera
    }
    ctx.save(); ctx.globalAlpha = 0.9; dot(g.ball, COLOR.club, 2.2); ctx.restore();
  }
  if (o.model && o.perIn && o.model.t > 0.02 && o.model.t <= 1.2) {
    // The model's hand path: a soft purple band about 4 in wide (purple is always the textbook swing),
    // and a dashed purple ring where the model's hands are now.
    // Coming down, the way back is dropped to keep it clear, and down the line there's a second band: the golfer's own way
    // down, from their top into the same place as the model. It's outlined in teal, the color of their real path.
    const band = (pts) => line(pts, COLOR.club, (4 * o.perIn) / (u * 1.4), [], 0.2);
    const own = o.model.t > 0.86 && view !== 'face' ? o.model.own : null;
    band(o.model.t > 0.86 ? o.model.down : o.model.back);
    if (own) {
      const w = 2.4 * o.perIn, side = (k) => own.map((q, i) => { const a = own[Math.max(0, i - 1)], b = own[Math.min(own.length - 1, i + 1)], n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [q[0] - (k * w * (b[1] - a[1])) / n, q[1] + (k * w * (b[0] - a[0])) / n]; });
      ctx.save(); ctx.globalAlpha = 0.14; ctx.fillStyle = COLOR.path; ctx.beginPath(); [...side(1), ...side(-1).reverse()].forEach((q, i) => (i ? ctx.lineTo(...q) : ctx.moveTo(...q))); ctx.closePath(); ctx.fill(); ctx.restore();
      for (const k of [1, -1]) line(side(k), COLOR.path, 1.3, [], 0.85);
    }
    // The real path over the bands, even when Lines is off: the bands are there to judge it by.
    if (view !== 'face' && !o.lines && !o.pathShown && o.track && o.index > o.pos.top) strong(way(o.pos.top, Math.min(o.index, o.pos.impact)), COLOR.path, 2.4);
    const q = o.model.now;
    for (const [w, col, dash] of [[3.4, '#06110fb3', []], [1.8, COLOR.club, [2.5, 2]]]) { ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = w * u; ctx.setLineDash(dash.map((k) => k * u)); ctx.beginPath(); ctx.arc(q[0], q[1], 6.5 * u, 0, 7); ctx.stroke(); ctx.restore(); }
  }
  if (o.lines) {
    // Where you started (dashed) against where you are now.
    // Pink: where your hips were at address. White: your spine, dashed at address and solid now.
    const hx = view === 'face' ? hip(A)[0] : Math.min(...['LHip', 'THip'].map((k) => P(k, A)[0] * s)) * s;
    plumb(hx, COLOR.hipline, 0.8); label('Hip line', hx + 4 * u, 0.05, COLOR.hipline);
    if (view !== 'face') line(extend(hip(A), chest(A), 0.1, 0.6), COLOR.chalk, 1.1, [4, 4], 0.55);
    const sp = extend(hip(), chest(), 0.1, 0.6); line(sp, COLOR.chalk, 1.3, [], 0.85);
    // Label it beside the middle of the spine, on the side away from the lean, clear of the head.
    const sm = mid(hip(), chest()), back = sp[1][0] >= sp[0][0] ? -1 : 1; const lx = view === 'face' ? Math.min(P('LSh')[0], P('TSh')[0]) - 54 * u : sm[0] + (back < 0 ? -52 : 10) * u;
    label('Spine', lx, sm[1] - 14 * u, COLOR.chalk);
    // Down the line: your hands' path, always. Teal dashed going back, teal solid coming down.
    // A selected path check redraws it below in its result color.
    if (view !== 'face' && o.track && o.pos && !o.pathShown && !(o.focus && ['plane', 'hand-path'].includes(o.focus.draw))) {
      line(way(o.pos.address, Math.min(o.pos.top, Math.max(o.index, o.pos.address + 1))), COLOR.path, 1.6, [4, 4], 0.9);
      if (o.index > o.pos.top) strong(way(o.pos.top, Math.min(o.index, o.pos.impact)), COLOR.path, 2.4);
    }
  }
  if (o.skeleton) {
    const bone = (a, b, c) => { if (Math.min(P(a)[2], P(b)[2]) < 0.2) return; strong([P(a), P(b)], c, 1.7); };
    for (const [side, c] of [['T', COLOR.chalk], ['L', COLOR.sky]]) for (const [a, b] of [['Sh', 'El'], ['El', 'Wr'], ['Sh', 'Hip'], ['Hip', 'Kn'], ['Kn', 'An'], ['He', 'To']]) bone(side + a, side + b, c);
    bone('LSh', 'TSh', COLOR.chalk); bone('LHip', 'THip', COLOR.chalk);
    for (const side of ['T', 'L']) for (const k of ['Sh', 'El', 'Wr', 'Hip', 'Kn', 'An']) if (P(side + k)[2] > 0.2) dot(P(side + k), side === 'L' ? COLOR.sky : COLOR.chalk);
    const h = head(); ctx.strokeStyle = COLOR.chalk; ctx.lineWidth = 2.2 * u; ctx.beginPath(); ctx.arc(h[0], h[1], Math.hypot(chest()[0] - h[0], chest()[1] - h[1]) * 0.42, 0, 7); ctx.stroke();
  }
  if (o.angles) {
    const at = (a, b, c, side, name) => {
      const q = [P(a), P(b), P(c)];
      if (Math.min(...q.map((k) => k[2])) < 0.3) return;
      label(`${name} ${Math.round(jointAngle(...q))}°`, q[1][0] + (side > 0 ? 9 * u : -76 * u), q[1][1], COLOR.sky);
    };
    at('LSh', 'LEl', 'LWr', s, 'Elbow'); at('THip', 'TKn', 'TAn', -s, 'Knee');
    const lean = (Math.atan2(s * (view === 'face' ? hip()[0] - chest()[0] : chest()[0] - hip()[0]), hip()[1] - chest()[1]) * 180) / Math.PI;
    const m = mid(hip(), chest()); label(`Spine ${Math.round(lean)}°`, m[0] + 9 * u, m[1], COLOR.chalk);
  }

  // The check being looked at, in its status color.
  if (!o.focus) return;
  const c = COLOR[o.status] || COLOR.chalk, d = o.focus.draw;
  const moved = (from, now) => { plumb(from[0], c); if (Math.abs(now[0] - from[0]) > 0.004) strong([[from[0], now[1]], now], c, 2.6); dot(now, c, 4); };
  if (d === 'plumb-hip') moved(hip(A), hip());
  if (d === 'plumb-head') moved(head(A), head());
  if (d === 'plumb-foot') moved(view === 'face' ? P('LAn', A) : P('LAn'), view === 'face' ? hip() : chest());
  if (d === 'spine') {
    if (o.focus.position !== 'address') line(extend(hip(A), chest(A), 0.1, 0.8), c, 1.4, [4, 4]);
    else line([hip(), [hip()[0], chest()[1] - 0.06]], c, 1.4, [4, 4]);
    strong(extend(hip(), chest(), 0, 0.5), c, 4);
  }
  if (d === 'lead-arm') strong([P('LSh'), P('LEl'), P('LWr')], c, 3.4);
  if (d === 'trail-arm') strong([P('TSh'), P('TEl'), P('TWr')], c, 3.4);
  if (d === 'trail-leg') strong([P('THip'), P('TKn'), P('TAn')], c, 3.4);
  if (d === 'shoulders') strong(extend(P('TSh'), P('LSh'), 0.35, 0.35), c, 4);
  if (d === 'hips') strong(extend(P('THip'), P('LHip'), 0.6, 0.6), c, 4);
  if (d === 'stance') { for (const k of ['L', 'T']) { line([[P(k + 'Sh')[0], P(k + 'Sh')[1]], [P(k + 'Sh')[0], P(k + 'An')[1]]], c, 1.1, [4, 4]); dot(P(k + 'An'), c, 4); } }
  if (d === 'arm-plane') { line(extend(P('LSh'), P('TSh'), 0.2, 1.1), c, 1.4, [4, 4]); strong([P('LSh'), P('LWr')], c, 3.2); }
  if (d === 'rails') {
    // Feet, hips and shoulders, each drawn as a line through both ends and carried on toward the target.
    const foot = (k) => mid(P(k + 'He'), P(k + 'To'));
    const rails = [[foot('T'), foot('L'), 'feet'], [P('THip'), P('LHip'), 'hips'], [P('TSh'), P('LSh'), 'shoulders']];
    // Only the one you've selected, so three similar lines can't be mixed up.
    for (const [a, b, name] of rails) {
      if (!o.focus.id.endsWith(name)) continue;
      const e = extend(a, b, 0.3, 0.3); strong(e, c, 3.4);
      label(name[0].toUpperCase() + name.slice(1), e[1][0] + 6 * u, e[1][1] - 10 * u, c);
    }
  }
  if (d === 'plane' && o.track) {
    // The plane line: hands at setup up through the trail shoulder, carried on past it.
    const A = hands(o.track[o.pos.address]), B = P('TSh', o.track[o.pos.address]);
    line(extend(A, B, 0.6, 1.6), COLOR.sky, 1.4, [5, 4], 0.9);
    const path = way;
    line(path(o.pos.address, Math.min(o.pos.top, Math.max(o.index, o.pos.address + 1))), COLOR.path, 1.6, [4, 4], 0.9);
    if (o.index > o.pos.top) strong(path(o.pos.top, Math.min(o.index, o.pos.impact)), c, 2.6);
    ring(onPath(), c);
  }
  if (d === 'slot' && o.slot) {
    // The slot's two edges, and where the hands are against it.
    const [b0, e1, e2] = o.slot, w = hands();
    line([b0, e1], c, 1.8, [6, 4]); line([b0, e2], c, 1.8, [6, 4]);
    const m = [(e1[0] - b0[0]) / Math.hypot(e1[0] - b0[0], e1[1] - b0[1]) + (e2[0] - b0[0]) / Math.hypot(e2[0] - b0[0], e2[1] - b0[1]), (e1[1] - b0[1]) / Math.hypot(e1[0] - b0[0], e1[1] - b0[1]) + (e2[1] - b0[1]) / Math.hypot(e2[0] - b0[0], e2[1] - b0[1])];
    const k = ((w[0] - b0[0]) * m[0] + (w[1] - b0[1]) * m[1]) / (m[0] ** 2 + m[1] ** 2); strong([[b0[0] + k * m[0], b0[1] + k * m[1]], w], c, 3); ring(w, c);
  }
  if (d === 'chest-line') {
    // The line up the middle of the chest, which from behind is the spine line, and how far the hands are past it.
    const h = hip(), q = chest(), w = hands(), x0 = h[0] + ((q[0] - h[0]) * (w[1] - h[1])) / (q[1] - h[1] || 1e-6);
    strong(extend(h, q, 0, 0.45), COLOR.chalk, 2.2); strong([[x0, w[1]], w], c, 3); ring(w, c);
    label('Chest line', q[0] + 6 * u, q[1] - 22 * u, COLOR.chalk);
  }
  if (d === 'hands-out') {
    // How far the hands have moved in or out: from where they started to where they are.
    const a = hands(A), w = hands();
    strong([[a[0], w[1]], w], c, 3); line([[a[0], w[1] - 0.02], [a[0], w[1] + 0.02]], c, 2.4); ring(w, c);
  }
  if (d === 'club-line' && o.shaft?.to) {
    // From the grip, not the wrist, to the clubhead.
    const from = clubFrom((o.track?.[o.shaft.i] || frame).p, o.shaft, o.perIn, hand)?.from || o.shaft.from;
    strong([from, o.shaft.to], c, 2.6); ring(o.shaft.to, c, 6); ring(from, c, 4);
    label(o.shaft.by === 'you' ? 'Your mark' : 'Club', o.shaft.to[0] - 8 * u, o.shaft.to[1] + 20 * u, c);
  }
  if (d === 'lift') {
    // From your hands at setup to your hands now, against the level they started from.
    const a = hands(A), w = hands();
    line([[a[0] - 0.09, a[1]], [a[0] + 0.09, a[1]]], COLOR.club, 1.4, [4, 4], 0.95); strong([a, w], c, 3); ring(w, c);
  }
  if (d === 'pocket' && o.track && o.index > o.pos.top) {
    // From your hands at the top: the purple fan is the target direction for the "drop to your trail pocket" move
    // (the body's turn carries the hands a little toward the ball, so it isn't aimed at the hip joint itself),
    // and the line in the check's color is where your hands actually went.
    const a = hands(o.track[o.pos.top]), pocket = P('THip', o.track[o.pos.downswing]);
    const b = hands(o.track[Math.min(o.index, o.pos.downswing)]), len = Math.max(Math.hypot(pocket[0] - a[0], pocket[1] - a[1]), 0.05);
    const ray = (deg) => [a[0] + s * Math.sin((deg * Math.PI) / 180) * len, a[1] + Math.cos((deg * Math.PI) / 180) * len];
    const [lo, hi] = o.focus.range, r0 = ray(lo), r1 = ray(hi);
    ctx.save(); ctx.globalAlpha = 0.2; ctx.fillStyle = COLOR.club; ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...r0); ctx.lineTo(...r1); ctx.closePath(); ctx.fill(); ctx.restore();
    line([a, r0], COLOR.club, 1.1, [3, 3], 0.9); line([a, r1], COLOR.club, 1.1, [3, 3], 0.9);
    label('Drop zone', (r0[0] + r1[0]) / 2 - 30 * u, Math.max(r0[1], r1[1]) + 14 * u, COLOR.club);
    strong([a, b], c, 2.6); ring(b, c);
  }
  if (d === 'hand-path' && o.track) {
    const path = way;
    line(path(o.pos.address, Math.min(o.pos.top, Math.max(o.index, o.pos.address + 1))), COLOR.path, 1.6, [4, 4], 0.9);
    if (o.index > o.pos.top) strong(path(o.pos.top, Math.min(o.index, o.pos.impact)), c, 2.6);
    ring(onPath(), c);
  }
}
