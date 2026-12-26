#!/usr/bin/env python3
"""Headless GPU render runner executed inside a Google Colab VM via google-colab-cli.

Reads configuration from /content/_job_cfg.json (or path passed in COLAB_JOB_CFG env var):
  repo_url, episode_id, voice, speed, fps, width, height, cap_y, whisper_model,
  board_image_model, add_bgm_sfx, fast_render, render_workers, crf, use_swiftshader,
  gh_token, hf_token

Never prints gh_token or hf_token. Emits clear step markers and ends with:
  COLAB_JOB_SUCCESS: /content/vn-news-shorts/outputs/<ep>/final_<ep>_<fps>fps.mp4
"""
import glob
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

CFG_PATH = os.environ.get("COLAB_JOB_CFG", "/content/_job_cfg.json")
REPO_DIR = "/content/vn-news-shorts"


def log(msg: str) -> None:
    print(msg, flush=True)


def run(cmd, cwd=None, env=None, secret_vals=()):
    safe_cmd = []
    for part in cmd:
        s = str(part)
        for sec in secret_vals:
            if sec and sec in s:
                s = s.replace(sec, "***")
        safe_cmd.append(s)
    log(f">>> {' '.join(safe_cmd)}")
    proc = subprocess.Popen(
        cmd,
        cwd=cwd,
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        bufsize=1,
    )
    assert proc.stdout is not None
    for line in proc.stdout:
        out = line
        for sec in secret_vals:
            if sec and sec in out:
                out = out.replace(sec, "***")
        print(out, end="", flush=True)
    rc = proc.wait()
    if rc != 0:
        raise RuntimeError(f"Command failed (exit {rc}): {' '.join(safe_cmd)}")


