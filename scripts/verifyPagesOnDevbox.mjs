#!/usr/bin/env node
/**
 * Syncs `_site/` to `devbox` and renders 1440x900 headless Chrome screenshots
 * (WebGL + WebGPU Metal ANGLE) of all 4 routes under `~/bin/devbox-lock`,
 * asserting 0 HTTP >=400 responses and 0 uncaught page errors.
 */
import { execFileSync, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE_DIR = path.join(ROOT, '_site');
const OUT_DIR = process.argv[2] ? path.resolve(process.argv[2]) : path.join(ROOT, '_site_verify');

if (!fs.existsSync(path.join(SITE_DIR, 'index.html'))) {
  throw new Error('Missing _site/index.html — run `npm run build:strict` first.');
}
fs.mkdirSync(OUT_DIR, { recursive: true });

const remoteDir = '/tmp/modeling_experiments_pages_verify';

const remoteRunner = `
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const pwPath = process.env.PLAYWRIGHT_CORE_ENTRY || path.join(os.homedir(), '.kiln/runner/node_modules/playwright-core/index.mjs');
const { chromium } = await import(pathToFileURL(pwPath).href);

const siteDir = '${remoteDir}/site';
const outDir = '${remoteDir}/out';
fs.mkdirSync(outDir, { recursive: true });

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.glb': 'model/gltf-binary',
  '.hdr': 'application/octet-stream',
};

const httpErrors = [];

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(req.url.split('?')[0]);
  let rel = urlPath.replace(/^\\/+/, '');
  let full = path.join(siteDir, rel);
  if (urlPath.endsWith('/')) {
    full = path.join(siteDir, rel, 'index.html');
  } else if (fs.existsSync(full) && fs.statSync(full).isDirectory()) {
    res.writeHead(301, { Location: urlPath + '/' });
    res.end();
    return;
  }
  if (!fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    httpErrors.push({ method: req.method, url: req.url, status: 404 });
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': mime[path.extname(full).toLowerCase()] || 'application/octet-stream' });
  fs.createReadStream(full).pipe(res);
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: [
    '--use-angle=metal',
    '--enable-webgl',
    '--enable-unsafe-webgpu',
    '--ignore-gpu-blocklist',
  ],
});

const pageErrors = [];
const failedResponses = [];
const routeSummaries = [];

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const page = await context.newPage();

  page.on('pageerror', (err) => {
    pageErrors.push({ url: page.url(), message: String(err?.stack || err) });
  });
  page.on('response', (resp) => {
    if (resp.status() >= 400) {
      failedResponses.push({ url: resp.url(), status: resp.status() });
    }
  });

  // 1. Root Hub (/)
  await page.goto(\`http://127.0.0.1:\${port}/\`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => {
    const imgs = Array.from(document.images);
    return imgs.length >= 11 && imgs.every((img) => {
      if (img.loading === 'lazy') img.loading = 'eager';
      return img.complete && img.naturalWidth > 0;
    });
  }, { timeout: 10000 });
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(outDir, '00_hub_viewport.png') });
  await page.screenshot({ path: path.join(outDir, '00_hub_full.png'), fullPage: true });
  const hubCheck = await page.evaluate(() => ({
    cards: document.querySelectorAll('.exp-card').length,
    findings: document.querySelectorAll('.finding-card').length,
    brokenImages: Array.from(document.images).filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.src),
  }));
  routeSummaries.push({ route: '/', ...hubCheck });

  // 2. Experiment 01 (/01-aks74u-threejs/)
  await page.goto(\`http://127.0.0.1:\${port}/01-aks74u-threejs/\`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__WEAPON_VIEWER__) && document.getElementById('stat-tris')?.textContent !== '—', { timeout: 15000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(outDir, '01_aks74u_threejs.png') });
  const exp01Check = await page.evaluate(() => ({
    backHref: document.querySelector('.back-link')?.getAttribute('href'),
    tris: document.getElementById('stat-tris')?.textContent,
  }));
  routeSummaries.push({ route: '/01-aks74u-threejs/', ...exp01Check });

  // 3. Experiment 02 (/02-orange-concept-coupe/)
  await page.goto(\`http://127.0.0.1:\${port}/02-orange-concept-coupe/\`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__COUPE_VIEWER__?.ready), { timeout: 15000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(outDir, '02_orange_concept_coupe.png') });
  const exp02Check = await page.evaluate(() => ({
    stats: window.__COUPE_VIEWER__?.getStats?.() || null,
  }));
  routeSummaries.push({ route: '/02-orange-concept-coupe/', ...exp02Check });

  // 4. Experiment 03 (/03-aks74u-blender/)
  await page.goto(\`http://127.0.0.1:\${port}/03-aks74u-blender/\`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => {
    const splash = document.getElementById('splash');
    const err = document.getElementById('error');
    const marked = performance.getEntriesByName('viewer-ready').length > 0;
    return marked || !splash || splash.classList.contains('ready') || (err && !err.hidden);
  }, { timeout: 25000 });
  await page.waitForTimeout(950);
  await page.screenshot({ path: path.join(outDir, '03_aks74u_blender.png') });
  const exp03Check = await page.evaluate(() => {
    const splash = document.getElementById('splash');
    return {
      backHref: document.querySelector('.back-nav')?.getAttribute('href'),
      viewerReady: performance.getEntriesByName('viewer-ready').length > 0 || !splash || splash.classList.contains('ready'),
      errorHidden: document.getElementById('error')?.hidden ?? true,
    };
  });
  routeSummaries.push({ route: '/03-aks74u-blender/', ...exp03Check });

  const report = { routeSummaries, httpErrors, failedResponses, pageErrors };
  console.log(JSON.stringify(report, null, 2));

  if (httpErrors.length > 0 || failedResponses.length > 0 || pageErrors.length > 0 || !exp03Check.viewerReady || !exp03Check.errorHidden) {
    process.exitCode = 1;
  }
} finally {
  await browser.close();
  server.close();
}
`;

console.log('[verifyPagesOnDevbox] Syncing _site/ to devbox via tar-over-ssh...');
execSync(`ssh -o BatchMode=yes devbox "rm -rf ${remoteDir} && mkdir -p ${remoteDir}/site ${remoteDir}/out"`, { stdio: 'inherit' });
execSync(`tar -cf - -C ${ JSON.stringify(SITE_DIR) } . | ssh -o BatchMode=yes devbox "tar -xf - -C ${remoteDir}/site"`, { stdio: 'inherit' });

const runnerTmp = path.join(OUT_DIR, '_verify_runner.mjs');
fs.writeFileSync(runnerTmp, remoteRunner);
execSync(`scp -q ${JSON.stringify(runnerTmp)} devbox:${remoteDir}/_verify_runner.mjs`, { stdio: 'inherit' });
fs.rmSync(runnerTmp, { force: true });

console.log('[verifyPagesOnDevbox] Acquiring ~/bin/devbox-lock and rendering all 4 routes...');
const remoteCmd = `
owner="thr_e8yqdf7pzt:pages_verify"
~/bin/devbox-lock queue "$owner" run
cleanup() { ~/bin/devbox-lock drop "$owner" >/dev/null 2>&1 || true; }
trap cleanup EXIT INT TERM
"$HOME/.volta/bin/node" ${remoteDir}/_verify_runner.mjs
`;

const outJson = execFileSync('ssh', ['-o', 'BatchMode=yes', 'devbox', remoteCmd], { encoding: 'utf8' });
console.log(outJson);

execSync(`scp -q "devbox:${remoteDir}/out/*.png" ${JSON.stringify(OUT_DIR)}/`, { stdio: 'inherit' });
execSync(`ssh -o BatchMode=yes devbox "rm -rf ${remoteDir}"`, { stdio: 'inherit' });
console.log(`[verifyPagesOnDevbox] Saved route verification screenshots to ${OUT_DIR}`);
