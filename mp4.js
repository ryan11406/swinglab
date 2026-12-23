// Reads and writes MP4/MOV files directly, so frames can be decoded one after another instead of jumping the video to each one,
// and so a swing can be saved as a small file of its own. Only what SwingLab needs: one video track, no sound.
// The box reading and writing has no browser code, so it can be tested. Decoding and encoding use the phone's own video chip.

// ───────────── reading ─────────────

const name = (dv, i) => String.fromCharCode(dv.getUint8(i), dv.getUint8(i + 1), dv.getUint8(i + 2), dv.getUint8(i + 3));
function boxes(dv, from, to) {
  const out = [];
  for (let i = from; i + 8 <= to;) {
    let size = dv.getUint32(i), head = 8;
    if (size === 1) { size = Number(dv.getBigUint64(i + 8)); head = 16; } else if (size === 0) size = to - i;
    if (size < head || i + size > to) break;
    out.push({ type: name(dv, i + 4), at: i, start: i + head, end: i + size }); i += size;
  }
  return out;
}
const hex = (n) => n.toString(16).padStart(2, '0').toUpperCase();

/** The codec string and setup bytes for a video sample entry (H.264 or HEVC), or null for anything else. */
function codecOf(dv, e) {
  const inner = boxes(dv, e.start + 78, e.end), box = (t) => inner.find((b) => b.type === t);
  if (e.type === 'avc1' || e.type === 'avc3') {
    const c = box('avcC'); if (!c) return null; const k = c.start;
    return { codec: `avc1.${hex(dv.getUint8(k + 1))}${hex(dv.getUint8(k + 2))}${hex(dv.getUint8(k + 3))}`, description: dv.buffer.slice(dv.byteOffset + c.start, dv.byteOffset + c.end) };
  }
  if (['hvc1', 'hev1', 'dvh1', 'dvhe'].includes(e.type)) {
    const c = box('hvcC'); if (!c) return null; const k = c.start, a = dv.getUint8(k + 1), space = ['', 'A', 'B', 'C'][a >> 6], tier = a & 32 ? 'H' : 'L', profile = a & 31;
    let compat = dv.getUint32(k + 2), rev = 0; for (let i = 0; i < 32; i++) { rev = (rev << 1) | (compat & 1); compat >>>= 1; }
    const extra = []; for (let i = 0; i < 6; i++) extra.push(dv.getUint8(k + 6 + i)); while (extra.length && !extra[extra.length - 1]) extra.pop();
    return { codec: [`hvc1.${space}${profile}`, (rev >>> 0).toString(16).toUpperCase(), `${tier}${dv.getUint8(k + 12)}`, ...extra.map((x) => x.toString(16).toUpperCase())].join('.'), description: dv.buffer.slice(dv.byteOffset + c.start, dv.byteOffset + c.end) };
  }
  return null;
}

/**
 * Everything needed to decode a file's video: { codec, description, width, height, turn, samples, duration }.
 * samples are in decoding order: { at, size, t, key }, t being when it's shown, in seconds on the player's own clock.
 * turn: how many quarter turns clockwise the picture is shown at. Returns null for a file it doesn't understand.
 */
