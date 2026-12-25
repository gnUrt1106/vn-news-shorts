"""Procedural copyright-free cozy lo-fi BGM + transition SFX + voice ducking (-14 LUFS).

Mixes <work>/voice.wav with a subtle warm electric-piano cafe groove and crisp scene-change
SFX (bamboo pop, soft whoosh, subtle chime) timed to episode_synced.json scenes.

Usage:
  python3 tools/audio_mix.py --work outputs/2026-12-26 [--bgm optional_custom.mp3]
"""
import argparse
import json
import os
import subprocess
from pathlib import Path

import numpy as np
import soundfile as sf


SR = 48000


def soft_pad_chord(freqs, dur, sr=SR):
    t = np.linspace(0, dur, int(sr * dur), endpoint=False, dtype=np.float32)
    env = np.minimum(1.0, t / 0.12) * np.minimum(1.0, (dur - t) / 0.35)
    sig = np.zeros_like(t)
    for f in freqs:
        # Warm electric piano / Rhodes-like tone (fundamental + gentle 2nd/3rd harmonic)
        sig += (
            0.65 * np.sin(2 * np.pi * f * t)
            + 0.22 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t * 1.4)
            + 0.08 * np.sin(2 * np.pi * 3 * f * t) * np.exp(-t * 2.5)
        )
    sig = sig / max(1, len(freqs))
    return sig * env


