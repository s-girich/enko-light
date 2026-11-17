(function () {
  'use strict';
  const bytes = (...xs) => {
    const arrays = xs.map(x => (typeof x === 'number' ? new Uint8Array([x]) : x));
    const out = new Uint8Array(arrays.reduce((n, a) => n + a.length, 0));
    let p = 0;
    for (const a of arrays) {
      out.set(a, p);
      p += a.length;
    }
    return out;
  };
  const hex = s => new Uint8Array(s.match(/../g).map(x => parseInt(x, 16)));
  function size(n) {
    for (let l = 1; l <= 8; l++)
      if (n < 2 ** (7 * l) - 1) {
        const b = new Uint8Array(l);
        let v = n;
        for (let i = l - 1; i >= 0; i--) {
          b[i] = v % 256;
          v = Math.floor(v / 256);
        }
        b[0] |= 1 << (8 - l);
        return b;
      }
    throw Error('Файл WebM слишком большой.');
  }
  const el = (id, data) => bytes(hex(id), size(data.length), data),
    str = s => new TextEncoder().encode(s),
    uint = n => {
      const a = [];
      do {
        a.unshift(n % 256);
        n = Math.floor(n / 256);
      } while (n);
      return new Uint8Array(a);
    },
    num = (id, n) => el(id, uint(n));
  function webm(chunks, w, h, duration, fps) {
    const header = el(
      '1a45dfa3',
      bytes(
        num('4286', 1),
        num('42f7', 1),
        num('42f2', 4),
        num('42f3', 8),
        el('4282', str('webm')),
        num('4287', 4),
        num('4285', 2)
      )
    );
    const f = new Uint8Array(8);
    new DataView(f.buffer).setFloat64(0, duration * 1000);
    const info = el(
      '1549a966',
      bytes(
        num('2ad7b1', 1000000),
        el('4489', f),
        el('4d80', str('ENKO Light Studio')),
        el('5741', str('ENKO Light Studio'))
      )
    );
    const tracks = el(
      '1654ae6b',
      el(
        'ae',
        bytes(
          num('d7', 1),
          num('73c5', 1),
          num('83', 1),
          el('86', str('V_VP9')),
          num('23e383', Math.round(1e9 / fps)),
          el('e0', bytes(num('b0', w), num('ba', h)))
        )
      )
    );
    let base = -1,
      blocks = [],
      clusters = [];
    for (const c of chunks) {
      const ms = Math.round(c.timestamp / 1000);
      if (base < 0 || ms - base > 30000) {
        if (blocks.length) clusters.push(el('1f43b675', bytes(num('e7', base), ...blocks)));
        base = ms;
        blocks = [];
      }
      const b = new Uint8Array(4 + c.data.length);
      b[0] = 0x81;
      new DataView(b.buffer).setInt16(1, ms - base);
      b[3] = c.key ? 0x80 : 0;
      b.set(c.data, 4);
      blocks.push(el('a3', b));
    }
    if (blocks.length) clusters.push(el('1f43b675', bytes(num('e7', base), ...blocks)));
    return new Blob([header, el('18538067', bytes(info, tracks, ...clusters))], {
      type: 'video/webm',
    });
  }
  // Fragmented ISO BMFF, AVC samples in decode order (Baseline has no B frames).
  const u32 = n => {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setUint32(0, n);
    return b;
  };
  const u16 = n => new Uint8Array([n >> 8, n & 255]);
  const box = (type, ...data) => {
    const payload = bytes(...data);
    return bytes(u32(payload.length + 8), str(type), payload);
  };
  const full = (type, version, flags, ...data) =>
    box(type, new Uint8Array([version, flags >> 16, (flags >> 8) & 255, flags & 255]), ...data);
  const matrix = bytes(
    u32(65536),
    u32(0),
    u32(0),
    u32(0),
    u32(65536),
    u32(0),
    u32(0),
    u32(0),
    u32(1073741824)
  );
  function mp4(chunks, w, h, duration, description) {
    if (!description) throw Error('Кодировщик H.264 не предоставил настройки для MP4.');
    const scale = 1000000,
      ticks = Math.round(duration * scale);
    const ftyp = box('ftyp', str('isom'), u32(512), str('isomiso6avc1mp41'));
    const mvhd = full(
      'mvhd',
      0,
      0,
      u32(0),
      u32(0),
      u32(scale),
      u32(ticks),
      u32(65536),
      u16(256),
      new Uint8Array(10),
      matrix,
      new Uint8Array(24),
      u32(2)
    );
    const tkhd = full(
      'tkhd',
      0,
      7,
      u32(0),
      u32(0),
      u32(1),
      u32(0),
      u32(ticks),
      new Uint8Array(8),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      matrix,
      u32(w * 65536),
      u32(h * 65536)
    );
    const mdhd = full('mdhd', 0, 0, u32(0), u32(0), u32(scale), u32(ticks), u16(21956), u16(0));
    const hdlr = full('hdlr', 0, 0, u32(0), str('vide'), new Uint8Array(12), str('ENKO Video\0'));
    const entry = box(
      'avc1',
      new Uint8Array(6),
      u16(1),
      new Uint8Array(16),
      u16(w),
      u16(h),
      u32(4718592),
      u32(4718592),
      u32(0),
      u16(1),
      new Uint8Array(32),
      u16(24),
      u16(65535),
      box('avcC', description)
    );
    const stbl = box(
      'stbl',
      full('stsd', 0, 0, u32(1), entry),
      full('stts', 0, 0, u32(0)),
      full('stsc', 0, 0, u32(0)),
      full('stsz', 0, 0, u32(0), u32(0)),
      full('stco', 0, 0, u32(0))
    );
    const dinf = box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1)));
    const minf = box('minf', full('vmhd', 0, 1, new Uint8Array(8)), dinf, stbl);
    const trak = box('trak', tkhd, box('mdia', mdhd, hdlr, minf));
    const moov = box(
      'moov',
      mvhd,
      trak,
      box('mvex', full('trex', 0, 0, u32(1), u32(1), u32(0), u32(0), u32(0)))
    );
    const parts = [ftyp, moov];
    chunks.forEach((c, i) => {
      const timestamp = Math.round(c.timestamp),
        sampleDuration = (i + 1 < chunks.length ? chunks[i + 1].timestamp : ticks) - timestamp;
      const fragment = offset =>
        box(
          'moof',
          full('mfhd', 0, 0, u32(i + 1)),
          box(
            'traf',
            full('tfhd', 0, 0x020000, u32(1)),
            full(
              'tfdt',
              1,
              0,
              u32(Math.floor(timestamp / 4294967296)),
              u32(timestamp % 4294967296)
            ),
            full(
              'trun',
              0,
              0x000701,
              u32(1),
              u32(offset),
              u32(sampleDuration),
              u32(c.data.length),
              u32(c.key ? 0x02000000 : 0x01010000)
            )
          )
        );
      const header = fragment(0);
      parts.push(fragment(header.length + 8), box('mdat', c.data));
    });
    return new Blob(parts, { type: 'video/mp4' });
  }
  async function mp4Movie(renderer, s, progress, signal) {
    if (!window.VideoEncoder || !window.VideoFrame)
      throw Error('Для экспорта MP4 требуется WebCodecs. Откройте файл в Chrome или Edge.');
    if (s.widthPx % 2 || s.heightPx % 2)
      throw Error('Для MP4 ширина и высота должны быть чётными. Измените размер холста.');
    const base = {
      width: s.widthPx,
      height: s.heightPx,
      bitrate: Math.min(40000000, s.widthPx * s.heightPx * s.fps * 0.15),
      framerate: s.fps,
      latencyMode: 'realtime',
      avc: { format: 'avc' },
    };
    let config;
    for (const codec of ['avc1.420034', 'avc1.420033', 'avc1.42002a', 'avc1.420028']) {
      try {
        const candidate = { ...base, codec };
        if ((await VideoEncoder.isConfigSupported(candidate)).supported) {
          config = candidate;
          break;
        }
      } catch {}
    }
    if (!config)
      throw Error(
        'Кодирование H.264 недоступно в этом разрешении. Попробуйте 1920 × 1080 в Chrome или Edge.'
      );
    const duration = LightField.cycle(s),
      total = Math.max(1, Math.round(duration * s.fps)),
      chunks = [];
    let description,
      error,
      used = 0;
    const encoder = new VideoEncoder({
      output: (chunk, metadata) => {
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        used += data.length;
        chunks.push({ timestamp: chunk.timestamp, key: chunk.type === 'key', data });
        const d = metadata?.decoderConfig?.description;
        if (d)
          description = ArrayBuffer.isView(d)
            ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength).slice()
            : new Uint8Array(d).slice();
      },
      error: e => (error = e),
    });
    try {
      encoder.configure(config);
      for (let i = 0; i < total; i++) {
        if (signal.aborted) throw new DOMException('Экспорт отменён', 'AbortError');
        if (error) throw error;
        if (used > 256 * 1024 * 1024)
          throw Error(
            'Размер анимации превысил 256 МБ. Уменьшите разрешение или длительность цикла.'
          );
        renderer.render(s, (i * duration) / total, s.widthPx, s.heightPx, false);
        const frame = new VideoFrame(renderer.outputCanvas || renderer.canvas, {
          timestamp: Math.round(((i * duration) / total) * 1e6),
          duration: Math.round((duration / total) * 1e6),
        });
        try {
          encoder.encode(frame, { keyFrame: i % (s.fps * 2) === 0 });
        } finally {
          frame.close();
        }
        if (encoder.encodeQueueSize > 4) await encoder.flush();
        progress((i + 1) / total);
        await new Promise(resolve => setTimeout(resolve, 0));
      }
      await encoder.flush();
      if (error) throw error;
      if (signal.aborted) throw new DOMException('Экспорт отменён', 'AbortError');
      return mp4(chunks, s.widthPx, s.heightPx, duration, description);
    } finally {
      if (encoder.state !== 'closed') encoder.close();
    }
  }
  function save(blob, name) {
    const a = document.createElement('a');
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  async function png(renderer, s, t) {
    renderer.render(s, t, s.widthPx, s.heightPx, s.transparent);
    const blob = await new Promise(resolve =>
      (renderer.outputCanvas || renderer.canvas).toBlob(resolve, 'image/png')
    );
    if (!blob) throw Error('Не удалось создать PNG. Попробуйте уменьшить разрешение.');
    return blob;
  }
  async function movie(renderer, s, progress, signal) {
    if (!window.VideoEncoder || !window.VideoFrame)
      throw Error(
        'Для покадрового экспорта WebM требуется WebCodecs. Откройте файл в Chrome или Edge.'
      );
    const config = {
      codec: 'vp09.00.10.08',
      width: s.widthPx,
      height: s.heightPx,
      bitrate: Math.min(40000000, s.widthPx * s.heightPx * s.fps * 0.15),
      framerate: s.fps,
    };
    if (!(await VideoEncoder.isConfigSupported(config)).supported)
      throw Error(
        'Кодирование VP9 недоступно в этом разрешении. Попробуйте 1920 × 1080 в Chrome или Edge.'
      );
    const duration = LightField.cycle(s),
      total = Math.max(1, Math.round(duration * s.fps));
    const chunks = [];
    let error = null,
      used = 0;
    const encoder = new VideoEncoder({
      output: chunk => {
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        used += data.length;
        chunks.push({ timestamp: chunk.timestamp, key: chunk.type === 'key', data });
      },
      error: e => (error = e),
    });
    encoder.configure(config);
    try {
      for (let i = 0; i < total; i++) {
        if (signal.aborted) throw new DOMException('Экспорт отменён', 'AbortError');
        if (error) throw error;
        if (used > 256 * 1024 * 1024)
          throw Error(
            'Размер анимации превысил 256 МБ. Уменьшите разрешение или длительность цикла.'
          );
        renderer.render(s, (i * duration) / total, s.widthPx, s.heightPx, false);
        const frame = new VideoFrame(renderer.outputCanvas || renderer.canvas, {
          timestamp: Math.round(((i * duration) / total) * 1e6),
          duration: Math.round((duration / total) * 1e6),
        });
        encoder.encode(frame, { keyFrame: i % (s.fps * 2) === 0 });
        frame.close();
        if (encoder.encodeQueueSize > 4) await encoder.flush();
        progress((i + 1) / total);
        await new Promise(r => setTimeout(r, 0));
      }
      await encoder.flush();
      if (error) throw error;
      return webm(chunks, s.widthPx, s.heightPx, duration, s.fps);
    } finally {
      encoder.close();
    }
  }
  window.LightExport = { save, png, movie, webm, mp4Movie };
})();
