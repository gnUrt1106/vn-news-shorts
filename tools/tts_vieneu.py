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
import difflib
import gc
import json
import os
import re
import shutil
import subprocess
import tempfile
import unicodedata
from pathlib import Path

# Guard: never allow Hugging Face cache on Google Drive FUSE (breaks symlinks / safetensors mmap)
if os.environ.get("HF_HOME", "").startswith("/content/drive"):
    os.environ["HF_HOME"] = "/content/hf_cache"
    os.environ["HUGGINGFACE_HUB_CACHE"] = "/content/hf_cache/hub"
    os.makedirs("/content/hf_cache/hub", exist_ok=True)

import numpy as np
import soundfile as sf


def _norm_voice_key(text: str) -> str:
    s = unicodedata.normalize("NFD", str(text or "").lower().replace("đ", "d"))
    s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn")
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def resolve_voice(tts, requested_voice: str | None):
    if not hasattr(tts, "list_preset_voices"):
        return requested_voice
    try:
        presets = tts.list_preset_voices() or []
        print("Available VieNeu preset voices:")
        for p in presets:
            print("  -", p)
        chosen_id = None
        req_norm = _norm_voice_key(requested_voice) if requested_voice else ""
        entries = []
        for p in presets:
            if isinstance(p, (list, tuple)):
                vid = p[-1]
                txt = " ".join(str(x) for x in p)
            else:
                vid = str(p)
                txt = str(p)
            entries.append((vid, txt, _norm_voice_key(vid), _norm_voice_key(txt)))

        if req_norm:
            # 1. Exact normalized match on id or full description
            for vid, _, id_norm, txt_norm in entries:
                if req_norm == id_norm or req_norm == txt_norm:
                    chosen_id = vid
                    break
            # 2. Substring normalized match (handles "Minh Đức" -> "minh_duc" or "Minh Đức (News)")
            if not chosen_id:
                for vid, _, id_norm, txt_norm in entries:
                    if req_norm in id_norm or req_norm in txt_norm:
                        chosen_id = vid
                        break
            # 3. Compact alphanumeric match (handles "minhduc" vs "minh_duc")
            if not chosen_id:
                req_compact = req_norm.replace(" ", "")
                for vid, _, id_norm, txt_norm in entries:
                    if req_compact and (req_compact in id_norm.replace(" ", "") or req_compact in txt_norm.replace(" ", "")):
                        chosen_id = vid
                        break

        # 4. Prefer a news / Minh preset before arbitrary first preset
        if not chosen_id and entries:
            for kw in ("news", "minh"):
                for vid, _, id_norm, txt_norm in entries:
                    if kw in txt_norm or kw in id_norm:
                        chosen_id = vid
                        print(f"Preferred fallback preset voice matching '{kw}': {chosen_id}")
                        break
                if chosen_id:
                    break

        if not chosen_id and entries:
            chosen_id = entries[0][0]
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


def load_tts_glossary() -> dict:
    glossary_path = Path(__file__).resolve().parent.parent / "config" / "tts_glossary.json"
    if glossary_path.exists():
        try:
            return json.loads(glossary_path.read_text(encoding="utf-8"))
        except Exception as e:
            print(f"Warning: could not load {glossary_path}: {e}")
    return {}


def expand_abbreviations_for_tts(text: str, glossary: dict) -> str:
    if not text:
        return text
    out = re.sub(
        r"(?<![0-9A-Za-zÀ-ỹ])USD/VND(?![0-9A-Za-zÀ-ỹ])",
        "đô la Mỹ trên Việt Nam đồng",
        text,
    )
    if not glossary:
        return out
    for abbr in sorted(glossary.keys(), key=len, reverse=True):
        full = glossary[abbr]
        pattern = r"(?<![0-9A-Za-zÀ-ỹ])" + re.escape(abbr) + r"(?![0-9A-Za-zÀ-ỹ])"
        out = re.sub(pattern, full, out)
    return out


def apply_speed_atempo(wav: np.ndarray, sample_rate: int, speed: float, tmp_dir: Path) -> np.ndarray:
    spd = max(0.75, min(1.5, float(speed)))
    if abs(spd - 1.0) <= 0.01:
        return wav
    in_wav = tmp_dir / "_spd_in.wav"
    out_wav = tmp_dir / "_spd_out.wav"
    sf.write(str(in_wav), wav, sample_rate)
    subprocess.run([
        "ffmpeg", "-v", "error", "-y",
        "-i", str(in_wav),
        "-af", f"atempo={spd:.4f}",
        "-ar", str(sample_rate), "-ac", "1",
        str(out_wav),
    ], check=True)
    sped, _ = sf.read(str(out_wav), dtype="float32")
    return np.asarray(sped, dtype=np.float32).squeeze()


