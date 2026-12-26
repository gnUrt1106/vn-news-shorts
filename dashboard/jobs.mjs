// Persistent background automation job queue for VN News 3D Shorts.
// Orchestrates: Git Push -> Headless Colab GPU Render -> Download MP4 -> Drive Backup -> YouTube Shorts -> TikTok.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { refreshYouTubeToken, uploadToYouTubeShorts } from '../tools/publish_youtube.mjs';
import { refreshTikTokToken, uploadToTikTok } from '../tools/publish_tiktok.mjs';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const OUTPUTS_DIR = path.join(PROJECT_ROOT, 'outputs');
const JOBS_FILE = path.join(OUTPUTS_DIR, '_jobs.json');
const REPO_URL = 'https://github.com/gnUrt1106/vn-news-shorts.git';
const COLAB_RUNNER_SCRIPT = path.join(PROJECT_ROOT, 'pipeline', 'colab_render_job.py');
const MAX_LOGS = 600;
const MAX_JOBS_KEEP = 25;

export function resolveColabBin() {
  const venvBin = path.join(PROJECT_ROOT, '.venv', 'bin', 'colab');
  if (fs.existsSync(venvBin)) return venvBin;
  return 'colab';
}

export function isColabCliInstalled() {
  const venvBin = path.join(PROJECT_ROOT, '.venv', 'bin', 'colab');
  return fs.existsSync(venvBin);
}

function maskSecrets(text, secrets = []) {
  let out = String(text ?? '');
  for (const s of secrets) {
    if (s && s.length >= 6) out = out.split(s).join('***');
  }
  return out;
}

function loadJobsFromDisk() {
  try {
    if (fs.existsSync(JOBS_FILE)) {
      const data = JSON.parse(fs.readFileSync(JOBS_FILE, 'utf8'));
      if (Array.isArray(data)) return data;
    }
  } catch {}
  return [];
}

function saveJobsToDisk(jobs) {
  try {
    fs.mkdirSync(OUTPUTS_DIR, { recursive: true });
    const trimmed = jobs.slice(0, MAX_JOBS_KEEP);
    fs.writeFileSync(JOBS_FILE, JSON.stringify(trimmed, null, 2) + '\n', 'utf8');
  } catch (err) {
    console.error('[Jobs] Failed to persist _jobs.json:', err.message);
  }
}

