#!/usr/bin/env node
// Optional Mac Worker Bridge: polls Cloudflare Studio queue and executes local .venv/bin/colab renders.
// Usage:
//   CLOUD_STUDIO_URL=https://trada-studio.<subdomain>.workers.dev WORKER_SHARED_SECRET=... node scripts/cloud_worker.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const COLAB_BIN = path.join(PROJECT_ROOT, '.venv', 'bin', 'colab');

const STUDIO_URL = (process.env.CLOUD_STUDIO_URL || '').replace(/\/+$/, '');
const SECRET = process.env.WORKER_SHARED_SECRET || '';
const POLL_MS = Number(process.env.POLL_INTERVAL_MS || 15_000);

if (!STUDIO_URL || !SECRET) {
  console.error('Thiếu CLOUD_STUDIO_URL hoặc WORKER_SHARED_SECRET.');
  process.exit(1);
}

async function reportJob(jobId, payload) {
  await fetch(`${STUDIO_URL}/api/worker/jobs/${encodeURIComponent(jobId)}/update`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${SECRET}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
}

async function pollOnce() {
  const resp = await fetch(`${STUDIO_URL}/api/worker/next`, {
    headers: { Authorization: `Bearer ${SECRET}` },
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const data = await resp.json();
  if (!data.job) return;

  const job = data.job;
  const opts = JSON.parse(job.options_json || '{}');
  const epCode = job.episode_code;
  const session = `mac-${epCode.replace(/[^a-zA-Z0-9]/g, '')}-${job.id.slice(-4)}`;
  const tmpCfg = path.join('/tmp', `_cloud_job_${job.id}.json`);
  const outMp4 = path.join(PROJECT_ROOT, 'outputs', epCode, `final_${epCode}_30fps.mp4`);
  fs.mkdirSync(path.dirname(outMp4), { recursive: true });

  console.log(`[Worker] Claimed ${job.id} (${job.channel_slug}/${epCode})`);
  await reportJob(job.id, { status: 'running', log_line: `Mac Worker đã nhận việc, mở Colab GPU ${opts.gpu || 'L4'}...` });

  try {
    // Write episode payload into repo so Colab renders latest cloud version
    fs.writeFileSync(path.join(PROJECT_ROOT, 'content', `${epCode}.json`), job.payload_json, 'utf8');
    fs.writeFileSync(
      tmpCfg,
      JSON.stringify({
        repo_url: 'https://github.com/gnUrt1106/vn-news-shorts.git',
        episode_id: epCode,
        voice: opts.voice || 'Minh Đức',
        speed: Number(opts.speed || 1.15),
        fps: 30,
        width: 1080,
        height: 1920,
        cap_y: 0.63,
        whisper_model: 'large-v3',
        board_image_model: 'black-forest-labs/FLUX.1-schnell',
        add_bgm_sfx: true,
        fast_render: true,
        render_workers: 4,
        crf: 16,
        use_swiftshader: false,
      }),
      'utf8',
    );
    await execFileAsync(COLAB_BIN, ['new', '-s', session, '--gpu', opts.gpu || 'L4'], { timeout: 120_000 });
    await execFileAsync(COLAB_BIN, ['upload', '-s', session, tmpCfg, '/content/_job_cfg.json'], { timeout: 60_000 });
    await execFileAsync(COLAB_BIN, ['exec', '-s', session, '-f', path.join(PROJECT_ROOT, 'pipeline', 'colab_render_job.py'), '--timeout', '0'], { timeout: 40 * 60_000 });
    await execFileAsync(COLAB_BIN, ['download', '-s', session, `/content/vn-news-shorts/outputs/${epCode}/final_${epCode}_30fps.mp4`, outMp4], { timeout: 5 * 60_000 });
    await reportJob(job.id, { status: 'done', log_line: `Hoàn tất! Đã tải MP4 về máy Mac: outputs/${epCode}/final_${epCode}_30fps.mp4` });
  } catch (err) {
    await reportJob(job.id, { status: 'failed', error_message: err.message });
  } finally {
    fs.rmSync(tmpCfg, { force: true });
    try { await execFileAsync(COLAB_BIN, ['stop', '-s', session], { timeout: 30_000 }); } catch {}
  }
}

console.log(`[Worker] Polling ${STUDIO_URL} every ${POLL_MS / 1000}s...`);
setInterval(() => { pollOnce().catch((e) => console.error('[Worker]', e.message)); }, POLL_MS);
pollOnce().catch((e) => console.error('[Worker]', e.message));