def synthesize_lines(
    lines,
    out_dir: Path,
    voice_name: str | None = None,
    ref_wav: str | None = None,
    lead_sec: float = 0.25,
    tail_sec: float = 0.4,
    glossary: dict | None = None,
    speed: float = 1.15,
):
    print(f"[1/3] Initializing VieNeu-TTS (HF_HOME={os.environ.get('HF_HOME')}, speed={speed:.2f}x)...", flush=True)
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
    speed = max(0.75, min(1.5, float(speed)))

    chunks = []
    line_spans = []
    gap_sec = 0.10

    chunks.append(np.zeros(int(max(0.0, lead_sec) * sample_rate), dtype=np.float32))
    cursor = max(0.0, lead_sec)

    with tempfile.TemporaryDirectory(prefix="vieneu_speed_") as tmp_dir_str:
        tmp_dir = Path(tmp_dir_str)
        for item in lines:
            display_vo = (item.get("vo_display") or item["vo"]).strip()
            raw_vo = (item.get("vo_tts") or item["vo"]).strip()
            spoken = expand_abbreviations_for_tts(raw_vo, glossary or {})
            if spoken != item["vo"].strip():
                print(f"  [{item['id']}] TTS expanded: {spoken}", flush=True)
            kwargs = {"text": spoken}
            if use_clone:
                kwargs["ref_audio"] = ref_wav
                kwargs["denoise"] = True
            elif chosen_voice:
                kwargs["voice"] = chosen_voice

            if hasattr(tts, "infer"):
                wav = tts.infer(**kwargs)
            else:
                # Legacy SDK fallback if older version is installed
                wav = tts.generate(text=spoken, voice=ref_wav if use_clone else chosen_voice)

            wav = np.asarray(wav, dtype=np.float32).squeeze()
            wav = apply_speed_atempo(wav, sample_rate, speed, tmp_dir)
            dur = len(wav) / sample_rate
            line_spans.append({
                "id": item["id"],
                "display_text": display_vo,
                "text": spoken,
                "start": round(cursor, 3),
                "end": round(cursor + dur, 3),
                "words": [],
            })
            chunks.append(wav)
            chunks.append(np.zeros(int(gap_sec * sample_rate), dtype=np.float32))
            cursor += dur + gap_sec
            print(f"  [{item['id']}] {dur:.2f}s (speed={speed:.2f}x)")

    tail_len = int(max(0.0, tail_sec) * sample_rate)
    if tail_len > 0:
        chunks.append(np.zeros(tail_len, dtype=np.float32))
    total_dur = round(cursor + max(0.0, tail_sec), 3)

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

    return norm_wav, line_spans, total_dur


def _norm_vi_phonetic(tok: str) -> str:
    """Fold punctuation, diacritics, and common Vietnamese ASR confusions strictly for alignment."""
    cleaned = re.sub(r"[^0-9A-Za-zÀ-ỹđĐ]", "", str(tok or "").lower())
    if not cleaned:
        return ""
    cleaned = cleaned.replace("đ", "d")
    base = "".join(
        ch for ch in unicodedata.normalize("NFD", cleaned)
        if unicodedata.category(ch) != "Mn"
    )
    if base.startswith("gi") and len(base) > 2:
        base = "d" + base[2:]
    elif base.startswith("tr"):
        base = "ch" + base[2:]
    elif base.startswith("r"):
        base = "d" + base[1:]
    elif base.startswith("x"):
        base = "s" + base[1:]
    elif base.startswith("v"):
        base = "d" + base[1:]
    return base


def _distribute_weighted(tokens: list[str], t0: float, t1: float) -> list[tuple[float, float]]:
    n = len(tokens)
    if n == 0:
        return []
    t1 = max(t0 + 0.01 * n, t1)
    weights = [max(2, len(re.sub(r"[^0-9A-Za-zÀ-ỹđĐ]", "", tok))) for tok in tokens]
    total_w = sum(weights) or n
    out = []
    cur = t0
    for w in weights:
        dur = (t1 - t0) * (w / total_w)
        out.append((cur, cur + dur))
        cur += dur
    return out


