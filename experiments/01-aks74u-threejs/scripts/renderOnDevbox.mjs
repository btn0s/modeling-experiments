#!/usr/bin/env node
/**
 * Builds the Vite bundle locally (zero browser on MacBook) and renders deterministic
 * Three.js WebGL inspection frames on `devbox` under `~/bin/devbox-lock`, always
 * closing headless Chrome and releasing `devbox-lock` cleanly.
 */
import { execFileSync, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const presetArg = process.argv[2] || 'after_final';
const outDir = path.resolve('renders', presetArg);
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync('public', { recursive: true });
if (fs.existsSync('reference.jpg') && !fs.existsSync('public/reference.jpg')) {
  fs.copyFileSync('reference.jpg', 'public/reference.jpg');
}

const STUDIO_BG = '#16191e';
const CLAY_BG = '#181b20';
const GAME_BG = '#1c242e';

const PRESETS = {
  baseline: [
    // Exact 2000x1721 native aspect matching reference.jpg for pixel-accurate Before/After comparison!
    { name: 'before_reference.jpg', w: 2000, h: 1721, cfg: { pass: 5, detailLevel: 'high', clay: false, lighting: 'studio', view: 'reference', hideUi: true, bg: STUDIO_BG } },
    { name: 'before_clay.jpg', w: 2000, h: 1721, cfg: { pass: 5, detailLevel: 'high', clay: true, lighting: 'studio', view: 'reference', hideUi: true, bg: CLAY_BG } },
    { name: 'before_quarter.jpg', w: 1400, h: 1000, cfg: { pass: 5, detailLevel: 'high', clay: false, lighting: 'studio', view: 'quarter', hideUi: true, bg: STUDIO_BG } },
    { name: 'before_grip.jpg', w: 1200, h: 900, cfg: { pass: 5, detailLevel: 'high', clay: true, lighting: 'studio', view: 'closeup_grip', hideUi: true, bg: CLAY_BG } },
    { name: 'before_handguard.jpg', w: 1200, h: 900, cfg: { pass: 5, detailLevel: 'high', clay: true, lighting: 'studio', view: 'closeup_handguard', hideUi: true, bg: CLAY_BG } },
    { name: 'before_stock.jpg', w: 1200, h: 900, cfg: { pass: 5, detailLevel: 'high', clay: true, lighting: 'studio', view: 'closeup_stock', hideUi: true, bg: CLAY_BG } },
    { name: 'before_optic.jpg', w: 1200, h: 900, cfg: { pass: 5, detailLevel: 'high', clay: true, lighting: 'studio', view: 'closeup_optic', hideUi: true, bg: CLAY_BG } },
  ],

  after_gray: [
    { name: 'gray_reference.jpg', w: 2000, h: 1721, cfg: { pass: 3, detailLevel: 'high', clay: true, lighting: 'studio', view: 'reference', hideUi: true, bg: CLAY_BG } },
    { name: 'gray_quarter.jpg', w: 1400, h: 1000, cfg: { pass: 3, detailLevel: 'high', clay: true, lighting: 'studio', view: 'quarter', hideUi: true, bg: CLAY_BG } },
    { name: 'gray_left.jpg', w: 1400, h: 1000, cfg: { pass: 3, detailLevel: 'high', clay: true, lighting: 'studio', view: 'left', hideUi: true, bg: CLAY_BG } },
    { name: 'gray_grip.jpg', w: 1200, h: 900, cfg: { pass: 3, detailLevel: 'high', clay: true, lighting: 'studio', view: 'closeup_grip', hideUi: true, bg: CLAY_BG } },
    { name: 'gray_grip_oblique.jpg', w: 1200, h: 900, cfg: { pass: 3, detailLevel: 'high', clay: true, lighting: 'studio', view: 'closeup_grip_oblique', hideUi: true, bg: CLAY_BG } },
    { name: 'gray_handguard.jpg', w: 1200, h: 900, cfg: { pass: 3, detailLevel: 'high', clay: true, lighting: 'studio', view: 'closeup_handguard', hideUi: true, bg: CLAY_BG } },
    { name: 'gray_handguard_oblique.jpg', w: 1200, h: 900, cfg: { pass: 3, detailLevel: 'high', clay: true, lighting: 'studio', view: 'closeup_handguard_oblique', hideUi: true, bg: CLAY_BG } },
    { name: 'gray_stock.jpg', w: 1200, h: 900, cfg: { pass: 3, detailLevel: 'high', clay: true, lighting: 'studio', view: 'closeup_stock', hideUi: true, bg: CLAY_BG } },
    { name: 'gray_optic.jpg', w: 1200, h: 900, cfg: { pass: 3, detailLevel: 'high', clay: true, lighting: 'studio', view: 'closeup_optic', hideUi: true, bg: CLAY_BG } },
  ],

  after_final: [
    // Exact matched 2000x1721 comparison frames (identical camera, lighting, exposure & framing to baseline!)
    { name: 'after_reference.jpg', w: 2000, h: 1721, cfg: { pass: 5, detailLevel: 'high', clay: false, lighting: 'studio', view: 'reference', hideUi: true, bg: STUDIO_BG } },
    { name: 'after_clay.jpg', w: 2000, h: 1721, cfg: { pass: 5, detailLevel: 'high', clay: true, lighting: 'studio', view: 'reference', hideUi: true, bg: CLAY_BG } },
    { name: 'pass1_reference.jpg', w: 2000, h: 1721, cfg: { pass: 1, detailLevel: 'high', clay: true, lighting: 'studio', view: 'reference', hideUi: true, bg: CLAY_BG } },
    { name: 'final_quarter_studio.jpg', w: 1400, h: 1000, cfg: { pass: 5, detailLevel: 'high', clay: false, lighting: 'studio', view: 'quarter', hideUi: true, bg: STUDIO_BG } },
    { name: 'final_quarter_game.jpg', w: 1400, h: 1000, cfg: { pass: 5, detailLevel: 'high', clay: false, lighting: 'game', view: 'quarter', hideUi: true, bg: GAME_BG } },
    { name: 'final_right.jpg', w: 1400, h: 1000, cfg: { pass: 5, detailLevel: 'high', clay: false, lighting: 'studio', view: 'right', hideUi: true, bg: STUDIO_BG } },
    { name: 'final_left.jpg', w: 1400, h: 1000, cfg: { pass: 5, detailLevel: 'high', clay: false, lighting: 'studio', view: 'left', hideUi: true, bg: STUDIO_BG } },
    { name: 'final_top.jpg', w: 1400, h: 1000, cfg: { pass: 5, detailLevel: 'high', clay: false, lighting: 'studio', view: 'top', hideUi: true, bg: STUDIO_BG } },
    { name: 'final_fps.jpg', w: 1400, h: 1000, cfg: { pass: 5, detailLevel: 'high', clay: false, lighting: 'studio', view: 'fps', hideUi: true, bg: STUDIO_BG } },
    { name: 'final_exploded.jpg', w: 1400, h: 1000, cfg: { pass: 5, detailLevel: 'high', clay: false, exploded: true, lighting: 'studio', view: 'quarter', hideUi: true, bg: STUDIO_BG } },
    { name: 'final_lod1.jpg', w: 1400, h: 1000, cfg: { pass: 5, detailLevel: 'lod1', clay: false, lighting: 'studio', view: 'quarter', hideUi: true, bg: STUDIO_BG } },
    { name: 'final_collision.jpg', w: 1400, h: 1000, cfg: { pass: 5, detailLevel: 'collision', clay: false, lighting: 'studio', view: 'quarter', hideUi: true, bg: STUDIO_BG } },
    { name: 'final_viewer_ui.jpg', w: 1400, h: 1000, cfg: { pass: 5, detailLevel: 'high', clay: false, lighting: 'studio', view: 'quarter', hideUi: false, bg: STUDIO_BG } },
    { name: 'final_fps_ui.jpg', w: 1600, h: 1000, cfg: { pass: 5, detailLevel: 'high', clay: false, lighting: 'studio', view: 'fps', hideUi: false, bg: STUDIO_BG } },
    // Matched closeups (Textured & Clay)
    { name: 'after_grip.jpg', w: 1200, h: 900, cfg: { pass: 5, detailLevel: 'high', clay: false, lighting: 'studio', view: 'closeup_grip', hideUi: true, bg: STUDIO_BG } },
    { name: 'after_handguard.jpg', w: 1200, h: 900, cfg: { pass: 5, detailLevel: 'high', clay: false, lighting: 'studio', view: 'closeup_handguard', hideUi: true, bg: STUDIO_BG } },
    { name: 'after_stock.jpg', w: 1200, h: 900, cfg: { pass: 5, detailLevel: 'high', clay: false, lighting: 'studio', view: 'closeup_stock', hideUi: true, bg: STUDIO_BG } },
    { name: 'after_optic.jpg', w: 1200, h: 900, cfg: { pass: 5, detailLevel: 'high', clay: false, lighting: 'studio', view: 'closeup_optic', hideUi: true, bg: STUDIO_BG } },
  ],
};

const shots = PRESETS[presetArg];
if (!shots) throw new Error(`Unknown preset: ${presetArg}`);

console.log(`[renderOnDevbox] Building Vite static bundle...`);
execSync('npx vite build', { stdio: 'inherit' });

const remoteDir = '/tmp/thr_e8yqdf7pzt_render';
const remoteRunner = `
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const pwPath = process.env.PLAYWRIGHT_CORE_ENTRY || path.join(os.homedir(), '.kiln/runner/node_modules/playwright-core/index.mjs');
const { chromium } = await import(pathToFileURL(pwPath).href);

const distDir = '${remoteDir}/dist';
const outDir = '${remoteDir}/out';
fs.mkdirSync(outDir, { recursive: true });

const mime = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.glb': 'model/gltf-binary',
};

const server = http.createServer((req, res) => {
  const urlPath = req.url.split('?')[0];
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\\/+/, '');
  const full = path.join(distDir, rel);
  if (!fs.existsSync(full)) { res.writeHead(404); res.end('Not found'); return; }
  res.writeHead(200, { 'Content-Type': mime[path.extname(full)] || 'application/octet-stream' });
  fs.createReadStream(full).pipe(res);
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist'],
});

try {
  const page = await browser.newPage({ viewport: { width: 2000, height: 1721 }, deviceScaleFactor: 1 });
  await page.goto(\`http://127.0.0.1:\${port}/index.html\`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__WEAPON_VIEWER__));
  await page.waitForTimeout(350);

  const shots = ${JSON.stringify(shots)};
  const results = [];
  for (const s of shots) {
    await page.setViewportSize({ width: s.w || 1400, height: s.h || 1000 });
    await page.waitForTimeout(40);
    const stats = await page.evaluate((cfg) => window.__WEAPON_VIEWER__.configure(cfg), s.cfg);
    await page.waitForTimeout(260);
    await page.evaluate((cfg) => window.__WEAPON_VIEWER__.configure(cfg), s.cfg);
    await page.waitForTimeout(70);
    const renderCalls = await page.evaluate(() => window.__WEAPON_VIEWER__.getRenderCalls());
    await page.screenshot({ path: path.join(outDir, s.name), type: 'jpeg', quality: 92 });
    results.push({ shot: s.name, ...stats, renderCalls });
  }
  console.log(JSON.stringify(results, null, 2));
} finally {
  await browser.close();
  server.close();
}
`;

fs.writeFileSync('dist/_runner.mjs', remoteRunner);

console.log(`[renderOnDevbox] Syncing dist to devbox:${remoteDir} and rendering ${shots.length} frames...`);
execSync(`ssh -o BatchMode=yes devbox "rm -rf ${remoteDir} && mkdir -p ${remoteDir}/dist ${remoteDir}/out"`, { stdio: 'inherit' });
execSync(`scp -q -r dist/* devbox:${remoteDir}/dist/`, { stdio: 'inherit' });

const remoteCmd = `
owner="thr_e8yqdf7pzt:render"
~/bin/devbox-lock queue "$owner" run
cleanup() { ~/bin/devbox-lock drop "$owner" >/dev/null 2>&1 || true; }
trap cleanup EXIT INT TERM
"$HOME/.volta/bin/node" ${remoteDir}/dist/_runner.mjs
`;

const statsOut = execFileSync('ssh', ['-o', 'BatchMode=yes', 'devbox', remoteCmd], { encoding: 'utf8' });
console.log(statsOut);

execSync(`scp -q devbox:${remoteDir}/out/*.jpg ${outDir}/`, { stdio: 'inherit' });
console.log(`[renderOnDevbox] Saved ${shots.length} renders to ${outDir}`);
