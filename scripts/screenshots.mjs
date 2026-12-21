// Capturas de la mesa 3D en una partida de práctica contra bots.
// Uso: node scripts/screenshots.mjs [url] [carpeta]
import { chromium, devices } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const URL = process.argv[2] || 'http://localhost:8000/';
const OUT = process.argv[3] || 'screenshots';
mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const report = [];

async function run(name, contextOpts) {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const context = await browser.newContext(contextOpts);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.fill('#inp-name', 'Prueba');
  await page.evaluate('startPracticeGame(2)');
  await sleep(3000);
  if (await page.evaluate("S.phase === 'lobby'")) {
    await page.evaluate('if (S.isHost && !S.isReady) toggleReady()');
    await sleep(1000);
    await page.evaluate('startGame()');
  }
  await page.waitForFunction("S.phase === 'playing'", null, { timeout: 30000 });
  await page.waitForSelector('.game-table.table-3d canvas.table3d-canvas', { timeout: 15000 }).catch(() => {});
  await sleep(2500);
  const info = await page.evaluate(`({
    webgl: !!document.querySelector('.game-table.table-3d canvas.table3d-canvas'),
    active: window.Table3D && Table3D.isActive(),
    label: document.getElementById('table3d-label') && document.getElementById('table3d-label').textContent,
    viewport: innerWidth + 'x' + innerHeight + ' @' + devicePixelRatio,
  })`);
  await page.screenshot({ path: `${OUT}/${name}-1-partida.png` });

  // Frames por segundo durante una animación de cubilete (mezclar)
  const fps = await page.evaluate(`new Promise((resolve) => {
    if (window.Table3D && Table3D.isActive()) syncTable3D({ rollMine: true });
    let n = 0; const t0 = performance.now();
    (function f() { n++; if (performance.now() - t0 < 1000) requestAnimationFrame(f); else resolve(n); })();
  })`);
  await sleep(1500);

  // Jugar hasta la revelación: apostar y dudar cuando toque
  const t0 = Date.now();
  let revealed = false;
  while (Date.now() - t0 < 60000) {
    await page.evaluate(`if (S.phase==='playing' && S.currentPid===S.playerId) {
      if (S.currentBid) { S._lastChallengeAt=0; S._lastDudoAt=0; sendDudo(); } else { S.bidQty=1; S.bidFace=3; sendBid(); }
    }`).catch(() => {});
    if (await page.evaluate("S.phase === 'reveal'").catch(() => false)) { revealed = true; break; }
    await sleep(400);
  }
  if (revealed) {
    await sleep(1200);
    await page.screenshot({ path: `${OUT}/${name}-2-revelacion.png` });
  }

  // Misma vista en 2D para comparar
  await page.waitForFunction("S.phase === 'playing'", null, { timeout: 30000 }).catch(() => {});
  await sleep(1500);
  await page.screenshot({ path: `${OUT}/${name}-3-siguiente-ronda.png` });
  if (await page.evaluate('!!(window.Table3D && Table3D.isActive())')) {
    await page.evaluate('toggleTable3D()');
    await sleep(800);
    await page.screenshot({ path: `${OUT}/${name}-4-vista-2d.png` });
  }

  report.push({ name, ...info, fpsDuranteAnimacion: fps, llegoARevelacion: revealed, errores: errors });
  await browser.close();
}

await run('escritorio', { viewport: { width: 1280, height: 800 } });
await run('movil', { ...devices['iPhone 13'], defaultBrowserType: undefined });
await run('movil-horizontal', { ...devices['iPhone 13 landscape'], defaultBrowserType: undefined });
writeFileSync(`${OUT}/informe.json`, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
