// Finding an alignment stick on the ground, and the horizon, in the setup frame. No browser code, so it can be tested.
//
// A stick is a thin, straight stripe on the ground: lighter or darker than both sides of it. That's what tells it
// apart from the edge of a mat, which is a step from one shade to another. Lines that run toward the target
// (the stick, the sides of a mat, lines on the range) all meet at one point on the horizon, which gives the
// horizon's height even when the phone is tilted.
//
// Coordinates in and out are in picture heights, like the pose: x from 0 to the picture's width, y from 0 to 1.

const deg = (r) => (r * 180) / Math.PI;

function grayOf({ data, width: W, height: H }) {
  const g = new Float32Array(W * H);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = 0.3 * data[j] + 0.59 * data[j + 1] + 0.11 * data[j + 2];
  return g;
}
/** How colored each pixel is, along two scales: red against green, and blue against the other two. */
function tintsOf({ data, width: W, height: H }) {
  const rg = new Float32Array(W * H), b = new Float32Array(W * H);
  for (let i = 0, j = 0; i < rg.length; i++, j += 4) { rg[i] = data[j] - data[j + 1]; b[i] = data[j + 2] - (data[j] + data[j + 1]) / 2; }
  return [rg, b];
}
function boxBlur(g, W, H, r) {
  const I = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) { let row = 0; for (let x = 0; x < W; x++) { row += g[y * W + x]; I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + row; } }
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const x0 = Math.max(0, x - r), x1 = Math.min(W, x + r + 1), y0 = Math.max(0, y - r), y1 = Math.min(H, y + r + 1);
    out[y * W + x] = (I[y1 * (W + 1) + x1] - I[y0 * (W + 1) + x1] - I[y1 * (W + 1) + x0] + I[y0 * (W + 1) + x0]) / ((x1 - x0) * (y1 - y0));
  }
  return out;
}
function gradient(g, W, H) {
  const m = new Float32Array(W * H);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    const gx = g[i - W + 1] + 2 * g[i + 1] + g[i + W + 1] - g[i - W - 1] - 2 * g[i - 1] - g[i + W - 1];
    const gy = g[i + W - 1] + 2 * g[i + W] + g[i + W + 1] - g[i - W - 1] - 2 * g[i - W] - g[i - W + 1];
    m[i] = Math.hypot(gx, gy) / 8;
  }
  return m;
}
function topShare(vals, mask, share) {
  const v = []; for (let i = 0; i < vals.length; i++) if (mask[i] && vals[i] > 0) v.push(vals[i]);
  if (v.length < 50) return Infinity;
  v.sort((a, b) => b - a);
  return v[Math.floor(v.length * share)];
}

