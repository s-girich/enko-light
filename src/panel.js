(function (root) {
  'use strict';
  const sections = [
    ['Лучи', ['rotation', 'spread', 'length', 'count', 'thickness', 'edges', 'variation']],
    ['Свет и цвет', ['intensity', 'bloom', 'contrast', 'richness', 'saturation']],
    ['Анимация', ['motionIntensity', 'speed', 'duration', 'movement', 'pulse', 'shapeMotion']],
  ];
  const macros = {
    edges: {
      label: 'Мягкость краёв',
      read: s => s.softness,
      write: (s, v) => ({ ...s, softness: v, sharpness: 1 - v }),
    },
    pulse: {
      label: 'Пульсация света',
      read: s => s.exposureMotion,
      write: (s, v) => ({ ...s, exposureMotion: v, breathing: v }),
    },
    shapeMotion: {
      label: 'Дыхание формы',
      read: s => s.thicknessMotion,
      write: (s, v) => ({
        ...s,
        thicknessMotion: v,
        coreWidthMotion: v * 0.65,
        softnessMotion: v * 0.8,
      }),
    },
  };
  const tips = {
    motionIntensity:
      'Амплитуда — сила изменений формы, яркости и цвета. Не скорость. При нуле изображение неподвижно.',
    speed: 'Меняет темп движения внутри цикла. Время полного цикла остаётся прежним.',
    duration: 'Время полного цикла в секундах.',
    edges: 'Одновременно смягчает лучи и снижает чёткость их границ. Раздельная настройка — в ПРО.',
    pulse: 'Объединяет изменение экспозиции и дыхание яркости.',
    shapeMotion: 'Согласованно меняет толщину, сердцевину и мягкость лучей.',
  };
  const corners = [
    ['↘', 'Сверху слева', -6, -6],
    ['↙', 'Сверху справа', 106, -6],
    ['↗', 'Снизу слева', -6, 106],
    ['↖', 'Снизу справа', 106, 106],
  ];
  function corner(s, index) {
    const [, , x, y] = corners[index];
    const dx = (50 - x) * s.widthPx,
      dy = (50 - y) * s.heightPx;
    return {
      ...s,
      originX: x,
      originY: y,
      rotation: ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360,
    };
  }
  const gridMain = [
    'gridSize',
    'gridDensity',
    'gridDensityContrast',
    'gridBaseSize',
    'gridSizeVariation',
  ];
  const api = { sections, macros, tips, corners, corner, gridMain };
  if (typeof module !== 'undefined') module.exports = api;
  else root.LightPanel = api;
})(globalThis);
