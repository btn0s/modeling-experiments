import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, '_site');
const MAX_CF_PAGES_BYTES = 25 * 1024 * 1024; // 25 MiB (26,214,400 bytes) hard limit
const requireAll = process.argv.includes('--require-all');
const skip02Viewer = process.argv.includes('--skip-02-viewer');

function run(cmd, cwd) {
  console.log(`\n> (${path.relative(ROOT, cwd) || '.'}) ${cmd}`);
  execSync(cmd, { cwd, stdio: 'inherit' });
}

function ensureInstalled(pkgDir) {
  if (!fs.existsSync(path.join(pkgDir, 'node_modules'))) {
    const hasNpmLock = fs.existsSync(path.join(pkgDir, 'package-lock.json'));
    run(hasNpmLock ? 'npm ci --prefer-offline' : 'npm install --prefer-offline', pkgDir);
  }
}

function copyFile(srcRel, dstRel) {
  const src = path.join(ROOT, srcRel);
  const dst = path.join(OUT, dstRel);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing required source file: ${srcRel}`);
  }
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
}

function copyDir(srcRel, dstRel) {
  const src = path.join(ROOT, srcRel);
  const dst = path.join(OUT, dstRel);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing required source directory: ${srcRel}`);
  }
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.cpSync(src, dst, { recursive: true });
}

function injectStandaloneBoardTheme(htmlPath, backHref, titleText) {
  if (!fs.existsSync(htmlPath)) return;
  let html = fs.readFileSync(htmlPath, 'utf8');
  const snippet = `<style>
  :root {
    color-scheme: dark;
    --foreground: #eef1f6;
    --muted-foreground: #98a1b0;
    --border: rgba(255, 255, 255, 0.12);
  }
  html, body {
    background: #111317 !important;
    color: #eef1f6 !important;
  }
  body {
    max-width: 1180px;
    margin: 0 auto !important;
    padding: 18px 20px 36px !important;
  }
  .pages-board-nav {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    padding-bottom: 12px;
    margin-bottom: 16px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.1);
    font: 500 12px/1.3 -apple-system, BlinkMacSystemFont, "Inter", system-ui, sans-serif;
  }
  .pages-board-nav a {
    color: #98a1b0;
    text-decoration: none;
  }
  .pages-board-nav a:hover {
    color: #eef1f6;
  }
  .pages-board-nav span {
    color: #eef1f6;
    font-weight: 600;
  }
</style>`;
  const navBar = `<div class="pages-board-nav"><a href="${backHref}">← Back to 3D Viewer</a><span>${titleText}</span><a href="/">All Experiments</a></div>`;
  if (html.includes('</head>')) {
    html = html.replace('</head>', `${snippet}\n</head>`);
  } else {
    html = `${snippet}\n${html}`;
  }
  if (html.includes('<body>')) {
    html = html.replace('<body>', `<body>\n${navBar}`);
  } else {
    html = `${navBar}\n${html}`;
  }
  fs.writeFileSync(htmlPath, html);
}

console.log('=== Building Cloudflare Pages site into _site/ ===');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'assets'), { recursive: true });

// Minimal valid 1x1 transparent ICO so /favicon.ico requests return 200 OK across all subpaths
const MINIMAL_ICO_B64 =
  'AAABAAEAAQEAAAEAIAAwAAAAFgAAACgAAAABAAAAAgAAAAEAIAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAA//////8AAAAA';
fs.writeFileSync(path.join(OUT, 'favicon.ico'), Buffer.from(MINIMAL_ICO_B64, 'base64'));

// 1. Hub index + curated hero & process-finding assets
copyFile('site/index.html', 'index.html');
copyFile('experiments/01-aks74u-threejs/renders/after_final/final_quarter_studio.jpg', 'assets/01-aks74u-threejs-hero.jpg');
copyFile('experiments/02-orange-concept-coupe/renders/final/full_01_front_34.png', 'assets/02-coupe-hero.png');
copyFile('experiments/03-aks74u-blender/renders/serrana-late-sun.jpg', 'assets/03-serrana-hero.jpg');