def align_script_words_to_whisper(
    script_text: str,
    asr_words: list[dict],
    span_start: float,
    span_end: float,
    stats: dict | None = None,
) -> list[dict]:
    """Lock 100% of subtitle text to original script while borrowing timestamps from Whisper."""
    orig_tokens = str(script_text or "").split()
    span_start = float(span_start)
    span_end = max(span_start + 0.06 * max(1, len(orig_tokens)), float(span_end))
    if not orig_tokens:
        return []

    local_asr = []
    for w in asr_words:
        wt = float(w.get("t", 0.0))
        we = float(w.get("e", wt + 0.12))
        if span_start - 0.15 <= wt <= span_end + 0.15:
            ct = max(span_start, min(span_end, wt))
            ce = max(ct + 0.02, min(span_end, we))
            local_asr.append({"w": str(w.get("w", "")), "t": ct, "e": ce})
    local_asr.sort(key=lambda x: x["t"])

    n_orig = len(orig_tokens)
    if not local_asr:
        times = _distribute_weighted(orig_tokens, span_start, span_end)
        if stats is not None:
            stats["matched"] = 0
            stats["total"] = n_orig
        return [
            {"w": tok, "t": round(a, 3), "e": round(max(a + 0.06, b), 3)}
            for tok, (a, b) in zip(orig_tokens, times)
        ]

    norm_orig = [_norm_vi_phonetic(tok) for tok in orig_tokens]
    norm_asr = [_norm_vi_phonetic(w["w"]) for w in local_asr]
    sm = difflib.SequenceMatcher(None, norm_orig, norm_asr, autojunk=False)

    assigned: list[list[float] | None] = [None] * n_orig
    matched_count = 0
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == "equal":
            for offset in range(i2 - i1):
                a_item = local_asr[j1 + offset]
                assigned[i1 + offset] = [a_item["t"], a_item["e"]]
                matched_count += 1
        elif tag == "replace":
            win_t0 = local_asr[j1]["t"]
            win_t1 = max(win_t0 + 0.06 * (i2 - i1), local_asr[j2 - 1]["e"])
            win_t1 = min(span_end, win_t1)
            for offset, (a, b) in enumerate(_distribute_weighted(orig_tokens[i1:i2], win_t0, win_t1)):
                assigned[i1 + offset] = [a, b]
        # "delete" blocks left None and interpolated smoothly below; "insert" blocks ignored

    # Interpolate any remaining gaps ("delete" blocks) between neighbor anchors
    idx = 0
    while idx < n_orig:
        if assigned[idx] is not None:
            idx += 1
            continue
        gap_start = idx
        while idx < n_orig and assigned[idx] is None:
            idx += 1
        gap_end = idx
        prev_e = assigned[gap_start - 1][1] if gap_start > 0 and assigned[gap_start - 1] is not None else span_start
        next_t = assigned[gap_end][0] if gap_end < n_orig and assigned[gap_end] is not None else span_end
        if next_t <= prev_e:
            next_t = min(span_end, prev_e + 0.06 * (gap_end - gap_start))
        for offset, (a, b) in enumerate(_distribute_weighted(orig_tokens[gap_start:gap_end], prev_e, next_t)):
            assigned[gap_start + offset] = [a, b]

    # Enforce monotonic non-decreasing timestamps clamped inside [span_start, span_end]
    result = []
    prev_t = span_start
    for tok, pair in zip(orig_tokens, assigned):
        raw_t = pair[0] if pair else prev_t
        raw_e = pair[1] if pair else raw_t + 0.08
        t = max(span_start, min(span_end, max(prev_t, raw_t)))
        e = max(t + 0.06, min(span_end, raw_e))
        if e < t + 0.06 and span_end >= span_start + 0.06:
            t = max(span_start, min(t, span_end - 0.06))
            e = min(span_end, t + 0.06)
        result.append({"w": tok, "t": round(t, 3), "e": round(e, 3)})
        prev_t = t

    if stats is not None:
        stats["matched"] = matched_count
        stats["total"] = n_orig
    return result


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

    total_matched = 0
    total_tokens = 0
    for span in line_spans:
        stats = {}
        script_txt = span.get("display_text") or span["text"]
        span["words"] = align_script_words_to_whisper(
            script_txt, all_words, span["start"], span["end"], stats=stats
        )
        m = stats.get("matched", 0)
        tot = stats.get("total", len(span["words"]))
        total_matched += m
        total_tokens += tot
        print(f"  [{span['id']}] script-locked alignment: matched {m}/{tot} tokens", flush=True)
    print(f"Script-locked alignment total: matched {total_matched}/{total_tokens} tokens (0% ASR typos)", flush=True)
    return line_spans


