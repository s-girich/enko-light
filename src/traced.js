/* Source-constrained stream reconstruction. Coordinates use canvas-width units. */
(function (root) {
  'use strict';
  const specs = [
    ['traceSpacing', 'Расстояние', 0.4, 20, 0.05, 3.8],
    ['traceWidth', 'Толщина', 0.1, 1, 0.01, 0.28],
    ['traceLength', 'Длина', 0.08, 1.5, 0.01, 0.36],
    ['traceTaper', 'Форма окончания', 0.02, 1, 0.01, 0.25],
    ['traceFlow', 'Следование направлению', 0, 1, 0.01, 1],
    ['traceThreshold', 'Порог детализации', 0, 0.8, 0.01, 0.02],
    ['traceColors', 'Количество цветов', 2, 10, 1, 5],
    ['traceSaturation', 'Насыщенность', 0, 1.5, 0.01, 1.5],
    ['traceContrast', 'Контраст', 0.4, 2, 0.01, 0.97],
    ['traceLightInfluence', 'Влияние свечения', 0, 1, 0.01, 0.65],
    ['traceCoherence', 'Связность потоков', 0, 1, 0.01, 0.65],
    ['traceGaps', 'Просветы', 0, 1, 0.01, 0.4],
    ['traceSourceSuppression', 'Подавление источника', 0, 1, 0.01, 1],
    ['traceProminence', 'Выраженность лучей', 0, 1, 0.01, 0.6],
    ['traceCharacter', 'Характер света', 0, 1, 0.01, 0.5],
  ];
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const fixed = { traceFlow: 1, traceTaper: 0.25, traceSourceSuppression: 1 };
  const legacyKeys = ['traceLightInfluence', 'traceCoherence', 'traceGaps', 'traceProminence'];
  const visibleSpecs = specs.filter(
    ([key]) => !Object.hasOwn(fixed, key) && !legacyKeys.includes(key)
  );
  function normalize(state, input = state) {
    const s = { ...state, ...fixed };
    const legacy =
      input.traceLegacy === true ||
      (!Number.isFinite(input.traceCharacter) && legacyKeys.some(k => Number.isFinite(input[k])));
    s.traceLegacy = legacy;
    if (!legacy) {
      const c = clamp(s.traceCharacter ?? 0.5);
      Object.assign(s, {
        traceCharacter: c,
        traceLightInfluence: 0.35 + 0.6 * c,
        traceCoherence: 0.35 + 0.6 * c,
        traceGaps: 0.15 + 0.5 * c,
        traceProminence: 0.4 + 0.4 * c,
      });
    }
    return s;
  }
  // Width is anchored to the former default pitch, never to current spacing.
  const widthUnit = aspect => Math.min(1, aspect) * 0.038;
  const smooth = x => {
    x = clamp(x);
    return x * x * (3 - 2 * x);
  };
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const lin = x => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  const srgb = x => (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.max(0, x) ** (1 / 2.4) - 0.055);
  function lab(rgb) {
    const [r, g, b] = rgb.map(lin),
      l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
      m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
      s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ];
  }
  function unlab([L, a, b]) {
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3,
      m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3,
      s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ].map(v => clamp(srgb(v)));
  }
  const rgbHex = rgb =>
    '#' +
    rgb
      .map(v =>
        Math.round(clamp(v) * 255)
          .toString(16)
          .padStart(2, '0')
      )
      .join('');
  const hexRgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  function composite(rgb, alpha, bg) {
    // Lighter-than-background colour is screened (glow); darker colour is composited as ink.
    const lb = bg.map(lin),
      lv = rgb.map(lin),
      d = 0.2126 * (lv[0] - lb[0]) + 0.7152 * (lv[1] - lb[1]) + 0.0722 * (lv[2] - lb[2]),
      k = Math.max(0, Math.min(1, (d + 0.04) / 0.08)),
      w = k * k * (3 - 2 * k);
    return lv.map((v, i) =>
      srgb((1 - w) * (lb[i] + (v - lb[i]) * alpha) + w * (lb[i] + (1 - lb[i]) * v * alpha))
    );
  }
  function sampler(field, aspect) {
    return (x, y) => {
      if (x < 0 || x > 1 || y < 0 || y > aspect) return [0, 0, 0, 0];
      const sx = clamp(x * field.width - 0.5, 0, field.width - 1),
        sy = clamp((1 - y / aspect) * field.height - 0.5, 0, field.height - 1);
      const ix = Math.floor(sx),
        iy = Math.floor(sy),
        fx = sx - ix,
        fy = sy - iy;
      const at = (dx, dy, c) =>
        field.data[
          (Math.min(iy + dy, field.height - 1) * field.width + Math.min(ix + dx, field.width - 1)) *
            4 +
            c
        ] / 255;
      return [0, 1, 2, 3].map(
        c =>
          (at(0, 0, c) * (1 - fx) + at(1, 0, c) * fx) * (1 - fy) +
          (at(0, 1, c) * (1 - fx) + at(1, 1, c) * fx) * fy
      );
    };
  }
  // Alpha is the exact light coverage from the spectral shader, not composited RGB.
  // Include emitted luminance because alpha alone saturates across bright streams.
  const energy = p =>
    p[3] * Math.sqrt(0.2126 * lin(p[0]) + 0.7152 * lin(p[1]) + 0.0722 * lin(p[2]));
  function reconstruct(s, field, motion) {
    const aspect = s.heightPx / s.widthPx,
      diagonal = Math.hypot(1, aspect),
      origin = [s.originX / 100, (s.originY / 100) * aspect],
      sample = sampler(field, aspect),
      streams = [];
    const hypotheses = [];
    motion.descriptors.forEach((r, id) => {
      if (motion.shapeMix < 1 && id < s.count)
        hypotheses.push({
          id: id * 2,
          angle: r.sourceAngle,
          width: r.sourceWidth,
          weight: 1 - motion.shapeMix,
        });
      if (motion.shapeMix > 0 && r.weight > 0)
        hypotheses.push({
          id: id * 2 + 1,
          angle: r.angle,
          width: r.width,
          weight: motion.shapeMix * r.weight,
        });
    });
    for (const ray of hypotheses) {
      let angle = (s.rotation * Math.PI) / 180 + ray.angle;
      // Invert the angular drift applied by the existing spectral shader.
      for (let j = 0; j < 3; j++) {
        const a = angle - (s.rotation * Math.PI) / 180;
        angle =
          (s.rotation * Math.PI) / 180 +
          ray.angle +
          s.movement *
            motion.master *
            0.018 *
            (Math.sin(motion.clock.phase + a * 7) +
              0.4 * Math.sin(motion.clock.phase * 2 - a * 11));
      }
      const extent = Math.min(1.2, Math.max(0.025, ray.width * 2.8)),
        profile = [];
      for (let k = 0; k <= 64; k++) {
        const a = angle + ((k / 64) * 2 - 1) * extent;
        let total = 0,
          count = 0;
        for (let j = 1; j <= 16; j++) {
          const r = (diagonal * j) / 12,
            x = origin[0] + Math.cos(a) * r,
            y = origin[1] + Math.sin(a) * r;
          if (x < 0 || x > 1 || y < 0 || y > aspect) continue;
          total += energy(sample(x, y));
          count++;
        }
        profile.push(count ? total / count : 0);
      }
      const peak = Math.max(...profile);
      if (peak < 0.008) continue;
      const boundary = profile.map(v => v > Math.max(0.008, peak * 0.12));
      const first = boundary.indexOf(true),
        last = boundary.lastIndexOf(true);
      streams.push({
        ...ray,
        angle,
        extent,
        profile,
        peak,
        bounds: [((first / 64) * 2 - 1) * extent, ((last / 64) * 2 - 1) * extent],
        confidence: clamp(ray.weight),
        neighbors: [],
      });
    }
    for (const a of streams)
      a.neighbors = streams
        .filter(b => a !== b && Math.abs(wrap(a.angle - b.angle)) < a.extent + b.extent)
        .map(b => b.id);
    return { aspect, diagonal, origin, sample, streams };
  }
  // `source` is the glow palette of the analysis render: it defines the reference colours that
  // sampled stroke colours are matched against. `ink` (default: source) supplies the drawn fills.
  function makePalette(s, source, ink = source) {
    const bg = hexRgb(s.background),
      bgL = lab(bg)[0];
    const adjust = rgb => {
      const v = lab(rgb);
      v[0] = clamp(bgL + (v[0] - bgL) * s.traceContrast);
      v[1] *= s.traceSaturation;
      v[2] *= s.traceSaturation;
      return unlab(v);
    };
    // Fixed source-palette anchors: no per-frame clustering or unstable cluster IDs.
    const anchors = palette =>
      Array.from({ length: s.traceColors }, (_, i) => {
        const t = i / (s.traceColors - 1),
          position = t * 4,
          index = Math.min(3, Math.floor(position)),
          f = position - index;
        const rgb = palette[index].map((v, c) => v * (1 - f) + palette[index + 1][c] * f);
        return composite(rgb, 0.35 + 0.65 * t, bg);
      });
    return {
      bg,
      reference: anchors(source).map(lab),
      fills: anchors(ink).map(rgb => rgbHex(adjust(rgb))),
    };
  }
  // Cache trajectory sampling independently of segmentation and color controls.
  function analyze(s, model) {
    s = { ...s, ...fixed };
    const key = JSON.stringify([s.traceSpacing, s.traceFlow]);
    if (model.strokeAnalysis?.key === key) return model.strokeAnalysis;
    const { aspect, diagonal, origin, sample, streams } = model;
    const pitch = (Math.min(1, aspect) * s.traceSpacing) / 100,
      anchor = diagonal * 0.7,
      step = diagonal / 220;
    const strokes = [];
    const support = (stream, a) => {
      const delta = wrap(a - stream.angle),
        u = (delta / stream.extent + 1) * 32;
      if (u < 0 || u > 64) return 0;
      const i = Math.min(63, Math.floor(u)),
        profile = stream.profile[i] * (1 - u + i) + stream.profile[i + 1] * (u - i);
      return (
        profile *
        Math.exp(-0.5 * (delta / Math.max(0.012, stream.width * 1.5)) ** 2) *
        stream.confidence
      );
    };
    for (const stream of streams) {
      const group = [],
        radius = anchor * Math.tan(Math.min(0.95, stream.extent));
      const lanes = Math.min(220, Math.ceil(radius / pitch));
      for (let lane = -lanes; lane <= lanes; lane++) {
        const offset = lane * pitch,
          delta = Math.atan2(offset, anchor) * s.traceFlow;
        const angle = stream.angle + delta,
          dx = Math.cos(angle),
          dy = Math.sin(angle);
        const lateral = offset * (1 - s.traceFlow),
          ox = origin[0] - Math.sin(stream.angle) * lateral,
          oy = origin[1] + Math.cos(stream.angle) * lateral;
        let near = 0,
          far = diagonal * 2;
        for (const [o, d, edge] of [
          [ox, dx, 1],
          [oy, dy, aspect],
        ]) {
          if (Math.abs(d) < 1e-9) {
            if (o < 0 || o > edge) far = -1;
            continue;
          }
          const a = -o / d,
            b = (edge - o) / d;
          near = Math.max(near, Math.min(a, b));
          far = Math.min(far, Math.max(a, b));
        }
        if (far <= near) continue;
        const count = Math.ceil((far - near) / step),
          samples = [];
        for (let j = 0; j <= count; j++) {
          const r = near + ((far - near) * j) / count,
            x = ox + dx * r,
            y = oy + dy * r,
            a = Math.atan2(y - origin[1], x - origin[0]);
          const light = sample(x, y),
            strength = support(stream, a);
          let owner = strength > 0;
          for (const other of streams) {
            if (other.id === stream.id) continue;
            const value = support(other, a);
            if (
              value > strength + 1e-9 ||
              (Math.abs(value - strength) < 1e-9 && other.id < stream.id)
            ) {
              owner = false;
              break;
            }
          }
          const value = energy(light) * Math.sqrt(stream.confidence);
          const inBounds =
            wrap(a - stream.angle) >= stream.bounds[0] &&
            wrap(a - stream.angle) <= stream.bounds[1];
          // Small transverse footprint; no isotropic blur across separate streams.
          const side = pitch * 0.22,
            transverse =
              ((energy(sample(x - dy * side, y + dx * side)) +
                energy(sample(x + dy * side, y - dx * side))) *
                Math.sqrt(stream.confidence)) /
              2;
          samples.push({
            x,
            y,
            r,
            u: (x - origin[0]) * Math.cos(stream.angle) + (y - origin[1]) * Math.sin(stream.angle),
            value,
            color: light.slice(0, 3),
            alpha: light[3],
            valid: owner && inBounds,
            transverse,
            raw: value * 0.7 + transverse * 0.3,
          });
        }
        for (let j = 0; j < samples.length; j++) {
          const p = samples[j];
          let sum = p.raw * 2,
            weight = 2;
          for (const k of [j - 1, j + 1])
            if (samples[k]?.valid === p.valid) {
              sum += samples[k].raw;
              weight++;
            }
          p.local = sum / weight;
        }
        group.push({ stream, lane, dx, dy, samples });
      }
      // Align neighboring profiles by distance along the stream, not array index
      // or canvas axes. Only immediately adjacent lanes of the same stream mix.
      const at = (stroke, u) => {
        const a = stroke.samples,
          first = a[0],
          last = a[a.length - 1];
        if (u < first.u || u > last.u) return null;
        const t = ((u - first.u) / (last.u - first.u)) * (a.length - 1),
          i = Math.min(a.length - 2, Math.floor(t)),
          f = t - i;
        if (!a[i].valid || !a[i + 1].valid) return null;
        return a[i].local * (1 - f) + a[i + 1].local * f;
      };
      for (let i = 0; i < group.length; i++) {
        const stroke = group[i];
        for (const p of stroke.samples) {
          let sum = p.local * 2,
            weight = 2;
          for (const k of [i - 1, i + 1])
            if (group[k] && Math.abs(group[k].lane - stroke.lane) === 1) {
              const value = at(group[k], p.u);
              if (value !== null) {
                sum += value;
                weight++;
              }
            }
          p.shared = sum / weight;
        }
        const dr = (stroke.samples.at(-1).r - stroke.samples[0].r) / (stroke.samples.length - 1);
        const fineRadius = Math.max(2, Math.round((diagonal * 0.012) / dr)),
          broadRadius = Math.max(fineRadius + 2, Math.round((diagonal * 0.08) / dr));
        const features = measure(
          stroke.samples.map(p => p.local),
          fineRadius,
          broadRadius
        );
        stroke.samples.forEach((p, j) => {
          p.features = features[j];
          const transverse =
            Math.abs(p.local - (p.transverse ?? p.shared)) / Math.max(0.04, p.local, p.shared);
          p.importance = clamp(features[j].importance + transverse * 0.65);
          p.distance = Math.hypot(p.x - origin[0], p.y - origin[1]);
        });
        stroke.id = strokes.length;
        stroke.priority =
          stroke.samples.reduce((v, p) => v + (p.valid ? p.importance : 0), 0) /
          stroke.samples.length;
        strokes.push(stroke);
      }
    }
    return (model.strokeAnalysis = { key, pitch, widthScale: widthUnit(aspect), step, strokes });
  }

  // Two longitudinal scales plus transverse evidence. Relative contrast keeps
  // a dim but distinct secondary feather from being lost beside a bright core.
  function measure(signal, fineRadius, broadRadius) {
    return signal.map((value, i) => {
      let fine = 0,
        n = 0,
        mean = 0,
        count = 0,
        lo = Infinity,
        hi = 0;
      for (
        let j = Math.max(0, i - broadRadius);
        j <= Math.min(signal.length - 1, i + broadRadius);
        j++
      ) {
        mean += signal[j];
        count++;
        lo = Math.min(lo, signal[j]);
        hi = Math.max(hi, signal[j]);
        if (Math.abs(j - i) <= fineRadius) {
          fine += signal[j];
          n++;
        }
      }
      fine /= n;
      mean /= count;
      const amplitude = (hi - lo) / Math.max(0.04, hi),
        level = clamp((value - lo) / Math.max(0.008, hi - lo));
      const peak = clamp((fine - mean) / Math.max(0.025, mean));
      const edge = clamp(
        Math.abs(
          signal[Math.min(signal.length - 1, i + fineRadius)] - signal[Math.max(0, i - fineRadius)]
        ) / Math.max(0.04, hi)
      );
      const importance = clamp(
        0.12 * Math.sqrt(value) + 0.65 * peak + 0.7 * edge + 0.25 * amplitude * level
      );
      return { fine, mean, lo, hi, amplitude, level, importance };
    });
  }

  // Greedy screen-space thinning retains significant strokes first. A point can
  // only suppress other trajectories when it has itself survived the selection.
  // All positions are untouched; the returned margins only gate visible intervals.
  function densityMargins(s, analysis, diagonal) {
    const { pitch, step, strokes } = analysis,
      key = JSON.stringify([s.traceWidth, s.traceProminence]);
    if (analysis.density?.key === key) return analysis.density.margins;
    const prominence = s.traceProminence ?? 0.6,
      suppression = 1;
    const base = (analysis.widthScale ?? pitch) * (0.12 + 0.55 * s.traceWidth),
      cell = Math.max(step * 2, base * (1 + suppression * 3)),
      grid = new Map(),
      margins = new Map();
    // Stable lane order cannot swap when two animated brightness values cross.
    const ordered = [...strokes].sort(
      (a, b) =>
        Math.abs(a.lane ?? a.id) - Math.abs(b.lane ?? b.id) ||
        (a.stream?.id ?? 0) - (b.stream?.id ?? 0) ||
        a.id - b.id
    );
    for (const stroke of ordered) {
      const values = [];
      for (const p of stroke.samples) {
        // No distance-to-source gate: an isolated important stroke may reach
        // the convergence point. Only actual crowded neighbors remove segments.
        const need =
          base * (1 + suppression * (0.5 + 0.75 * (1 - p.importance)) * Math.sqrt(p.value));
        let margin = 1;
        const gx = Math.floor(p.x / cell),
          gy = Math.floor(p.y / cell);
        if (p.valid && p.value > 0.012 && p.importance >= 0.32 * (1 - prominence)) {
          for (let x = gx - 1; x <= gx + 1; x++)
            for (let y = gy - 1; y <= gy + 1; y++)
              for (const other of grid.get(x + ',' + y) || []) {
                if (other.id === stroke.id) continue;
                const ax = p.x - other.x,
                  ay = p.y - other.y,
                  along = ax * other.dx + ay * other.dy;
                if (Math.abs(along) > step * 1.1) continue;
                const distance = Math.abs(ax * other.dy - ay * other.dx);
                margin = Math.min(margin, distance / Math.max(need, other.need) - 1);
              }
          if (margin >= 0) {
            const key = gx + ',' + gy;
            if (!grid.has(key)) grid.set(key, []);
            grid
              .get(key)
              .push({ x: p.x, y: p.y, id: stroke.id, dx: stroke.dx, dy: stroke.dy, need });
          }
        }
        values.push(margin);
      }
      margins.set(stroke.id, values);
    }
    analysis.density = { key, margins };
    return margins;
  }

  // Spatial hysteresis is deterministic at a given source frame. No playback
  // history is needed, so scrubbing and standalone exports have identical paths.
  function intervals(s, samples, diagonal, pitch, density = null) {
    if (samples.length < 3) return [];
    const threshold = 0.012 + s.traceThreshold * 0.12,
      influence = s.traceLightInfluence,
      coherence = s.traceCoherence,
      gaps = s.traceGaps;
    const dr = (samples[samples.length - 1].r - samples[0].r) / (samples.length - 1);
    const characteristic = diagonal * s.traceLength,
      window = clamp(Math.round((characteristic * 0.35) / dr), 3, 90);
    const signal = samples.map(p => p.local * (1 - coherence * 0.85) + p.shared * coherence * 0.85);
    const peak = Math.max(...signal),
      scores = [],
      high = [],
      eligible = [];
    const prominence = s.traceProminence ?? 1;
    const scales = measure(signal, Math.max(2, Math.round(window * 0.15)), window);
    for (let i = 0; i < samples.length; i++) {
      let envelope = 0;
      for (let j = Math.max(0, i - window); j <= Math.min(samples.length - 1, i + window); j++)
        if (samples[j].valid) envelope = Math.max(envelope, signal[j]);
      const p = samples[i],
        f = scales[i];
      // A local baseline, not the brightest ray in the image, sets tonal support.
      const relative = envelope * (0.02 + 0.12 * gaps) + f.mean * 0.035;
      const enter = threshold + influence * relative,
        exit = threshold + influence * relative * 0.72;
      const importance = clamp(f.importance + (p.importance ?? 0) * 0.35);
      const significance = Math.max(signal[i], importance * 0.8);
      const detailMargin = significance - s.traceThreshold * 0.65;
      let margin = (signal[i] - exit) / Math.max(0.05, envelope);
      // Repeated contrast valleys reveal internal openings at low detail threshold.
      // Flat fields and fine fluctuations cannot manufacture gaps.
      if (f.amplitude > 0.12 && gaps > 0) {
        const valley = f.level - (0.08 + 0.5 * gaps) + (1 - influence) * 0.8;
        margin = Math.min(margin, valley);
      }
      margin = Math.min(margin, importance - 0.32 * (1 - prominence), detailMargin);
      eligible.push(
        detailMargin >= 0 && importance >= 0.32 * (1 - prominence) && (!density || density[i] >= 0)
      );
      if (density) margin = Math.min(margin, density[i]);
      scores.push(p.valid && p.value > threshold ? margin : -1);
      high.push(
        p.valid &&
          p.value > threshold &&
          signal[i] >= enter - 0.03 * Math.max(0.05, envelope) &&
          margin >= -0.03
      );
    }
    const active = scores.map(v => v >= -0.03);
    // Remove tiny isolated notches; retain a deep, resolved opening at high gaps.
    const minGap = dr * (1.25 + 3 * (1 - gaps)),
      minLength = Math.max(Math.min(pitch * 3, diagonal * 0.12), diagonal * 0.018);
    for (let i = 0; i < active.length; ) {
      if (active[i]) {
        i++;
        continue;
      }
      const start = i;
      while (i < active.length && !active[i]) i++;
      if (start === 0 || i === active.length) continue;
      const gap = samples.slice(start, i),
        deep = gap.some(p => p.local < peak * 0.06);
      if (
        (i - start) * dr < minGap &&
        gap.every((p, j) => p.valid && p.value > threshold && eligible[start + j]) &&
        !(deep && gaps > 0.65)
      )
        for (let j = start; j < i; j++) active[j] = true;
    }
    const result = [];
    const crossing = (a, b) => {
      const t = clamp((scores[a] + 0.03) / (scores[a] - scores[b]));
      const left = samples[a],
        right = samples[b],
        p = { ...left };
      for (const key of ['x', 'y', 'r', 'value', 'alpha'])
        p[key] = left[key] + (right[key] - left[key]) * t;
      p.color = left.color.map((v, k) => v + (right.color[k] - v) * t);
      return p;
    };
    for (let i = 0; i < active.length; ) {
      if (!active[i]) {
        i++;
        continue;
      }
      const start = i;
      let seeded = false;
      while (i < active.length && active[i]) {
        seeded ||= high[i];
        i++;
      }
      const end = i - 1;
      if (!seeded || end - start < 2) continue;
      const run = samples.slice(start, end + 1);
      // Subsample boundary interpolation avoids whole-sample jumps in animation.
      if (start > 0 && samples[start - 1].valid && samples[start - 1].value > threshold)
        run.unshift(crossing(start - 1, start));
      if (i < samples.length && samples[i].valid && samples[i].value > threshold)
        run.push(crossing(end, i));
      const length = run[run.length - 1].r - run[0].r;
      if (length >= minLength) {
        run.opacity =
          smooth((Math.max(...scores.slice(start, end + 1)) + 0.03) / 0.08) *
          smooth((length - minLength) / (dr * 2));
        if (run.opacity > 0) result.push(run);
      }
    }
    return result;
  }
  function geometry(s, model, palette) {
    s = { ...s, ...fixed };
    const { diagonal } = model,
      analysis = analyze(s, model),
      { widthScale, strokes } = analysis,
      density = densityMargins(s, analysis, diagonal),
      threshold = 0.012 + s.traceThreshold * 0.12,
      paths = [];
    for (const { id, stream, dx, dy, samples } of strokes) {
      let run = [];
      const close = () => {
        if (run.length < 3) {
          run = [];
          return;
        }
        const first = run[0],
          last = run[run.length - 1],
          length = last.r - first.r;
        if (length < Math.max(Math.min(widthScale * 3, diagonal * 0.12), diagonal * 0.018)) {
          run = [];
          return;
        }
        const mean = [0, 0, 0];
        let sum = 0;
        for (const p of run) {
          const color = composite(p.color, p.alpha, palette.bg);
          for (let c = 0; c < 3; c++) mean[c] += color[c] * p.value;
          sum += p.value;
        }
        const target = lab(mean.map(v => v / sum));
        let colorIndex = 0,
          best = Infinity;
        palette.reference.forEach((c, i) => {
          const d = c.reduce((v, x, k) => v + (x - target[k]) ** 2, 0);
          if (d < best) {
            best = d;
            colorIndex = i;
          }
        });
        const left = [],
          right = [];
        const halfWidth = p =>
          widthScale *
          s.traceWidth *
          0.5 *
          Math.sqrt(clamp((p.value - threshold) / (1 - threshold)));
        for (let i = 0; i < run.length; i++) {
          if (i !== 0 && i !== run.length - 1 && i % 3) continue;
          const p = run[i],
            half = halfWidth(p);
          left.push([p.r - first.r, half]);
          right.push([p.r - first.r, -half]);
        }
        // Clip the full-width strip with two oblique planes. No endpoint taper:
        // each cut connects opposite edges, retaining two distinct end corners.
        let polygon = left.concat(right.reverse());
        const maxHalf = Math.max(...run.map(halfWidth));
        const slope = Math.min(s.traceTaper * 2.5, (length * 0.18) / Math.max(2 * maxHalf, 1e-9));
        const clip = distance => {
          const output = [];
          for (let i = 0; i < polygon.length; i++) {
            const a = polygon[i],
              b = polygon[(i + 1) % polygon.length],
              da = distance(a),
              db = distance(b);
            if (da >= 0) output.push(a);
            if (da >= 0 !== db >= 0) {
              const t = da / (da - db);
              output.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
            }
          }
          polygon = output;
        };
        clip(([u, v]) => u - slope * v - slope * maxHalf);
        clip(([u, v]) => length - slope * maxHalf - u + slope * v);
        const points = polygon.map(([u, v]) => [
          first.x + dx * u - dy * v,
          first.y + dy * u + dx * v,
        ]);
        paths.push({
          stream: stream.id,
          opacity: run.opacity ?? 1,
          fill: palette.fills[colorIndex],
          points,
        });
        run = [];
      };
      for (const visible of intervals(s, samples, diagonal, widthScale, density.get(id))) {
        run = visible;
        close();
      }
    }
    return paths;
  }
  function draw(canvas, s, paths, w, h, transparent) {
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!transparent) {
      ctx.fillStyle = s.background;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.setTransform(w, 0, 0, (h * s.widthPx) / s.heightPx, 0, 0);
    for (const { points, fill, opacity = 1 } of paths) {
      ctx.globalAlpha = opacity;
      ctx.beginPath();
      ctx.moveTo(...points[0]);
      for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i]);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  function svg(s, paths) {
    const w = s.widthPx,
      h = s.heightPx,
      bg = s.transparent ? '' : `<rect width="${w}" height="${h}" fill="${s.background}"/>`;
    const shapes = paths
      .map(
        ({ fill, points, opacity = 1 }) =>
          `<path opacity="${opacity.toFixed(5)}" fill="${fill}" d="M${points.map(p => p.map(n => (n * w).toFixed(3)).join(' ')).join('L')}Z"/>`
      )
      .join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" overflow="hidden">${bg}${shapes}</svg>`;
  }
  const api = {
    specs,
    visibleSpecs,
    normalize,
    fixed,
    widthUnit,
    reconstruct,
    makePalette,
    analyze,
    measure,
    densityMargins,
    intervals,
    geometry,
    draw,
    svg,
  };
  if (typeof module !== 'undefined') module.exports = api;
  else root.TracedRays = api;
})(globalThis);
