// Cross-platform headless Three.js renderer (macOS Metal + Linux/Colab GPU EGL/SwiftShader + NVENC auto-detect).
// Usage:
//   node render.cjs [out.mp4] [w] [h] [fps] [still-seconds...]
// Env:
//   PAGE=mc.html  XQ="&episode=2026-12-25"  CHROME=/usr/bin/chromium  CRF=19  CODEC=auto|nvenc|x264
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn, execSync } = require('child_process');
const puppeteer = require('puppeteer-core');

const ROOT = __dirname;
const PROJECT_ROOT = path.resolve(ROOT, '..');
const [, , OUT = 'out/preview.mp4', w = '1080', h = '1920', fps = '30', ...stills] = process.argv;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
};

const CHROME = process.env.CHROME || [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].find((f) => fs.existsSync(f));

if (!CHROME) {
  console.error('Chrome/Chromium not found. Set CHROME=/path/to/chrome');
  process.exit(1);
}

function browserArgs(forceSwiftShader = false) {
  if (process.platform === 'darwin') {
    return ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--no-sandbox'];
  }
  // Linux / Google Colab headless WebGL: prefer ANGLE gl-egl, auto-fallback to swiftshader-webgl
  const useSwift = forceSwiftShader || process.env.SWIFTSHADER === '1';
  return [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--ignore-gpu-blocklist',
    '--enable-webgl',
    '--enable-gpu',
    ...(useSwift
      ? ['--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader']
      : ['--use-gl=angle', '--use-angle=gl-egl', '--enable-unsafe-swiftshader']),
  ];
}

async function openReadyPage(url, width, height, forceSwiftShader) {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: browserArgs(forceSwiftShader),
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: +width, height: +height, deviceScaleFactor: 1 });
    let webglFailed = false;
    page.on('requestfailed', (r) => console.log('FAIL', r.url()));
    page.on('pageerror', (e) => {
      console.log('PAGE ERROR', e.message);
      if (/webgl/i.test(e.message)) webglFailed = true;
    });
    page.on('console', (m) => {
      if (m.type() === 'error') {
        console.log('console.error:', m.text());
        if (/webgl/i.test(m.text())) webglFailed = true;
      }
    });

    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction('window.ready === true', { timeout: 180000 });
    if (webglFailed) throw new Error('WebGL context error detected');
    return { browser, page };
  } catch (err) {
    await browser.close().catch(() => {});
    throw err;
  }
}

function detectEncoder() {
  const forced = process.env.CODEC || 'auto';
  if (forced === 'x264') return 'libx264';
  if (forced === 'nvenc') return 'h264_nvenc';
  try {
    const out = execSync('ffmpeg -hide_banner -encoders', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    if (out.includes('h264_nvenc') && fs.existsSync('/dev/nvidia0')) return 'h264_nvenc';
  } catch {}
  return 'libx264';
}

(async () => {
  // Serve project root so mc.html can read ../config/mc.json and ../content/*.json cleanly
  const srv = http.createServer((q, r) => {
    const rel = decodeURIComponent(q.url.split('?')[0]);
    const f = path.join(PROJECT_ROOT, rel);
    if (!f.startsWith(PROJECT_ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) {
      r.writeHead(404);
      return r.end();
    }
    r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(r);
  }).listen(0);

  const port = srv.address().port;
  const pageName = process.env.PAGE || 'mc.html';
  const url = `http://127.0.0.1:${port}/engine/${pageName}?w=${w}&h=${h}${process.env.XQ || ''}`;
  const outPath = path.isAbsolute(OUT) ? OUT : path.join(ROOT, OUT);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  let browser, page;
  try {
    ({ browser, page } = await openReadyPage(url, w, h, false));
  } catch (err) {
    if (process.platform !== 'darwin' && process.env.SWIFTSHADER !== '1') {
      console.warn(`WebGL launch failed (${err.message}). Retrying with swiftshader-webgl...`);
      ({ browser, page } = await openReadyPage(url, w, h, true));
    } else {
      throw err;
    }
  }

  if (stills.length) {
    for (const s of stills) {
      const d = await page.evaluate((t) => window.frame(t), +s);
      const stillPath = path.join(path.dirname(outPath), `still-${s}.jpg`);
      fs.writeFileSync(stillPath, Buffer.from(d.split(',')[1], 'base64'));
      console.log('saved', stillPath);
    }
  } else {
    const dur = await page.evaluate(() => window.DUR);
    const n = Math.round(dur * +fps);
    const t0 = Date.now();
    const enc = detectEncoder();
    const crf = process.env.CRF || '16';
    const encArgs = enc === 'h264_nvenc'
      ? ['-c:v', 'h264_nvenc', '-preset', 'p6', '-tune', 'hq', '-rc', 'vbr', '-cq', crf, '-b:v', +fps >= 60 ? '14M' : '10M', '-maxrate', +fps >= 60 ? '20M' : '16M', '-bufsize', '24M', '-pix_fmt', 'yuv420p', '-movflags', '+faststart']
      : ['-c:v', 'libx264', '-crf', crf, '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];

    console.log(`Rendering ${n} frames (${dur.toFixed(1)}s @ ${fps}fps, ${w}x${h}) with ${enc}...`);
    const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', fps, '-c:v', 'mjpeg', '-i', '-', ...encArgs, outPath]);
    const done = new Promise((res, rej) => {
      ff.on('close', (code) => (code === 0 ? res() : rej(new Error(`ffmpeg exited ${code}`))));
    });

    for (let f = 0; f < n; f++) {
      const d = await page.evaluate((t) => window.frame(t), f / +fps);
      if (!ff.stdin.write(Buffer.from(d.split(',')[1], 'base64'))) {
        await new Promise((r) => ff.stdin.once('drain', r));
      }
      if (f % 30 === 0 || f === n - 1) {
        process.stdout.write(`\r${f + 1}/${n} (${((f + 1) / n * 100).toFixed(0)}%)`);
      }
    }
    ff.stdin.end();
    await done;
    console.log(`\nDone: ${n} frames in ${((Date.now() - t0) / 1000).toFixed(1)}s -> ${outPath}`);
  }

  await browser.close();
  srv.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
