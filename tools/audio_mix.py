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


def sfx_intro_stinger(sr=SR):
    """~1.4s upbeat Vietnamese cafe broadcast intro stinger."""
    dur = 1.4
    n = int(sr * dur)
    out = np.zeros(n, dtype=np.float32)
    # Rising warm Rhodes triad arpeggio: C5 -> E5 -> G5 -> B5
    notes = [523.25, 659.25, 783.99, 987.77]
    for idx, f in enumerate(notes):
        start = int((0.08 + idx * 0.09) * sr)
        ndur = dur - (0.08 + idx * 0.09)
        nt = np.linspace(0, ndur, max(1, n - start), endpoint=False, dtype=np.float32)
        env = np.minimum(1.0, nt / 0.015) * np.exp(-nt * 3.8)
        tone = (
            0.68 * np.sin(2 * np.pi * f * nt)
            + 0.22 * np.sin(2 * np.pi * 2 * f * nt) * np.exp(-nt * 5.0)
            + 0.10 * np.sin(2 * np.pi * 3 * f * nt) * np.exp(-nt * 7.5)
        )
        out[start:] += tone * env * 0.22
    # Subtle bamboo knock at t = 0.05s
    pop = sfx_bamboo_pop(sr)
    p0 = int(0.05 * sr)
    out[p0: p0 + len(pop)] += pop * 0.75
    # Soft rising air whoosh sweeping into t = 1.2s
    wn = int(1.1 * sr)
    rng = np.random.default_rng(19)
    noise = rng.standard_normal(wn).astype(np.float32)
    smooth = np.convolve(noise, np.ones(22, dtype=np.float32) / 22, mode="same")
    wt = np.linspace(0, 1, wn, dtype=np.float32)
    w_env = (wt ** 2.2) * np.sin(np.pi * wt)
    ws = int(0.1 * sr)
    out[ws: ws + wn] += smooth * w_env * 0.16
    peak = float(np.max(np.abs(out))) if len(out) else 1.0
    if peak > 0.28:
        out *= 0.28 / peak
    return out


def sfx_outro_chime(sr=SR):
    """~1.1s warm resolving major-9th bell/chime chord."""
    dur = 1.1
    t = np.linspace(0, dur, int(sr * dur), endpoint=False, dtype=np.float32)
    freqs = [392.00, 493.88, 587.33, 739.99, 880.00]  # G4 B4 D5 F#5 A5
    env = np.minimum(1.0, t / 0.02) * np.exp(-t * 3.1)
    sig = np.zeros_like(t)
    for f in freqs:
        sig += (
            0.72 * np.sin(2 * np.pi * f * t)
            + 0.20 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t * 6.0)
        )
    sig /= len(freqs)
    out = sig * env
    peak = float(np.max(np.abs(out))) if len(out) else 1.0
    if peak > 0.22:
        out *= 0.22 / peak
    return out


def sfx_boom_alert(sr=SR):
    """~0.35s warm sub-bass impact drop for shock/alert scenes."""
    dur = 0.35
    t = np.linspace(0, dur, int(sr * dur), endpoint=False, dtype=np.float32)
    freq = 115.0 * np.exp(-t * 5.2) + 42.0
    phase = 2 * np.pi * np.cumsum(freq) / sr
    env = np.minimum(1.0, t / 0.012) * np.exp(-t * 8.5)
    return np.sin(phase) * env * 0.34


def sfx_callout_pop(sr=SR):
    """~0.12s bright upward bubble pop synced with kinetic stat callouts."""
    dur = 0.12
    t = np.linspace(0, dur, int(sr * dur), endpoint=False, dtype=np.float32)
    freq = 420.0 + (920.0 - 420.0) * (t / dur) ** 0.7
    phase = 2 * np.pi * np.cumsum(freq) / sr
    env = np.minimum(1.0, t / 0.01) * np.exp(-t * 24.0)
    return np.sin(phase) * env * 0.20


def sfx_cash_ping(sr=SR):
    """~0.28s sparkling metallic coin/bell ping."""
    dur = 0.28
    t = np.linspace(0, dur, int(sr * dur), endpoint=False, dtype=np.float32)
    sig = 0.65 * np.sin(2 * np.pi * 1568.0 * t) + 0.35 * np.sin(2 * np.pi * 2349.3 * t)
    return sig * np.exp(-t * 14.0) * 0.16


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

    # Place crisp transition SFX at scene cuts + branded intro/outro stingers + impact/callout SFX
    sfx_track = np.zeros(n_total, dtype=np.float32)
    whoosh = sfx_whoosh(SR)
    pop = sfx_bamboo_pop(SR)
    ting = sfx_ting(SR)
    intro_stinger = sfx_intro_stinger(SR)
    outro_chime = sfx_outro_chime(SR)
    boom_alert = sfx_boom_alert(SR)
    callout_pop = sfx_callout_pop(SR)
    cash_ping = sfx_cash_ping(SR)
    scenes = ep.get("scenes", [])
    has_intro = bool(scenes and scenes[0].get("type") == "intro")
    spoken_seen = 0

    def place(clip, start_sec):
        p = max(0, int(start_sec * SR))
        end = min(n_total, p + len(clip))
        if p < end:
            sfx_track[p:end] += clip[: end - p]

    for i, sc in enumerate(scenes):
        t_cut = float(sc.get("start", 0.0))
        t_end = float(sc.get("end", t_cut + 5.0))
        sc_type = sc.get("type")
        if sc_type == "intro":
            place(intro_stinger, 0.0)
        elif sc_type == "outro_card":
            place(outro_chime, t_cut - 0.04)
        else:
            if spoken_seen == 0 and not has_intro:
                place(ting, 0.15)
            elif spoken_seen == 0:
                place(whoosh, t_cut - 0.08)
            else:
                place(pop if spoken_seen % 2 == 1 else whoosh, t_cut - 0.05)
            if sc.get("impact"):
                place(boom_alert, t_cut)
            elif sc.get("set") == "bank_vault" and spoken_seen > 0:
                place(cash_ping, t_cut + 0.18)
            if sc.get("callout"):
                t_pop = t_cut + max(0.15, (t_end - t_cut) * 0.10)
                place(callout_pop, t_pop)
            spoken_seen += 1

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
