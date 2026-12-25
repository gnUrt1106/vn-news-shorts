"""High-quality Vietnamese AI TTS (VieNeu-TTS v3 Turbo 48kHz) + faster-whisper large-v3 word alignment.

Runs on Google Colab Pro GPU (L4 / T4 / A100). Produces:
  - <out_dir>/voice.wav           (48kHz loudness-normalized to -14 LUFS)
  - <out_dir>/timing.json         (matches tools/captions.py schema)
  - <out_dir>/episode_synced.json (scene boundaries synced to real voice duration)

Usage:
  python3 tools/tts_vieneu.py --episode content/2026-12-26.json --out outputs/2026-12-26 \
      [--voice "Minh Quân"] [--ref-wav path/to/sample.wav] [--whisper-model large-v3]
"""
import argparse
import gc
import json
import os
import subprocess
from pathlib import Path

# Guard: never allow Hugging Face cache on Google Drive FUSE (breaks symlinks / safetensors mmap)
if os.environ.get("HF_HOME", "").startswith("/content/drive"):
    os.environ["HF_HOME"] = "/content/hf_cache"
    os.environ["HUGGINGFACE_HUB_CACHE"] = "/content/hf_cache/hub"
    os.makedirs("/content/hf_cache/hub", exist_ok=True)

import numpy as np
import soundfile as sf


def resolve_voice(tts, requested_voice: str | None):
    if not hasattr(tts, "list_preset_voices"):
        return requested_voice
    try:
        presets = tts.list_preset_voices() or []
        print("Available VieNeu preset voices:")
        for p in presets:
            print("  -", p)
        chosen_id = None
        if requested_voice:
            for p in presets:
                if isinstance(p, (list, tuple)):
                    if requested_voice in p:
                        chosen_id = p[-1]
                        break
                elif str(p) == requested_voice:
                    chosen_id = requested_voice
                    break
            if not chosen_id:
                req_low = requested_voice.lower()
                for p in presets:
                    txt = " ".join(str(x) for x in p) if isinstance(p, (list, tuple)) else str(p)
                    if req_low in txt.lower():
                        chosen_id = p[-1] if isinstance(p, (list, tuple)) else str(p)
                        break
        if not chosen_id and presets:
            first = presets[0]
            chosen_id = first[-1] if isinstance(first, (list, tuple)) else str(first)
            print(f"Using first available preset voice: {chosen_id}")
        if chosen_id and hasattr(tts, "get_preset_voice"):
            try:
                return tts.get_preset_voice(chosen_id)
            except Exception as ge:
                print(f"get_preset_voice({chosen_id!r}) fallback to string: {ge}")
                return chosen_id
        return chosen_id
    except Exception as e:
        print("Could not list preset voices:", e)
        return requested_voice