export async function demux(blob) {
  const read = async (at, n) => new DataView(await blob.slice(at, Math.min(blob.size, at + n)).arrayBuffer());
  let moov = null; const moofs = [];
  for (let at = 0; at + 8 <= blob.size;) {
    const h = await read(at, 16); let size = h.getUint32(0), head = 8; const type = name(h, 4);
    if (size === 1) { size = Number(h.getBigUint64(8)); head = 16; } else if (size === 0) size = blob.size - at;
    if (size < head) return null;
    if ((type === 'moov' || type === 'moof') && size > 64e6) return null;
    if (type === 'moov') moov = await read(at, size); else if (type === 'moof') moofs.push([at, await read(at, size)]);
    at += size;
  }
  if (!moov) return null;
  const child = (dv, b, ...path) => path.reduce((q, t) => q && boxes(dv, q.start, q.end).find((c) => c.type === t), b);
  const root = boxes(moov, 0, moov.byteLength)[0], top = boxes(moov, root.start, root.end), full = (dv, b) => dv.getUint8(b.start) === 1;
  const movie = top.find((b) => b.type === 'mvhd'), movieScale = movie ? moov.getUint32(movie.start + (full(moov, movie) ? 20 : 12)) : 1;
  for (const trak of top.filter((b) => b.type === 'trak')) {
    const hdlr = child(moov, trak, 'mdia', 'hdlr'), mdhd = child(moov, trak, 'mdia', 'mdhd'), tkhd = child(moov, trak, 'tkhd'), stbl = child(moov, trak, 'mdia', 'minf', 'stbl');
    if (!hdlr || !mdhd || !tkhd || !stbl || name(moov, hdlr.start + 8) !== 'vide') continue;
    const scale = moov.getUint32(mdhd.start + (full(moov, mdhd) ? 20 : 12)), id = moov.getUint32(tkhd.start + (full(moov, tkhd) ? 20 : 12)), table = (t) => child(moov, stbl, t);
    const stsd = table('stsd'), entry = stsd && boxes(moov, stsd.start + 8, stsd.end)[0], how = entry && codecOf(moov, entry); if (!how || !scale) return null;
    const m = tkhd.start + (full(moov, tkhd) ? 52 : 40), fix = (k) => moov.getInt32(m + k * 4) / 65536, turn = [[1, 0], [0, 1], [-1, 0], [0, -1]].findIndex(([a, b]) => Math.abs(fix(0) - a) < 0.01 && Math.abs(fix(1) - b) < 0.01);
    if (turn < 0) return null;
    // The edit list says where on the player's clock the first frame lands.
    let shift = 0; const elst = child(moov, trak, 'edts', 'elst');
    if (elst) {
      const v = full(moov, elst), n = moov.getUint32(elst.start + 4), step = v ? 20 : 12; let kept = 0;
      for (let k = 0; k < n; k++) {
        const e = elst.start + 8 + k * step, dur = v ? Number(moov.getBigUint64(e)) : moov.getUint32(e), from = v ? Number(moov.getBigInt64(e + 8)) : moov.getInt32(e + 4), rate = moov.getInt16(e + (v ? 16 : 8));
        if (rate !== 1) return null; // sped up or slowed down inside the file: leave it to the player
        if (from === -1) { if (kept) return null; shift += dur / movieScale; } else { if (kept++) return null; shift -= from / scale; }
      }
    }
    const samples = [], put = (at, size, dts, cts, key) => samples.push({ at, size, t: (dts + cts) / scale + shift, key });
    const stts = table('stts'), stsz = table('stsz'), stsc = table('stsc'), stco = table('stco') || table('co64');
    if (stts && stsz && stsc && stco && moov.getUint32(stsz.start + 8)) {
      const u = (b, k) => moov.getUint32(b.start + k), n = u(stsz, 8), same = u(stsz, 4), wide = stco.type === 'co64', chunks = u(stco, 4), runs = u(stsc, 4), stss = table('stss'), ctts = table('ctts');
      const keys = stss ? new Set(Array.from({ length: u(stss, 4) }, (_, k) => u(stss, 8 + k * 4) - 1)) : null, dts = new Float64Array(n), cts = new Int32Array(n);
      for (let k = 0, i = 0, d = 0; k < u(stts, 4); k++) for (let c = u(stts, 8 + k * 8), dt = u(stts, 12 + k * 8); c-- && i < n;) { dts[i++] = d; d += dt; }
      if (ctts) for (let k = 0, i = 0; k < u(ctts, 4); k++) for (let c = u(ctts, 8 + k * 8), o = moov.getInt32(ctts.start + 12 + k * 8); c-- && i < n;) cts[i++] = o;
      for (let c = 0, i = 0, run = 0; c < chunks && i < n; c++) {
        while (run + 1 < runs && u(stsc, 8 + (run + 1) * 12) <= c + 1) run++;
        let at = wide ? Number(moov.getBigUint64(stco.start + 8 + c * 8)) : u(stco, 8 + c * 4);
        for (let k = u(stsc, 12 + run * 12); k-- && i < n; i++) { const size = same || u(stsz, 12 + i * 4); put(at, size, dts[i], cts[i], !keys || keys.has(i)); at += size; }
      }
    }
    // Live recordings come in pieces, each with its own little table.
    const trex = boxes(moov, root.start, root.end).filter((b) => b.type === 'mvex').flatMap((b) => boxes(moov, b.start, b.end)).find((b) => b.type === 'trex' && moov.getUint32(b.start + 4) === id), base = trex ? [12, 16, 20].map((k) => moov.getUint32(trex.start + k)) : [0, 0, 0];
    let clock = 0;
    for (const [where, dv] of moofs) {
      const moof = boxes(dv, 0, dv.byteLength)[0];
      for (const traf of boxes(dv, moof.start, moof.end).filter((b) => b.type === 'traf')) {
        const tfhd = child(dv, traf, 'tfhd'); if (!tfhd || dv.getUint32(tfhd.start + 4) !== id) continue;
        const f = dv.getUint32(tfhd.start) & 0xffffff; let k = tfhd.start + 8, from = where, [dur0, size0, flag0] = base;
        if (f & 1) { from = Number(dv.getBigUint64(k)); k += 8; } if (f & 2) k += 4; if (f & 8) { dur0 = dv.getUint32(k); k += 4; } if (f & 16) { size0 = dv.getUint32(k); k += 4; } if (f & 32) flag0 = dv.getUint32(k);
        const tfdt = child(dv, traf, 'tfdt'); if (tfdt) clock = full(dv, tfdt) ? Number(dv.getBigUint64(tfdt.start + 4)) : dv.getUint32(tfdt.start + 4);
        let at = from;
        for (const trun of boxes(dv, traf.start, traf.end).filter((b) => b.type === 'trun')) {
          const g = dv.getUint32(trun.start) & 0xffffff, n = dv.getUint32(trun.start + 4); let q = trun.start + 8, first = null;
          if (g & 1) { at = from + dv.getInt32(q); q += 4; } if (g & 4) { first = dv.getUint32(q); q += 4; }
          for (let i = 0; i < n; i++) {
            let dur = dur0, size = size0, flag = i === 0 && first !== null ? first : flag0, off = 0;
            if (g & 256) { dur = dv.getUint32(q); q += 4; } if (g & 512) { size = dv.getUint32(q); q += 4; } if (g & 1024) { flag = dv.getUint32(q); q += 4; } if (g & 2048) { off = dv.getInt32(q); q += 4; }
            put(at, size, clock, off, !(flag & 0x10000)); at += size; clock += dur;
          }
        }
      }
    }
    if (samples.length < 2 || !samples[0].key || samples.some((q) => !q.size || q.at + q.size > blob.size)) return null;
    const ts = samples.map((q) => q.t).sort((a, b) => a - b), gaps = ts.slice(1).map((t, i) => t - ts[i]).filter((g) => g > 1e-5).sort((a, b) => a - b);
    return { ...how, width: moov.getUint16(entry.start + 24), height: moov.getUint16(entry.start + 26), turn, samples, first: ts[0], gap: gaps[gaps.length >> 1], duration: ts[ts.length - 1] + (gaps[gaps.length >> 1] || 0) };
  }
  return null;
}

