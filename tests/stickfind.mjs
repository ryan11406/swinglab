// The stick finder, on synthetic range pictures with a known stick, mat, golfer and club.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findStick } from '../stickfind.js';
import * as E from '../engine.js';

import { scene } from './scene.js';

const close = (c, t) => {
  const d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const fit = Math.min(d(c.a, t.a) + d(c.b, t.b), d(c.a, t.b) + d(c.b, t.a));
  return fit;
};
const angleErr = (c, t, width) => Math.abs(E.stickAim({ ...c, h: t.horizon }, { width }) - E.stickAim({ a: t.a, b: t.b, h: t.horizon }, { width }));

for (const [name, o] of [['level phone', { pitch: 0 }], ['phone tilted up, like on a basket', { pitch: 9 }], ['stick turned 6°', { pitch: 6, yaw: 6 }], ['stick further out', { pitch: 3, side: 0.6 }], ['dark stick', { pitch: 5, bright: false }]]) {
  test(`stick found: ${name}`, () => {
    const { img, pose, truth } = scene(o);
    const r = findStick(img, { pose });
    assert.ok(r.found, 'confident enough to fill in');
    const best = r.candidates[0];
    // The found line lies along the true stick (the ends can be shorter: part may hide behind the feet).
    assert.ok(angleErr(best, truth, 360 / 640) < 1.5, `aim off by ${angleErr(best, truth, 360 / 640).toFixed(2)}°`);
    assert.ok(r.horizon !== null && Math.abs(r.horizon - truth.horizon) < 0.03, `horizon ${r.horizon} vs ${truth.horizon.toFixed(3)}`);
  });
}
test('stick crossed by the club: found, but rougher (the app asks you to check it)', () => {
  const { img, pose, truth } = scene({ pitch: 6, yaw: -7 });
  const r = findStick(img, { pose });
  assert.ok(r.found);
  assert.ok(angleErr(r.candidates[0], truth, 360 / 640) < 4); // about 3° here: the club's pixels pull the line
});
for (const pitch of [0, 6, 9]) test(`no stick, phone tilted ${pitch}°: not claimed, and the club isn’t mistaken for one`, () => {
  const { img, pose } = scene({ stick: false, pitch });
  assert.equal(findStick(img, { pose }).found, false);
});
test('tilt is taken into account: the same stick reads the same with the phone level or tilted', () => {
  for (const yaw of [-5, 0, 5]) {
    const a = scene({ pitch: 0, yaw }).truth, b = scene({ pitch: 9, yaw }).truth;
    const w = 360 / 640;
    const level = E.stickAim({ a: a.a, b: a.b, h: a.horizon }, { width: w }), tilted = E.stickAim({ a: b.a, b: b.b, h: b.horizon }, { width: w });
    assert.ok(Math.abs(level - tilted) < 0.3 && Math.abs(level + yaw) < 0.3, `${yaw}: ${level} vs ${tilted}`);
    // Ignoring the tilt, as before, gets it badly wrong once the stick is turned.
    if (yaw) assert.ok(Math.abs(E.stickAim({ a: b.a, b: b.b }, { width: w }) - tilted) > 1);
  }
});