def synthesize_lines(lines, out_dir: Path, voice_name: str | None = None, ref_wav: str | None = None):
    import shutil
    print(f"[1/3] Initializing VieNeu-TTS (HF_HOME={os.environ.get('HF_HOME')})...", flush=True)
    from vieneu import Vieneu

    try:
        tts = Vieneu()
    except Exception as e:
        if "SafetensorError" in type(e).__name__ or "header too large" in str(e):
            # Auto-recover from corrupted HF cache (partial download or Drive FUSE symlink issue)
            fresh = "/content/hf_cache_fresh" if os.path.exists("/content") else "/tmp/hf_cache_fresh"
            print(f"Detected corrupted HF safetensors cache ({e}). Retrying cleanly in {fresh}...", flush=True)
            shutil.rmtree(fresh, ignore_errors=True)
            os.makedirs(fresh, exist_ok=True)
            os.environ["HF_HOME"] = fresh
            os.environ["HUGGINGFACE_HUB_CACHE"] = os.path.join(fresh, "hub")
            try:
                import huggingface_hub.constants as hfc
                hfc.HF_HOME = fresh
                hfc.HF_HUB_CACHE = os.path.join(fresh, "hub")
            except Exception:
                pass
            tts = Vieneu()
        else:
            raise
    sample_rate = int(getattr(tts, "sample_rate", 48000))
    use_clone = bool(ref_wav and os.path.exists(ref_wav))
    chosen_voice = None if use_clone else resolve_voice(tts, voice_name)

    chunks = []
    line_spans = []
    lead_sec = 0.25
    gap_sec = 0.16

    chunks.append(np.zeros(int(lead_sec * sample_rate), dtype=np.float32))
    cursor = lead_sec

    for item in lines:
        text = item["vo"].strip()
        kwargs = {"text": text}
        if use_clone:
            kwargs["ref_audio"] = ref_wav
            kwargs["denoise"] = True
        elif chosen_voice:
            kwargs["voice"] = chosen_voice

        if hasattr(tts, "infer"):
            wav = tts.infer(**kwargs)
        else:
            # Legacy SDK fallback if older version is installed
            wav = tts.generate(text=text, voice=ref_wav if use_clone else chosen_voice)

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
        print(f"  [{item['id']}] {dur:.2f}s")

    raw_wav = out_dir / "voice_raw.wav"
    full = np.concatenate(chunks)
    sf.write(str(raw_wav), full, sample_rate)

    # Loudness-normalize to -14 LUFS for mobile TikTok clarity
    norm_wav = out_dir / "voice.wav"
    subprocess.run([
        "ffmpeg", "-v", "error", "-y", "-i", str(raw_wav),
        "-af", "loudnorm=I=-14:TP=-1.5:LRA=11",
        "-ar", "48000", str(norm_wav),
    ], check=True)

    # Free VieNeu-TTS CUDA memory before loading Whisper large-v3
    del tts
    gc.collect()
    try:
        import torch
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
    except Exception:
        pass

    return norm_wav, line_spans, round(cursor + 0.4, 3)