export function createJobManager({ loadSettings, saveSettings, updateColabDefaults, getGitRemoteUrl }) {
  const jobs = loadJobsFromDisk().map((j) => {
    if (j.status === 'running' || j.status === 'queued') {
      return { ...j, status: 'failed', error: 'Server đã khởi động lại khi job đang chạy.' };
    }
    return j;
  });
  let isProcessing = false;
  let activeChild = null;
  let activeCancelRequested = false;
  let activeColabSession = null;
  const listeners = new Map(); // jobId -> Set<fn>

  const notify = (job, event = 'update', extra = {}) => {
    job.updatedAt = new Date().toISOString();
    saveJobsToDisk(jobs);
    const subs = listeners.get(job.id);
    if (subs) {
      const payload = { event, job, ...extra };
      for (const fn of subs) {
        try { fn(payload); } catch {}
      }
    }
  };

  const appendLog = (job, line, secrets = []) => {
    const clean = maskSecrets(String(line || '').replace(/\r/g, ''), secrets).trimEnd();
    if (!clean) return;
    const entry = `[${new Date().toISOString().slice(11, 19)}] ${clean}`;
    job.logs.push(entry);
    if (job.logs.length > MAX_LOGS) job.logs.splice(0, job.logs.length - MAX_LOGS);
    notify(job, 'log', { line: entry });
  };

  const setStep = (job, stepId, status, detail = '') => {
    const st = job.steps.find((s) => s.id === stepId);
    if (st) {
      st.status = status;
      if (detail) st.detail = detail;
    }
    notify(job, 'step', { stepId, status, detail });
  };

  const runStreaming = (job, cmd, args, { cwd = PROJECT_ROOT, env = process.env, secrets = [] } = {}) => new Promise((resolve, reject) => {
    if (activeCancelRequested) return reject(new Error('Job đã bị huỷ.'));
    const child = spawn(cmd, args, { cwd, env });
    activeChild = child;
    let bufOut = '';
    let bufErr = '';

    const handleChunk = (isErr, chunk) => {
      if (isErr) bufErr += chunk.toString('utf8');
      else bufOut += chunk.toString('utf8');
      const cur = isErr ? bufErr : bufOut;
      const lines = cur.split(/\r?\n/);
      const rest = lines.pop() ?? '';
      if (isErr) bufErr = rest;
      else bufOut = rest;
      for (const ln of lines) {
        if (ln.trim()) appendLog(job, ln, secrets);
      }
    };

    child.stdout.on('data', (c) => handleChunk(false, c));
    child.stderr.on('data', (c) => handleChunk(true, c));
    child.on('error', (err) => {
      activeChild = null;
      reject(err);
    });
    child.on('close', (code) => {
      if (bufOut.trim()) appendLog(job, bufOut, secrets);
      if (bufErr.trim()) appendLog(job, bufErr, secrets);
      activeChild = null;
      if (activeCancelRequested) return reject(new Error('Job đã bị huỷ.'));
      if (code === 0) resolve();
      else reject(new Error(`${path.basename(cmd)} ${args[0] || ''} thoát với mã lỗi ${code}`));
    });
  });

  async function resolveGhToken(settings) {
    if (settings.ghToken) return settings.ghToken.trim();
    if (process.env.GH_TOKEN) return process.env.GH_TOKEN.trim();
    try {
      const { stdout } = await execFileAsync('gh', ['auth', 'token'], { timeout: 6000 });
      return stdout.trim();
    } catch {
      return '';
    }
  }

  async function runJob(job) {
    const opts = job.options || {};
    const epId = job.episodeId;
    const settings = loadSettings();
    const ghToken = await resolveGhToken(settings);
    const hfToken = (settings.hfToken || process.env.HF_TOKEN || '').trim();
    const secrets = [ghToken, hfToken, settings.youtubeClientSecret, settings.tiktokClientSecret].filter(Boolean);
    const fps = Number(opts.fps || 30);
    const outDir = path.join(OUTPUTS_DIR, epId);
    const localMp4 = path.join(outDir, `final_${epId}_${fps}fps.mp4`);
    const localSheet = path.join(outDir, 'contact_sheet.jpg');
    fs.mkdirSync(outDir, { recursive: true });

    job.status = 'running';
    activeCancelRequested = false;
    activeColabSession = null;
    notify(job, 'start');

    try {
      // 1. Git Push
      if (opts.renderColab) {
        setStep(job, 'git_push', 'running', 'Đang cập nhật notebook & đẩy GitHub...');
        const toStage = [];
        const epRel = path.join('content', `${epId}.json`);
        if (fs.existsSync(path.join(PROJECT_ROOT, epRel))) toStage.push(epRel);
        const imgRel = path.join('content', 'images', epId);
        if (fs.existsSync(path.join(PROJECT_ROOT, imgRel))) toStage.push(imgRel);
        const digRel = path.join('content', 'digest', `${epId}.json`);
        if (fs.existsSync(path.join(PROJECT_ROOT, digRel))) toStage.push(digRel);
        if (updateColabDefaults && updateColabDefaults({ episodeId: epId, voice: opts.voice, speed: opts.speed })) {
          toStage.push(path.join('colab', 'render_colab.ipynb'));
        }
        if (toStage.length) {
          await runStreaming(job, 'git', ['add', '--', ...toStage], { secrets });
          try {
            await runStreaming(job, 'git', ['commit', '-m', `content(${epId}): auto-publish before background Colab render`], { secrets });
          } catch (e) {
            appendLog(job, 'Không có thay đổi mới cần commit, tiếp tục đẩy lên GitHub.', secrets);
          }
          await runStreaming(job, 'git', ['push', 'origin', 'main'], { secrets });
        }
        setStep(job, 'git_push', 'done', 'Đã đồng bộ lên GitHub.');
      } else {
        setStep(job, 'git_push', 'skipped', 'Dùng video đã render sẵn.');
      }

      // 2. Headless Colab GPU Render
      if (opts.renderColab) {
        const colabBin = resolveColabBin();
        const gpu = ['L4', 'T4', 'A100'].includes(opts.gpu) ? opts.gpu : 'L4';
        const sessionName = `vn-${epId.replace(/[^a-zA-Z0-9]/g, '')}-${job.id.slice(-4)}`;
        activeColabSession = sessionName;

        const tmpCfg = path.join('/tmp', `_job_cfg_${job.id}.json`);
        const remoteUrl = (getGitRemoteUrl && await getGitRemoteUrl()) || REPO_URL;
        const jobCfg = {
          repo_url: remoteUrl,
          episode_id: epId,
          voice: opts.voice || settings.defaultVoice || 'Minh Đức',
          speed: Number(opts.speed || settings.defaultSpeed || 1.15),
          fps,
          width: 1080,
          height: 1920,
          cap_y: 0.63,
          whisper_model: 'large-v3',
          board_image_model: 'black-forest-labs/FLUX.1-schnell',
          add_bgm_sfx: true,
          fast_render: true,
          render_workers: Number(opts.workers || 4),
          crf: 16,
          use_swiftshader: false,
          gh_token: ghToken,
          hf_token: hfToken,
        };
        fs.writeFileSync(tmpCfg, JSON.stringify(jobCfg, null, 2), 'utf8');

        try {
          setStep(job, 'colab_render', 'running', `Đang mở VM GPU ${gpu} (${sessionName})...`);
          appendLog(job, `Khởi tạo Colab GPU session "${sessionName}" (${gpu})...`, secrets);
          await runStreaming(job, colabBin, ['new', '-s', sessionName, '--gpu', gpu], { secrets });

          appendLog(job, 'Đang upload cấu hình job lên VM Colab...', secrets);
          await runStreaming(job, colabBin, ['upload', '-s', sessionName, tmpCfg, '/content/_job_cfg.json'], { secrets });

          setStep(job, 'colab_render', 'running', `Đang render ${epId} trên GPU ${gpu}...`);
          await runStreaming(job, colabBin, ['exec', '-s', sessionName, '-f', COLAB_RUNNER_SCRIPT, '--timeout', '0'], { secrets });

          appendLog(job, 'Đang tải video thành phẩm & contact_sheet.jpg về máy...', secrets);
          const remoteMp4 = `/content/vn-news-shorts/outputs/${epId}/final_${epId}_${fps}fps.mp4`;
          const remoteSheet = `/content/vn-news-shorts/outputs/${epId}/qa/contact_sheet.jpg`;
          await runStreaming(job, colabBin, ['download', '-s', sessionName, remoteMp4, localMp4], { secrets });
          try {
            await runStreaming(job, colabBin, ['download', '-s', sessionName, remoteSheet, localSheet], { secrets });
          } catch {
            appendLog(job, 'Bỏ qua contact_sheet.jpg (không tải được hoặc không có).', secrets);
          }

          if (!fs.existsSync(localMp4) || fs.statSync(localMp4).size < 100 * 1024) {
            throw new Error(`Không tải được video hợp lệ về ${localMp4}`);
          }
          const mb = (fs.statSync(localMp4).size / (1024 * 1024)).toFixed(1);
          job.outputs.localMp4 = localMp4;
          job.outputs.webMp4 = `/outputs/${epId}/final_${epId}_${fps}fps.mp4`;
          if (fs.existsSync(localSheet)) {
            job.outputs.contactSheet = `/outputs/${epId}/contact_sheet.jpg`;
          }
          setStep(job, 'colab_render', 'done', `Hoàn tất (${mb} MB)`);
        } finally {
          fs.rmSync(tmpCfg, { force: true });
          appendLog(job, `Đang tự tắt Colab VM "${sessionName}" để tiết kiệm compute unit...`, secrets);
          try {
            await execFileAsync(colabBin, ['stop', '-s', sessionName], { timeout: 30000 });
            appendLog(job, `Đã tắt Colab VM "${sessionName}" an toàn.`, secrets);
          } catch (stopErr) {
            appendLog(job, `Lưu ý tắt VM "${sessionName}": ${stopErr.message}`, secrets);
          }
          activeColabSession = null;
        }
      } else {
        if (!fs.existsSync(localMp4)) {
          // Fallback to any existing final_*.mp4 in outputs/<epId>
          const fallback = fs.existsSync(outDir)
            ? fs.readdirSync(outDir).find((f) => f.startsWith('final_') && f.endsWith('.mp4'))
            : null;
          if (fallback) {
            job.outputs.localMp4 = path.join(outDir, fallback);
            job.outputs.webMp4 = `/outputs/${epId}/${fallback}`;
          } else {
            throw new Error(`Chưa có video local tại outputs/${epId}/. Hãy bật "Dựng video bằng GPU Colab" trước.`);
          }
        } else {
          job.outputs.localMp4 = localMp4;
          job.outputs.webMp4 = `/outputs/${epId}/final_${epId}_${fps}fps.mp4`;
        }
        setStep(job, 'colab_render', 'skipped', `Dùng ${path.basename(job.outputs.localMp4)}`);
      }

      const targetMp4 = job.outputs.localMp4;

      // 3. Optional Google Drive Backup
      if (opts.backupDrive) {
        setStep(job, 'drive_backup', 'running', 'Đang backup lên Google Drive...');
        try {
          const srch = await execFileAsync('gdrive', ['readonly', 'search', '--name-exact', epId, '--json'], { timeout: 15000 });
          let folders = JSON.parse(srch.stdout || '[]').filter((f) => f.mimeType === 'application/vnd.google-apps.folder');
          let folderId = folders[0]?.id;
          if (!folderId) {
            const mk = await execFileAsync('gdrive', ['mutate', 'mkdir', epId, '--parent', '1kZ2RZUYPYS92ERAT9oggQd5bXBxayKWQ'], { timeout: 15000 });
            const m = (mk.stdout || '').match(/ID:\s*([a-zA-Z0-9_-]+)/);
            if (m) folderId = m[1];
          }
          if (folderId) {
            await runStreaming(job, 'gdrive', ['mutate', 'upload', targetMp4, '--parent', folderId], { secrets });
            if (fs.existsSync(localSheet)) {
              await runStreaming(job, 'gdrive', ['mutate', 'upload', localSheet, '--parent', folderId], { secrets });
            }
            job.outputs.driveUploaded = true;
            setStep(job, 'drive_backup', 'done', 'Đã sao lưu lên Google Drive.');
          } else {
            setStep(job, 'drive_backup', 'skipped', 'Không tìm thấy thư mục Drive đích.');
          }
        } catch (drvErr) {
          appendLog(job, `Backup Drive cảnh báo (không dừng luồng): ${drvErr.message}`, secrets);
          setStep(job, 'drive_backup', 'skipped', 'Bỏ qua backup Drive.');
        }
      } else {
        setStep(job, 'drive_backup', 'skipped', 'Không chọn backup.');
      }

      // 4. YouTube Shorts Upload
      if (opts.uploadYouTube) {
        setStep(job, 'youtube_upload', 'running', 'Đang làm mới OAuth & upload YouTube Shorts...');
        if (!settings.youtubeClientId || !settings.youtubeClientSecret || !settings.youtubeRefreshToken) {
          throw new Error('Chưa kết nối YouTube OAuth (vào Cài đặt → YouTube OAuth để kết nối).');
        }
        const tok = await refreshYouTubeToken({
          clientId: settings.youtubeClientId,
          clientSecret: settings.youtubeClientSecret,
          refreshToken: settings.youtubeRefreshToken,
        });
        let lastPct = -1;
        const ytRes = await uploadToYouTubeShorts({
          filePath: targetMp4,
          accessToken: tok.access_token,
          title: opts.title || `TRÀ ĐÁ KINH TẾ ${epId} #Shorts`,
          description: opts.description || 'Thông tin tham khảo, không phải lời khuyên đầu tư.',
          tags: opts.tags || ['kinh te viet nam', 'vnindex', 'tin tuc', 'shorts'],
          privacyStatus: opts.youtubePrivacy || 'private',
          publishAt: opts.youtubePublishAt || '',
          onProgress: (pct) => {
            if (pct !== lastPct && (pct % 20 === 0 || pct === 100)) {
              lastPct = pct;
              setStep(job, 'youtube_upload', 'running', `Đang tải lên YouTube (${pct}%)...`);
              appendLog(job, `YouTube upload: ${pct}%`, secrets);
            }
          },
        });
        job.outputs.youtubeUrl = ytRes.url;
        job.outputs.youtubeStudioUrl = ytRes.studioUrl;
        job.outputs.youtubeVideoId = ytRes.videoId;
        appendLog(job, `YouTube Shorts OK: ${ytRes.url} (${ytRes.privacyStatus})`, secrets);
        setStep(job, 'youtube_upload', 'done', ytRes.url);
      } else {
        setStep(job, 'youtube_upload', 'skipped', 'Không chọn đăng YouTube.');
      }

      // 5. TikTok Upload (Inbox/Draft or Direct Post)
      if (opts.uploadTikTok) {
        const mode = opts.tiktokMode === 'direct' ? 'direct' : 'inbox';
        setStep(job, 'tiktok_upload', 'running', `Đang đẩy lên TikTok (${mode})...`);
        if (!settings.tiktokClientKey || !settings.tiktokClientSecret || !settings.tiktokRefreshToken) {
          throw new Error('Chưa kết nối TikTok OAuth (vào Cài đặt → TikTok OAuth để kết nối).');
        }
        const tok = await refreshTikTokToken({
          clientKey: settings.tiktokClientKey,
          clientSecret: settings.tiktokClientSecret,
          refreshToken: settings.tiktokRefreshToken,
        });
        if (tok.refresh_token && tok.refresh_token !== settings.tiktokRefreshToken) {
          const cur = loadSettings();
          cur.tiktokAccessToken = tok.access_token;
          cur.tiktokRefreshToken = tok.refresh_token;
          saveSettings(cur);
        }
        let lastPct = -1;
        const ttRes = await uploadToTikTok({
          filePath: targetMp4,
          accessToken: tok.access_token,
          mode,
          title: opts.title || `TRÀ ĐÁ KINH TẾ ${epId}`,
          privacyLevel: mode === 'direct' ? 'SELF_ONLY' : 'SELF_ONLY',
          onProgress: (pct) => {
            if (pct !== lastPct && (pct % 20 === 0 || pct === 100)) {
              lastPct = pct;
              setStep(job, 'tiktok_upload', 'running', `Đang tải lên TikTok (${pct}%)...`);
              appendLog(job, `TikTok upload: ${pct}%`, secrets);
            }
          },
        });
        job.outputs.tiktokPublishId = ttRes.publishId;
        job.outputs.tiktokStatus = ttRes.status;
        appendLog(job, `TikTok OK (${ttRes.status}): ${ttRes.message}`, secrets);
        setStep(job, 'tiktok_upload', 'done', ttRes.message);
      } else {
        setStep(job, 'tiktok_upload', 'skipped', 'Không chọn đăng TikTok.');
      }

      job.status = 'done';
      appendLog(job, 'HOÀN TẤT TOÀN BỘ AUTOMATION JOB!', secrets);
      notify(job, 'done');
    } catch (err) {
      if (activeCancelRequested) {
        job.status = 'cancelled';
        job.error = 'Đã huỷ theo yêu cầu.';
      } else {
        job.status = 'failed';
        job.error = maskSecrets(err.message || 'Lỗi không xác định', secrets);
      }
      const runningStep = job.steps.find((s) => s.status === 'running');
      if (runningStep) {
        runningStep.status = job.status === 'cancelled' ? 'skipped' : 'failed';
        runningStep.detail = job.error;
      }
      appendLog(job, `LỖI: ${job.error}`, secrets);
      notify(job, job.status);
    }
  }

  async function pumpQueue() {
    if (isProcessing) return;
    isProcessing = true;
    try {
      while (true) {
        const next = jobs.find((j) => j.status === 'queued');
        if (!next) break;
        await runJob(next);
      }
    } finally {
      isProcessing = false;
    }
  }

  return {
    listJobs() {
      return jobs.map((j) => ({ ...j, logCount: (j.logs || []).length }));
    },
    getJob(id) {
      return jobs.find((j) => j.id === id) || null;
    },
    enqueueJob(episodeId, options = {}) {
      const id = `job_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`;
      const job = {
        id,
        episodeId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        status: 'queued',
        options,
        steps: [
          { id: 'git_push', label: 'Đồng bộ GitHub', status: 'pending', detail: '' },
          { id: 'colab_render', label: 'Render GPU ngầm (Colab CLI)', status: 'pending', detail: '' },
          { id: 'drive_backup', label: 'Sao lưu Google Drive', status: 'pending', detail: '' },
          { id: 'youtube_upload', label: 'Đăng YouTube Shorts', status: 'pending', detail: '' },
          { id: 'tiktok_upload', label: 'Đẩy lên TikTok', status: 'pending', detail: '' },
        ],
        logs: [],
        outputs: {},
        error: null,
      };
      jobs.unshift(job);
      if (jobs.length > MAX_JOBS_KEEP) jobs.length = MAX_JOBS_KEEP;
      saveJobsToDisk(jobs);
      setImmediate(() => { pumpQueue(); });
      return job;
    },
    async cancelJob(id) {
      const job = jobs.find((j) => j.id === id);
      if (!job) return null;
      if (job.status === 'queued') {
        job.status = 'cancelled';
        job.error = 'Đã huỷ trước khi chạy.';
        notify(job, 'cancelled');
        return job;
      }
      if (job.status === 'running') {
        activeCancelRequested = true;
        if (activeChild) {
          try { activeChild.kill('SIGTERM'); } catch {}
        }
        if (activeColabSession) {
          try {
            await execFileAsync(resolveColabBin(), ['stop', '-s', activeColabSession], { timeout: 20000 });
          } catch {}
        }
        return job;
      }
      return job;
    },
    subscribeJob(id, listener) {
      if (!listeners.has(id)) listeners.set(id, new Set());
      listeners.get(id).add(listener);
      return () => {
        const set = listeners.get(id);
        if (set) {
          set.delete(listener);
          if (!set.size) listeners.delete(id);
        }
      };
    },
  };
}
