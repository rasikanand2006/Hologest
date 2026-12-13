// Smoke test: builds nothing, serves dist/ with `vite preview`, opens it in headless Chrome with a
// FAKE camera (Chrome's built-in test pattern, no hand in it), presses Start and checks that the
// tracker loads and the frame loop runs. Saves screenshots of every tab.
// This proves the app starts and runs; it is NOT a measurement (there is no hand in the fake video).
//
// Usage: npm run build && node scripts/smoke.mjs [path-to-chrome]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const shots = join(root, '..', 'results', 'screenshots');
mkdirSync(shots, { recursive: true });
const chrome = process.argv[2] ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const server = await preview({ root, preview: { port: 4173, strictPort: true } });
const url = 'http://localhost:4173/';
const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: true,
  args: [
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--enable-unsafe-swiftshader',
    '--window-size=1400,850',
  ],
  defaultViewport: { width: 1400, height: 850 },
});

const errors = [];
let ok = false;
try {
  const page = await browser.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url, { waitUntil: 'networkidle0' });
  await page.screenshot({ path: join(shots, 'app_start.png') });

  await page.click('#startBtn');
  await page.waitForFunction(() => document.querySelector('#start').hidden, { timeout: 90000 });
  await new Promise((r) => setTimeout(r, 4000));

  // run the logger for 5 s, the same way the Measure tab does
  await page.evaluate(() => window.hologest.logger.start({ config: 'smoke' }));
  await new Promise((r) => setTimeout(r, 5000));
  const info = await page.evaluate(() => {
    const app = window.hologest;
    const n = app.logger.stop();
    const rows = app.logger.rows;
    const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
    return {
      frames: n,
      fps: app.pipeline.fps,
      cfg: app.pipeline.cfg,
      status: document.querySelector('#status').textContent,
      handSeen: rows.some((r) => r.hand),
      medianDetectMs: rows.length ? med(rows.map((r) => r.t_detect_end - r.t_callback)) : null,
      medianPipelineMs: rows.length ? med(rows.map((r) => r.t_render - r.t_callback)) : null,
    };
  });
  await page.screenshot({ path: join(shots, 'app_play.png') });
  for (const [i, name] of [[1, 'measure'], [2, 'record'], [3, 'study']]) {
    await page.click(`#tabs button:nth-child(${i + 1})`);
    await new Promise((r) => setTimeout(r, 800));
    await page.screenshot({ path: join(shots, `app_${name}.png`) });
  }
  console.log(JSON.stringify(info, null, 2));
  writeFileSync(join(root, '..', 'results', 'smoke_test.json'), JSON.stringify({ date: new Date().toISOString(), note: 'Headless Chrome, fake camera (no hand), software WebGL. Proves the app runs; not a performance result.', ...info, errors }, null, 2));
  ok = info.frames > 20 && errors.length === 0;
} catch (e) {
  console.error(e);
} finally {
  if (errors.length) console.log('Console errors:\n' + errors.join('\n'));
  await browser.close();
  server.httpServer.close();
}
console.log(ok ? 'SMOKE TEST PASSED' : 'SMOKE TEST FAILED');
process.exit(ok ? 0 : 1);
