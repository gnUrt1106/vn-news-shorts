"""Free Vietnamese AI TTS (VieNeu-TTS) + faster-whisper word-level timing alignment.

Runs best on Google Colab Pro GPU (T4 / L4). Produces:
  - <out_dir>/voice.wav      (48kHz normalized audio)
  - <out_dir>/timing.json    (matches tools/captions.py schema)

Usage:
  python3 tools/tts_vieneu.py --episode content/2026-12-25.json --out outputs/2026-12-25 \
      [--ref-wav path/to/3s_sample.wav] [--whisper-model medium]
"""
import argparse
import json
import os
import subprocess
from pathlib import Path

import numpy as np
import soundfile as sf


def synthesize_lines(lines, out_dir: Path, ref_wav: str | None = None, sample_rate: int = 48000):
    from vieneu import Vieneu

    tts = Vieneu()
    chunks = []
    line_spans = []
    lead_sec = 0.25
    gap_sec = 0.16

    chunks.append(np.zeros(int(lead_sec * sample_rate), dtype=np.float32))
    cursor = lead_sec

    for item in lines:
        text = item["vo"].strip()
        kwargs = {"text": text, "language": "vi"}
        if ref_wav and os.path.exists(ref_wav):
            kwargs["voice"] = ref_wav
        wav = tts.generate(**kwargs)
        wav = np.asarray(wav, dtype=np.float32).squeeze()
        dur = len(wav) / sample_rate
        line_spans.append({
            "id": item["id"],
            "text": text,
            "start": round(cursor, 3),
            "end": round(cursor + dur, 3),
            "words": [],
        })
        chunks.append(wav)
        chunks.append(np.zeros(int(gap_sec * sample_rate), dtype=np.float32))
        cursor += dur + gap_sec

    raw_wav = out_dir / "voice_raw.wav"
    full = np.concatenate(chunks)
    sf.write(str(raw_wav), full, sample_rate)

    # Loudness-normalize to -14 LUFS for TikTok mobile playback
    norm_wav = out_dir / "voice.wav"
    subprocess.run([
        "ffmpeg", "-v", "error", "-y", "-i", str(raw_wav),
        "-af", "loudnorm=I=-14:TP=-1.5:LRA=11",
        "-ar", "48000", str(norm_wav),
    ], check=True)
    return norm_wav, line_spans, round(cursor + 0.4, 3)


def align_words_whisper(wav_path: Path, line_spans: list, model_name: str = "medium"):
    from faster_whisper import WhisperModel

    device = "cuda" if os.path.exists("/dev/nvidia0") else "cpu"
    compute = "float16" if device == "cuda" else "int8"
    model = WhisperModel(model_name, device=device, compute_type=compute)

    segments, _ = model.transcribe(str(wav_path), language="vi", word_timestamps=True)
    all_words = []
    for seg in segments:
        for w in (seg.words or []):
            tok = w.word.strip()
            if tok:
                all_words.append({"w": tok, "t": round(float(w.start), 3), "e": round(float(w.end), 3)})

    # Assign transcribed words into the matching line window
    for span in line_spans:
        wlist = [
            {"w": w["w"], "t": w["t"]}
            for w in all_words
            if span["start"] - 0.15 <= w["t"] <= span["end"] + 0.15
        ]
        if not wlist:
            # Fallback: evenly space original words if whisper missed a short segment
            orig = span["text"].split()
            step = max(0.08, (span["end"] - span["start"]) / max(1, len(orig)))
            wlist = [{"w": tok, "t": round(span["start"] + i * step, 3)} for i, tok in enumerate(orig)]
        span["words"] = wlist
    return line_spans


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--episode", required=True, help="Path to content/YYYY-MM-DD.json")
    ap.add_argument("--out", required=True, help="Output work directory")
    ap.add_argument("--ref-wav", default=None, help="Optional 3-5s clean reference voice for cloning")
    ap.add_argument("--whisper-model", default="medium", help="faster-whisper model size")
    args = ap.parse_args()

    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    ep = json.loads(Path(args.episode).read_text(encoding="utf-8"))
    lines = ep["script"]["lines"]

    norm_wav, spans, duration = synthesize_lines(lines, out_dir, ref_wav=args.ref_wav)
    spans = align_words_whisper(norm_wav, spans, model_name=args.whisper_model)

    timing = {"duration": duration, "lines": spans}
    timing_path = out_dir / "timing.json"
    timing_path.write_text(json.dumps(timing, ensure_ascii=False, indent=2), encoding="utf-8")

    # Also update episode scene boundaries proportionally so 3D cuts match actual voiceover
    ep_synced = dict(ep)
    ep_synced["duration"] = duration
    span_by_id = {s["id"]: s for s in spans}
    new_scenes = []
    for i, sc in enumerate(ep.get("scenes", [])):
        s = span_by_id.get(sc.get("id"))
        sc2 = dict(sc)
        if s:
            sc2["start"] = 0.0 if i == 0 else s["start"]
            sc2["end"] = duration if i == len(ep["scenes"]) - 1 else s["end"]
        new_scenes.append(sc2)
    ep_synced["scenes"] = new_scenes
    (out_dir / "episode_synced.json").write_text(
        json.dumps(ep_synced, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(f"OK: {norm_wav} ({duration:.1f}s) | {timing_path}")


if __name__ == "__main__":
    main()