/** Straight lines through the strong pixels: Hough transform, then the longest unbroken run on each line. */
function lines(strength, mask, W, H, { share, minLen, maxGap, keep = 14, steep = [12, 168] }) {
  const cut = topShare(strength, mask, share), pts = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (mask[i] && strength[i] >= cut) pts.push(x, y, strength[i]); }
  if (pts.length < 30) return [];
  const NT = 180, diag = Math.ceil(Math.hypot(W, H)), NR = 2 * diag + 1, acc = new Float32Array(NT * NR);
  const cs = [], sn = []; for (let t = 0; t < NT; t++) { cs.push(Math.cos((t * Math.PI) / NT)); sn.push(Math.sin((t * Math.PI) / NT)); }
  for (let k = 0; k < pts.length; k += 3) for (let t = 0; t < NT; t++) acc[t * NR + Math.round(pts[k] * cs[t] + pts[k + 1] * sn[t]) + diag] += 1;
  // Peaks, biggest first, keeping away from ones already taken.
  const peaks = [], order = [];
  for (let i = 0; i < acc.length; i++) if (acc[i] >= 12) order.push(i);
  order.sort((a, b) => acc[b] - acc[a]);
  for (const i of order) {
    const t = Math.floor(i / NR), r = (i % NR) - diag;
    // Normal angle t: the line itself runs at t - 90 degrees. Leave out lines close to level (mat fronts, the horizon itself).
    const slope = (t + 90) % 180;
    if (slope < steep[0] || slope > steep[1]) continue;
    if (peaks.some((p) => Math.min(Math.abs(p.t - t), NT - Math.abs(p.t - t)) < 4 && Math.abs(p.r - r) < 8)) continue;
    peaks.push({ t, r }); if (peaks.length >= keep * 3) break;
  }
  const out = [];
  for (const { t, r } of peaks) {
    const c = cs[t], s = sn[t], on = [];
    for (let k = 0; k < pts.length; k += 3) if (Math.abs(pts[k] * c + pts[k + 1] * s - r) < 1.6) on.push([-pts[k] * s + pts[k + 1] * c, pts[k + 2], pts[k], pts[k + 1]]);
    if (on.length < 8) continue;
    on.sort((a, b) => a[0] - b[0]);
    let best = null, start = 0, sum = on[0][1];
    for (let k = 1; k <= on.length; k++) {
      if (k === on.length || on[k][0] - on[k - 1][0] > maxGap) {
        const len = on[k - 1][0] - on[start][0];
        if (!best || len > best.len) best = { len, a: on[start][0], b: on[k - 1][0], n: k - start, sum };
        if (k < on.length) { start = k; sum = on[k][1]; }
      } else sum += on[k][1];
    }
    if (!best || best.len < minLen || best.n < best.len * 0.35) continue;
    // The search steps a degree at a time; on a short stick that's too coarse. Fit the line through its own pixels.
    // Fit the line through its own pixels, then once more without the ones well off it: where something crosses the
    // stick (the club, a shadow), those pixels would pull the line round.
    const fit = (pts) => {
      let w = 0, x = 0, y = 0;
      for (const q of pts) { w += q[1]; x += q[1] * q[2]; y += q[1] * q[3]; }
      x /= w; y /= w;
      let sxx = 0, syy = 0, sxy = 0;
      for (const q of pts) { const dx = q[2] - x, dy = q[3] - y; sxx += q[1] * dx * dx; syy += q[1] * dy * dy; sxy += q[1] * dx * dy; }
      const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
      return { W0: w, mx: x, my: y, ux: Math.cos(ang), uy: Math.sin(ang) };
    };
    let run = on.filter((q) => q[0] >= best.a && q[0] <= best.b), F = fit(run);
    const off = (q, G) => Math.abs(-(q[2] - G.mx) * G.uy + (q[3] - G.my) * G.ux);
    const rms = Math.sqrt(run.reduce((a, q) => a + off(q, F) ** 2, 0) / run.length);
    const tidy = run.filter((q) => off(q, F) <= Math.max(0.8, 2 * rms));
    if (tidy.length >= run.length * 0.75 && tidy.length < run.length) { run = tidy; F = fit(run); }
    const { W0, mx, my, ux, uy } = F;
    let lo = Infinity, hi = -Infinity, wob = 0;
    for (const q of run) { const u = (q[2] - mx) * ux + (q[3] - my) * uy, v = -(q[2] - mx) * uy + (q[3] - my) * ux; lo = Math.min(lo, u); hi = Math.max(hi, u); wob += q[1] * v * v; }
    // A line stitched together from two features doesn't run straight through its own pixels.
    if (Math.sqrt(wob / W0) > 0.8) continue;
    out.push({ a: [mx + lo * ux, my + lo * uy], b: [mx + hi * ux, my + hi * uy], len: best.len, strength: best.sum / best.n, fill: best.n / best.len, t });
    if (out.length >= keep) break;
  }
  return out;
}

/** One line per feature: a thick stripe or edge gives several near-identical lines, so keep the strongest of each. */
function distinct(ls, H) {
  const off = (l, p) => { const dx = l.b[0] - l.a[0], dy = l.b[1] - l.a[1], L = Math.hypot(dx, dy) || 1; return Math.abs((p[0] - l.a[0]) * dy - (p[1] - l.a[1]) * dx) / L; };
  const kept = [];
  for (const l of [...ls].sort((p, q) => q.len * q.strength - p.len * p.strength)) {
    if (kept.some((k) => off(k, l.a) < H * 0.025 && off(k, l.b) < H * 0.025)) continue;
    kept.push(l);
  }
  return kept;
}

