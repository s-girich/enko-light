(function (root) {
  'use strict';
  const sections = [
    ['Лучи', ['rotation', 'spread', 'length', 'originDepth', 'count', 'thickness', 'edges', 'variation']],
    ['Свет и цвет', ['intensity', 'glow', 'contrast', 'richness']],
    ['Анимация', ['motionIntensity', 'speed', 'motionShape', 'motionLight', 'motionColor']],
  ];
  // Compact PRO: everything else stays in state (presets) but has no control.
  const pro = [
    ['Источник', ['originX', 'originY']],
    ['Лучи', ['asymmetry']],
    ['Цвет', ['core', 'blending', 'warmth', 'separation']],
    ['Анимация', ['duration', 'seed']],
  ];
  // Animation groups scale their members proportionally, so legacy presets keep their ratios.
  // The slider shows the strongest member; at zero it restores the default profile.
  const motionGroups = {
    motionShape: [
      'countMotion',
      'densityMotion',
      'thicknessMotion',
      'sharpnessMotion',
      'softnessMotion',
      'asymmetryMotion',
      'variationMotion',
      'coreWidthMotion',
      'movement',
    ],
    motionLight: [
      'exposureMotion',
      'breathing',
      'bloomMotion',
      'penumbraMotion',
      'contrastMotion',
      'coreMotion',
      'flicker',
    ],
    motionColor: ['colorMotion'],
  };
  function group(keys, label) {
    const defaults =
      typeof LightField !== 'undefined' ? LightField.defaults : require('./field.js').defaults;
    const peak = (s, from = s) => Math.max(...keys.map(k => from[k] ?? 0));
    return {
      label,
      read: s => peak(s),
      write: (s, v) => {
        const current = peak(s),
          base = current > 0 ? s : defaults,
          scale = v / (current > 0 ? current : peak(defaults));
        return { ...s, ...Object.fromEntries(keys.map(k => [k, Math.min(1, base[k] * scale)])) };
      },
    };
  }
  // Glow = penumbra plus a bloom curve through the default (0.15 -> 0.006) up to bloom 1.
  const GLOW_BLOOM_POWER = 2.7;
  // Off-frame depth: how far the source sits beyond the nearest corner along the canvas diagonal,
  // in percent (the same units as the PRO coordinates). Moving it shifts both coordinates equally,
  // so the source slides along the diagonal and the ray direction is kept.
  const DEPTH_MAX = 25;
  const side = v => (v >= 50 ? 1 : -1),
    beyond = (v, d) => (d > 0 ? v - 100 : -v);
  function depth(s) {
    const sx = side(s.originX),
      sy = side(s.originY);
    return Math.max(0, Math.min(DEPTH_MAX, beyond(s.originX, sx), beyond(s.originY, sy)));
  }
  const macros = {
    originDepth: {
      label: 'Глубина за кадром',
      range: [0, DEPTH_MAX, 0.1],
      read: depth,
      write: (s, v) => {
        const delta = v - depth(s);
        return {
          ...s,
          originX: s.originX + side(s.originX) * delta,
          originY: s.originY + side(s.originY) * delta,
        };
      },
    },
    edges: {
      label: 'Мягкость краёв',
      read: s => s.softness,
      write: (s, v) => ({ ...s, softness: v, sharpness: 1 - v }),
    },
    glow: {
      label: 'Свечение',
      read: s => s.penumbra,
      write: (s, v) => ({ ...s, penumbra: v, bloom: Math.pow(v, GLOW_BLOOM_POWER) }),
    },
    motionShape: group(motionGroups.motionShape, 'Движение формы'),
    motionLight: group(motionGroups.motionLight, 'Движение света'),
    motionColor: group(motionGroups.motionColor, 'Движение цвета'),
  };
  const tips = {
    motionIntensity:
      'Общая сила анимации. При нуле изображение неподвижно.',
    speed: 'Темп движения. Чем быстрее, тем короче цикл; цикл остаётся замкнутым.',
    edges: 'Одновременно смягчает лучи и снижает чёткость их границ.',
    glow: 'Полутень и ореол вокруг лучей.',
    motionShape: 'Количество, толщина, мягкость и колебание лучей.',
    motionLight: 'Пульсация яркости, ореола и контраста, мерцание.',
    motionColor: 'Перетекание оттенков вдоль лучей.',
    originDepth: 'Сдвигает источник по диагонали от угла дальше за кадр; направление лучей не меняется.',
    traceOpacity: 'Плотность штрихов поверх света или фона: 1 — полностью непрозрачные.',
  };
  const corners = [
    ['↘', 'Сверху слева', -6, -6],
    ['↙', 'Сверху справа', 106, -6],
    ['↗', 'Снизу слева', -6, 106],
    ['↖', 'Снизу справа', 106, 106],
  ];
  // Points the rays from the source toward the canvas centre; keeps rotation at the centre itself.
  function aim(s) {
    const dx = (50 - s.originX) * s.widthPx,
      dy = (50 - s.originY) * s.heightPx;
    if (Math.hypot(dx / s.widthPx, dy / s.heightPx) < 2) return s;
    return { ...s, rotation: ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360 };
  }
  function corner(s, index) {
    const [, , x, y] = corners[index];
    return aim({ ...s, originX: x, originY: y });
  }
  const gridMain = ['gridSize', 'gridBaseSize', 'gridSizeVariation'];
  // Fixed by visual comparison: still in state and presets, no control.
  const hiddenControls = new Set([
    'gridRasterSmoothness',
    'gridDensity',
    'gridDensityContrast',
    'traceSaturation',
    'traceContrast',
    'traceThreshold',
    // Superseded line-based controls; keys stay in presets without effect.
    'traceLean',
    'traceBend',
    // Replaced by stroke segments: «Плотность штрихов» and «Концентрация».
    'traceCharacter',
  ]);
  const api = { sections, pro, macros, motionGroups, tips, corners, aim, corner, gridMain, hiddenControls };
  if (typeof module !== 'undefined') module.exports = api;
  else root.LightPanel = api;
})(globalThis);
