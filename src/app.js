(async function () {
  'use strict';
  const F = LightField,
    $ = id => document.getElementById(id);
  let state = { ...F.defaults },
    time = 0,
    renderer,
    busy = false,
    dirty = true,
    last = 0,
    lastCycle = 0,
    focusedMode = null,
    abort = null;
  const inputs = new Map(),
    drafts = new Map();
  // Draft text is separate from committed numeric state, including comma decimals.
  function showNumeric(input, key) {
    if (!drafts.has(input)) input.value = state[key];
  }
  function setNumeric(key, value) {
    const next = { ...state, [key]: value };
    if (key === 'traceCharacter') next.traceLegacy = false;
    if ($('printRatio').checked) {
      if (key === 'gridPrintWidth') next.gridPrintHeight = (value * state.heightPx) / state.widthPx;
      if (key === 'gridPrintHeight') next.gridPrintWidth = (value * state.widthPx) / state.heightPx;
    }
    state = F.clean(next);
  }
  function bindNumeric(input, key) {
    input.type = 'text';
    input.inputMode = 'decimal';
    input.autocomplete = 'off';
    input.classList.add('numeric');
    input.onfocus = () => drafts.set(input, input.value);
    input.oninput = () => drafts.set(input, input.value);
    const commit = () => {
      const text = (drafts.get(input) ?? input.value).trim().replace(',', '.');
      drafts.delete(input);
      if (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text) && Number.isFinite(Number(text))) {
        setNumeric(key, Number(text));
      }
      input.value = state[key];
      sync();
    };
    input.onblur = commit;
    input.onkeydown = e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        commit();
        input.blur();
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        drafts.delete(input);
        input.value = state[key];
        input.blur();
      }
    };
  }
  const P = LightPanel,
    rows = new Map(),
    specs = new Map(
      [...F.groups.flatMap(g => g[1]), ...GridView.specs, ...TracedRays.specs].map(x => [x[0], x])
    );
  function section(title, parent, open = false) {
    const details = document.createElement('details');
    details.open = open;
    const summary = document.createElement('summary');
    const text = document.createElement('span');
    text.textContent = title;
    summary.append(text);
    const body = document.createElement('div');
    body.className = 'section-body';
    details.append(summary, body);
    parent.append(details);
    return body;
  }
  function control(key, body) {
    const macro = P.macros[key],
      spec = macro ? [key, macro.label, 0, 1, 0.01] : specs.get(key);
    const [, originalLabel, min, max, step] = spec,
      label =
        {
          spread: 'Раскрытие пучка',
          richness: 'Многоцветность',
          gridSizeVariation: 'Размер по яркости',
          core: 'Высветление сердцевины',
          duration: 'Цикл при скорости 1, с',
          density: 'Плотность лучей',
        }[key] || originalLabel;
    const row = document.createElement('div');
    row.className = 'control';
    row.dataset.control = key;
    const lab = document.createElement('label');
    lab.htmlFor = key;
    lab.textContent = label;
    const number = document.createElement('input');
    number.setAttribute('aria-label', label + ' — числовое значение');
    const range = document.createElement('input');
    Object.assign(range, { type: 'range', id: key, min, max, step });
    range.setAttribute('aria-label', label);
    if (macro) {
      number.hidden = true;
      range.value = macro.read(state);
      range.oninput = () => {
        state = F.clean(macro.write(state, Number(range.value)));
        sync();
      };
    } else {
      number.value = state[key];
      range.value = state[key];
      bindNumeric(number, key);
      inputs.set(key, [range, number]);
      range.oninput = () => {
        setNumeric(key, Number(range.value));
        sync();
      };
    }
    if (P.tips[key]) {
      row.title = P.tips[key];
      lab.title = P.tips[key];
    }
    row.append(lab, number, range);
    body.append(row);
    rows.set(key, row);
  }
  const sectionDetails = new Map();
  for (const [index, [title, keys]] of P.sections.entries()) {
    const body = section(title, $('controls'));
    sectionDetails.set(title, body.parentElement);
    if (index === 0) {
      const cornerRow = document.createElement('div');
      cornerRow.className = 'corners';
      P.corners.forEach(([arrow, label], index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = arrow;
        button.title = 'Свет ' + label.toLowerCase();
        button.setAttribute('aria-label', button.title);
        button.dataset.corner = index;
        button.onclick = () => {
          state = F.clean(P.corner(state, index));
          sync();
        };
        cornerRow.append(button);
      });
      body.append(cornerRow);
    }
    keys.forEach(key => control(key, body));
    if (title === 'Анимация') {
      const hint = document.createElement('p');
      hint.className = 'hint';
      hint.id = 'animationHint';
      body.append(hint);
    }
  }
  for (const [title, keys] of P.pro) {
    const body = section(title, $('proBody'));
    keys.forEach(key => control(key, body));
  }
  for (const [key] of TracedRays.visibleSpecs)
    if (!P.hiddenControls.has(key)) control(key, $('traceBody'));
  for (const [key] of GridView.specs.filter(([k]) => !P.hiddenControls.has(k)))
    control(
      key,
      key.startsWith('gridPrint')
        ? $('printOptions')
        : P.gridMain.includes(key)
          ? $('gridBody')
          : $('gridProBody')
    );
  for (const [key, label, type] of [
    ['gridModule', 'Тип символов', 'select'],
    ['gridSymbols', 'Набор символов', 'text'],
    ['gridAlignTextRows', 'Выровнять строки', 'checkbox'],
    ['gridOrderedText', 'Порядок чтения', 'checkbox'],
    ['gridSolidAreas', 'Уплотнять светлые области', 'checkbox'],
  ]) {
    const row = document.createElement('label');
    row.className = 'select-row';
    row.textContent = label;
    const input = document.createElement(type === 'select' ? 'select' : 'input');
    input.id = key;
    if (type === 'select')
      for (const name of ['text', 'circle', 'star', 'snowflake', 'svg'])
        input.add(
          new Option(
            {
              text: 'Текст',
              circle: 'Круг',
              star: 'Звезда',
              snowflake: 'Снежинка',
              svg: 'Свой SVG',
            }[name],
            name
          )
        );
    else input.type = type;
    if (type === 'text') input.maxLength = 128;
    input.oninput = () => {
      state = F.clean({ ...state, [key]: type === 'checkbox' ? input.checked : input.value });
      syncMeta();
    };
    row.append(input);
    $('gridBody').prepend(row);
    rows.set(key, row);
  }
  const svgInput = document.createElement('input');
  svgInput.type = 'file';
  svgInput.accept = '.svg,image/svg+xml';
  svgInput.setAttribute('aria-label', 'Свой SVG-символ');
  svgInput.hidden = true;
  const svgButton = document.createElement('button');
  svgButton.className = 'wide';
  svgButton.textContent = 'Загрузить SVG-символ';
  svgButton.onclick = () => svgInput.click();
  $('gridBody').append(svgButton, svgInput);
  svgInput.onchange = async () => {
    try {
      const file = svgInput.files[0];
      if (!file) return;
      if (file.size > 50000) throw Error('Размер SVG-символа не должен превышать 50 КБ.');
      const raw = await file.text();
      if (!GridView.isSafeSvgSource(raw))
        throw Error('SVG содержит неподдерживаемые активные элементы.');
      const next = { ...state, gridSvg: raw, gridModule: 'svg' };
      await GridView.prepare(next);
      state = F.clean(next);
      sync();
    } catch (e) {
      status(errorText(e));
    } finally {
      svgInput.value = '';
    }
  };
  const modeTabs = ['light', 'grid', 'traced', 'combo'].map(mode => [mode, $('tab-' + mode)]);
  for (const [index, [mode, tab]] of modeTabs.entries()) {
    tab.onclick = () => {
      if (!busy) {
        state.mode = mode;
        syncMeta();
      }
    };
    tab.onkeydown = event => {
      const offsets = { ArrowLeft: -1, ArrowRight: 1 };
      const target =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? modeTabs.length - 1
            : offsets[event.key]
              ? (index + offsets[event.key] + modeTabs.length) % modeTabs.length
              : null;
      if (target === null || busy) return;
      event.preventDefault();
      modeTabs[target][1].onclick();
      modeTabs[target][1].focus();
    };
  }
  function showOutput() {
    const vector = state.mode !== 'light';
    renderer.canvas.hidden = vector;
    if (renderer.gridCanvas) {
      renderer.gridCanvas.id = 'gridPreview';
      renderer.gridCanvas.setAttribute(
        'aria-label',
        state.mode === 'traced'
          ? 'Штрихи — векторная реконструкция света'
          : state.mode === 'combo'
            ? 'Свет со штрихами поверх'
            : 'Изображение лучей из символов'
      );
      renderer.gridCanvas.hidden = !vector;
      if (!renderer.gridCanvas.parentNode) $('artboard').append(renderer.gridCanvas);
    }
  }
  function errorText(e) {
    console.error(e);
    return /[А-Яа-яЁё]/.test(e.message || '')
      ? e.message
      : 'Не удалось выполнить действие. Подробности доступны в консоли браузера.';
  }
  function status(text) {
    $('status').textContent = text;
  }
  function syncMeta() {
    const grid = state.mode === 'grid',
      text = state.gridModule === 'text';
    const traced = state.mode === 'traced',
      combo = state.mode === 'combo';
    // Fixed section order: a mode change only expands its style sections and collapses the rest.
    if (state.mode !== focusedMode) {
      focusedMode = state.mode;
      const style = {
        Лучи: state.mode === 'light',
        'Свет и цвет': state.mode === 'light' || combo,
        gridControls: grid,
        traceControls: traced || combo,
      };
      for (const [key, open] of Object.entries(style))
        (sectionDetails.get(key) || $(key)).open = open;
    }
    $('gridControls').classList.toggle('inactive', !grid);
    $('traceControls').classList.toggle('inactive', !traced && !combo);
    $('gridPro').classList.toggle('inactive', !grid);
    for (const [mode, tab] of modeTabs) {
      const active = mode === state.mode;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
    }
    $('modePanel').setAttribute('aria-labelledby', 'tab-' + state.mode);
    for (const key of ['gridSymbols', 'gridAlignTextRows', 'gridOrderedText'])
      rows.get(key).hidden = !text;
    rows.get('gridSolidThreshold').hidden = !state.gridSolidAreas;
    rows.get('gridRotation').hidden = text && state.gridAlignTextRows;
    svgButton.hidden = state.gridModule !== 'svg';
    for (const [key, macro] of Object.entries(P.macros)) $(key).value = macro.read(state);
    $('animationHint').textContent =
      'Скорость меняет темп и длину цикла. Полный цикл: ' +
      F.cycle(state).toFixed(1).replace('.', ',') +
      ' с.';
    for (const button of document.querySelectorAll('[data-corner]')) {
      const c = P.corners[Number(button.dataset.corner)];
      button.setAttribute('aria-pressed', String(state.originX === c[2] && state.originY === c[3]));
    }
    const kind = $('exportKind');
    kind.querySelector('[value="svg"]').disabled = !(grid || traced);
    if (!grid && !traced && kind.value === 'svg') kind.value = 'png';
    $('transparentRow').hidden = !['png', 'svg'].includes(kind.value);
    $('videoOptions').hidden = !['mp4', 'webm'].includes(kind.value);
    $('printOptions').hidden = !grid || kind.value !== 'svg';
    $('pngExport').textContent = 'Скачать ' + kind.value.toUpperCase() + ' ↗';
    $('deletePreset').hidden = !$('saved').value.startsWith('saved:');
    for (const k of ['gridModule', 'gridSymbols']) $(k).value = state[k];
    for (const k of ['gridAlignTextRows', 'gridOrderedText', 'gridSolidAreas'])
      $(k).checked = state[k];
    for (const k of ['baseColor', 'background', 'fps']) $(k).value = state[k];
    for (const k of ['widthPx', 'heightPx']) showNumeric($(k), k);
    $('transparent').checked = state.transparent;
    for (const [key, id] of colorFields)
      if (document.activeElement !== $(id)) $(id).value = state[key].toUpperCase();
    $('palette').replaceChildren(
      ...(state.mode === 'light' ? F.palette : F.inkPalette)(state).map(c => {
        const e = document.createElement('span');
        e.style.background = `rgb(${c.map(x => Math.round(x * 255)).join(',')})`;
        return e;
      })
    );
    $('play').textContent = state.animate ? 'Пауза' : 'Пуск';
    $('timeline').max = F.cycle(state);
    $('dimensions').textContent = `${state.widthPx} × ${state.heightPx}`;
    const o = $('origin');
    o.style.left = `${state.originX}%`;
    o.style.top = `${state.originY}%`;
    o.style.display =
      state.originX < 0 || state.originX > 100 || state.originY < 0 || state.originY > 100
        ? 'none'
        : '';
    dirty = true;
  }
  function sync() {
    for (const [key, els] of inputs) els.forEach(el => showNumeric(el, key));
    document.querySelector('.size-row').hidden = $('format').value !== 'custom';
    syncMeta();
  }
  function inferFormat() {
    const format = `${state.widthPx},${state.heightPx}`;
    const paper = Object.entries(printFormats).find(([, [w, h]]) => {
      const size = paperSize(w, h);
      return (
        state.gridPrintWidth === w &&
        state.gridPrintHeight === h &&
        state.widthPx === size.widthPx &&
        state.heightPx === size.heightPx
      );
    });
    $('format').value = paper
      ? 'print:' + paper[0]
      : [...$('format').options].some(o => o.value === format)
        ? format
        : 'custom';
  }
  function apply(s) {
    drafts.clear();
    state = F.clean(s);
    time = 0;
    inferFormat();
    sync();
    GridView.prepare(state).then(
      () => (dirty = true),
      e => status(errorText(e))
    );
  }
  for (const k of ['widthPx', 'heightPx']) bindNumeric($(k), k);
  const colorFields = [
    ['baseColor', 'hex'],
    ['background', 'backgroundHex'],
  ];
  for (const [key, id] of colorFields) {
    const swatch = $(key),
      input = $(id);
    swatch.oninput = () => {
      state[key] = swatch.value;
      input.value = state[key].toUpperCase();
      syncMeta();
    };
    const parse = () => {
      const raw = input.value.trim().replace(/^#/, '');
      if (!/^(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw)) return null;
      return '#' + (raw.length === 3 ? [...raw].map(c => c + c).join('') : raw).toLowerCase();
    };
    const update = () => {
      const hex = parse();
      if (hex) {
        state[key] = hex;
        syncMeta();
      }
    };
    input.oninput = () => {
      if (input.value.trim().replace(/^#/, '').length === 6) update();
    };
    input.onchange = () => {
      update();
      input.value = state[key].toUpperCase();
    };
    input.onblur = () => {
      input.value = state[key].toUpperCase();
    };
    input.onkeydown = e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        input.onchange();
        input.blur();
      }
    };
  }
  $('fps').oninput = () => {
    state = F.clean({ ...state, fps: Number($('fps').value) });
    syncMeta();
  };
  $('printRatio').onchange = () => {
    if ($('printRatio').checked) {
      setNumeric('gridPrintWidth', state.gridPrintWidth);
      sync();
    }
  };
  $('transparent').onchange = () => {
    state.transparent = $('transparent').checked;
    dirty = true;
  };
  const printFormats = {
    A4: [210, 297],
    A5: [148, 210],
    A6: [105, 148],
    DL: [220, 110],
    C5: [229, 162],
    Card: [90, 50],
    'Bag S': [240, 330],
    'Bag M': [320, 410],
  };
  for (const [name, [w, h]] of Object.entries(printFormats))
    $('format').add(
      new Option(
        ({ Card: 'Визитка', 'Bag S': 'Пакет S', 'Bag M': 'Пакет M' }[name] || name) +
          ' · ' +
          w +
          ' × ' +
          h +
          ' мм',
        'print:' + name
      )
    );
  function paperSize(w, h) {
    const ratio = Math.max(w, h) / Math.min(w, h),
      short = Math.floor(Math.min(1080, 3000 / ratio));
    return {
      widthPx: w <= h ? short : Math.round(short * ratio),
      heightPx: w <= h ? Math.round(short * ratio) : short,
    };
  }
  $('format').onchange = () => {
    const value = $('format').value;
    if (value === 'custom') {
      sync();
      return;
    }
    const paper = value.startsWith('print:') && printFormats[value.slice(6)];
    if (paper) {
      const [w, h] = paper;
      Object.assign(state, paperSize(w, h), { gridPrintWidth: w, gridPrintHeight: h });
    } else [state.widthPx, state.heightPx] = value.split(',').map(Number);
    sync();
  };
  function togglePlayback() {
    if (busy) return;
    state.animate = !state.animate;
    last = performance.now();
    syncMeta();
  }
  $('play').onclick = togglePlayback;
  document.addEventListener('keydown', e => {
    if (e.code !== 'Space' || e.ctrlKey || e.metaKey || e.altKey || busy) return;
    const target = e.target;
    if (
      target instanceof Element &&
      (target.closest('input,textarea,select,button') || target.isContentEditable)
    )
      return;
    e.preventDefault();
    if (!e.repeat) togglePlayback();
  });
  $('timeline').oninput = () => {
    state.animate = false;
    time = Number($('timeline').value);
    syncMeta();
  };
  $('reset').onclick = () => {
    apply(F.defaults);
    $('saved').value = 'builtin:daylight';
    syncMeta();
  };
  $('seedButton').onclick = () => {
    state.seed = (crypto.getRandomValues(new Uint32Array(1))[0] % 999999) + 1;
    sync();
  };
  const looks = {
    daylight: {},
    reference: { widthPx: 1632, heightPx: 1528, originX: 106, originY: -6 },
    blue: { baseColor: '#286dff' },
    violet: { baseColor: '#9536e8', spread: 70 },
    green: { baseColor: '#1da477' },
  };
  const handle = $('origin');
  handle.onpointerdown = e => {
    if (busy) return;
    handle.setPointerCapture(e.pointerId);
  };
  handle.onpointermove = e => {
    if (!handle.hasPointerCapture(e.pointerId)) return;
    const r = $('artboard').getBoundingClientRect();
    state.originX = Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100));
    state.originY = Math.max(0, Math.min(100, ((e.clientY - r.top) / r.height) * 100));
    state = P.aim(state);
    sync();
  };
  handle.onpointerup = e => handle.releasePointerCapture(e.pointerId);
  handle.onkeydown = e => {
    const axis = {
      ArrowLeft: ['originX', -1],
      ArrowRight: ['originX', 1],
      ArrowUp: ['originY', -1],
      ArrowDown: ['originY', 1],
    }[e.key];
    if (axis) {
      e.preventDefault();
      state = P.aim(
        F.clean({ ...state, [axis[0]]: state[axis[0]] + axis[1] * (e.shiftKey ? 5 : 1) })
      );
      sync();
    }
  };
  const storageKey = 'enko-light-studies-v1';
  let presets = {};
  try {
    const data = JSON.parse(localStorage.getItem(storageKey) || '{}');
    if (data && typeof data === 'object' && !Array.isArray(data))
      presets = Object.fromEntries(
        Object.entries(data)
          .filter(([k, v]) => k.length <= 80 && v && typeof v === 'object')
          .map(([k, v]) => [k, F.clean(v)])
      );
  } catch {}
  function savedList() {
    const selected = $('saved').value || 'builtin:daylight';
    const built = document.createElement('optgroup');
    built.label = 'Готовые образы';
    for (const [key, label] of [
      ['daylight', 'Солнечный'],
      ['reference', 'Солнечный · крупный план'],
      ['blue', 'Электрический синий'],
      ['violet', 'Фиолетовый'],
      ['green', 'Изумрудный'],
    ])
      built.append(new Option(label, 'builtin:' + key));
    const own = document.createElement('optgroup');
    own.label = 'Мои пресеты';
    Object.keys(presets).forEach(k => own.append(new Option(k, 'saved:' + k)));
    $('saved').replaceChildren(built, own);
    $('saved').value = selected;
  }
  function persist() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(presets));
      savedList();
      status('Пресеты сохранены в этом браузере.');
    } catch {
      status('Хранилище браузера недоступно. Скачайте настройки в JSON.');
    }
  }
  $('savePreset').onclick = () => {
    const name = $('presetName').value.trim() || 'Пресет ' + (Object.keys(presets).length + 1);
    Object.defineProperty(presets, name, {
      value: { ...state },
      enumerable: true,
      writable: true,
      configurable: true,
    });
    persist();
    $('saved').value = 'saved:' + name;
    syncMeta();
  };
  $('saved').onchange = () => {
    const value = $('saved').value;
    if (value.startsWith('saved:')) {
      const key = value.slice(6);
      if (Object.hasOwn(presets, key)) apply(presets[key]);
    } else {
      const key = value.slice(8);
      apply({ ...F.defaults, ...looks[key], mode: state.mode });
    }
  };
  $('deletePreset').onclick = () => {
    delete presets[$('saved').value.slice(6)];
    persist();
    $('saved').value = '';
    syncMeta();
  };
  savedList();
  $('json').onclick = () =>
    LightExport.save(
      new Blob(
        [JSON.stringify({ schema: 'enko-gpu-light', version: 1, settings: state }, null, 2)],
        { type: 'application/json' }
      ),
      `enko-light-${state.seed}.json`
    );
  $('import').onclick = () => $('file').click();
  $('file').onchange = async () => {
    try {
      const file = $('file').files[0];
      if (!file) return;
      if (file.size > 200000) throw Error('Файл пресета слишком большой.');
      const data = JSON.parse(await file.text());
      if (
        data &&
        data.schema === 'enko-gpu-light' &&
        data.version === 1 &&
        data.settings &&
        typeof data.settings === 'object'
      ) {
        apply(data.settings);
        status('Пресет загружен.');
      } else if (
        data &&
        !data.schema &&
        typeof data.symbols === 'string' &&
        Number.isFinite(data.gridSize)
      ) {
        apply(GridView.fromLegacy(data, state));
        status(
          'Настройки старой сетки загружены. Текущие лучи и цвета сохранены. При необходимости загрузите SVG-символ заново.'
        );
      } else throw Error('Выберите пресет студии света ENKO или прежнего генератора сетки.');
    } catch (e) {
      status(errorText(e));
    } finally {
      $('file').value = '';
    }
  };
  async function exporting(kind) {
    if (busy || !renderer) return;
    busy = true;
    const snapshot = { ...state },
      snapshotTime = time;
    abort = new AbortController();
    $('cancel').hidden = kind === 'png' || kind === 'svg';
    for (const e of document.querySelectorAll('button,input,select'))
      if (e.id !== 'cancel') e.disabled = true;
    let exp;
    try {
      await GridView.prepare(snapshot);
      status('Подготовка экспорта в полном разрешении…');
      exp = await new LightRenderer().init(
        document.createElement('canvas'),
        renderer.engine.backend
      );
      const movie = kind === 'mp4' ? LightExport.mp4Movie : LightExport.movie;
      let blob;
      if (kind === 'svg') {
        exp.render(
          snapshot,
          snapshotTime,
          snapshot.widthPx,
          snapshot.heightPx,
          snapshot.transparent
        );
        blob = new Blob(
          [
            snapshot.mode === 'traced'
              ? TracedRays.svg(snapshot, exp.tracePaths)
              : exp.gridView.svg(snapshot, exp.gridSamples),
          ],
          { type: 'image/svg+xml' }
        );
      } else
        blob =
          kind === 'png'
            ? await LightExport.png(exp, snapshot, snapshotTime)
            : await movie(
                exp,
                snapshot,
                p => status(`Расчёт анимации · ${Math.round(p * 100)}%`),
                abort.signal
              );
      LightExport.save(
        blob,
        `enko-light-${snapshot.widthPx}x${snapshot.heightPx}-${snapshot.seed}.${kind}`
      );
      status(`${kind.toUpperCase()} сохранён · ${snapshot.widthPx} × ${snapshot.heightPx}`);
    } catch (e) {
      status(e.name === 'AbortError' ? 'Экспорт отменён.' : errorText(e));
    } finally {
      exp?.destroy();
      busy = false;
      last = performance.now();
      $('cancel').hidden = true;
      for (const e of document.querySelectorAll('button,input,select')) e.disabled = false;
      dirty = true;
    }
  }
  $('png').onclick = () => {
    $('exportControls').open = true;
    $('exportControls').scrollIntoView({ block: 'nearest' });
    $('exportKind').focus();
  };
  $('exportKind').onchange = syncMeta;
  $('pngExport').onclick = () => exporting($('exportKind').value);
  $('cancel').onclick = () => abort?.abort();
  function fit() {
    const box = document.querySelector('.stage').getBoundingClientRect(),
      ratio = state.widthPx / state.heightPx;
    const w = Math.max(1, Math.min(box.width, Math.max(1, box.height - 60) * ratio)),
      h = w / ratio;
    $('artboard').style.width = w + 'px';
    $('artboard').style.height = h + 'px';
    const scale = Math.min(window.devicePixelRatio || 1, 1.5, 1440 / w);
    return [Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale))];
  }
  new ResizeObserver(() => (dirty = true)).observe(document.querySelector('.stage'));
  try {
    await document.fonts.load('500 64px "ENKO Unios"');
  } catch {
    status('Шрифт символов недоступен. Используется запасной шрифт.');
  }
  sync();
  try {
    renderer = await new LightRenderer().init($('preview'));
    status('Готово. Выберите направление света и настройте изображение.');
  } catch (e) {
    status('Ошибка отрисовки: ' + errorText(e));
    $('png').disabled = $('pngExport').disabled = true;
    return;
  }
  function frame(now) {
    if (!busy) {
      if (state.animate) time += (now - (last || now)) / 1000;
      // Keep the loop phase when speed or duration changes the cycle length.
      const cycle = F.cycle(state);
      if (lastCycle && cycle !== lastCycle) time *= cycle / lastCycle;
      lastCycle = cycle;
      time %= cycle;
      if (dirty || state.animate) {
        try {
          const [w, h] = fit();
          renderer.render(state, time, w, h, state.transparent);
          showOutput();
          $('timeline').value = time;
          $('time').textContent = time.toFixed(2).replace('.', ',') + ' с';
          dirty = false;
        } catch (e) {
          state.animate = false;
          status(errorText(e));
        }
      }
    }
    last = now;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  // Explicit inspection surface, also useful to a future vector renderer.
  window.LightStudio = {
    get state() {
      return { ...state };
    },
    get time() {
      return time;
    },
    get renderer() {
      return renderer;
    },
    setState: apply,
    renderAt(t) {
      time = t;
      state.animate = false;
      const [w, h] = fit();
      renderer.render(state, t, w, h, state.transparent);
      showOutput();
      sync();
    },
    rays: () => F.rays(state),
    animatedRays: () => F.motion(state, time).descriptors,
  };
})();