/** Where two lines cross, as x, y. Null if they're nearly parallel. */
function cross(l, m) {
  const [x1, y1] = l.a, [x2, y2] = l.b, [x3, y3] = m.a, [x4, y4] = m.b;
  const d = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
  if (Math.abs(d) < 1e-6) return null;
  const u = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / d;
  return [x1 + u * (x2 - x1), y1 + u * (y2 - y1)];
}
/** How far a point is from a line, compared with the line's distance to it along its own length: an angle, in degrees. */
function aimsAt(l, p) {
  const [n, f] = l.a[1] > l.b[1] ? [l.a, l.b] : [l.b, l.a];
  const ang = Math.atan2(f[1] - n[1], f[0] - n[0]), to = Math.atan2(p[1] - n[1], p[0] - n[0]);
  let d = Math.abs(ang - to); if (d > Math.PI) d = 2 * Math.PI - d;
  return deg(d);
}

/**
 * Look for the stick. img: { data, width, height } (RGBA, any size; about 640 pixels tall works well).
 * pose: the setup frame's joints in picture heights ({ p: [[x, y, vis]…], R: role → slot }), to stay off the golfer and the club.
 * zone: { x0, x1, y0, y1 } in picture heights, when the picture is a close-up of the ground by the golfer's feet: only lines lying
 * inside it count, and the horizon is looked for down to y0, because a phone standing low has it below the golfer's knees.
 * Returns { candidates: [{ a, b, score }] best first, horizon: y or null }.
 */