def main() -> int:
    if not os.path.exists(CFG_PATH):
        raise FileNotFoundError(f"Missing job config: {CFG_PATH}")
    cfg = json.loads(Path(CFG_PATH).read_text(encoding="utf-8"))

    repo_url = cfg.get("repo_url", "https://github.com/gnUrt1106/vn-news-shorts.git")
    ep_id = str(cfg.get("episode_id", "")).strip()
    if not ep_id:
        raise ValueError("episode_id is required")

    voice = cfg.get("voice", "Minh Đức")
    speed = float(cfg.get("speed", 1.15))
    fps = int(cfg.get("fps", 30))
    width = int(cfg.get("width", 1080))
    height = int(cfg.get("height", 1920))
    cap_y = float(cfg.get("cap_y", 0.63))
    whisper_model = cfg.get("whisper_model", "large-v3")
    board_model = cfg.get("board_image_model", "black-forest-labs/FLUX.1-schnell")
    add_bgm = bool(cfg.get("add_bgm_sfx", True))
    fast_render = bool(cfg.get("fast_render", True))
    workers = int(cfg.get("render_workers", 4))
    crf = int(cfg.get("crf", 16))
    use_swift = bool(cfg.get("use_swiftshader", False))
    gh_token = str(cfg.get("gh_token") or os.environ.get("GH_TOKEN") or "").strip()
    hf_token = str(cfg.get("hf_token") or os.environ.get("HF_TOKEN") or "").strip()
    secrets = tuple(s for s in (gh_token, hf_token) if s)

    # [STEP 1/7] Env & HuggingFace local SSD cache
    log(f"[STEP 1/7] Configuring Colab GPU environment for episode={ep_id} ({voice} @ {speed}x, {fps}fps, {workers} workers)")
    os.environ["HF_HOME"] = "/content/hf_cache"
    os.environ["HUGGINGFACE_HUB_CACHE"] = "/content/hf_cache/hub"
    os.makedirs("/content/hf_cache/hub", exist_ok=True)
    if hf_token:
        os.environ["HF_TOKEN"] = hf_token
    if shutil.which("nvidia-smi"):
        run(["nvidia-smi"], secret_vals=secrets)

    # [STEP 2/7] Install OS packages, Chrome, Node 20, Python deps
    log("[STEP 2/7] Installing system dependencies (FFmpeg, Chrome, Node 20, VieNeu-TTS, Whisper, Diffusers)")
    run(["apt-get", "-qq", "update"], secret_vals=secrets)
    run([
        "apt-get", "-qq", "install", "-y",
        "ffmpeg", "libnss3", "libgbm1", "libasound2t64",
        "libvulkan1", "mesa-vulkan-drivers", "wget",
    ], secret_vals=secrets)
    if not os.path.exists("/usr/bin/google-chrome"):
        run([
            "bash", "-lc",
            "wget -q https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb -O /tmp/chrome.deb "
            "&& apt-get -qq install -y /tmp/chrome.deb && rm -f /tmp/chrome.deb",
        ], secret_vals=secrets)
    if not shutil.which("node"):
        run(["bash", "-lc", "curl -fsSL https://deb.nodesource.com/setup_20.x | bash - > /dev/null && apt-get -qq install -y nodejs"], secret_vals=secrets)
    run([
        sys.executable, "-m", "pip", "install", "-q",
        "vieneu", "soundfile", "numpy", "pillow",
        "diffusers", "accelerate", "transformers", "sentencepiece", "protobuf",
    ], secret_vals=secrets)

    # [STEP 3/7] Clone or pull repo
    log("[STEP 3/7] Syncing GitHub repository")
    clone_url = repo_url
    if gh_token and repo_url.startswith("https://github.com/"):
        clone_url = repo_url.replace("https://github.com/", f"https://x-access-token:{gh_token}@github.com/")
    if not os.path.exists(REPO_DIR):
        run(["git", "clone", clone_url, REPO_DIR], secret_vals=secrets)
    else:
        run(["git", "remote", "set-url", "origin", clone_url], cwd=REPO_DIR, secret_vals=secrets)
        run(["git", "pull", "--ff-only"], cwd=REPO_DIR, secret_vals=secrets)

    # [STEP 4/7] Fetch 3D assets & install Node packages
    log("[STEP 4/7] Fetching 3D assets & installing engine dependencies")
    run(["bash", "scripts/fetch-assets.sh"], cwd=REPO_DIR, secret_vals=secrets)
    run(["npm", "install", "--silent"], cwd=f"{REPO_DIR}/engine", secret_vals=secrets)

    # [STEP 5/7] VieNeu-TTS + script-locked alignment + BGM/SFX + board art
    log("[STEP 5/7] Synthesizing Vietnamese AI voice, lip-sync, audio mix & board art")
    work = f"{REPO_DIR}/outputs/{ep_id}"
    os.makedirs(work, exist_ok=True)
    ep_path = f"{REPO_DIR}/content/{ep_id}.json"
    tts_cmd = [
        sys.executable, "-u", "tools/tts_vieneu.py",
        "--episode", ep_path,
        "--out", work,
        "--whisper-model", whisper_model,
        "--speed", str(speed),
    ]
    if voice:
        tts_cmd += ["--voice", voice]
    run(tts_cmd, cwd=REPO_DIR, secret_vals=secrets)

    if add_bgm:
        run([sys.executable, "-u", "tools/audio_mix.py", "--work", work], cwd=REPO_DIR, secret_vals=secrets)

    if board_model and board_model != "none":
        run([
            sys.executable, "-u", "tools/gen_board_art.py",
            "--episode-json", f"{work}/episode_synced.json",
            "--art-dir", f"{REPO_DIR}/content/_art",
            "--model", board_model,
        ], cwd=REPO_DIR, secret_vals=secrets)

    shutil.copy2(f"{work}/episode_synced.json", f"{REPO_DIR}/content/_synced.json")

    # [STEP 6/7] Render QA contact_sheet.jpg
    log("[STEP 6/7] Rendering QA contact_sheet.jpg")
    qa_dir = f"{work}/qa"
    os.makedirs(qa_dir, exist_ok=True)
    for stale in glob.glob(f"{qa_dir}/still-*.jpg"):
        os.remove(stale)
    dur = json.loads(Path(f"{work}/timing.json").read_text(encoding="utf-8"))["duration"]
    stills = [f"{t:.1f}" for t in [i * max(1.5, dur / 12.0) for i in range(12)] if t < dur]
    chrome = next(
        (p for p in ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"] if os.path.exists(p)),
        "/usr/bin/google-chrome",
    )
    ao_flag = "&ao=0" if fast_render else ""
    qa_env = os.environ.copy()
    qa_env.update({
        "CHROME": chrome,
        "PAGE": "mc.html",
        "XQ": f"&episode=_synced{ao_flag}",
    })
    if use_swift:
        qa_env["SWIFTSHADER"] = "1"
    run(
        ["node", "render.cjs", f"{qa_dir}/still.mp4", "540", "960", str(fps), *stills],
        cwd=f"{REPO_DIR}/engine",
        env=qa_env,
        secret_vals=secrets,
    )
    run([sys.executable, "tools/sheet.py", qa_dir, f"{qa_dir}/contact_sheet.jpg", "6"], cwd=REPO_DIR, secret_vals=secrets)

    # [STEP 7/7] Captions + full multi-worker 3D render + final BT.709 H.264 mux
    log(f"[STEP 7/7] Building captions, rendering 3D video ({workers} workers) & muxing BT.709 MP4")
    run([sys.executable, "tools/captions.py", "--work", work, "--fps", str(fps), "--cap-y", str(cap_y)], cwd=REPO_DIR, secret_vals=secrets)

    render_env = os.environ.copy()
    render_env.update({
        "CHROME": chrome,
        "WORKERS": str(workers),
        "PAGE": "mc.html",
        "XQ": f"&episode=_synced{ao_flag}",
        "CODEC": "auto",
        "CRF": str(crf),
    })
    if use_swift:
        render_env["SWIFTSHADER"] = "1"
    run(
        ["node", "render.cjs", f"{work}/raw_3d.mp4", str(width), str(height), str(fps)],
        cwd=f"{REPO_DIR}/engine",
        env=render_env,
        secret_vals=secrets,
    )

    audio_in = f"{work}/audio_master.wav" if (add_bgm and os.path.exists(f"{work}/audio_master.wav")) else f"{work}/voice.wav"
    final_mp4 = f"{work}/final_{ep_id}_{fps}fps.mp4"
    run([
        "ffmpeg", "-v", "error", "-y",
        "-i", f"{work}/raw_3d.mp4",
        "-i", f"{work}/cap/overlay.mov",
        "-i", audio_in,
        "-filter_complex", "[0:v][1:v]overlay=0:0:shortest=1[v]",
        "-map", "[v]", "-map", "2:a",
        "-c:v", "libx264", "-threads", "0", "-crf", str(crf), "-preset", "medium",
        "-profile:v", "high", "-level:v", "4.1", "-pix_fmt", "yuv420p",
        "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
        "-x264-params", "colorprim=bt709:transfer=bt709:colormatrix=bt709",
        "-tag:v", "avc1",
        "-c:a", "aac", "-b:a", "256k", "-ar", "48000", "-ac", "2",
        "-shortest", "-movflags", "+faststart",
        final_mp4,
    ], secret_vals=secrets)

    if not os.path.exists(final_mp4) or os.path.getsize(final_mp4) < 100 * 1024:
        raise RuntimeError(f"Output MP4 missing or too small: {final_mp4}")

    size_mb = os.path.getsize(final_mp4) / (1024 * 1024)
    log(f"COLAB_JOB_SUCCESS: {final_mp4} ({size_mb:.1f} MB)")
    log(f"COLAB_CONTACT_SHEET: {qa_dir}/contact_sheet.jpg")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
