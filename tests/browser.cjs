// Headless browser smoke test. Needs Playwright (`npm i -D playwright` outside the app's runtime)
// and Chrome. Env: CHROME_PATH (default: macOS Chrome), OUT_DIR (default: tests/output, git-ignored).
const { chromium } = require('playwright');
const path = require('node:path');
const fs = require('node:fs');

const chrome =
  process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const out = process.env.OUT_DIR || path.resolve(__dirname, 'output');
const modes = ['light', 'grid', 'traced', 'combo'];

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({
    executablePath: chrome,
    headless: true,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text());
  });

  await page.goto('file://' + path.resolve(__dirname, '../index.html') + '?backend=webgl2');
  await page.waitForFunction(() => window.LightStudio, { timeout: 30000 });

  for (const mode of modes) {
    await page.click('#tab-' + mode);
    await page.evaluate(() => LightStudio.renderAt(0));
    await page.screenshot({ path: path.join(out, mode + '.png') });
  }
  await page.evaluate(() => {
    const studio = window.LightStudio;
    const cycle = LightField.cycle(studio.state);
    // Allow local highlights to merge, but catch a full-frame flash near the seam.
    const sample = document.createElement('canvas');
    sample.width = 120;
    sample.height = 68;
    const ctx = sample.getContext('2d', { willReadFrequently: true });
    const light = { ...studio.state, mode: 'light', animate: false };
    const levels = Array.from({ length: 24 }, (_, i) => {
      studio.renderer.render(light, cycle * i / 24, 480, 272, false);
      ctx.drawImage(studio.renderer.outputCanvas, 0, 0, sample.width, sample.height);
      const pixels = ctx.getImageData(0, 0, sample.width, sample.height).data;
      let sum = 0;
      for (let j = 0; j < pixels.length; j += 4)
        sum += 0.2126 * pixels[j] + 0.7152 * pixels[j + 1] + 0.0722 * pixels[j + 2];
      return sum / (sample.width * sample.height);
    });
    if (Math.max(...levels) / Math.min(...levels) > 1.2) throw new Error('Light exposure pulse');
    function frame(t) {
      studio.renderAt(t);
      const paths = studio.renderer.tracePaths;
      if (!paths.length || paths.some(p => !Number.isFinite(p.width + p.opacity)))
        throw new Error('Empty or invalid animated strokes');
      return JSON.stringify(paths);
    }
    const combo = frame(0);
    studio.setState({ ...studio.state, mode: 'traced', animate: false });
    if (frame(0) !== combo || frame(cycle) !== combo) throw new Error('Stroke loop mismatch');
    const middle = frame(cycle * 0.37);
    if (middle === combo) throw new Error('Frozen stroke animation');
    frame(cycle * 0.91);
    if (frame(cycle * 0.37) !== middle) throw new Error('Non-deterministic seek');
  });
  console.log(
    await page.evaluate(() => ({
      status: document.getElementById('status').textContent,
      backend: LightStudio.renderer.engine.backend,
      canvas: [document.querySelector('canvas').width, document.querySelector('canvas').height],
    }))
  );
  console.log({ errors });
  await browser.close();
  if (errors.length) process.exitCode = 1;
})();