export function findStick(img, { pose = null, zone = null } = {}) {
  const W = img.width, H = img.height, g = grayOf(img);
  const near = boxBlur(g, W, H, 2), wide = boxBlur(g, W, H, 6), grad = gradient(near, W, H);
  // A stripe is brighter (or darker) than the ground around it, without being an edge between two shades.
  const stripes = (n, w, m) => { const out = new Float32Array(W * H); for (let i = 0; i < out.length; i++) out[i] = Math.max(0, Math.abs(n[i] - w[i]) - 0.55 * m[i]); return out; };
  const ridge = stripes(near, wide, grad);
  // Under lights an orange stick can be exactly as bright as the mat it's on. Close up, look for its color too.
  const tinted = zone ? tintsOf(img).map((c) => { const n = boxBlur(c, W, H, 2); return stripes(n, boxBlur(c, W, H, 6), gradient(n, W, H)); }).reduce((p, q) => p.map((v, i) => Math.max(v, q[i]))) : null;

  // Where to look: the ground, below the golfer's knees, but not on the golfer.
  const px = (q) => [q[0] * H, q[1] * H];
  let top = Math.round(H * 0.55);
  const avoid = []; // segments to stay clear of: legs and feet
  let hands = null;
  if (pose) {
    const P = (j) => px(pose.p[pose.R[j]]);
    top = Math.round(Math.min(P('LKn')[1], P('TKn')[1]) - H * 0.02);
    for (const side of ['L', 'T']) avoid.push([P(side + 'Hip'), P(side + 'Kn')], [P(side + 'Kn'), P(side + 'An')], [P(side + 'He'), P(side + 'To')], [P(side + 'An'), P(side + 'To')]);
    const a = P('LWr'), b = P('TWr'); hands = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  }
  const segDist = (x, y, [p, q]) => {
    const dx = q[0] - p[0], dy = q[1] - p[1], L2 = dx * dx + dy * dy || 1, k = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / L2));
    return Math.hypot(x - p[0] - k * dx, y - p[1] - k * dy);
  };
  const mask = new Uint8Array(W * H), pad = H * 0.035;
  for (let y = Math.max(2, top); y < H - 2; y++) for (let x = 2; x < W - 2; x++) if (!avoid.some((s) => segDist(x, y, s) < pad)) mask[y * W + x] = 1;

  // The club at setup is a stripe that carries on up past the knees to the hands. Something lying on the ground doesn't.
  const stripeCut = topShare(ridge, mask, 0.05);
  const throughHands = (l) => {
    if (!hands) return false;
    const [n, f] = l.a[1] > l.b[1] ? [l.a, l.b] : [l.b, l.a];
    const dx = f[0] - n[0], dy = f[1] - n[1], L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
    if (Math.abs((hands[0] - n[0]) * dy - (hands[1] - n[1]) * dx) / L > H * 0.06) return false; // doesn't even head for the hands
    let seen = 0, total = 0;
    for (let k = 2; k < H * 0.1; k++) { // walk on past the far end, toward the hands
      const x = Math.round(f[0] + ux * k), y = Math.round(f[1] + uy * k);
      if (x < 2 || y < 2 || x >= W - 2 || y >= H - 2 || y < hands[1]) break;
      total++;
      let best = 0; for (let o = -1; o <= 1; o++) best = Math.max(best, ridge[y * W + x + o]);
      if (best >= stripeCut * 0.6) seen++;
    }
    return total >= 6 && seen / total > 0.5;
  };
  // The horizon, from where lines on the ground meet. Edges and stripes both count here.
  const edgeLines = distinct(lines(grad, mask, W, H, { share: 0.06, minLen: H * 0.09, maxGap: H * 0.02, keep: 40, steep: [10, 170] }), H).filter((l) => !throughHands(l));
  const allStripes = distinct(lines(ridge, mask, W, H, { share: 0.03, minLen: H * 0.05, maxGap: H * 0.02, keep: 40, steep: [10, 170] }), H);
  // Drop the club, and anything that runs partly along it: a line can join the club's end to the stick.
  const clubs = allStripes.filter(throughHands);
  const alongClub = (l) => {
    let n = 0, hit = 0;
    for (let k = 0; k <= 20; k++) {
      const p = [l.a[0] + ((l.b[0] - l.a[0]) * k) / 20, l.a[1] + ((l.b[1] - l.a[1]) * k) / 20]; n++;
      if (clubs.some((c) => segDist(p[0], p[1], [c.a, c.b]) < 2.5)) hit++;
    }
    return hit / n > 0.25;
  };
  // Refit each candidate from the stripe pixels along it, leaving out any near the club, which can cross the stick.
  const refit = (l, band = 2) => {
    if (!clubs.length) return l;
    const dx = l.b[0] - l.a[0], dy = l.b[1] - l.a[1], L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
    let w = 0, mx = 0, my = 0; const pts = [];
    const x0 = Math.max(2, Math.floor(Math.min(l.a[0], l.b[0]) - band - 1)), x1 = Math.min(W - 3, Math.ceil(Math.max(l.a[0], l.b[0]) + band + 1));
    const y0 = Math.max(2, Math.floor(Math.min(l.a[1], l.b[1]) - band - 1)), y1 = Math.min(H - 3, Math.ceil(Math.max(l.a[1], l.b[1]) + band + 1));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const v = -(x - l.a[0]) * uy + (y - l.a[1]) * ux, u = (x - l.a[0]) * ux + (y - l.a[1]) * uy;
      if (Math.abs(v) > band || u < -band || u > L + band) continue;
      if (clubs.some((c) => segDist(x, y, [c.a, c.b]) < 4)) continue;
      const r = (l.tint ? tinted : ridge)[y * W + x]; if (r <= 0) continue;
      pts.push([x, y, r]); w += r; mx += r * x; my += r * y;
    }
    if (pts.length < 10) return l;
    mx /= w; my /= w;
    let sxx = 0, syy = 0, sxy = 0;
    for (const [x, y, r] of pts) { sxx += r * (x - mx) ** 2; syy += r * (y - my) ** 2; sxy += r * (x - mx) * (y - my); }
    const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy), vx = Math.cos(ang), vy = Math.sin(ang);
    const proj = (p) => (p[0] - mx) * vx + (p[1] - my) * vy, A = proj(l.a), B = proj(l.b);
    return { ...l, a: [mx + A * vx, my + A * vy], b: [mx + B * vx, my + B * vy] };
  };
  const byTint = tinted ? distinct(lines(tinted, mask, W, H, { share: 0.03, minLen: H * 0.05, maxGap: H * 0.02, keep: 40, steep: [10, 170] }), H).map((l) => ({ ...l, tint: true })) : [];
  const stripeLines = distinct([...allStripes, ...byTint].filter((l) => !throughHands(l) && !alongClub(l)).map((l) => refit(refit(refit(l, 5), 3), 2)), H);
  const pool = distinct([...edgeLines, ...stripeLines], H);
  let vp = null, votes = 0;
  for (let i = 0; i < pool.length; i++) for (let j = i + 1; j < pool.length; j++) {
    if (Math.min(Math.abs(pool[i].t - pool[j].t), 180 - Math.abs(pool[i].t - pool[j].t)) < 5) continue;
    const p = cross(pool[i], pool[j]);
    if (!p || p[1] > top - H * 0.02 || p[1] < -H * 0.2 || p[0] < -W * 2 || p[0] > W * 3) continue; // above the ground, not off in space
    const n = pool.filter((l) => aimsAt(l, p) < 1.2).length;
    if (n > votes) { votes = n; vp = p; }
  }
  // Otherwise the far edge of the field: a long level edge right across the picture, above the golfer's knees.
  // A range is a couple of hundred metres long, so its far edge sits within a fraction of a degree of the horizon.
  // In a close-up only a few short lines are in view, too few to trust where they cross, so the far edge comes first there.
  const enough = zone ? 5 : 3; let horizon = votes >= enough ? vp[1] / H : null; const crossed = horizon !== null;
  if (horizon === null) {
    let best = 0, row = -1;
    const from = Math.round(H * 0.2), to = Math.max(from + 1, zone ? Math.round(zone.y0 * H) : top - Math.round(H * 0.01)), rows = [];
    for (let y = from; y < to; y++) {
      let hits = 0, sum = 0; const half = [0, 0]; // it runs right across, so it shows on both sides
      for (let x = 2; x < W - 2; x++) {
        const dy = Math.abs(near[(y + 2) * W + x] - near[(y - 2) * W + x]), i = y * W + x;
        const level = dy > 6 && dy > 1.6 * Math.abs(near[i + 2] - near[i - 2]); // brightness changes up-down, not side to side
        if (level) { hits++; sum += dy; half[x < W / 2 ? 0 : 1]++; }
      }
      const score = hits / (W - 4) >= (zone ? 0.4 : 0.5) && (!zone || Math.min(...half) > W * 0.12) ? sum : 0;
      rows.push([y, score]); if (score > best) { best = score; row = y; }
    }
    // In a close-up there are several level edges: the far end of the grass, then the near end, then the mat. The highest is the farthest.
    if (zone && row > 0) { const k = rows.findIndex((q) => q[1] > best * 0.5); let m = k; while (rows[m + 1]?.[1] > rows[m][1]) m++; row = rows[m][0]; }
    if (row > 0) horizon = row / H;
  }

  // A stick lies on one surface, so the ground is the same on both sides of it. The edge of a mat or a tray isn't.
  const sides = (l) => {
    const dx = l.b[0] - l.a[0], dy = l.b[1] - l.a[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, mid = (q) => { q.sort((a, b) => a - b); return q[q.length >> 1]; };
    const band = (from, to) => [0, 1, 2].map((c) => { const v = []; for (let k = 0.1; k <= 0.9; k += 0.04) for (let o = from; o <= to; o++) { const x = Math.round(l.a[0] + dx * k + nx * o), y = Math.round(l.a[1] + dy * k + ny * o); if (x >= 0 && y >= 0 && x < W && y < H) v.push(img.data[(y * W + x) * 4 + c]); } return v.length ? mid(v) : 0; });
    const p = band(7, 14), q = band(-14, -7), m = band(-1, 1), gap = (u, v) => Math.hypot(...u.map((z, c) => z - v[c]));
    return { step: gap(p, q), stripe: Math.min(gap(m, p), gap(m, q)) };
  };
  // The stick: the best stripe, not the club. The shaft at setup runs through the hands; a stick doesn't.
  const candidates = stripeLines.map((l) => {
    const toward = crossed ? (aimsAt(l, vp) < 2.5 ? 1.8 : 0.6) : 1; // a stick runs toward the target, like the other ground lines
    return { a: [l.a[0] / H, l.a[1] / H], b: [l.b[0] / H, l.b[1] / H], score: l.len * l.strength * l.fill * toward, ...(zone ? sides(l) : {}) };
  }).filter((c) => !zone || (c.step < c.stripe * 0.4 && c.stripe > 15 && [c.a, c.b].every((q) => q[0] > zone.x0 && q[0] < zone.x1 && q[1] > zone.y0 && q[1] < zone.y1))).sort((p, q) => q.score - p.score);
  // Sure enough to fill in for you: a strong line that clearly beats the next best. Otherwise you mark it by hand.
  const [first, second] = candidates, scale = (H / 640) ** 2;
  const found = !!first && first.score >= 1500 * scale && (!second || first.score >= 1.8 * second.score);
  return { found, candidates, horizon, horizonFrom: crossed ? 'lines' : horizon !== null ? 'far edge' : null };
}