copyFile('experiments/02-orange-concept-coupe/renders/diag_joins/ws_base.png', 'assets/finding-clay-before.png');
copyFile('experiments/02-orange-concept-coupe/renders/geo_final/full_clay_join_ws_base.jpg', 'assets/finding-clay-after.jpg');
copyFile('site/assets/finding-unproj-before.jpg', 'assets/finding-unproj-before.jpg');
copyFile('site/assets/finding-unproj-after.jpg', 'assets/finding-unproj-after.jpg');
copyFile('experiments/01-aks74u-threejs/renders/materials_pass/before_fps_crop.jpg', 'assets/finding-normals-before.jpg');
copyFile('experiments/01-aks74u-threejs/renders/materials_pass/after_fps_crop.jpg', 'assets/finding-normals-after.jpg');
copyFile('experiments/01-aks74u-threejs/renders/materials_pass/before_mat_reference.jpg', 'assets/finding-orm-before.jpg');
copyFile('experiments/01-aks74u-threejs/renders/after_final/after_reference.jpg', 'assets/finding-orm-after.jpg');

// 2. Experiment 01: Tactical AKS-74U (Three.js)
{
  const exp01Dir = path.join(ROOT, 'experiments/01-aks74u-threejs');
  ensureInstalled(exp01Dir);
  run('npx vite build --base=/01-aks74u-threejs/', exp01Dir);
  copyDir('experiments/01-aks74u-threejs/dist', '01-aks74u-threejs');

  // Exclude static >21 MB pre-exported GLBs from Pages bundle (viewer exports GLB live in browser)
  fs.rmSync(path.join(OUT, '01-aks74u-threejs/exports'), { recursive: true, force: true });

  // Copy standalone inspection boards + referenced renders & .audit crops
  const exp01Boards = [
    ['materials_pass_board.html', '01 · Materials, Wear & Lighting Pass'],
    ['v2_restored_board.html', '01 · Restored v2 Geometry & Mechanical Details'],
    ['v2_vs_v3_board.html', '01 · v2 vs v3 Regression Analysis'],
    ['geometry_pass_board.html', '01 · Geometry Pass Comparison'],
    ['board.html', '01 · Multi-Angle & 6-Zone Inspection Board'],
    ['audit_board.html', '01 · Zone Audit Board'],
    ['fg_comparison.html', '01 · Foregrip Comparison'],
    ['fps_board.html', '01 · First-Person Sight Picture Board'],
    ['self_analysis_v2.html', '01 · Self-Analysis Board'],
  ];
  for (const [boardFile, label] of exp01Boards) {
    if (fs.existsSync(path.join(exp01Dir, boardFile))) {
      copyFile(`experiments/01-aks74u-threejs/${boardFile}`, `01-aks74u-threejs/${boardFile}`);
    }
    if (boardFile === 'materials_pass_board.html' || boardFile === 'v2_restored_board.html') {
      injectStandaloneBoardTheme(path.join(OUT, '01-aks74u-threejs', boardFile), './', label);
    }
  }
  copyDir('experiments/01-aks74u-threejs/renders', '01-aks74u-threejs/renders');
  copyDir('experiments/01-aks74u-threejs/.audit', '01-aks74u-threejs/.audit');
}