def classify_vi_viseme(word: str, rel_pos: float) -> int:
    """Map a Vietnamese word + normalized position [0..1] to viseme:
    0 = closed (M/B/P bilabial onset), 1 = AA (wide open), 2 = OO (round), 3 = EE (flat/smile).
    """
    cleaned = re.sub(r"[^0-9A-Za-zÀ-ỹđĐ]", "", str(word or "").lower())
    if not cleaned:
        return 1
    if rel_pos < 0.18 and cleaned[0] in ("m", "b", "p"):
        return 0
    # Strip combining diacritics while preserving base vowels (a, o, u, e, i, y)
    base = "".join(
        ch for ch in unicodedata.normalize("NFD", cleaned)
        if unicodedata.category(ch) != "Mn"
    )
    has_round = ("o" in base) or ("u" in base)
    has_open = "a" in base
    has_flat = ("e" in base) or ("i" in base) or ("y" in base)
    # Diphthongs like "oa", "ua", "quá", "toàn", "khoản": round onset -> open tail
    if has_round and has_open:
        return 2 if rel_pos < 0.35 else 1
    if has_open:
        return 1
    if has_round:
        return 2
    if has_flat:
        return 3
    return 1


def compute_lipsync(wav_path: Path, spans: list, duration: float, hz: int = 30):
    audio_data, sr = sf.read(str(wav_path), dtype="float32")
    if audio_data.ndim > 1:
        audio_data = audio_data.mean(axis=1)

    n_frames = max(1, int(round(duration * hz)))
    half_win = max(1, int(0.018 * sr))
    rms = np.zeros(n_frames, dtype=np.float32)
    n_samples = len(audio_data)
    for i in range(n_frames):
        center = int(((i + 0.5) / hz) * sr)
        a = max(0, center - half_win)
        b = min(n_samples, center + half_win)
        if b > a:
            seg = audio_data[a:b]
            rms[i] = float(np.sqrt(np.mean(seg * seg)))

    active = rms[rms > 0.008]
    if len(active):
        p92 = float(np.percentile(active, 92))
    else:
        p92 = float(np.max(rms)) if len(rms) else 1.0
    amp_raw = np.clip(rms / max(p92, 1e-4), 0.0, 1.0)

    # Local 180ms moving average to emphasize real syllable peaks & dips
    k = max(3, int(round(0.18 * hz)))
    kernel = np.ones(k, dtype=np.float32) / k
    local_avg = np.convolve(amp_raw, kernel, mode="same")
    mod = np.clip(0.55 + 0.65 * (amp_raw / np.maximum(local_avg, 0.06)), 0.35, 1.25)

    gated = np.where(amp_raw < 0.09, 0.0, np.clip(amp_raw * mod, 0.0, 1.0))

    # Light 3-tap smoothing ONLY across active neighbors so silences stay crisp
    amp_smooth = gated.copy()
    for i in range(1, n_frames - 1):
        if gated[i] > 0.0:
            w_sum = 0.6
            val = 0.6 * gated[i]
            if gated[i - 1] > 0.0:
                val += 0.2 * gated[i - 1]
                w_sum += 0.2
            if gated[i + 1] > 0.0:
                val += 0.2 * gated[i + 1]
                w_sum += 0.2
            amp_smooth[i] = val / w_sum

    # Build sorted flat word list for viseme lookup
    words = []
    for sp in spans:
        for w in sp.get("words", []):
            wt = float(w.get("t", 0.0))
            we = float(w.get("e", wt + 0.22))
            if we <= wt:
                we = wt + 0.12
            words.append({"w": w.get("w", ""), "t": wt, "e": we})
    words.sort(key=lambda x: x["t"])

    lip = [0.0] * n_frames
    vis = [0] * n_frames
    w_idx = 0
    n_words = len(words)
    for i in range(n_frames):
        t = (i + 0.5) / hz
        amp = float(amp_smooth[i])
        if amp < 0.08:
            lip[i] = 0.0
            vis[i] = 0
            continue
        while w_idx < n_words and words[w_idx]["e"] + 0.04 < t:
            w_idx += 1
        matched = None
        for j in range(max(0, w_idx - 1), min(n_words, w_idx + 2)):
            if words[j]["t"] - 0.04 <= t <= words[j]["e"] + 0.04:
                matched = words[j]
                break
        if matched is not None:
            rel_pos = max(0.0, min(1.0, (t - matched["t"]) / max(0.05, matched["e"] - matched["t"])))
            v = classify_vi_viseme(matched["w"], rel_pos)
        else:
            v = 1
        if v == 0:
            amp = min(amp, 0.06)
        lip[i] = round(amp, 3)
        vis[i] = int(v)

    return lip, vis


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--episode", required=True, help="Path to content/YYYY-MM-DD.json")
    ap.add_argument("--out", required=True, help="Output work directory")
    ap.add_argument("--voice", default="Minh Đức", help="Preset VieNeu speaker name (ignored if --ref-wav is set)")
    ap.add_argument("--speed", type=float, default=1.15, help="Speech speed factor via ffmpeg atempo (0.75-1.5, default 1.15)")
    ap.add_argument("--ref-wav", default=None, help="Optional 3-8s clean reference voice for cloning")
    ap.add_argument("--whisper-model", default="large-v3", help="Whisper alignment model size")
    args = ap.parse_args()
    speed = max(0.75, min(1.5, float(args.speed)))

    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    ep = json.loads(Path(args.episode).read_text(encoding="utf-8"))
    lines = ep["script"]["lines"]
    line_ids = {item["id"] for item in lines}
    scenes_in = ep.get("scenes", [])

    lead_sec = 0.25
    if scenes_in and scenes_in[0].get("type") == "intro" and scenes_in[0].get("id") not in line_ids:
        lead_sec = float(scenes_in[0].get("duration", 2.2))

    tail_sec = 0.4
    if scenes_in and scenes_in[-1].get("type") == "outro_card" and scenes_in[-1].get("id") not in line_ids:
        tail_sec = float(scenes_in[-1].get("duration", 2.8))

    glossary = load_tts_glossary()
    norm_wav, spans, duration = synthesize_lines(
        lines,
        out_dir,
        voice_name=args.voice,
        ref_wav=args.ref_wav,
        lead_sec=lead_sec,
        tail_sec=tail_sec,
        glossary=glossary,
        speed=speed,
    )
    spans = align_words_whisper(norm_wav, spans, model_name=args.whisper_model)

    timing = {"duration": duration, "lines": spans}
    timing_path = out_dir / "timing.json"
    timing_path.write_text(json.dumps(timing, ensure_ascii=False, indent=2), encoding="utf-8")

    ep_synced = dict(ep)
    ep_synced["duration"] = duration
    span_by_id = {s["id"]: s for s in spans}
    first_span = spans[0] if spans else None
    new_scenes = []
    for i, sc in enumerate(scenes_in):
        sc_id = sc.get("id")
        sc_type = sc.get("type")
        s = span_by_id.get(sc_id)
        sc2 = dict(sc)
        if sc_type == "intro" and not s:
            sc2["start"] = 0.0
            sc2["end"] = first_span["start"] if first_span else round(lead_sec, 3)
        elif s:
            sc2["start"] = 0.0 if i == 0 else s["start"]
            if i < len(scenes_in) - 1:
                next_sc = scenes_in[i + 1]
                next_s = span_by_id.get(next_sc.get("id"))
                if next_s:
                    sc2["end"] = next_s["start"]
                elif next_sc.get("type") == "outro_card":
                    sc2["end"] = round(s["end"] + 0.16, 3)
                else:
                    sc2["end"] = duration
            else:
                sc2["end"] = duration
        elif sc_type == "outro_card" and not s:
            sc2["start"] = new_scenes[-1]["end"] if new_scenes else max(0.0, round(duration - tail_sec, 3))
            sc2["end"] = duration
        new_scenes.append(sc2)
    ep_synced["scenes"] = new_scenes

    # Compute 30 Hz syllable-aware RMS + Vietnamese vowel visemes directly from voice.wav
    lip, vis = compute_lipsync(norm_wav, spans, duration, hz=30)
    ep_synced["lip_hz"] = 30
    ep_synced["lip"] = lip
    ep_synced["vis"] = vis

    (out_dir / "episode_synced.json").write_text(
        json.dumps(ep_synced, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(f"OK: {norm_wav} ({duration:.1f}s) | {timing_path} | lip/vis frames: {len(lip)}")


if __name__ == "__main__":
    main()
