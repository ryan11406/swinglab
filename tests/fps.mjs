// The frame-rate reader, on small hand-built MOV files. Run by tests/run.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const box = (type, ...parts) => {
  const body = Buffer.concat(parts.map((p) => (Buffer.isBuffer(p) ? p : Buffer.from(p))));
  const h = Buffer.alloc(8); h.writeUInt32BE(8 + body.length); h.write(type, 4, 'ascii');
  return Buffer.concat([h, body]);
};
const u32 = (...ns) => { const b = Buffer.alloc(4 * ns.length); ns.forEach((n, i) => b.writeUInt32BE(n, i * 4)); return b; };
function mov({ timescale = 600, runs = [[300, 10]], handler = 'vide', moovLast = true, version = 0 } = {}) {
  const mdhd = version === 1 ? box('mdhd', u32(1 << 24), Buffer.alloc(16), u32(timescale), Buffer.alloc(8), u32(0)) : box('mdhd', u32(0, 0, 0, timescale, 0, 0));
  const hdlr = box('hdlr', u32(0, 0), Buffer.from(handler), u32(0, 0, 0), Buffer.from('Video\0'));
  const stts = box('stts', u32(0, runs.length), ...runs.map(([n, d]) => u32(n, d)));
  const trak = box('trak', box('tkhd', Buffer.alloc(84)), box('mdia', mdhd, hdlr, box('minf', box('stbl', stts))));
  const sound = box('trak', box('mdia', box('mdhd', u32(0, 0, 0, 44100, 0, 0)), box('hdlr', u32(0, 0), Buffer.from('soun'), u32(0, 0, 0)), box('minf', box('stbl', box('stts', u32(0, 1, 9, 1024))))));
  const moov = box('moov', box('mvhd', Buffer.alloc(100)), sound, trak), mdat = box('mdat', Buffer.alloc(5000));
  return new Blob([box('ftyp', 'qt  '), ...(moovLast ? [mdat, moov] : [moov, mdat])]);
}

test('frame rate is read from the video file', async () => {
  globalThis.document ??= {}; // media.js only touches the page when used
  const { containerFps } = await import('../media.js');
  assert.equal(await containerFps(mov({ timescale: 600, runs: [[300, 10]] })), 60);
  assert.equal(await containerFps(mov({ timescale: 600, runs: [[150, 20]] })), 30);
  assert.equal(await containerFps(mov({ timescale: 240, runs: [[2, 2], [900, 1], [1, 3]] })), 240, 'most common duration wins');
  assert.equal(await containerFps(mov({ timescale: 60000, runs: [[500, 1001]], moovLast: false })), 60, '59.94, moov first');
  assert.equal(await containerFps(mov({ timescale: 600, runs: [[300, 10]], version: 1 })), 60, 'version 1 header');
  assert.equal(await containerFps(mov({ handler: 'soun' })), null, 'no video track');
  assert.equal(await containerFps(new Blob([Buffer.from('not a video at all')])), null);
});