// 3. Experiment 02: Orange Concept Coupe (Blender bpy + Three.js viewer)
const exp02ViewerDir = path.join(ROOT, 'experiments/02-orange-concept-coupe/viewer');
const hasExp02Viewer = !skip02Viewer && fs.existsSync(path.join(exp02ViewerDir, 'package.json'));
if (hasExp02Viewer) {
  ensureInstalled(exp02ViewerDir);
  run('npx vite build --base=/02-orange-concept-coupe/', exp02ViewerDir);
  copyDir('experiments/02-orange-concept-coupe/viewer/dist', '02-orange-concept-coupe');
} else if (requireAll) {
  throw new Error('Missing experiments/02-orange-concept-coupe/viewer/package.json (--require-all enabled)');
} else {
  console.warn('\n[Stage 1 note] Skipping Exp 02 viewer build (viewer/package.json not created yet); staging Exp 02 boards.');
  fs.mkdirSync(path.join(OUT, '02-orange-concept-coupe'), { recursive: true });
}

// Stage Exp 02 inspection boards + referenced images under /02-orange-concept-coupe/boards/
{
  const bDst = '02-orange-concept-coupe/boards';
  if (!fs.existsSync(path.join(OUT, `${bDst}/showcase.html`))) {
    copyFile('experiments/02-orange-concept-coupe/renders/final/showcase.html', `${bDst}/showcase.html`);
    injectStandaloneBoardTheme(path.join(OUT, `${bDst}/showcase.html`), '../', '02 · Final Six-View Studio Sheet');
    for (const img of [
      'full_sheet_6view.png',
      'full_detail_front.png',
      'full_detail_rear.png',
      'full_detail_wheel.png',
      'full_clay_sheet_6view.png',
    ]) {
      copyFile(`experiments/02-orange-concept-coupe/renders/final/${img}`, `${bDst}/${img}`);
    }
  }

  if (!fs.existsSync(path.join(OUT, `${bDst}/geo_comparison.html`))) {
    copyFile('experiments/02-orange-concept-coupe/renders/geo_final/comparison.html', `${bDst}/geo_comparison.html`);
    injectStandaloneBoardTheme(path.join(OUT, `${bDst}/geo_comparison.html`), '../', '02 · Clay & Junction Comparison');
    for (const img of [
      'full_clay_side_by_side.jpg',
      'full_clay_detail_front.jpg',
      'full_clay_detail_rear.jpg',
      'full_clay_join_ws_base.jpg',
      'full_clay_join_rear_win.jpg',
    ]) {
      copyFile(`experiments/02-orange-concept-coupe/renders/geo_final/${img}`, `${bDst}/${img}`);
    }
  }

  if (!fs.existsSync(path.join(OUT, `${bDst}/zoom_audit.html`))) {
    copyFile('experiments/02-orange-concept-coupe/renders/zoom_audit/audit.html', `${bDst}/zoom_audit.html`);
    injectStandaloneBoardTheme(path.join(OUT, `${bDst}/zoom_audit.html`), '../', '02 · 12-Zone Macro Clay Audit');
    for (let i = 1; i <= 12; i++) {
      const prefix = String(i).padStart(2, '0');
      const dirEntries = fs.readdirSync(path.join(ROOT, 'experiments/02-orange-concept-coupe/renders/zoom_audit'));
      const match = dirEntries.find((f) => f.startsWith(`${prefix}_`) && f.endsWith('.jpg'));
      if (match) {
        copyFile(`experiments/02-orange-concept-coupe/renders/zoom_audit/${match}`, `${bDst}/${match}`);
      }
    }
  }
}

// 4. Experiment 03: Serrana Passage AKS-74U (Blender + Three.js WebGPU TSL)
{
  const exp03ViewerDir = path.join(ROOT, 'experiments/03-aks74u-blender/Prop viewer');
  ensureInstalled(exp03ViewerDir);
  run('npx vite build --base=/03-aks74u-blender/', exp03ViewerDir);
  copyDir('experiments/03-aks74u-blender/Prop viewer/dist', '03-aks74u-blender');

  // Ensure preload / cover references to web-assets/ never 404 (vite.config.js sets publicDir: false)
  const built03Html = fs.readFileSync(path.join(OUT, '03-aks74u-blender/index.html'), 'utf8');
  if (built03Html.includes('web-assets/')) {
    copyDir('experiments/03-aks74u-blender/Prop viewer/web-assets', '03-aks74u-blender/web-assets');
  }

  // Stage Reference prop Match & Preview boards
  const b03 = '03-aks74u-blender/boards';
  copyFile('experiments/03-aks74u-blender/Reference prop/Match.html', `${b03}/Match.html`);
  copyFile('experiments/03-aks74u-blender/Reference prop/Preview.html', `${b03}/Preview.html`);
  for (const img of ['Three-quarter.png', 'Side.png', 'Parts.png', 'Build stages.jpg']) {
    copyFile(`experiments/03-aks74u-blender/Reference prop/${img}`, `${b03}/${img}`);
  }
}