def build_lofi_bed(duration: float, sr=SR):
    # Warm Vietnamese coffee-shop jazz progression: Am9 -> Dm9 -> G13 -> Cmaj9
    chords = [
        [220.00, 261.63, 329.63, 392.00, 493.88],
        [146.83, 261.63, 329.63, 349.23, 440.00],
        [196.00, 246.94, 329.63, 349.23, 440.00],
        [130.81, 246.94, 293.66, 329.63, 392.00],
    ]
    bar_sec = 2.4
    n_total = int(np.ceil(duration * sr))
    bed = np.zeros(n_total, dtype=np.float32)

    idx = 0
    pos = 0
    while pos < n_total:
        ch = soft_pad_chord(chords[idx % len(chords)], bar_sec, sr)
        end = min(n_total, pos + len(ch))
        bed[pos:end] += ch[: end - pos]
        pos += int(bar_sec * sr)
        idx += 1

    # Gentle brushed shaker pulse every 0.6s
    rng = np.random.default_rng(42)
    step = int(0.6 * sr)
    shaker_len = int(0.055 * sr)
    t_sh = np.linspace(0, 0.055, shaker_len, endpoint=False, dtype=np.float32)
    sh_env = np.exp(-t_sh * 55.0)
    for p in range(0, n_total - shaker_len, step):
        noise = rng.standard_normal(shaker_len).astype(np.float32)
        bed[p: p + shaker_len] += noise * sh_env * 0.028

    # Smooth fade in/out
    fade_in = min(int(0.8 * sr), n_total // 4)
    fade_out = min(int(1.2 * sr), n_total // 4)
    bed[:fade_in] *= np.linspace(0.0, 1.0, fade_in, dtype=np.float32)
    bed[-fade_out:] *= np.linspace(1.0, 0.0, fade_out, dtype=np.float32)
    return bed


def sfx_whoosh(sr=SR):
    dur = 0.24
    n = int(sr * dur)
    rng = np.random.default_rng(7)
    noise = rng.standard_normal(n).astype(np.float32)
    # Simple moving average low-pass for warm air sweep
    k = 18
    smooth = np.convolve(noise, np.ones(k, dtype=np.float32) / k, mode="same")
    t = np.linspace(0, 1, n, dtype=np.float32)
    env = np.sin(np.pi * t) ** 1.6
    return smooth * env * 0.22


def sfx_bamboo_pop(sr=SR):
    dur = 0.11
    t = np.linspace(0, dur, int(sr * dur), endpoint=False, dtype=np.float32)
    freq = 320.0 * np.exp(-t * 14.0) + 140.0
    phase = 2 * np.pi * np.cumsum(freq) / sr
    return np.sin(phase) * np.exp(-t * 32.0) * 0.30


def sfx_ting(sr=SR):
    dur = 0.38
    t = np.linspace(0, dur, int(sr * dur), endpoint=False, dtype=np.float32)
    sig = 0.7 * np.sin(2 * np.pi * 1318.5 * t) + 0.3 * np.sin(2 * np.pi * 2637.0 * t)
    return sig * np.exp(-t * 11.0) * 0.16


def mix_audio(work: Path, custom_bgm: str | None = None):
    voice_path = work / "voice.wav"
    ep_path = work / "episode_synced.json"
    ep = json.loads(ep_path.read_text(encoding="utf-8"))

    voice, sr = sf.read(str(voice_path), dtype="float32")
    if voice.ndim > 1:
        voice = voice.mean(axis=1)
    if sr != SR:
        # Resample via ffmpeg to 48kHz mono for consistent DSP mixing
        tmp = work / "_voice_48k.wav"
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-i", str(voice_path), "-ar", str(SR), "-ac", "1", str(tmp)],
            check=True,
        )
        voice, sr = sf.read(str(tmp), dtype="float32")

    dur = max(float(ep.get("duration", len(voice) / SR)), len(voice) / SR)
    n_total = int(np.ceil(dur * SR))
    v_pad = np.zeros(n_total, dtype=np.float32)
    v_pad[: len(voice)] = voice

    # Build or load BGM
    if custom_bgm and os.path.exists(custom_bgm):
        tmp_bgm = work / "_bgm_48k.wav"
        subprocess.run([
            "ffmpeg", "-v", "error", "-y", "-stream_loop", "-1", "-i", custom_bgm,
            "-t", f"{dur:.3f}", "-ar", str(SR), "-ac", "1", str(tmp_bgm),
        ], check=True)
        bgm, _ = sf.read(str(tmp_bgm), dtype="float32")
        if len(bgm) < n_total:
            bgm = np.pad(bgm, (0, n_total - len(bgm)))
        bgm = bgm[:n_total]
    else:
        bgm = build_lofi_bed(dur, SR)

    # Automatic ducking envelope from voice energy (reduces BGM by ~65% while MC talks)
    win = int(0.18 * SR)
    v_env = np.convolve(np.abs(v_pad), np.ones(win, dtype=np.float32) / win, mode="same")
    duck = 1.0 - 0.65 * np.clip(v_env / max(float(np.percentile(v_env, 92)), 1e-4), 0.0, 1.0)
    bgm_track = bgm * duck * 0.14

    # Place crisp transition SFX at scene cuts
    sfx_track = np.zeros(n_total, dtype=np.float32)
    whoosh = sfx_whoosh(SR)
    pop = sfx_bamboo_pop(SR)
    ting = sfx_ting(SR)
    for i, sc in enumerate(ep.get("scenes", [])):
        t_cut = float(sc.get("start", 0.0))
        if i == 0:
            clip = ting
            p = int(0.15 * SR)
        else:
            clip = pop if i % 2 == 1 else whoosh
            p = max(0, int((t_cut - 0.05) * SR))
        end = min(n_total, p + len(clip))
        if p < end:
            sfx_track[p:end] += clip[: end - p]

    mixed = np.clip(v_pad + bgm_track + sfx_track, -0.98, 0.98)
    raw_mix = work / "audio_master_raw.wav"
    sf.write(str(raw_mix), mixed, SR)

    out_master = work / "audio_master.wav"
    subprocess.run([
        "ffmpeg", "-v", "error", "-y", "-i", str(raw_mix),
        "-af", "loudnorm=I=-14:TP=-1.5:LRA=11",
        "-ar", str(SR), "-ac", "2", str(out_master),
    ], check=True)
    print(f"OK: {out_master} ({dur:.1f}s, voice + ducked cafe lo-fi + scene SFX)")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", required=True, help="Episode output directory with voice.wav & episode_synced.json")
    ap.add_argument("--bgm", default=None, help="Optional custom background music mp3/wav")
    args = ap.parse_args()
    mix_audio(Path(args.work), custom_bgm=args.bgm)


if __name__ == "__main__":
    main()
