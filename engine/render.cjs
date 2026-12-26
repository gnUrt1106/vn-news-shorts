// Cross-platform headless Three.js renderer (macOS Metal + Linux/Colab GPU EGL/SwiftShader + NVENC + multi-worker).
// Usage:
//   node render.cjs [out.mp4] [w] [h] [fps] [still-seconds...]
// Env:
//   PAGE=mc.html  XQ="&episode=_synced"  CHROME=/usr/bin/google-chrome  CRF=16  CODEC=auto|nvenc|x264  WORKERS=4
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn, execSync } = require('child_process');
const puppeteer = require('puppeteer-core');

const ROOT = __dirname;
const PROJECT_ROOT = path.resolve(ROOT, '..');
const [, , OUT = 'out/preview.mp4', w = '1080', h = '1920', fps = '30', ...stills] = process.argv;
const WORKERS = Math.max(1, Math.min(8, parseInt(process.env.WORKERS || '1', 10) || 1));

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

async function openWithFallback(url, width, height) {
  try {
    return await openReadyPage(url, width, height, false);
  } catch (err) {
    if (process.platform !== 'darwin' && process.env.SWIFTSHADER !== '1') {
      console.warn(`WebGL launch failed (${err.message}). Retrying with swiftshader-webgl...`);
      return await openReadyPage(url, width, height, true);
    }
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

function encodeArgsFor(enc, crf, fpsVal) {
  const gop = String(Math.max(1, Math.round(+fpsVal * 2)));
  if (enc === 'h264_nvenc') {
    return [
      '-c:v', 'h264_nvenc', '-preset', 'p6', '-tune', 'hq', '-rc', 'vbr',
      '-cq', crf, '-b:v', +fpsVal >= 60 ? '14M' : '10M',
      '-maxrate', +fpsVal >= 60 ? '20M' : '16M', '-bufsize', '24M',
      '-g', gop, '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
    ];
  }
  return [
    '-c:v', 'libx264', '-crf', crf, '-preset', 'slow',
    '-g', gop, '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
  ];
}

function splitFrameChunks(totalFrames, requestedWorkers) {
  const actualWorkers = Math.min(Math.max(1, requestedWorkers), Math.max(1, Math.floor(totalFrames / 60)));
  const chunks = [];
  for (let k = 0; k < actualWorkers; k++) {
    chunks.push({
      workerId: k,
      startFrame: Math.floor((k * totalFrames) / actualWorkers),
      endFrame: Math.floor(((k + 1) * totalFrames) / actualWorkers),
    });
  }
  return chunks;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function renderChunk({ workerId, startFrame, endFrame, fpsNum, url, width, height, encArgs, chunkOut, onFrame, existingSession = null }) {
  let session = existingSession;
  if (!session) {
    if (workerId > 0) await sleep(workerId * 250);
    session = await openWithFallback(url, width, height);
  }
  const { browser, page } = session;
  let ffStderr = '';
  try {
    const ff = spawn('ffmpeg', [
      '-v', 'error', '-y',
      '-f', 'image2pipe', '-framerate', String(fpsNum),
      '-c:v', 'mjpeg', '-i', '-',
      ...encArgs, chunkOut,
    ]);
    ff.stderr.on('data', (chunk) => { ffStderr += chunk.toString(); });
    const done = new Promise((res, rej) => {
      ff.on('error', rej);
      ff.on('close', (code) => {
        if (code === 0) res();
        else rej(new Error(`worker ${workerId} ffmpeg exited ${code}: ${ffStderr.trim()}`));
      });
    });

    for (let f = startFrame; f < endFrame; f++) {
      const d = await page.evaluate((t) => window.frame(t), f / fpsNum);
      if (!ff.stdin.write(Buffer.from(d.split(',')[1], 'base64'))) {
        await new Promise((r) => ff.stdin.once('drain', r));
      }
      onFrame();
    }
    ff.stdin.end();
    await done;
  } finally {
    await browser.close().catch(() => {});
  }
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

  try {
    const port = srv.address().port;
    const pageName = process.env.PAGE || 'mc.html';
    const url = `http://127.0.0.1:${port}/engine/${pageName}?w=${w}&h=${h}${process.env.XQ || ''}`;
    const outPath = path.isAbsolute(OUT) ? OUT : path.join(ROOT, OUT);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });

    const session0 = await openWithFallback(url, w, h);

    if (stills.length) {
      const { browser, page } = session0;
      try {
        for (const s of stills) {
          const d = await page.evaluate((t) => window.frame(t), +s);
          const stillPath = path.join(path.dirname(outPath), `still-${s}.jpg`);
          fs.writeFileSync(stillPath, Buffer.from(d.split(',')[1], 'base64'));
          console.log('saved', stillPath);
        }
      } finally {
        await browser.close().catch(() => {});
      }
    } else {
      const fpsNum = +fps;
      const dur = await session0.page.evaluate(() => window.DUR);
      const n = Math.round(dur * fpsNum);
      const t0 = Date.now();
      const enc = detectEncoder();
      const crf = process.env.CRF || '16';
      const encArgs = encodeArgsFor(enc, crf, fpsNum);
      const chunks = splitFrameChunks(n, WORKERS);
      const actualWorkers = chunks.length;

      let doneFrames = 0;
      const reportProgress = () => {
        doneFrames += 1;
        if (doneFrames === 1 || doneFrames % 30 === 0 || doneFrames === n) {
          const elapsed = Math.max(0.001, (Date.now() - t0) / 1000);
          const curFps = doneFrames / elapsed;
          const eta = doneFrames < n ? (n - doneFrames) / Math.max(0.01, curFps) : 0;
          const pct = ((doneFrames / n) * 100).toFixed(0);
          process.stdout.write(`\r${doneFrames}/${n} (${pct}%) | ${curFps.toFixed(1)} fps | ETA ${eta.toFixed(0)}s   `);
        }
      };

      console.log(`Rendering ${n} frames (${dur.toFixed(1)}s @ ${fpsNum}fps, ${w}x${h}) with ${enc} (${actualWorkers} worker${actualWorkers > 1 ? 's' : ''})...`);

      if (actualWorkers === 1) {
        await renderChunk({
          workerId: 0,
          startFrame: 0,
          endFrame: n,
          fpsNum,
          url,
          width: w,
          height: h,
          encArgs,
          chunkOut: outPath,
          onFrame: reportProgress,
          existingSession: session0,
        });
      } else {
        const partPaths = chunks.map((c) => `${outPath}.part${c.workerId}.mp4`);
        await Promise.all(chunks.map((c, idx) => renderChunk({
          workerId: c.workerId,
          startFrame: c.startFrame,
          endFrame: c.endFrame,
          fpsNum,
          url,
          width: w,
          height: h,
          encArgs,
          chunkOut: partPaths[idx],
          onFrame: reportProgress,
          existingSession: c.workerId === 0 ? session0 : null,
        })));

        const concatPath = `${outPath}.concat.txt`;
        const concatLines = partPaths.map((p) => `file '${path.resolve(p).replace(/'/g, "'\\''")}'`);
        fs.writeFileSync(concatPath, concatLines.join('\n') + '\n', 'utf8');

        await new Promise((res, rej) => {
          let errText = '';
          const ff = spawn('ffmpeg', [
            '-v', 'error', '-y',
            '-f', 'concat', '-safe', '0', '-i', concatPath,
            '-c', 'copy', '-movflags', '+faststart', outPath,
          ]);
          ff.stderr.on('data', (chunk) => { errText += chunk.toString(); });
          ff.on('error', rej);
          ff.on('close', (code) => {
            if (code === 0) res();
            else rej(new Error(`concat ffmpeg exited ${code}: ${errText.trim()}`));
          });
        });

        if (!fs.existsSync(outPath) || fs.statSync(outPath).size < 1024) {
          throw new Error(`Concatenated output missing or too small: ${outPath}`);
        }
        for (const p of [...partPaths, concatPath]) {
          fs.rmSync(p, { force: true });
        }
      }

      const totalSec = (Date.now() - t0) / 1000;
      const avgFps = n / Math.max(0.001, totalSec);
      console.log(`\nDone: ${n} frames (${actualWorkers} worker${actualWorkers > 1 ? 's' : ''}) in ${totalSec.toFixed(1)}s (${avgFps.toFixed(1)} fps) -> ${outPath}`);
    }
  } finally {
    srv.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