/** The horizon most looks agree on, or null. */
export function agreeHorizon(looks) {
  const hs = looks.map((l) => l.horizon).filter(Number.isFinite), near = (q) => hs.filter((z) => Math.abs(z - q) < 0.012), same = hs.map(near).sort((p, q) => q.length - p.length)[0];
  return same && same.length > looks.length / 2 ? [...same].sort((p, q) => p - q)[same.length >> 1] : null;
}
/**
 * The stick, from a few close-ups of the same swing. It stays put while the golfer and club move, so the line has to turn up in
 * most of them. looks: [findStick result, with its points and horizon already turned back into whole-picture heights].
 * aim: a line's angle against the camera's line, given { a, b, h }, or NaN. by: { toe, leg, sign }, where your toes are and how long
 * your legs look: a stick lies between your feet and the ball, so lines well past the ball (a ball tray, the next mat) count for
 * less, and so do lines pointing well off. Returns { a, b, h } or null.
 */
export function agreeStick(looks, aim, { most = 14, by = null } = {}) {
  const h = agreeHorizon(looks); if (h === null) return null; // the looks have to agree where the horizon is
  const groups = [], order = (c) => (c.a[1] > c.b[1] ? [c.a, c.b] : [c.b, c.a]);
  looks.forEach((l, k) => l.candidates.slice(0, 4).forEach((c) => {
    const [a, b] = order(c), deg = aim({ a, b, h }); if (!Number.isFinite(deg) || Math.abs(deg) > most) return; // laid down to aim with, so it runs roughly down the line
    const len = Math.hypot(a[0] - b[0], a[1] - b[1]);
    // The same line: close to the first one along its length, and pointing the same way.
    const g = groups.find((q) => { const [p, o] = [q.all[0].a, q.all[0].b], L = Math.hypot(p[0] - o[0], p[1] - o[1]), off = (z) => Math.abs((z[0] - o[0]) * (p[1] - o[1]) - (z[1] - o[1]) * (p[0] - o[0])) / L; return Math.abs(q.all[0].deg - deg) < 2.5 && off(a) < L * 0.12 && off(b) < L * 0.12; });
    const reach = by ? (((a[0] + b[0]) / 2 - by.toe) * by.sign) / by.leg : 0, likely = Math.max(0.35, 1 - Math.max(0, reach - 0.9) * 1.2) * (1 - Math.max(0, Math.abs(deg) - 5) * 0.05);
    const one = { a, b, deg, len, score: c.score * likely, k }; if (g) { if (!g.all.some((q) => q.k === k)) g.all.push(one); } else groups.push({ all: [one] });
  }));
  const ranked = groups.filter((g) => g.all.length > looks.length / 2).map((g) => ({ ...g, score: g.all.reduce((n, q) => n + q.score, 0) / looks.length })).sort((p, q) => q.score - p.score);
  const [first] = ranked;
  // A mat's edge or a second stick is fine as a runner-up when it points the same way. One pointing elsewhere has to be clearly weaker.
  const rival = ranked.find((g) => g !== first && Math.abs(g.all[0].deg - first.all[0].deg) > 3);
  if (!first || first.score < 1100 || (rival && first.score < rival.score * 1.4)) return null;
  const degs = first.all.map((q) => q.deg).sort((p, q) => p - q), mid = first.all.find((q) => q.deg === degs[degs.length >> 1]);
  return { a: mid.a, b: mid.b, h };
}