/**
 * Hands out the frame on screen at a time, decoding straight through while times go forward. Much quicker than jumping the
 * video, because the chip keeps working on the next frames while this one is being read.
 */
export class FrameReader {
  static async open(blob, { ahead = 4 } = {}) {
    if (!globalThis.VideoDecoder || !globalThis.EncodedVideoChunk) return null;
    const file = await demux(blob); if (!file) return null;
    const config = { codec: file.codec, description: file.description, codedWidth: file.width, codedHeight: file.height, hardwareAcceleration: 'no-preference' };
    if (!(await VideoDecoder.isConfigSupported(config).catch(() => null))?.supported) return null;
    return new FrameReader(blob, file, config, ahead);
  }
  constructor(blob, file, config, ahead) {
    Object.assign(this, { blob, file, config, ahead, ready: [], next: 0, wake: null, error: null, now: null, last: -Infinity });
    this.order = file.samples.map((s, i) => i).sort((a, b) => file.samples[a].t - file.samples[b].t); // showing order
    this.width = file.turn % 2 ? file.height : file.width; this.height = file.turn % 2 ? file.width : file.height;
  }
  /** Which sample is on screen at time t: its place in showing order. */
  rank(t) { let a = 0, b = this.order.length - 1; const s = this.file.samples; while (a < b) { const m = (a + b + 1) >> 1; if (s[this.order[m]].t <= t + 1e-4) a = m; else b = m - 1; } return a; }
  restart(from) {
    this.ready.forEach((f) => f.close()); this.ready = []; try { this.decoder?.close(); } catch { /* already closed */ }
    const mine = this.decoder = new VideoDecoder({ output: (f) => { if (mine !== this.decoder) return f.close(); this.ready.push(f); this.wake?.(); }, error: (e) => { if (mine === this.decoder) { this.error = e; this.wake?.(); } } });
    mine.ondequeue = () => this.wake?.(); // room for more
    mine.configure(this.config); this.next = from; this.ended = false;
  }
  feed() { return (this.feeding ||= this.fill().finally(() => { this.feeding = null; })); }
  async fill() {
    const s = this.file.samples, mine = this.decoder;
    while (mine === this.decoder && this.next < s.length && this.ready.length + this.decoder.decodeQueueSize < this.ahead) {
      // Read about a megabyte at a time: phones are slow at many small reads.
      const q = s[this.next]; if (!this.block || q.at < this.block.at || q.at + q.size > this.block.at + this.block.data.byteLength) { const at = this.next; this.block = { at: q.at, data: await this.blob.slice(q.at, Math.max(q.at + q.size, q.at + 1e6)).arrayBuffer() }; if (mine !== this.decoder || at !== this.next) continue; }
      this.decoder.decode(new EncodedVideoChunk({ type: q.key ? 'key' : 'delta', timestamp: Math.round(q.t * 1e6), data: new Uint8Array(this.block.data, q.at - this.block.at, q.size) })); this.next++;
    }
    if (mine === this.decoder && this.next >= s.length && !this.ended) { this.ended = true; this.decoder.flush().catch(() => {}).then(() => this.wake?.()); }
  }
  /** The frame at time t. It stays valid until the next call. */
  async at(t) {
    const s = this.file.samples, k = this.rank(t), i = this.order[k], want = Math.round(s[i].t * 1e6);
    if (this.now && this.now.timestamp === want) return this.now;
    let key = i; while (key > 0 && !s[key].key) key--;
    if (!this.decoder || this.decoder.state === 'closed' || want < this.last || key > this.next) this.restart(key); // backwards, or a long way on
    this.now?.close(); this.now = null; this.last = want;
    for (const stop = Date.now() + 4000; ;) {
      while (this.ready.length && this.ready[0].timestamp < want) this.ready.shift().close();
      if (this.ready.length) { if (this.ready[0].timestamp !== want) throw new Error('Missed a frame'); this.now = this.ready.shift(); this.feed().catch(() => {}); return this.now; }
      if (this.error) throw this.error;
      if (Date.now() > stop) throw new Error('Decoding stopped');
      const got = new Promise((ok) => { this.wake = ok; setTimeout(ok, 250); }); await this.feed(); if (!this.ready.length) await got;
    }
  }
  /** Draws the current frame the right way up, filling this.width × this.height from the context's origin. */
  draw(g, f = this.now) {
    const { turn } = this.file; if (!turn) { g.drawImage(f, 0, 0, this.width, this.height); return; }
    g.save(); g.translate(...[[0, 0], [this.width, 0], [this.width, this.height], [0, this.height]][turn]); g.rotate((turn * Math.PI) / 2);
    g.drawImage(f, 0, 0, this.file.width, this.file.height); g.restore();
  }
  close() { this.now?.close(); this.now = null; this.ready.forEach((f) => f.close()); this.ready = []; try { this.decoder?.close(); } catch { /* already closed */ } this.decoder = null; }
}

