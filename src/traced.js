/* Strokes: groups of strokes built from the structure of the analysed light. Canvas-width units. */
(function (root) {
  'use strict';
  const specs = [
    ['traceSpacing', 'Расстояние', 0.4, 20, 0.05, 1.1],
    ['traceWidth', 'Толщина', 0.1, 1, 0.01, 0.15],
    ['traceWidthVariation', 'Разброс толщины', 0, 1, 0.01, 1],
    ['traceSwell', 'Утолщение к середине', 0, 1, 0.01, 1],
    ['traceScale', 'Масштаб структур', 0, 1, 0.01, 0.25],
    ['traceSeparation', 'Разделение', 0, 1, 0.01, 0.01],
    ['traceGather', 'Сбор к ядру', 0, 1, 0.01, 0],
    ['traceSilhouette', 'Силуэт', 0, 1, 0.01, 0],
    ['traceLength', 'Длина штрихов', 0.08, 1.5, 0.01, 0.9],
    ['traceDensity', 'Плотность штрихов', 0, 1, 0.01, 0.9],
    ['traceConcentration', 'Концентрация', 0, 1, 0.01, 0.35],
    ['traceTaper', 'Форма окончания', 0.02, 1, 0.01, 0.25],
    ['traceFlow', 'Следование направлению', 0, 1, 0.01, 1],
    ['traceThreshold', 'Порог детализации', 0, 0.8, 0.01, 0.02],
    ['traceColors', 'Количество цветов', 2, 10, 1, 4],
    ['traceOpacity', 'Непрозрачность штрихов', 0, 1, 0.01, 1],
    ['traceSaturation', 'Насыщенность', 0, 1.5, 0.01, 1.5],
    ['traceContrast', 'Контраст', 0.4, 2, 0.01, 0.97],
    ['traceLightInfluence', 'Влияние свечения', 0, 1, 0.01, 0.65],
    ['traceCoherence', 'Связность потоков', 0, 1, 0.01, 0.65],
    ['traceGaps', 'Просветы', 0, 1, 0.01, 0.4],
    ['traceSourceSuppression', 'Подавление источника', 0, 1, 0.01, 1],
    ['traceProminence', 'Выраженность лучей', 0, 1, 0.01, 0.6],
    ['traceCharacter', 'Дробление', 0, 1, 0.01, 1],
    ['traceBend', 'Течение', 0, 1, 0.01, 0.5],
    ['traceLean', 'Наклон пучков', 0, 1, 0.01, 0.35],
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
              0.16 * Math.sin(motion.clock.phase * 2 - a * 11));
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
  // Strokes from the structure of the light. First the light is read as structures: beams run
  // outward from the source, so the light summed along each direction gives an angular profile;
  // its peaks are beams, deep valleys separate them, and convex shoulders inside a beam split it
  // into feathers. Then every structure builds its own group of straight strokes: lines gather
  // toward the group's core, thickness follows the group's own light (volume), edge lines need
  // more light and end sooner (silhouette); strokes are segments placed along a cycle bent by
  // the group's light contours.
  const ctz = k => 31 - Math.clz32(k & -k);
  function hash(a, b = 0) {
    let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
    h ^= h >>> 15;
    h = Math.imul(h, 0x2c1b3c6d);
    h ^= h >>> 12;
    return (h >>> 0) / 4294967296;
  }
  const valueNoise = u => {
    const i = Math.floor(u),
      f = smooth(u - i);
    return (hash(i, 77) - 0.5) * (1 - f) + (hash(i + 1, 77) - 0.5) * f;
  };
  const RADII = 200,
    ANGLES = 512,
    // Required spacing grows near the source, so converging lines thin out instead of clustering.
    SOURCE_SPACING = 1.6,
    SOURCE_RADIUS = 0.14,
    // A valley splits beams when it is below this share of the lower neighbouring peak.
    BEAM_VALLEY = 0.85,
    // A shoulder splits a beam into feathers when its curvature reaches this share of the strongest.
    FEATHER_CURVE = 0.15,
    // Gap between feathers relative to the gap between beams.
    FEATHER_GAP = 0.35,
    // Share of the step between two palette colours over which a stroke's fill blends them.
    COLOR_BLEND = 0.2,
    // Light above the drawing threshold over which a stroke fades in.
    LIGHT_FADE = 0.05;
  const spacingAt = (pitch, rMax, r) =>
    pitch * (1 + SOURCE_SPACING * Math.exp(-r / (SOURCE_RADIUS * rMax)));
  // Bright reference level of the analysed light: 98th percentile on a fixed grid, so it moves
  // continuously with the light during animation (no random sampling, no per-frame jumps).
  function brightLevel(model) {
    if (model.brightLevel) return model.brightLevel;
    const values = [];
    for (let i = 0; i < 64; i++)
      for (let j = 0; j < 64; j++)
        values.push(energy(model.sample((i + 0.5) / 64, ((j + 0.5) / 64) * model.aspect)));
    values.sort((a, b) => a - b);
    return (model.brightLevel = Math.max(0.05, values[Math.floor(values.length * 0.98)]));
  }
  const average = (values, radius) => {
    radius = Math.max(0, Math.floor(radius));
    const out = new Float64Array(values.length);
    for (let i = 0; i < values.length; i++) {
      let sum = 0,
        n = 0;
      for (let j = Math.max(0, i - radius); j <= Math.min(values.length - 1, i + radius); j++) {
        sum += values[j];
        n++;
      }
      out[i] = sum / n;
    }
    return out;
  };
  // Split [start, end] of a profile at valleys deeper than `depth` of the lower neighbour peak.
  function splitValleys(values, start, end, depth) {
    const out = [];
    let from = start;
    for (let k = start + 1; k < end; k++) {
      if (!(values[k] <= values[k - 1] && values[k] <= values[k + 1])) continue;
      let left = 0,
        right = 0;
      for (let q = from; q <= k; q++) left = Math.max(left, values[q]);
      for (let q = k; q <= end; q++) right = Math.max(right, values[q]);
      if (values[k] < depth * Math.min(left, right)) {
        out.push([from, k]);
        from = k;
      }
    }
    out.push([from, end]);
    return out;
  }
  // Split a beam into feathers at its most convex points (shoulders between blended rays).
  // A shoulder counts only between two rays: a clearly concave (ray-like) part on each side.
  // The flanks of a single smooth beam are convex too, but have no ray beyond them.
  function splitShoulders(values, start, end, minWidth) {
    const curve = q => values[q - 1] - 2 * values[q] + values[q + 1];
    let strongest = 0;
    for (let q = start + 1; q < end; q++) strongest = Math.max(strongest, Math.abs(curve(q)));
    const limit = FEATHER_CURVE * strongest,
      ray = (from, to) => {
        for (let q = Math.max(start + 1, from); q <= Math.min(end - 1, to); q++)
          if (curve(q) < -limit) return true;
        return false;
      };
    const out = [];
    let from = start;
    for (let q = start + 2; q < end - 1; q++) {
      const c = curve(q);
      if (c > limit && c >= curve(q - 1) && c >= curve(q + 1) && ray(from + 1, q - 1) && ray(q + 1, end - 1))
        if (q - from >= minWidth && end - q >= minWidth) {
          out.push([from, q]);
          from = q;
        }
    }
    out.push([from, end]);
    return out;
  }
  const analysisKey = s => JSON.stringify([s.traceSpacing, s.traceScale, s.traceGather]);
  // With `model.references` (frames spread over the animation loop) the structure is measured on
  // their average and cached on that shared list, so beams stay put for the whole loop and only
  // light-driven properties animate. Without it, the single frame is analysed.
  function analyze(s, model) {
    const host = model.references?.length ? model.references : model;
    if (host.structure?.key === analysisKey(s)) return host.structure;
    const sources = model.references?.length ? model.references : [model],
      { aspect, origin } = model,
      lights = sources.map(m => {
        const g = 1 / brightLevel(m);
        return (x, y) => energy(m.sample(clamp(x, 0, 1), clamp(y, 0, aspect))) * g;
      }),
      lightAt = (x, y) => lights.reduce((n, f) => n + f(x, y), 0) / lights.length,
      pitch = (Math.min(1, aspect) * s.traceSpacing) / 100,
      corners = [
        [0, 0],
        [1, 0],
        [0, aspect],
        [1, aspect],
      ],
      rMax = Math.max(...corners.map(([x, y]) => Math.hypot(x - origin[0], y - origin[1]))),
      inside = origin[0] > 0 && origin[0] < 1 && origin[1] > 0 && origin[1] < aspect,
      centre = Math.atan2(aspect / 2 - origin[1], 0.5 - origin[0]),
      rel = corners.map(([x, y]) => wrap(Math.atan2(y - origin[1], x - origin[0]) - centre)),
      a0 = inside ? (s.rotation * Math.PI) / 180 - Math.PI : centre + Math.min(...rel) - 0.03,
      span = inside ? 2 * Math.PI : Math.max(...rel) - Math.min(...rel) + 0.06,
      r0 = pitch,
      radii = Float64Array.from({ length: RADII }, (_, i) => r0 + ((rMax - r0) * i) / (RADII - 1)),
      angleOf = j => a0 + (span * (j + 0.5)) / ANGLES;
    // Light on a polar grid, lightly smoothed across angle (about one pitch of arc).
    const polar = Array.from(radii, r => {
      const row = new Float64Array(ANGLES);
      for (let j = 0; j < ANGLES; j++) {
        const a = angleOf(j);
        row[j] = lightAt(origin[0] + Math.cos(a) * r, origin[1] + Math.sin(a) * r);
      }
      return average(row, Math.min(ANGLES / 8, pitch / ((r * span) / ANGLES)));
    });
    // Angular profile: light summed along each direction inside the canvas, far light weighted
    // by its arc. Directions are averaged over their own visible length, not the clamped edge.
    const profile = new Float64Array(ANGLES),
      weight = new Float64Array(ANGLES);
    radii.forEach((r, i) => {
      for (let j = 0; j < ANGLES; j++) {
        const a = angleOf(j),
          x = origin[0] + Math.cos(a) * r,
          y = origin[1] + Math.sin(a) * r;
        if (x < 0 || x > 1 || y < 0 || y > aspect) continue;
        profile[j] += polar[i][j] * r;
        weight[j] += r;
      }
    });
    for (let j = 0; j < ANGLES; j++) profile[j] = weight[j] > 0 ? profile[j] / weight[j] : 0;
    // Structure scale: how much detail counts as a structure.
    const scale = 0.5 + 3 * clamp(s.traceScale ?? 0.47),
      bins = Math.max(1, Math.round(((scale * pitch) / (0.5 * rMax)) * (ANGLES / span))),
      coarse = average(average(profile, bins), bins),
      fine = average(average(profile, bins * 0.35), bins * 0.35),
      top = Math.max(...coarse),
      dark = 0.06 * top,
      minFeather = Math.max(2, Math.round(((4 * pitch) / (0.5 * rMax)) * (ANGLES / span)));
    const sectors = [];
    for (let j = 0, beam = 0; j < ANGLES; ) {
      while (j < ANGLES && !(coarse[j] > dark)) j++;
      if (j >= ANGLES) break;
      const start = j;
      while (j < ANGLES && coarse[j] > dark) j++;
      for (const [ba, bb] of splitValleys(coarse, start, j - 1, BEAM_VALLEY)) {
        const parts = splitShoulders(fine, ba, bb, minFeather);
        parts.forEach(([fa, fb], n) =>
          sectors.push({
            a: fa,
            b: fb,
            beam,
            leftGap: n === 0 ? 1 : FEATHER_GAP,
            rightGap: n === parts.length - 1 ? 1 : FEATHER_GAP,
          })
        );
        beam++;
      }
    }
    const gather = clamp(s.traceGather ?? 0.09);
    const bundles = sectors.map(({ a, b, beam, leftGap, rightGap }, id) => {
      let core = a,
        peak = 0;
      for (let q = a; q <= b; q++) if (coarse[q] > coarse[core]) core = q;
      for (let i = 0; i < RADII; i++) for (let q = a; q <= b; q++) peak = Math.max(peak, polar[i][q]);
      // Lines gather toward the group's core: cumulative profile inside the sector.
      const cdf = [0];
      for (let q = a; q <= b; q++)
        cdf.push(cdf[cdf.length - 1] + 1 - gather + (gather * fine[q]) / Math.max(1e-9, fine[core]));
      const left = angleOf(a) - (0.5 * span) / ANGLES,
        right = angleOf(b) + (0.5 * span) / ANGLES;
      const strength = coarse[core] / top;
      return { id, beam, left, right, leftGap, rightGap, angle: angleOf(core), peak, strength, cdf, width: rMax * (right - left) };
    });
    return (host.structure = {
      key: analysisKey(s),
      pitch,
      rMax,
      a0,
      span,
      radii,
      profile: coarse,
      bundles,
      lightAt,
    });
  }
  // Angle of line f (0..1 across the group), following the group's cumulative profile.
  function lineAngle(b, f) {
    const total = b.cdf[b.cdf.length - 1];
    let q = 0;
    while (q < b.cdf.length - 2 && b.cdf[q + 1] < f * total) q++;
    const part = clamp((f * total - b.cdf[q]) / Math.max(1e-12, b.cdf[q + 1] - b.cdf[q]));
    return b.left + ((q + part) / (b.cdf.length - 1)) * (b.right - b.left);
  }
  // Shape-preserving periodic Hermite interpolation. The tangent vanishes at a
  // turning point, so the curve never reverses between two light samples.
  function periodic(values, phase) {
    const n = values.length, u = (phase - Math.floor(phase)) * n;
    const i = Math.floor(u), t = u - i;
    const a = values[(i + n - 1) % n], b = values[i], c = values[(i + 1) % n],
      d = values[(i + 2) % n];
    const tangent = (x, y) => x * y > 0 ? (2 * x * y) / (x + y) : 0;
    return b + (c - b) * smooth(t) +
      t * (1 - t) * ((1 - t) * tangent(b - a, c - b) - t * tangent(c - b, d - c));
  }

  // Stagger the fades along each ray. Even counts let long and short strokes
  // alternate across the loop seam. Change size only inside the dark interval.
  function lifecycle(s, lane, radius) {
    const id = lane ^ s.seed,
      slot = Math.round(radius * 10000),
      count = hash(id, slot) < 0.6 ? 2 : 4,
      offset = hash(id, 113) * 2 - radius * 1.65 + 0.25 * hash(id, slot + 1),
      amount = clamp(s.motionIntensity ?? 0),
      fade = smooth(amount / 0.65),
      resize = smooth((amount - 0.65) / 0.2),
      short = 0.38 + 0.26 * hash(id, slot + 2);
    return phase => {
      const time = count * (phase - Math.floor(phase)) + offset,
        index = Math.floor(time),
        age = time - index,
        opacity = smooth((Math.min(age, 1 - age) - 0.045) / 0.21),
        compact = index & 1,
        // At low amplitudes the stroke stays visible, so keep its size continuous.
        size = 1 - resize * amount * (compact ? short : 0.14 * (1 - smooth(age)));
      return {
        opacity: 1 - fade * (1 - opacity),
        size,
        // Move away from the source within the space freed by shortening.
        shift: (1 - size) * 0.72 * (smooth(age) - 0.5) * fade,
      };
    };
  }

  function motionTrack(path, run, references, palette, threshold, s) {
    const first = run[0], last = run[run.length - 1],
      cx = (first.x + last.x) / 2, cy = (first.y + last.y) / 2,
      length = last.u - first.u,
      dx = (last.x - first.x) / length, dy = (last.y - first.y) / length;
    const levels = [], colors = [[], [], []];
    for (const ref of references) {
      const gain = 1 / brightLevel(ref);
      const samples = run.map(({ x, y }) => {
        const color = ref.sample(clamp(x), clamp(y, 0, ref.aspect));
        return { color, alpha: color[3], v: Math.min(1, energy(color) * gain) };
      });
      levels.push(samples.reduce((sum, p) => sum + p.v, 0) / samples.length);
      hexRgb(strokeColor(samples, palette)).forEach((v, i) => colors[i].push(v));
    }
    const variation = s.traceWidthVariation ?? 0,
      peak = Math.max(...levels, 1e-6),
      life = lifecycle(s, path.lane, (first.r + last.r) / 2);
    return phase => {
      const { opacity, size, shift } = life(phase),
        light = periodic(levels, phase),
        dim = 1 - light / peak,
        width = (1 - 0.32 * variation * dim) *
          (1 - 0.65 * variation * (1 - size)),
        extent = size * (1 - Math.min(0.18, 0.035 / length) * dim);
      return {
        ...path,
        fill: rgbHex(colors.map(channel => periodic(channel, phase))),
        opacity: path.opacity * smooth(light / threshold) * opacity,
        width: path.width * width,
        points: path.points.map(([x, y]) => {
          const along = ((x - cx) * dx + (y - cy) * dy) * (extent - width) + length * shift;
          return [cx + (x - cx) * width + dx * along, cy + (y - cy) * width + dy * along];
        }),
      };
    };
  }

  function geometry(s, model, palette) {
    if (!model.references?.length) return layout(s, model, palette);
    const refs = model.references;
    const key = JSON.stringify([s.seed, s.motionIntensity,
      ...specs.filter(([k]) => !paintKeys.includes(k)).map(([k]) => s[k])]);
    if (refs.animation?.key !== key || refs.animation.palette !== palette) {
      refs.animation = { key, palette, tracks: layout(s, model, palette) };
    }
    return refs.animation.tracks.map(at => at(model.phase ?? 0));
  }

  function layout(s, model, palette) {
    s = { ...s, ...fixed };
    const { aspect, diagonal, origin } = model,
      structure = analyze(s, model),
      animated = !!model.references?.length,
      gain = animated ? 1 : 1 / brightLevel(model),
      { pitch, rMax, radii, bundles, a0, span } = structure,
      threshold = 0.08 + 0.6 * s.traceThreshold,
      // Strokes are segments from the start: every line repeats a cycle of `period`, bent by the
      // light's contours, and each cycle holds one stroke covering `duty` of it.
      period = s.traceLength * 0.3 * diagonal,
      density = clamp(s.traceDensity ?? 0.85),
      concentration = clamp(s.traceConcentration ?? 0.5),
      variation = s.traceWidthVariation ?? 0,
      separation = 2 * clamp(s.traceSeparation ?? 0.29),
      silhouette = clamp(s.traceSilhouette ?? 0),
      maxHalf = widthUnit(aspect) * s.traceWidth * 0.5,
      minLength = Math.max(maxHalf * 6, diagonal * 0.02),
      bodyRadius = Math.max(1, Math.round((diagonal * 0.02) / (radii[1] - radii[0]))),
      margin = 0.03,
      lines = [],
      paths = [];
    for (const b of bundles) {
      if (b.width < pitch * 1.5) continue;
      const levels = Math.max(1, Math.ceil(Math.log2(b.width / pitch)) + 1),
        count = 2 ** levels,
        // Group rhythm: one cycle offset per beam (from its direction), feathers vary slightly.
        offset =
          1.4 * valueNoise(((b.angle - a0) / span) * 7 + 3.1) +
          0.35 * valueNoise(((b.angle - a0) / span) * 40 + 11.3);
      for (let m = 1; m < count; m++) {
        const f = m / count,
          level = ctz(m),
          edge = Math.abs(2 * f - 1),
          a = lineAngle(b, f),
          cos = Math.cos(a),
          sin = Math.sin(a),
          start = 1 + 0.6 * hash(m, 3),
          stagger = 0.7 * (hash(m, 5) - 0.5),
          t = threshold * (0.75 + 0.5 * hash(m, 6)),
          points = [];
        let on = false;
        for (let i = 0; i < RADII; i++) {
          const r = radii[i],
            left = (separation * b.leftGap * pitch) / r,
            right = (separation * b.rightGap * pitch) / r,
            usable = Math.max(0, b.right - b.left - left - right),
            spacing = (r * usable) / count,
            need = spacingAt(pitch, rMax, r),
            // Line m exists where lines of its level are far enough apart; starts are staggered.
            ratio = (spacing * 2 ** level) / (need * start);
          on = on ? ratio >= 0.85 : ratio >= 1;
          const x = origin[0] + cos * r,
            y = origin[1] + sin * r,
            visible = x > -margin && x < 1 + margin && y > -margin && y < aspect + margin,
            p = animated ? null : model.sample(clamp(x, 0, 1), clamp(y, 0, aspect));
          points.push({
            x,
            y,
            drawn: on && visible && a > b.left + left && a < b.right - right,
            r,
            light: animated ? structure.lightAt(x, y) : energy(p) * gain,
            spacing,
            need,
            color: p?.slice(0, 3),
            alpha: p?.[3],
          });
        }
        if (!points.some(p => p.drawn)) continue;
        let u = 0;
        points.forEach((p, n) => {
          if (n) u += Math.hypot(p.x - points[n - 1].x, p.y - points[n - 1].y);
          p.u = u;
        });
        const light = points.map(p => p.light),
          soft = average(light, 1),
          body = average(light, bodyRadius);
        points.forEach((p, n) => {
          p.v = Math.min(1, soft[n]);
          p.own = Math.min(1, body[n] / b.peak);
          // Tone from the structure: the beam's strength and the place within the beam.
          p.tone = clamp(0.45 * b.strength + 0.55 * p.own);
          // Cycle position: distance from the source, bent by the light's contours.
          p.cycle = p.r / period + 0.5 * Math.log2(Math.max(soft[n], 1e-3)) + offset + stagger;
        });
        lines.push({ b, m, edge, t, points });
      }
    }
    // Balance the tones of everything drawn over the thickness range: half a linear stretch
    // (5th..95th percentile), half the rank among all drawn points, so thick, medium and thin
    // strokes are all present whatever the light. Order is kept: brighter is never thinner.
    const tones = [];
    for (const { points } of lines) for (const p of points) if (p.drawn) tones.push(p.tone);
    tones.sort((x, y) => x - y);
    const low = tones.length ? tones[Math.floor(tones.length * 0.05)] : 0,
      high = tones.length ? tones[Math.floor(tones.length * 0.95)] : 1,
      rank = v => {
        let lo = 0,
          hi = tones.length;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (tones[mid] < v) lo = mid + 1;
          else hi = mid;
        }
        return tones.length ? lo / tones.length : 0.5;
      },
      stretch = v => 0.5 * clamp((v - low) / Math.max(0.05, high - low)) + 0.5 * rank(v);
    for (const { b, m, edge, t, points } of lines) {
      points.forEach(p => {
        const tone = stretch(p.tone),
          // Share of the cycle drawn: the density, a little longer in bright structure.
          duty = Math.min(0.92, density * (1 - 0.4 * concentration + 0.4 * concentration * tone)),
          // Concentration decides which segments exist: each cycle has its own draw; dim light
          // keeps fewer of them, so whole strokes disappear there. A dropped segment shrinks to
          // nothing continuously instead of popping.
          keep = 1 - concentration * (1 - tone) ** 1.5,
          lottery = hash(m * 7919 + Math.floor(p.cycle) + 100000, 17 + b.id),
          presence = smooth((keep - lottery) / 0.12),
          segment = (duty * presence) / 2 - Math.abs((((p.cycle % 1) + 1) % 1) - 0.5),
          // Silhouette: edge lines need more of the group's own light to be drawn.
          outline = p.own - silhouette * edge * edge;
        p.margin = p.drawn ? Math.min(p.v - t, segment, outline) : -1;
        p.depth = Math.min(p.v - t, outline);
        p.half = Math.min(
          // Balanced thickness: linear in tone, the thinnest about 0.3 of the thickest.
          maxHalf * (1 - 0.7 * variation * (1 - tone)),
          // Never wider than the room to the nearest drawn neighbour allows.
          0.42 * p.spacing * 2 ** Math.max(0, Math.ceil(Math.log2(p.need / Math.max(1e-9, p.spacing))))
        );
      });
      for (let n = 0; n < points.length; ) {
        if (!(points[n].margin > 0)) {
          n++;
          continue;
        }
        const first = n;
        while (n < points.length && points[n].margin > 0) n++;
        const run = points.slice(first, n),
          cross = (a, c) => {
            const g = a.margin / (a.margin - c.margin);
            return {
              ...c,
              u: a.u + (c.u - a.u) * g,
              x: a.x + (c.x - a.x) * g,
              y: a.y + (c.y - a.y) * g,
              half: a.half + (c.half - a.half) * g,
            };
          };
        if (first > 0) run.unshift(cross(points[first - 1], points[first]));
        if (n < points.length) run.push(cross(points[n], points[n - 1]));
        const path = stroke(run, maxHalf, minLength, s, palette, b.id * 4096 + m);
        if (!path) continue;
        // A stroke whose light only just clears the threshold is faint and fades in as the light
        // rises, so flat light crossing the threshold never switches a whole stroke on at once.
        const depth = Math.max(...run.map(q => q.depth ?? 0));
        path.opacity *= smooth(depth / LIGHT_FADE);
        if (path.opacity <= 0.002) continue;
        Object.assign(path, { bundle: b.id, edge });
        paths.push(animated ? motionTrack(path, run, model.references, palette, t, s) : path);
      }
    }
    return paths;
  }
  // One stroke along a (possibly curved) centre line. Width follows `half` inside and is held
  // near both ends, then shaped by the swell: thickest in the middle, never thinner than 0.35
  // of it at the ends. Both ends are cut across the full width at the original nib slope: the
  // left edge starts and ends 2·slope·half later than the right edge, so the cuts are straight.
  function stroke(run, maxHalf, minLength, s, palette, lane) {
    const u0 = run[0].u,
      length = run[run.length - 1].u - u0;
    if (length < minLength || run.length < 2) return null;
    const us = run.map(p => p.u - u0),
      hold = Math.min(length / 2, Math.max(maxHalf * 6, length * 0.15)),
      interpolate = (u, get) => {
        let j = 1;
        while (j < run.length - 1 && us[j] < u) j++;
        const f = clamp((u - us[j - 1]) / Math.max(1e-12, us[j] - us[j - 1]));
        return get(j - 1) + (get(j) - get(j - 1)) * f;
      },
      halfAt = u => interpolate(u, j => run[j].half),
      startHalf = halfAt(hold),
      endHalf = halfAt(length - hold),
      swell = clamp(s.traceSwell ?? 0),
      shape = u => 1 - 0.65 * swell * (1 - Math.sin(Math.PI * clamp(u / length))),
      widthAt = u => (u < hold ? startHalf : u > length - hold ? endHalf : halfAt(u)) * shape(u),
      widest = Math.max(...us.map(widthAt), widthAt(length / 2)),
      slope = Math.min(s.traceTaper * 2.5, (length * 0.18) / Math.max(2 * widest, 1e-9)),
      // Unit tangent from neighbouring points; normal points to the left.
      frame = u => {
        const x = interpolate(u, j => run[j].x),
          y = interpolate(u, j => run[j].y),
          e = Math.min(length * 0.01, maxHalf),
          a = Math.max(0, u - e),
          b = Math.min(length, u + e),
          dx = interpolate(b, j => run[j].x) - interpolate(a, j => run[j].x),
          dy = interpolate(b, j => run[j].y) - interpolate(a, j => run[j].y),
          n = Math.hypot(dx, dy) || 1;
        return { x, y, nx: -dy / n, ny: dx / n };
      },
      side = (from, to, sign) => {
        const stations = [from, ...us.filter((u, j) => u > from && u < to && j % 2 === 0), to];
        return stations.map(u => {
          const f = frame(u),
            h = widthAt(u) * sign;
          return [f.x + f.nx * h, f.y + f.ny * h];
        });
      },
      left = side(2 * slope * widthAt(0), length, 1),
      right = side(0, length - 2 * slope * widthAt(length), -1).reverse(),
      points = left.concat(right);
    return {
      lane,
      // Short strokes fade in as they grow, so a new stroke never pops in.
      opacity: smooth((length - minLength) / (minLength * 0.4)),
      fill: run[0].color ? strokeColor(run, palette) : null,
      width: 2 * widest,
      points,
    };
  }
  function strokeColor(run, palette) {
    // Flat colour: light-weighted mean of the composited source colour, matched to the palette.
    const mean = [0, 0, 0];
    let sum = 0;
    for (const p of run) {
      const color = composite(p.color, p.alpha, palette.bg),
        weight = Math.max(1e-4, p.v);
      for (let c = 0; c < 3; c++) mean[c] += color[c] * weight;
      sum += weight;
    }
    const target = lab(mean.map(v => v / sum)),
      distances = palette.reference
        .map((c, i) => [Math.sqrt(c.reduce((v, x, k) => v + (x - target[k]) ** 2, 0)), i])
        .sort((a, b) => a[0] - b[0]),
      [[d1, first], [d2, second] = [Infinity, first]] = distances,
      // Near the boundary between two palette steps the fill blends them, so a stroke whose light
      // drifts across the boundary changes colour gradually instead of flipping. Elsewhere the
      // fill is exactly the nearest palette colour.
      step = Math.sqrt(
        palette.reference[first].reduce((v, x, k) => v + (x - palette.reference[second][k]) ** 2, 0)
      ),
      blend = 0.5 * (1 - smooth((d2 - d1) / Math.max(1e-6, COLOR_BLEND * step))),
      fill =
        blend > 0.001
          ? rgbHex(hexRgb(palette.fills[first]).map((v, c) => v + (hexRgb(palette.fills[second])[c] - v) * blend))
          : palette.fills[first];
    return fill;
  }
  // Drawing-only settings: they change how strokes are painted, never their geometry.
  const paintKeys = ['traceOpacity'];
  // `under` (Combo mode): an image drawn first; strokes are painted plainly over it (source-over).
  function draw(canvas, s, paths, w, h, transparent, under = null) {
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!transparent && !under) {
      ctx.fillStyle = s.background;
      ctx.fillRect(0, 0, w, h);
    }
    if (under) ctx.drawImage(under, 0, 0, w, h);
    ctx.setTransform(w, 0, 0, (h * s.widthPx) / s.heightPx, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    const layer = s.traceOpacity ?? 1;
    for (const { points, fill, opacity = 1 } of paths) {
      ctx.globalAlpha = opacity * layer;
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
      bg = s.transparent ? '' : `<rect width="${w}" height="${h}" fill="${s.background}"/>`,
      layer = s.traceOpacity ?? 1;
    const shapes = paths
      .map(
        ({ fill, points, opacity = 1 }) =>
          `<path opacity="${(opacity * layer).toFixed(5)}" fill="${fill}" d="M${points.map(p => p.map(n => (n * w).toFixed(3)).join(' ')).join('L')}Z"/>`
      )
      .join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" overflow="hidden">${bg}${shapes}</svg>`;
  }
  const api = {
    specs,
    paintKeys,
    visibleSpecs,
    normalize,
    fixed,
    widthUnit,
    reconstruct,
    makePalette,
    analyze,
    lineAngle,
    geometry,
    stroke,
    draw,
    svg,
  };
  if (typeof module !== 'undefined') module.exports = api;
  else root.TracedRays = api;
})(globalThis);
