/* Legacy symbol rasterizer; its only light input is the GPU compositor sample map. */
(function () {
  'use strict';
  const stepSpec = ['gridStepPercent', 'Шаг сетки, % длинной стороны', 0.05, 6, 0.01, 0.52];
  const specs = [
    stepSpec,
    ['gridDensity', 'Плотность символов', 1, 100, 1, 100],
    ['gridDensityContrast', 'Контраст плотности', 20, 240, 1, 155],
    ['gridRasterSmoothness', 'Плавность растра', 0, 100, 1, 100],
    ['gridSolidThreshold', 'Порог уплотнения', 25, 90, 1, 25],
    ['gridBaseSize', 'Размер символов', 10, 110, 1, 95],
    ['gridSizeVariation', 'Разброс размеров', -100, 100, 1, 0],
    ['gridRotation', 'Поворот символов', -180, 180, 1, 0],
    ['gridPrintWidth', 'Ширина печати, мм', 1, 2000, 0.01, 210],
    ['gridPrintHeight', 'Высота печати, мм', 1, 2000, 0.01, 118.13],
  ];
  const defaults = Object.fromEntries(specs.map(x => [x[0], x[5]]));
  Object.assign(defaults, {
    mode: 'light',
    gridSize: 10, // Legacy pixel value for preset import.
    gridModule: 'text',
    gridSymbols: 'ЭНКО',
    gridAlignTextRows: true,
    gridOrderedText: false,
    gridSolidAreas: true,
    gridSvg: '',
  });
  function clean(input) {
    const s = { ...defaults };
    for (const [k, , lo, hi, step] of specs)
      if (Number.isFinite(input[k]))
        s[k] = Math.max(lo, Math.min(hi, step === 1 ? Math.round(input[k]) : input[k]));
    if (Number.isFinite(input.gridSize)) {
      s.gridSize = Math.max(4, Math.min(48, Math.round(input.gridSize)));
      if (!Number.isFinite(input.gridStepPercent)) {
        const [, , min, max] = stepSpec;
        const percent = 100 * s.gridSize / Math.max(input.widthPx, input.heightPx);
        s.gridStepPercent = Math.max(min, Math.min(max, percent));
      }
    }
    if (input.mode === 'grid') s.mode = input.mode;
    if (
      typeof input.gridSvg === 'string' &&
      input.gridSvg &&
      input.gridSvg.length <= 50000 &&
      isSafeSvgSource(input.gridSvg)
    )
      s.gridSvg = input.gridSvg;
    return s;
  }
  function stepPixels(s) {
    return Math.max(s.widthPx, s.heightPx) * (s.gridStepPercent / 100);
  }
  let validatedSvg = null;
  function isSafeSvgSource(raw) {
    if (raw === validatedSvg) return true;
    if (/<!DOCTYPE|<\?xml-stylesheet/i.test(raw)) return false;
    var documentSvg = new DOMParser().parseFromString(raw, 'image/svg+xml');
    if (
      documentSvg.querySelector('parsererror') ||
      documentSvg.documentElement.localName.toLowerCase() !== 'svg'
    )
      return false;
    var forbidden =
      /^(script|foreignobject|image|iframe|object|embed|audio|video|style|animate|animatetransform|animatemotion|set|feimage)$/i;
    var elements = documentSvg.getElementsByTagName('*');
    for (var elementIndex = 0; elementIndex < elements.length; elementIndex++) {
      var element = elements[elementIndex];
      if (forbidden.test(element.localName)) return false;
      for (var attributeIndex = 0; attributeIndex < element.attributes.length; attributeIndex++) {
        var attribute = element.attributes[attributeIndex];
        var name = attribute.localName.toLowerCase();
        var value = attribute.value.trim();
        if (/^on/.test(name) || (name === 'href' && value.charAt(0) !== '#')) return false;
        if (/@import/i.test(value)) return false;
        var urls = value.match(/url\([^)]*\)/gi) || [];
        for (var urlIndex = 0; urlIndex < urls.length; urlIndex++) {
          if (!/^url\(\s*['"]?#[^'"\s)]+['"]?\s*\)$/i.test(urls[urlIndex])) return false;
        }
      }
    }
    validatedSvg = raw;
    return true;
  }

  const assets = new Map();
  async function prepare(s) {
    if (!s.gridSvg || assets.has(s.gridSvg)) return;
    if (!isSafeSvgSource(s.gridSvg)) throw Error('SVG содержит неподдерживаемые элементы.');
    const url = URL.createObjectURL(new Blob([s.gridSvg], { type: 'image/svg+xml' }));
    try {
      const image = new Image();
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = () => reject(Error('Не удалось загрузить SVG-символ.'));
        image.src = url;
      });
      assets.clear();
      assets.set(s.gridSvg, image);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  // Import only the legacy visualization settings; old ray/color controls have no authority.
  function fromLegacy(data, current) {
    const next = { ...current, mode: 'grid' };
    const mapping = {
      gridSize: 'gridSize',
      density: 'gridDensity',
      densityContrast: 'gridDensityContrast',
      rasterSmoothness: 'gridRasterSmoothness',
      solidThreshold: 'gridSolidThreshold',
      baseSize: 'gridBaseSize',
      sizeVariation: 'gridSizeVariation',
      rotation: 'gridRotation',
      module: 'gridModule',
      symbols: 'gridSymbols',
      alignTextRows: 'gridAlignTextRows',
      orderedText: 'gridOrderedText',
      solidAreas: 'gridSolidAreas',
      printWidthMm: 'gridPrintWidth',
      printHeightMm: 'gridPrintHeight',
    };
    for (const [old, key] of Object.entries(mapping))
      if (Object.hasOwn(data, old)) next[key] = data[old];
    if (Number.isFinite(data.gridSize)) delete next.gridStepPercent;
    return { ...current, ...clean(next) };
  }
  function create() {
    var state = {},
      ctx,
      svgImage = null,
      svgSource = null,
      symbolWeights = [],
      graphicFont = '"ENKO Unios", sans-serif',
      samples,
      previousSymbols = '',
      cellCache = new Map(),
      cacheKey = '';
    var BLUE_NOISE_8X8 = [
      40, 21, 37, 24, 43, 23, 38, 27, 54, 0, 57, 9, 53, 2, 58, 10, 34, 28, 45, 17, 33, 31, 47, 19,
      63, 13, 49, 6, 61, 15, 51, 5, 42, 22, 39, 26, 41, 20, 36, 25, 52, 3, 59, 11, 55, 1, 56, 8, 32,
      30, 46, 18, 35, 29, 44, 16, 60, 14, 50, 4, 62, 12, 48, 7,
    ];

    function clamp(value, min, max) {
      return Math.max(min, Math.min(max, value));
    }
    function mix(a, b, t) {
      return a + (b - a) * t;
    }
    function smoothstep(edge0, edge1, x) {
      var t = clamp((x - edge0) / (edge1 - edge0 || 1), 0, 1);
      return t * t * (3 - 2 * t);
    }

    function hash2(x, y, seed, salt) {
      var h =
        Math.imul(x + 1, 374761393) ^
        Math.imul(y + 1, 668265263) ^
        Math.imul(seed + salt, 1442695041);
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    }

    function valueNoise(x, y, seed, salt) {
      var x0 = Math.floor(x);
      var y0 = Math.floor(y);
      var tx = x - x0;
      var ty = y - y0;
      tx = tx * tx * (3 - 2 * tx);
      ty = ty * ty * (3 - 2 * ty);
      var a = hash2(x0, y0, seed, salt);
      var b = hash2(x0 + 1, y0, seed, salt);
      var c = hash2(x0, y0 + 1, seed, salt);
      var d = hash2(x0 + 1, y0 + 1, seed, salt);
      return mix(mix(a, b, tx), mix(c, d, tx), ty);
    }

    function fbm(x, y, seed) {
      var value = 0;
      var amplitude = 0.58;
      var normalization = 0;
      for (var octave = 0; octave < 4; octave++) {
        value += valueNoise(x, y, seed, 83 + octave * 17) * amplitude;
        normalization += amplitude;
        x = x * 1.93 + 4.7;
        y = y * 1.93 - 3.1;
        amplitude *= 0.48;
      }
      return value / normalization;
    }

    function positiveModulo(value, divisor) {
      return ((value % divisor) + divisor) % divisor;
    }

    function orderedThreshold(col, row) {
      // Seed сдвигает фазу растра без нарушения порядка внутри тайла.
      var phaseX = positiveModulo(state.seed, 8);
      var phaseY = positiveModulo(Math.floor(state.seed / 8), 8);
      var tileX = positiveModulo(col + phaseX, 8);
      var tileY = positiveModulo(row + phaseY, 8);
      return (BLUE_NOISE_8X8[tileY * 8 + tileX] + 0.5) / 64;
    }

    function rasterCoverage(col, row, probability) {
      var threshold = orderedThreshold(col, row);
      var smoothness = state.rasterSmoothness / 100;
      if (smoothness <= 0) return probability > threshold ? 1 : 0;
      // Уже выбранная позиция всегда остаётся полностью проявленной. Перо идёт
      // навстречу порогу и добавляет новые промежуточные элементы вместо дырок.
      var feather = mix(0.004, 0.085, smoothness);
      if (probability >= threshold) return 1;
      return smoothstep(Math.max(0, threshold - feather), threshold, probability);
    }

    function rasterDensityModulation(col, row) {
      // Одна медленная маска действует сразу на десятки соседних ячеек. Она
      // собирает разрежение в связные участки, не добавляя одиночных выбросов.
      var densityField = valueNoise(col * 0.045 + 14.2, row * 0.045 - 6.8, state.seed + 1307, 211);
      return mix(0.84, 1.08, smoothstep(0.18, 0.82, densityField));
    }

    function rasterDisplacement(col, row, step) {
      // Два связанных масштаба сильнее изгибают ряды, но не разрывают локальное
      // соседство. Небольшой hash-сдвиг работает только как дефект печати.
      var coarseScale = 0.052;
      var detailScale = 0.145;
      var coarseX = fbm(col * coarseScale + 3.7, row * coarseScale - 8.1, state.seed + 1901);
      var coarseY = fbm(col * coarseScale - 12.4, row * coarseScale + 5.6, state.seed + 2903);
      var detailX = valueNoise(
        col * detailScale - 4.3,
        row * detailScale + 9.7,
        state.seed + 3911,
        307
      );
      var detailY = valueNoise(
        col * detailScale + 8.6,
        row * detailScale - 2.9,
        state.seed + 4903,
        331
      );
      var flowX = mix(coarseX, detailX, 0.38);
      var flowY = mix(coarseY, detailY, 0.38);
      var maxShift = step * 0.4;
      var microShift = step * 0.065;
      var microX = (hash2(col, row, state.seed, 5) * 2 - 1) * microShift;
      var microY = (hash2(col, row, state.seed, 9) * 2 - 1) * microShift;
      return {
        x: clamp((flowX * 2 - 1) * maxShift * 1.55 + microX, -maxShift, maxShift),
        y: clamp((flowY * 2 - 1) * maxShift * 1.55 + microY, -maxShift, maxShift),
      };
    }

    function hexToRgb(hex) {
      var value = hex.replace('#', '');
      return {
        r: parseInt(value.slice(0, 2), 16),
        g: parseInt(value.slice(2, 4), 16),
        b: parseInt(value.slice(4, 6), 16),
      };
    }

    function sampleAt(x, y) {
      const fx = clamp((x / state.width) * samples.width - 0.5, 0, samples.width - 1),
        fy = clamp((1 - y / state.height) * samples.height - 0.5, 0, samples.height - 1);
      const ix = Math.floor(fx),
        iy = Math.floor(fy),
        tx = fx - ix,
        ty = fy - iy,
        p = samples.data;
      const at = (xx, yy, c) => p[(yy * samples.width + xx) * 4 + c] / 255;
      return [0, 1, 2, 3].map(c =>
        mix(
          mix(at(ix, iy, c), at(Math.min(ix + 1, samples.width - 1), iy, c), tx),
          mix(
            at(ix, Math.min(iy + 1, samples.height - 1), c),
            at(Math.min(ix + 1, samples.width - 1), Math.min(iy + 1, samples.height - 1), c),
            tx
          ),
          ty
        )
      );
    }
    function brightnessAt(x, y) {
      return sampleAt(x, y)[3];
    }
    function moduleAppearance(rgb, light, x, y) {
      const v = sampleAt(x, y);
      const c = v.slice(0, 3).map(n => Math.round(n * 255));
      return {
        color: 'rgb(' + c.join(',') + ')',
        alpha: mix(0.2, 1, smoothstep(0.02, 0.82, light)),
        r: c[0],
        g: c[1],
        b: c[2],
      };
    }
    function measureSymbols() {
      var chars = Array.from(state.symbols || '·');
      var sample = document.createElement('canvas');
      sample.width = sample.height = 80;
      var sampleCtx = sample.getContext('2d');
      symbolWeights = chars
        .map(function (char) {
          sampleCtx.clearRect(0, 0, 80, 80);
          sampleCtx.fillStyle = 'white';
          sampleCtx.font = '500 58px ' + graphicFont;
          sampleCtx.textAlign = 'center';
          sampleCtx.textBaseline = 'middle';
          sampleCtx.fillText(char, 40, 41);
          var pixels = sampleCtx.getImageData(0, 0, 80, 80).data;
          var mass = 0;
          for (var i = 3; i < pixels.length; i += 4) mass += pixels[i];
          return { char: char, mass: mass };
        })
        .sort(function (a, b) {
          return a.mass - b.mass;
        });
    }

    function symbolAt(light, row, col) {
      if (!symbolWeights.length) measureSymbols();
      var index = Math.round(light * (symbolWeights.length - 1));
      var nearby =
        hash2(col, row, state.seed, 41) > 0.72
          ? hash2(col, row, state.seed, 43) > 0.5
            ? 1
            : -1
          : 0;
      return symbolWeights[clamp(index + nearby, 0, symbolWeights.length - 1)].char;
    }

    function drawModule(x, y, size, light, row, col, glowRgb, coverage, textPlacement) {
      ctx.save();
      var aligned = state.module === 'text' && state.alignTextRows;
      ctx.translate(x, y + (aligned ? state.gridSize * 0.35 : 0));
      ctx.rotate(
        ((aligned || (textPlacement && textPlacement.opening) ? 0 : state.rotation) * Math.PI) / 180
      );
      // Глобальный объём добавляет оптическую глубину каждому модулю, не создавая
      // отдельной маски или blur за пределами растровой системы.
      var appearance = moduleAppearance(glowRgb, light, x, y);
      var moduleColor = appearance.color;
      ctx.globalAlpha = textPlacement && textPlacement.opening ? 1 : appearance.alpha * coverage;
      ctx.fillStyle = moduleColor;

      if (state.module === 'text') {
        ctx.font = '500 ' + size.toFixed(2) + 'px ' + graphicFont;
        ctx.textAlign = 'center';
        ctx.textBaseline = aligned ? 'alphabetic' : 'middle';
        ctx.fillText(
          textPlacement ? textPlacement.char : symbolAt(light, row, col),
          0,
          aligned ? 0 : size * 0.045
        );
      } else if (state.module === 'star') {
        ctx.beginPath();
        for (var point = 0; point < 10; point++) {
          var radius = point % 2 === 0 ? size / 2 : size * 0.21;
          var starAngle = -Math.PI / 2 + (point * Math.PI) / 5;
          var starX = Math.cos(starAngle) * radius;
          var starY = Math.sin(starAngle) * radius;
          if (point === 0) ctx.moveTo(starX, starY);
          else ctx.lineTo(starX, starY);
        }
        ctx.closePath();
        ctx.fill();
      } else if (state.module === 'snowflake') {
        var snowRadius = size * 0.47;
        ctx.strokeStyle = moduleColor;
        ctx.lineWidth = Math.max(0.8, size * 0.075);
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (var arm = 0; arm < 6; arm++) {
          var armAngle = (arm * Math.PI) / 3;
          var ax = Math.cos(armAngle);
          var ay = Math.sin(armAngle);
          ctx.moveTo(0, 0);
          ctx.lineTo(ax * snowRadius, ay * snowRadius);
          var branchBase = snowRadius * 0.58;
          var branchLength = snowRadius * 0.3;
          var bx = ax * branchBase;
          var by = ay * branchBase;
          ctx.moveTo(bx, by);
          ctx.lineTo(
            bx + Math.cos(armAngle - 0.62) * branchLength,
            by + Math.sin(armAngle - 0.62) * branchLength
          );
          ctx.moveTo(bx, by);
          ctx.lineTo(
            bx + Math.cos(armAngle + 0.62) * branchLength,
            by + Math.sin(armAngle + 0.62) * branchLength
          );
        }
        ctx.stroke();
      } else if (state.module === 'svg' && svgImage) {
        ctx.drawImage(svgImage, -size / 2, -size / 2, size, size);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, size / 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    function forEachParticle(visit) {
      var step = state.gridSize;
      var cols = Math.ceil(state.width / step) + 2;
      var rows = Math.ceil(state.height / step) + 2;
      var glowRgb = hexToRgb(state.glowColor);
      var densityPower = mix(2.4, 0.34, state.densityContrast / 240);
      var densityFactor = state.density / 100;
      var variation = state.sizeVariation / 100;
      var baseRatio = state.baseSize / 100;
      var drawn = 0;
      var textChars = Array.from(state.symbols || '·');
      var textIndex = 0;
      var isText = state.module === 'text';
      var openingStep = Math.min(step, (state.width - 2) / textChars.length);
      if (isText) cols = Math.max(cols, textChars.length + 1);

      for (var row = -1; row < rows; row++) {
        for (var col = -1; col < cols; col++) {
          var opening = isText && row === 0 && col >= 0 && col < textChars.length;
          // The first visible row always begins with the complete entered word.
          // Off-canvas cells must not consume letters in reading-order mode.
          if (isText && (row < 0 || col < 0)) continue;
          if (isText && !opening && (col * step >= state.width || row * step >= state.height))
            continue;
          var x = (col + 0.5) * (opening ? openingStep : step);
          var y = (row + 0.5) * step;
          var cellKey = row + ',' + col;
          var cell = cellCache.get(cellKey);
          if (!cell) {
            cell = {
              displacement: rasterDisplacement(col, row, step),
              density: rasterDensityModulation(col, row),
            };
            cellCache.set(cellKey, cell);
          }
          var displacement = cell.displacement;
          if (!opening) x += displacement.x;
          if (!opening && !(isText && state.alignTextRows)) y += displacement.y;

          var light = opening ? 1 : brightnessAt(x, y);
          var concentration = state.solidAreas
            ? smoothstep(
                state.solidThreshold / 100 - 0.1,
                state.solidThreshold / 100 + 0.075,
                light
              )
            : 0;
          // Даже самые яркие участки сохраняют микропустоты и не превращаются
          // в сплошную заливку, пока режим концентрации выключен.
          var densityModulation = cell.density;
          // При росте плавности яркие потоки заполняются полнее. У края луча
          // тон по-прежнему формируется постепенным появлением модулей.
          var densityCeiling = mix(0.88, 0.985, state.rasterSmoothness / 100);
          var probability = Math.min(
            Math.pow(light, densityPower) * densityFactor * densityModulation * 0.94,
            densityCeiling
          );
          // В режиме концентрации заливка возникает только из тех же модулей:
          // они становятся чаще и крупнее, пока не начинают перекрываться.
          probability = mix(probability, 0.995, concentration);
          var coverage = opening ? 1 : rasterCoverage(col, row, probability);
          if (coverage <= 0.001) continue;

          var constantSize = step * baseRatio;
          var tonalSize = step * baseRatio * mix(0.28, 1.38, Math.pow(light, 0.72));
          var size = mix(constantSize, tonalSize, variation);
          // Ползунок разброса определяет способ концентрации. При нуле размер
          // остаётся постоянным и яркое ядро собирается только количеством.
          // При росте параметра частицы также увеличиваются и перекрываются.
          var coalescedSize = step * mix(baseRatio, 1.72, concentration * variation);
          size = Math.max(size, coalescedSize);
          var textPlacement = null;
          if (isText) {
            textPlacement = {
              char: opening
                ? textChars[col]
                : state.orderedText
                  ? textChars[textIndex % textChars.length]
                  : symbolAt(light, row, col),
              opening: opening,
            };
            textIndex++;
            if (opening) size = openingStep * Math.min(0.9, baseRatio);
          }
          visit(x, y, Math.max(0.7, size), light, row, col, glowRgb, coverage, textPlacement);
          drawn++;
        }
      }
      return drawn;
    }

    function svgNumber(value) {
      return Number(value.toFixed(3)).toString();
    }

    function glyphOutline(char) {
      var canvasSize = 256;
      // Leave room above the alphabetic baseline when tracing aligned glyphs.
      var fontSize = state.alignTextRows ? 128 : 192;
      var glyphCanvas = document.createElement('canvas');
      glyphCanvas.width = glyphCanvas.height = canvasSize;
      var glyphCtx = glyphCanvas.getContext('2d');
      glyphCtx.clearRect(0, 0, canvasSize, canvasSize);
      glyphCtx.fillStyle = 'white';
      glyphCtx.font = '500 ' + fontSize + 'px ' + graphicFont;
      glyphCtx.textAlign = 'center';
      glyphCtx.textBaseline = state.alignTextRows ? 'alphabetic' : 'middle';
      glyphCtx.fillText(
        char,
        canvasSize / 2,
        canvasSize / 2 + (state.alignTextRows ? 0 : fontSize * 0.045)
      );

      var pixels = glyphCtx.getImageData(0, 0, canvasSize, canvasSize).data;
      var mask = new Uint8Array(canvasSize * canvasSize);
      for (var pixel = 0; pixel < mask.length; pixel++)
        mask[pixel] = pixels[pixel * 4 + 3] >= 96 ? 1 : 0;
      function filled(x, y) {
        return x >= 0 && y >= 0 && x < canvasSize && y < canvasSize && mask[y * canvasSize + x];
      }

      var edges = [];
      function edge(sx, sy, ex, ey, direction) {
        edges.push({ sx: sx, sy: sy, ex: ex, ey: ey, direction: direction });
      }
      for (var y = 0; y < canvasSize; y++) {
        for (var x = 0; x < canvasSize; x++) {
          if (!filled(x, y)) continue;
          if (!filled(x, y - 1)) edge(x, y, x + 1, y, 0);
          if (!filled(x + 1, y)) edge(x + 1, y, x + 1, y + 1, 1);
          if (!filled(x, y + 1)) edge(x + 1, y + 1, x, y + 1, 2);
          if (!filled(x - 1, y)) edge(x, y + 1, x, y, 3);
        }
      }

      var starts = new Map();
      edges.forEach(function (item, index) {
        var key = item.sx + ',' + item.sy;
        if (!starts.has(key)) starts.set(key, []);
        starts.get(key).push(index);
      });
      var used = new Uint8Array(edges.length);
      var commands = [];
      var turnOrder = [1, 0, 3, 2];

      edges.forEach(function (first, firstIndex) {
        if (used[firstIndex]) return;
        var loop = [];
        var edgeIndex = firstIndex;
        var startKey = first.sx + ',' + first.sy;
        var guard = 0;
        while (!used[edgeIndex] && guard++ <= edges.length) {
          var current = edges[edgeIndex];
          used[edgeIndex] = 1;
          loop.push(current);
          var endKey = current.ex + ',' + current.ey;
          if (endKey === startKey) break;
          var candidates = (starts.get(endKey) || []).filter(function (candidate) {
            return !used[candidate];
          });
          if (!candidates.length) break;
          candidates.sort(function (a, b) {
            var turnA = (edges[a].direction - current.direction + 4) % 4;
            var turnB = (edges[b].direction - current.direction + 4) % 4;
            return turnOrder.indexOf(turnA) - turnOrder.indexOf(turnB);
          });
          edgeIndex = candidates[0];
        }
        if (!loop.length) return;
        function coordinate(value) {
          return svgNumber((value - canvasSize / 2) / fontSize);
        }
        var path = 'M' + coordinate(loop[0].sx) + ' ' + coordinate(loop[0].sy);
        for (var segment = 0; segment < loop.length; segment++) {
          var next = loop[(segment + 1) % loop.length];
          if (segment === loop.length - 1 || loop[segment].direction !== next.direction) {
            path += 'L' + coordinate(loop[segment].ex) + ' ' + coordinate(loop[segment].ey);
          }
        }
        commands.push(path + 'Z');
      });
      return commands.join('');
    }

    function buildGlyphDefs() {
      var ids = new Map();
      var definitions = [];
      Array.from(new Set(Array.from(state.symbols || '·'))).forEach(function (char, index) {
        var id = 'glyph-' + index;
        ids.set(char, id);
        definitions.push('<path id="' + id + '" d="' + glyphOutline(char) + '"/>');
      });
      return { ids: ids, markup: definitions.join('') };
    }

    function svgModule(
      x,
      y,
      size,
      light,
      row,
      col,
      glowRgb,
      coverage,
      customSvg,
      glyphIds,
      textPlacement
    ) {
      var appearance = moduleAppearance(glowRgb, light, x, y);
      var aligned = state.module === 'text' && state.alignTextRows;
      var parts = [
        '<g transform="translate(' +
          svgNumber(x) +
          ' ' +
          svgNumber(y + (aligned ? state.gridSize * 0.35 : 0)) +
          ') rotate(' +
          svgNumber(aligned || (textPlacement && textPlacement.opening) ? 0 : state.rotation) +
          ')" opacity="' +
          svgNumber(textPlacement && textPlacement.opening ? 1 : appearance.alpha * coverage) +
          '">',
      ];
      var fill = appearance.color;

      if (state.module === 'text') {
        var glyphId = glyphIds.get(textPlacement ? textPlacement.char : symbolAt(light, row, col));
        parts.push(
          '<use href="#' +
            glyphId +
            '" xlink:href="#' +
            glyphId +
            '" fill="' +
            fill +
            '" transform="scale(' +
            svgNumber(size) +
            ')"/>'
        );
      } else if (state.module === 'star') {
        var starPoints = [];
        for (var point = 0; point < 10; point++) {
          var radius = point % 2 === 0 ? size / 2 : size * 0.21;
          var angle = -Math.PI / 2 + (point * Math.PI) / 5;
          starPoints.push(
            svgNumber(Math.cos(angle) * radius) + ',' + svgNumber(Math.sin(angle) * radius)
          );
        }
        parts.push('<polygon points="' + starPoints.join(' ') + '" fill="' + fill + '"/>');
      } else if (state.module === 'snowflake') {
        var path = [];
        var snowRadius = size * 0.47;
        for (var arm = 0; arm < 6; arm++) {
          var armAngle = (arm * Math.PI) / 3;
          var ax = Math.cos(armAngle);
          var ay = Math.sin(armAngle);
          var bx = ax * snowRadius * 0.58;
          var by = ay * snowRadius * 0.58;
          var branchLength = snowRadius * 0.3;
          path.push('M0 0L' + svgNumber(ax * snowRadius) + ' ' + svgNumber(ay * snowRadius));
          path.push(
            'M' +
              svgNumber(bx) +
              ' ' +
              svgNumber(by) +
              'L' +
              svgNumber(bx + Math.cos(armAngle - 0.62) * branchLength) +
              ' ' +
              svgNumber(by + Math.sin(armAngle - 0.62) * branchLength)
          );
          path.push(
            'M' +
              svgNumber(bx) +
              ' ' +
              svgNumber(by) +
              'L' +
              svgNumber(bx + Math.cos(armAngle + 0.62) * branchLength) +
              ' ' +
              svgNumber(by + Math.sin(armAngle + 0.62) * branchLength)
          );
        }
        parts.push(
          '<path d="' +
            path.join('') +
            '" fill="none" stroke="' +
            fill +
            '" stroke-width="' +
            svgNumber(Math.max(0.8, size * 0.075)) +
            '" stroke-linecap="round"/>'
        );
      } else if (state.module === 'svg' && customSvg) {
        var nested = customSvg.cloneNode(true);
        nested.setAttribute('x', svgNumber(-size / 2));
        nested.setAttribute('y', svgNumber(-size / 2));
        nested.setAttribute('width', svgNumber(size));
        nested.setAttribute('height', svgNumber(size));
        nested.setAttribute('preserveAspectRatio', 'none');
        parts.push(new XMLSerializer().serializeToString(nested));
      } else {
        parts.push('<circle cx="0" cy="0" r="' + svgNumber(size / 2) + '" fill="' + fill + '"/>');
      }
      parts.push('</g>');
      return parts.join('');
    }

    function buildSvg() {
      var widthMm = state.printWidthMm;
      var heightMm = state.printHeightMm;
      var customSvg = null;
      var glyphDefs = { ids: new Map(), markup: '' };
      if (state.module === 'svg') {
        if (!svgSource || !svgImage) throw new Error('Сначала загрузите SVG-модуль.');
        customSvg = new DOMParser().parseFromString(svgSource, 'image/svg+xml').documentElement;
      }
      if (state.module === 'text') glyphDefs = buildGlyphDefs();
      var fragments = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="' +
          svgNumber(widthMm) +
          'mm" height="' +
          svgNumber(heightMm) +
          'mm" viewBox="0 0 ' +
          state.width +
          ' ' +
          state.height +
          '" preserveAspectRatio="none">',
        '<defs><clipPath id="artboard"><rect width="' +
          state.width +
          '" height="' +
          state.height +
          '"/></clipPath>' +
          glyphDefs.markup +
          '</defs>',
        '<rect width="' +
          state.width +
          '" height="' +
          state.height +
          '" fill="' +
          state.backgroundColor +
          '"/>',
        '<g clip-path="url(#artboard)">',
      ];
      forEachParticle(function (x, y, size, light, row, col, glowRgb, coverage, textPlacement) {
        fragments.push(
          svgModule(
            x,
            y,
            size,
            light,
            row,
            col,
            glowRgb,
            coverage,
            customSvg,
            glyphDefs.ids,
            textPlacement
          )
        );
      });
      fragments.push('</g></svg>');
      return fragments.join('\n');
    }

    function configure(s, map) {
      state = {
        width: s.widthPx,
        height: s.heightPx,
        backgroundColor: s.background,
        glowColor: s.baseColor,
        seed: s.seed,
        gridSize: stepPixels(s),
        density: s.gridDensity,
        densityContrast: s.gridDensityContrast,
        rasterSmoothness: s.gridRasterSmoothness,
        solidAreas: s.gridSolidAreas,
        solidThreshold: s.gridSolidThreshold,
        baseSize: s.gridBaseSize,
        sizeVariation: s.gridSizeVariation,
        module: s.gridModule,
        symbols: s.gridSymbols,
        alignTextRows: s.gridAlignTextRows,
        orderedText: s.gridOrderedText,
        rotation: s.gridRotation,
        printWidthMm: s.gridPrintWidth,
        printHeightMm: s.gridPrintHeight,
      };
      samples = map;
      svgSource = s.gridSvg;
      svgImage = assets.get(svgSource);
      const key = [state.seed, state.gridSize, state.width, state.height].join(',');
      if (key !== cacheKey) {
        cellCache.clear();
        cacheKey = key;
      }
      if (previousSymbols !== state.symbols) {
        symbolWeights = [];
        previousSymbols = state.symbols;
      }
    }
    return {
      render(canvas, s, map, w, h, transparent) {
        configure(s, map);
        if (canvas.width !== w) canvas.width = w;
        if (canvas.height !== h) canvas.height = h;
        ctx = canvas.getContext('2d');
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, w, h);
        ctx.setTransform(w / s.widthPx, 0, 0, h / s.heightPx, 0, 0);
        if (!transparent) {
          ctx.fillStyle = s.background;
          ctx.fillRect(0, 0, s.widthPx, s.heightPx);
        }
        forEachParticle(drawModule);
      },
      svg(s, map) {
        configure(s, map);
        return buildSvg();
      },
    };
  }
  window.GridView = { specs, defaults, clean, stepPixels, create, prepare, isSafeSvgSource, fromLegacy };
})();