// ───────────── writing ─────────────

const enc = (t) => [...t].map((c) => c.charCodeAt(0)), u16 = (n) => [(n >> 8) & 255, n & 255], u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const flat = (xs) => { const out = new Uint8Array(xs.reduce((n, x) => n + x.length, 0)); let k = 0; for (const x of xs) { out.set(x, k); k += x.length; } return out; };
const box = (type, ...parts) => { const body = flat(parts); return flat([u32(body.length + 8), enc(type), body]); };
const zeros = (n) => new Uint8Array(n), SCALE = 90000;

/** Puts encoded frames in an MP4 file. frames: [{ data, t, key }] in order, t in seconds. config: the encoder's setup bytes (avcC). */
export function mux({ width, height, config, frames, tail = 1 / 30 }) {
  const t = frames.map((f) => Math.round(f.t * SCALE)), dur = t.map((q, i) => (i + 1 < t.length ? t[i + 1] - q : Math.round(tail * SCALE))), total = dur.reduce((a, b) => a + b, 0), n = frames.length;
  const matrix = flat([u32(65536), zeros(12), u32(65536), zeros(12), u32(1 << 30)]), runs = []; dur.forEach((d) => { const q = runs[runs.length - 1]; if (q && q[1] === d) q[0]++; else runs.push([1, d]); });
  const keys = frames.flatMap((f, i) => (f.key ? [i + 1] : [])), type = box('ftyp', enc('isom'), u32(512), enc('isomiso2avc1mp41'));
  const moov = (at) => box('moov',
    box('mvhd', zeros(12), u32(SCALE), u32(total), u32(65536), u16(256), zeros(10), matrix, zeros(24), u32(2)),
    box('trak', box('tkhd', u32(3), zeros(8), u32(1), zeros(4), u32(total), zeros(16), matrix, u32(width * 65536), u32(height * 65536)),
      box('mdia', box('mdhd', zeros(12), u32(SCALE), u32(total), u16(0x55c4), zeros(2)), box('hdlr', zeros(8), enc('vide'), zeros(12), enc('SwingLab'), zeros(1)),
        box('minf', box('vmhd', u32(1), zeros(8)), box('dinf', box('dref', zeros(4), u32(1), box('url ', u32(1)))),
          box('stbl', box('stsd', zeros(4), u32(1), box('avc1', zeros(6), u16(1), zeros(16), u16(width), u16(height), u32(72 * 65536), u32(72 * 65536), zeros(4), u16(1), zeros(32), u16(24), u16(65535), box('avcC', new Uint8Array(config)))),
            box('stts', zeros(4), u32(runs.length), ...runs.map(([c, d]) => flat([u32(c), u32(d)]))), box('stss', zeros(4), u32(keys.length), ...keys.map(u32)),
            box('stsc', zeros(4), u32(1), u32(1), u32(n), u32(1)), box('stsz', zeros(8), u32(n), ...frames.map((f) => u32(f.data.byteLength))), box('stco', zeros(4), u32(1), u32(at)))))));
  const at = type.length + moov(0).length + 8;
  return new Blob([type, moov(at), flat([u32(8 + frames.reduce((s, f) => s + f.data.byteLength, 0)), enc('mdat')]), ...frames.map((f) => f.data)], { type: 'video/mp4' });
}