def align_words_whisper(wav_path: Path, line_spans: list, model_name: str = "large-v3"):
    import torch
    from transformers import AutoModelForSpeechSeq2Seq, AutoProcessor, pipeline

    model_map = {
        "large-v3": "openai/whisper-large-v3",
        "large-v3-turbo": "openai/whisper-large-v3-turbo",
        "medium": "openai/whisper-medium",
        "small": "openai/whisper-small",
    }
    model_id = model_name if "/" in model_name else model_map.get(model_name, "openai/whisper-large-v3")

    use_cuda = torch.cuda.is_available()
    device = "cuda:0" if use_cuda else "cpu"
    torch_dtype = torch.float16 if use_cuda else torch.float32
    print(f"Aligning Vietnamese word timestamps with transformers Whisper '{model_id}' on {device} ({torch_dtype})...", flush=True)

    # Decode & resample via ffmpeg -> 16 kHz mono float32 ndarray (avoids PyAV / libcublas12 issues)
    tmp_16k = wav_path.parent / "_whisper_16k.wav"
    subprocess.run([
        "ffmpeg", "-v", "error", "-y", "-i", str(wav_path),
        "-ar", "16000", "-ac", "1", "-c:a", "pcm_f32le", str(tmp_16k),
    ], check=True)
    audio_16k, _ = sf.read(str(tmp_16k), dtype="float32")
    if audio_16k.ndim > 1:
        audio_16k = audio_16k.mean(axis=1)
    audio_16k = np.ascontiguousarray(audio_16k, dtype=np.float32)

    try:
        model = AutoModelForSpeechSeq2Seq.from_pretrained(
            model_id, dtype=torch_dtype, low_cpu_mem_usage=True, use_safetensors=True
        )
    except TypeError:
        model = AutoModelForSpeechSeq2Seq.from_pretrained(
            model_id, torch_dtype=torch_dtype, low_cpu_mem_usage=True, use_safetensors=True
        )
    model.to(device)
    processor = AutoProcessor.from_pretrained(model_id)

    try:
        asr = pipeline(
            "automatic-speech-recognition",
            model=model,
            tokenizer=processor.tokenizer,
            feature_extractor=processor.feature_extractor,
            chunk_length_s=30,
            batch_size=1,
            dtype=torch_dtype,
            device=device,
        )
    except TypeError:
        asr = pipeline(
            "automatic-speech-recognition",
            model=model,
            tokenizer=processor.tokenizer,
            feature_extractor=processor.feature_extractor,
            chunk_length_s=30,
            batch_size=1,
            torch_dtype=torch_dtype,
            device=device,
        )

    with torch.inference_mode():
        res = asr(
            {"raw": audio_16k, "sampling_rate": 16000},
            return_timestamps="word",
            generate_kwargs={"language": "vietnamese", "task": "transcribe", "num_beams": 1},
        )
    all_words = []
    for ch in res.get("chunks", []):
        tok = str(ch.get("text", "")).strip()
        ts = ch.get("timestamp") or (None, None)
        if tok:
            t = round(float(ts[0] if ts[0] is not None else 0.0), 3)
            e = round(float(ts[1] if ts[1] is not None else t + 0.25), 3)
            all_words.append({"w": tok, "t": t, "e": e})

    # Free L4 VRAM immediately so FLUX.1-schnell has full headroom
    del asr, model, processor
    gc.collect()
    if use_cuda:
        torch.cuda.empty_cache()

    for span in line_spans:
        wlist = [
            {"w": w["w"], "t": w["t"]}
            for w in all_words
            if span["start"] - 0.15 <= w["t"] <= span["end"] + 0.15
        ]
        if not wlist:
            orig = span["text"].split()
            step = max(0.08, (span["end"] - span["start"]) / max(1, len(orig)))
            wlist = [{"w": tok, "t": round(span["start"] + i * step, 3)} for i, tok in enumerate(orig)]
        span["words"] = wlist
    return line_spans


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--episode", required=True, help="Path to content/YYYY-MM-DD.json")
    ap.add_argument("--out", required=True, help="Output work directory")
    ap.add_argument("--voice", default="Adam bựa", help="Preset VieNeu speaker name (ignored if --ref-wav is set)")
    ap.add_argument("--ref-wav", default=None, help="Optional 3-8s clean reference voice for cloning")
    ap.add_argument("--whisper-model", default="large-v3", help="faster-whisper model size")
    args = ap.parse_args()

    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    ep = json.loads(Path(args.episode).read_text(encoding="utf-8"))
    lines = ep["script"]["lines"]

    norm_wav, spans, duration = synthesize_lines(
        lines, out_dir, voice_name=args.voice, ref_wav=args.ref_wav
    )
    spans = align_words_whisper(norm_wav, spans, model_name=args.whisper_model)

    timing = {"duration": duration, "lines": spans}
    timing_path = out_dir / "timing.json"
    timing_path.write_text(json.dumps(timing, ensure_ascii=False, indent=2), encoding="utf-8")

    ep_synced = dict(ep)
    ep_synced["duration"] = duration
    span_by_id = {s["id"]: s for s in spans}
    new_scenes = []
    scenes_in = ep.get("scenes", [])
    for i, sc in enumerate(scenes_in):
        s = span_by_id.get(sc.get("id"))
        sc2 = dict(sc)
        if s:
            sc2["start"] = 0.0 if i == 0 else s["start"]
            if i < len(scenes_in) - 1:
                next_s = span_by_id.get(scenes_in[i + 1].get("id"))
                sc2["end"] = next_s["start"] if next_s else s["end"]
            else:
                sc2["end"] = duration
        new_scenes.append(sc2)
    ep_synced["scenes"] = new_scenes

    # Compute 30 Hz normalized RMS lip-sync envelope directly from voice.wav (0 extra GPU cost)
    audio_data, sr = sf.read(str(norm_wav), dtype="float32")
    if audio_data.ndim > 1:
        audio_data = audio_data.mean(axis=1)
    hop = max(1, int(sr / 30))
    n_frames = max(1, int(np.ceil(len(audio_data) / hop)))
    rms = np.zeros(n_frames, dtype=np.float32)
    for i in range(n_frames):
        seg = audio_data[i * hop: (i + 1) * hop]
        rms[i] = float(np.sqrt(np.mean(seg * seg))) if len(seg) else 0.0
    p95 = float(np.percentile(rms, 95)) if len(rms) else 1.0
    norm_rms = np.clip(rms / max(p95, 1e-4), 0.0, 1.0)
    ep_synced["lip_hz"] = 30
    ep_synced["lip"] = [round(float(x), 3) for x in norm_rms]

    (out_dir / "episode_synced.json").write_text(
        json.dumps(ep_synced, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(f"OK: {norm_wav} ({duration:.1f}s) | {timing_path} | lip frames: {len(ep_synced['lip'])}")


if __name__ == "__main__":
    main()
