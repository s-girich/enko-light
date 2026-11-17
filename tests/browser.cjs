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