/** Encodes pictures into a small video, one at a time. add() them in order, then finish(). */
export class ClipWriter {
  /** width and height are the picture's. fps: about how many pictures there are for each second. Null when the phone can't. */
  static async open({ width, height, fps }) {
    if (!globalThis.VideoEncoder || !globalThis.VideoFrame) return null;
    const k = Math.min(1, 1920 / Math.max(width, height)), W = Math.round((width * k) / 2) * 2, H = Math.round((height * k) / 2) * 2, rate = Math.min(120, Math.max(15, fps));
    for (const codec of ['avc1.640033', 'avc1.64002A', 'avc1.4D0033', 'avc1.42E034']) {
      const config = { codec, width: W, height: H, framerate: rate, bitrate: Math.round(W * H * rate * 0.05), latencyMode: 'quality', avc: { format: 'avc' } };
      if ((await VideoEncoder.isConfigSupported(config).catch(() => null))?.supported) return new ClipWriter(config);
    }
    return null;
  }
  constructor(config) {
    this.width = config.width; this.height = config.height; this.frames = []; this.n = 0; this.error = null; this.config = null;
    this.canvas = document.createElement('canvas'); this.canvas.width = config.width; this.canvas.height = config.height; this.g = this.canvas.getContext('2d');
    this.encoder = new VideoEncoder({ error: (e) => { this.error = e; }, output: (c, meta) => { if (meta?.decoderConfig?.description) this.config ||= new Uint8Array(ArrayBuffer.isView(meta.decoderConfig.description) ? meta.decoderConfig.description.buffer.slice(meta.decoderConfig.description.byteOffset, meta.decoderConfig.description.byteOffset + meta.decoderConfig.description.byteLength) : meta.decoderConfig.description.slice(0)); const data = new Uint8Array(c.byteLength); c.copyTo(data); this.frames.push({ data, t: c.timestamp / 1e6, key: c.type === 'key' }); } });
    this.encoder.configure(config);
  }
  /** paint(g): draws the picture at its own size, width × height. */
  async add(t, paint, width, height) {
    if (this.error) throw this.error;
    this.g.setTransform(this.width / width, 0, 0, this.height / height, 0, 0); paint(this.g);
    const f = new VideoFrame(this.canvas, { timestamp: Math.round(t * 1e6) });
    try { this.encoder.encode(f, { keyFrame: this.n++ % 20 === 0 }); } finally { f.close(); } // close together, so stepping back through the timeline is quick
    while (this.encoder.encodeQueueSize > 6 && !this.error) await new Promise((ok) => setTimeout(ok, 4));
  }
  /** The finished file, or null if anything at all went wrong. */
  async finish() {
    try { await this.encoder.flush(); } catch { return null; } finally { this.stop(); }
    const f = this.frames; if (this.error || !this.config || f.length !== this.n || f.length < 2 || !f[0].key || f.some((q, i) => i && q.t <= f[i - 1].t)) return null;
    return mux({ width: this.width, height: this.height, config: this.config, frames: f, tail: (f[f.length - 1].t - f[0].t) / (f.length - 1) });
  }
  stop() { try { this.encoder.close(); } catch { /* already closed */ } this.canvas.width = this.canvas.height = 0; }
}
