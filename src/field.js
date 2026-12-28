/* Geometry, spectral palette and serializable state. No renderer dependencies. */
(function (root) {
  'use strict';
  const groups = [
    [
      'Источник и геометрия',
      [
        ['originX', 'Положение по горизонтали', -25, 125, 0.1, 115.1],
        ['originY', 'Положение по вертикали', -25, 125, 0.1, -15.1],
        ['rotation', 'Направление лучей', 0, 360, 0.1, 142],
        ['spread', 'Угол раскрытия', 5, 130, 0.1, 37.4],
        ['length', 'Длина лучей', 0.2, 4, 0.01, 3.5],
        ['width', 'Ширина пучка', 0.2, 2, 0.01, 1],
        ['divergence', 'Перспективное расхождение', 0.2, 2, 0.01, 1],
      ],
    ],
    [
      'Структура лучей',
      [
        ['count', 'Количество лучей', 1, 24, 1, 6],
        ['density', 'Плотность света', 0.1, 2, 0.01, 1],
        ['thickness', 'Толщина лучей', 0.2, 3, 0.01, 1.09],
        ['sharpness', 'Чёткость лучей', 0, 1, 0.01, 0.53],
        ['softness', 'Мягкость лучей', 0, 1, 0.01, 0.47],
        ['asymmetry', 'Асимметрия направления', -1, 1, 0.01, 0.3],
        ['variation', 'Неоднородность лучей', 0, 1, 0.01, 0.65],
        ['coreWidth', 'Ширина сердцевины', 0.1, 3, 0.01, 0.9],
      ],
    ],
    [
      'Свет и свечение',
      [
        ['intensity', 'Яркость света', 0.05, 5, 0.01, 0.85],
        ['bloom', 'Ореол свечения', 0, 2, 0.001, 0.162345208574],
        ['penumbra', 'Полутень', 0, 1, 0.01, 0.51],
        ['haze', 'Атмосферная дымка', 0, 1, 0.01, 0.01],
        ['contrast', 'Цветовой контраст', 0.4, 2.5, 0.01, 0.86],
        ['core', 'Яркость сердцевины', 0, 2, 0.01, 0.9],
      ],
    ],
    [
      'Цвет и спектр',
      [
        ['richness', 'Богатство спектра', 0, 1, 0.01, 0.85],
        ['separation', 'Разброс оттенков', 0, 100, 1, 48],
        ['saturation', 'Насыщенность', 0, 1.5, 0.01, 1],
        ['warmth', 'Теплота бликов', 0, 1, 0.01, 0.8],
        ['blending', 'Плавность цветовых переходов', 0, 1, 0.01, 0.7],
      ],
    ],
    [
      'Анимация',
      [
        ['speed', 'Скорость движения', 0.1, 3, 0.1, 1],
        ['breathing', 'Пульсация света', 0, 1, 0.01, 0.22],
        ['movement', 'Колебание лучей', 0, 1, 0.01, 0.15],
        ['flicker', 'Мерцание', 0, 1, 0.01, 0.12],
        ['colorMotion', 'Движение цвета', 0, 1, 0.01, 0.12],
        ['seed', 'Код варианта', 1, 999999, 1, 314159],
        ['duration', 'Длительность цикла, с', 1, 60, 1, 8],
      ],
    ],
  ];
  // Independent amplitudes live in presets; evaluated values never overwrite them.
  const motionSpecs = [
    ['motionIntensity', 'Амплитуда анимации', 0.85],
    ['countMotion', 'Изменение количества лучей', 0.65],
    ['densityMotion', 'Изменение плотности света', 0.45],
    ['thicknessMotion', 'Изменение толщины лучей', 0.6],
    ['sharpnessMotion', 'Изменение чёткости лучей', 0.45],
    ['softnessMotion', 'Изменение мягкости лучей', 0.5],
    ['asymmetryMotion', 'Изменение асимметрии', 0.45],
    ['variationMotion', 'Изменение неоднородности', 0.55],
    ['coreWidthMotion', 'Изменение ширины сердцевины', 0.4],
    ['exposureMotion', 'Изменение яркости света', 0.3],
    ['bloomMotion', 'Изменение ореола', 0.35],
    ['penumbraMotion', 'Изменение полутени', 0.35],
    ['contrastMotion', 'Изменение цветового контраста', 0.25],
    ['coreMotion', 'Изменение яркости сердцевины', 0.35],
  ].map(([key, label, value]) => [key, label, 0, 1, 0.01, value]);
  groups[4][1].push(...motionSpecs);
  const grid = typeof GridView !== 'undefined' ? GridView : null;
  const traceSpecs = typeof TracedRays !== 'undefined' ? TracedRays.specs : [];
  const defaults = Object.fromEntries(groups.flatMap(g => g[1].map(x => [x[0], x[5]])));
  Object.assign(defaults, {
    baseColor: '#003e94',
    background: '#122a4b',
    widthPx: 1920,
    heightPx: 1080,
    animate: true,
    transparent: false,
    fps: 30,
  });
  if (grid) Object.assign(defaults, grid.defaults);
  for (const [key, , , , , value] of traceSpecs) defaults[key] = value;
  function clean(input) {
    const s = { ...defaults, ...(grid ? grid.clean(input) : {}) };
    for (const [k, , min, max, step] of [...groups.flatMap(g => g[1]), ...traceSpecs])
      if (Number.isFinite(input[k]))
        s[k] = Math.max(min, Math.min(max, step === 1 ? Math.round(input[k]) : input[k]));
    for (const k of ['baseColor', 'background'])
      if (/^#[\da-f]{6}$/i.test(input[k])) s[k] = input[k];
    for (const k of ['widthPx', 'heightPx'])
      if (Number.isFinite(input[k])) s[k] = Math.max(64, Math.min(8192, Math.round(input[k])));
    for (const k of ['animate', 'transparent']) if (typeof input[k] === 'boolean') s[k] = input[k];
    if ([24, 30, 60].includes(input.fps)) s.fps = input.fps;
    if (['next', 'traced'].includes(input.mode)) s.mode = 'traced';
    if (input.mode === 'combo') s.mode = 'combo';
    return typeof TracedRays !== 'undefined' ? TracedRays.normalize(s, input) : s;
  }
  function random(seed) {
    let a = seed >>> 0;
    return () => {
      a += 0x6d2b79f5;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function rays(s) {
    const rng = random(s.seed);
    return Array.from({ length: s.count }, (_, i) => {
      const u = s.count === 1 ? 0 : i / (s.count - 1) - 0.5;
      return {
        angle:
          (((u + (rng() - 0.5) * s.variation * 0.12 + s.asymmetry * u * u * 0.4) *
            s.spread *
            Math.PI) /
            180) *
          s.width *
          s.divergence,
        width:
          ((s.spread * Math.PI) / 180 / Math.max(2, s.count)) *
          s.thickness *
          (0.4 + rng() * 0.4 * s.variation) *
          s.coreWidth,
        intensity: (0.5 + rng() * 0.5 * s.variation) * s.density,
        radius: 0.18 + rng() * 0.12,
      };
    });
  }
  // Real playback length of one seamless loop: `duration` is the loop at speed 1.
  const cycle = s => s.duration / s.speed;
  function loop(s, t) {
    const duration = cycle(s),
      phase = (2 * Math.PI * (((t % duration) + duration) % duration)) / duration;
    return {
      phase,
      duration,
      engineTime: 20 + 3 * Math.sin(phase) + 1.2 * Math.cos(phase * 2),
      breath: 1 + s.breathing * 0.15 * Math.sin(phase),
    };
  }

  // Integer harmonics on a seeded, periodic domain: both value and derivative
  // meet at the seam. Favor the fundamental so the beam edges keep moving
  // through broad arcs without quick changes in acceleration.
  function motion(s, time) {
    const clock = loop(s, time),
      phase = clock.phase,
      master = s.motionIntensity ?? 0;
    const seedPhase = random(s.seed)() * Math.PI * 2;
    const wave = (offset = 0) =>
      0.76 * Math.sin(phase + seedPhase + offset) +
      0.12 * Math.sin(2 * phase - offset * 0.73 + seedPhase) +
      0.02 * Math.sin(3 * phase + offset * 1.3);
    const amount = k => master * (s[k] ?? 0),
      p = { ...s };
    const limits = Object.fromEntries(
      groups.flatMap(g => g[1].map(([k, , lo, hi]) => [k, [lo, hi]]))
    );
    const bound = (k, v) => Math.max(limits[k][0], Math.min(limits[k][1], v));
    const add = (k, amp, range, offset) =>
      (p[k] = bound(k, s[k] + amount(amp) * range * wave(offset)));
    const multiply = (k, amp, range, offset) =>
      (p[k] = bound(k, s[k] * Math.exp(amount(amp) * range * wave(offset))));
    // Stagger the width envelope from exposure and density so widening does
    // not brighten the whole fan at the same time.
    const widthPhase = Math.PI;
    add('count', 'countMotion', Math.min(6, Math.max(2, s.count * 0.5)), 0.4);
    multiply('density', 'densityMotion', 0.8, 0.6);
    multiply('thickness', 'thicknessMotion', 0.8, 0.1 + widthPhase);
    add('sharpness', 'sharpnessMotion', 0.65, 2.8);
    add('softness', 'softnessMotion', 0.65, 0.2 + widthPhase);
    add('asymmetry', 'asymmetryMotion', 0.8, 1.7);
    add('variation', 'variationMotion', 0.55, 3.2);
    multiply('coreWidth', 'coreWidthMotion', 0.6, 0.35 + widthPhase);
    multiply('intensity', 'exposureMotion', 0.45, 0.5);
    add('bloom', 'bloomMotion', Math.max(0.12, s.bloom * 0.65), 0.15);
    add('penumbra', 'penumbraMotion', 0.5, 0.2);
    multiply('contrast', 'contrastMotion', 0.3, 2.6);
    add('core', 'coreMotion', 0.6, 0.65);
    const base = rays(s),
      span = ((s.spread * Math.PI) / 180) * s.width * s.divergence,
      pitch = span / Math.max(2, s.count - 1);
    const countRange = amount('countMotion') * Math.min(6, Math.max(2, s.count * 0.5));
    const total = Math.min(24, Math.ceil(s.count + countRange));
    const descriptors = Array.from({ length: total }, (_, i) => {
      const original = base[i % base.length],
        isExtra = i >= base.length;
      const rng = random(s.seed + i * 7919),
        offset = rng() * Math.PI * 2;
      // Fixed identities and slots. Only visibility changes as continuous count moves.
      let visibility = Math.max(0, Math.min(1, p.count - i));
      visibility = visibility * visibility * (3 - 2 * visibility);
      const position = isExtra ? (rng() - 0.5) * span : original.angle;
      const independent = wave(offset);
      // Use the aperture's quadratic asymmetry: the center stays anchored.
      const fanPosition = isExtra ? position / span : s.count === 1 ? 0 : i / (s.count - 1) - 0.5;
      const angularDrift = Math.sin(phase + seedPhase + offset);
      const angle =
        position +
        (p.asymmetry - s.asymmetry) * span * 0.4 * fanPosition ** 2 +
        amount('variationMotion') * pitch * 0.4 * angularDrift;
      const width = Math.max(
        0.002,
        (original.width *
          (p.thickness / s.thickness) *
          (p.coreWidth / s.coreWidth) *
          Math.exp(amount('thicknessMotion') * 0.25 * independent) *
          (1 + p.softness)) /
          (1 + s.softness)
      );
      return {
        sourceAngle: original.angle,
        sourceWidth: original.width,
        angle,
        width,
        weight:
          visibility *
          (p.density / s.density) *
          Math.exp(amount('densityMotion') * 0.2 * wave(offset + Math.PI / 2)),
      };
    });
    const geometryKeys = [
      'countMotion',
      'densityMotion',
      'thicknessMotion',
      'sharpnessMotion',
      'softnessMotion',
      'asymmetryMotion',
      'variationMotion',
      'coreWidthMotion',
    ];
    return {
      params: p,
      clock,
      descriptors,
      shapeMix: Math.min(1, Math.max(...geometryKeys.map(amount)) * 3),
      master,
    };
  }

  const linear = x => (x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4));
  function rgb(hex) {
    return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  }
  function lch(hex) {
    const [r, g, b] = rgb(hex).map(linear);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
      m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
      s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      Math.hypot(a, bb),
      Math.atan2(bb, a),
    ];
  }
  function fromLch(L, C, h) {
    function convert(c) {
      const a = c * Math.cos(h),
        b = c * Math.sin(h);
      const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3,
        m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3,
        s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
      return [
        4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
        -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
      ];
    }
    let v = convert(C);
    for (let i = 0; i < 28 && v.some(x => x < 0 || x > 1); i++) {
      C *= 0.88;
      v = convert(C);
    }
    return v.map(x =>
      Math.max(0, Math.min(1, x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055))
    );
  }
  function palette(s) {
    const [L, C, h] = lch(s.baseColor);
    if (C < 0.0001) {
      const gray = fromLch(L, 0, 0);
      return Array.from({ length: 5 }, () => gray);
    }
    const c = C * s.saturation,
      sep = ((s.separation * Math.PI) / 180) * s.richness;
    return [
      fromLch(0.38, c * 0.7, h - sep * 0.35),
      fromLch(0.66, c, h),
      fromLch(0.8, c * 0.6, h + sep * 0.4),
      fromLch(0.94, c * 0.32, h + sep * s.warmth),
      fromLch(0.985, Math.min(0.018, C * s.saturation) * s.warmth, h + sep),
    ];
  }
  // Grid and Traced only: on light backgrounds (OKLab L above this) colours become dark ink.
  const INK_BACKGROUND_L = 0.62;
  function inkPalette(s) {
    if (lch(s.background)[0] <= INK_BACKGROUND_L) return palette(s);
    const [L, C, h] = lch(s.baseColor);
    if (C < 0.0001) return palette(s);
    const c = C * s.saturation,
      sep = ((s.separation * Math.PI) / 180) * s.richness,
      ink = d => Math.max(0.08, Math.min(0.9, L + d));
    return [
      fromLch(ink(0.14), c * 0.6, h - sep * 0.35),
      fromLch(ink(0), c, h),
      fromLch(ink(-0.1), c * 0.9, h + sep * 0.4),
      fromLch(ink(-0.2), c * 0.7, h + sep * s.warmth),
      fromLch(ink(-0.3), c * 0.5, h + sep),
    ];
  }
  const api = { groups, defaults, clean, random, rays, cycle, loop, motion, rgb, palette, inkPalette };
  if (typeof module !== 'undefined') module.exports = api;
  else root.LightField = api;
})(globalThis);