// 5. Hard Verification: < 25 MiB file size limit + local link integrity
const allFiles = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.DS_Store') {
      fs.rmSync(path.join(dir, entry.name), { force: true });
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else allFiles.push({ full, rel: path.relative(OUT, full), size: fs.statSync(full).size });
  }
}
walk(OUT);

const oversized = allFiles.filter((f) => f.size > MAX_CF_PAGES_BYTES);
if (oversized.length > 0) {
  console.error('\nERROR: Files exceeding Cloudflare Pages 25 MiB limit:');
  for (const f of oversized) {
    console.error(`  - ${f.rel}: ${(f.size / (1024 * 1024)).toFixed(2)} MiB (${f.size} B)`);
  }
  process.exit(1);
}

function verifyHtmlLocalRefs(htmlRelPath, allowSkipped02Viewer = false) {
  const htmlFull = path.join(OUT, htmlRelPath);
  const htmlDir = path.dirname(htmlFull);
  const html = fs.readFileSync(htmlFull, 'utf8');
  const attrRe = /\b(?:href|src)=["']([^"']+)["']/g;
  const missing = [];
  let m;
  while ((m = attrRe.exec(html)) !== null) {
    const raw = m[1].split('#')[0].split('?')[0];
    if (!raw || raw.startsWith('http://') || raw.startsWith('https://') || raw.startsWith('data:') || raw.startsWith('mailto:')) {
      continue;
    }
    if (!hasExp02Viewer && allowSkipped02Viewer && raw === './02-orange-concept-coupe/') {
      continue;
    }
    let resolved;
    if (raw.startsWith('/')) {
      resolved = path.join(OUT, raw.slice(1));
    } else {
      resolved = path.resolve(htmlDir, raw);
    }
    if (raw.endsWith('/')) {
      resolved = path.join(resolved, 'index.html');
    } else if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
      resolved = path.join(resolved, 'index.html');
    }
    if (!fs.existsSync(resolved)) {
      missing.push(`${htmlRelPath} -> ${raw} (missing ${path.relative(OUT, resolved)})`);
    }
  }
  return missing;
}

const missingRefs = [
  ...verifyHtmlLocalRefs('index.html', true),
  ...verifyHtmlLocalRefs('01-aks74u-threejs/index.html'),
  ...(hasExp02Viewer ? verifyHtmlLocalRefs('02-orange-concept-coupe/index.html') : []),
  ...verifyHtmlLocalRefs('03-aks74u-blender/index.html'),
];

if (missingRefs.length > 0) {
  console.error('\nERROR: Broken local links/assets detected in _site/:');
  for (const msg of missingRefs) console.error(`  - ${msg}`);
  process.exit(1);
}

allFiles.sort((a, b) => b.size - a.size);
const totalBytes = allFiles.reduce((s, f) => s + f.size, 0);
console.log(`\n=== _site/ Verified Clean ===`);
console.log(`  Total files : ${allFiles.length}`);
console.log(`  Total size  : ${(totalBytes / (1024 * 1024)).toFixed(2)} MiB`);
console.log(`  Largest file: ${allFiles[0]?.rel} (${(allFiles[0]?.size / (1024 * 1024)).toFixed(2)} MiB <= 25.00 MiB limit)`);
console.log(`  Broken refs : 0`);
