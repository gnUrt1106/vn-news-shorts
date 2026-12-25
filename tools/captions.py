# Word-by-word Vietnamese TikTok captions overlay (transparent .mov via Pillow + FFmpeg).
# Reads timing.json (+ optional cards.json) from current working dir or --work.
# Highlights active spoken word in bright yellow (#ffd400) inside TikTok safe zone (CAP_Y=0.63).
import argparse
import json
import os
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


def find_font():
    env_font = os.environ.get("FONT")
    if env_font and os.path.exists(env_font):
        return env_font
    here = Path(__file__).resolve().parent
    candidates = [
        here.parent / "engine" / "film" / "BeVietnamPro-ExtraBold.ttf",
        here.parent / "engine" / "film" / "Inter-Black.otf",
        Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
        Path("/System/Library/Fonts/Supplemental/Arial Bold.ttf"),
    ]
    for p in candidates:
        if p.exists():
            return str(p)
    raise FileNotFoundError("No bold Vietnamese-compatible font found. Set FONT=/path/to/font.ttf")


def merge_caption_tokens(raw_words):
    attach_prefix = (",", ".", "%", ":", ";", "!", "?", "…", ")", "]", "”", "’", "-", "–")
    attach_exact = {"%", "đ"}
    merged = []
    for item in raw_words:
        tok = str(item.get("w", "")).strip()
        if not tok:
            continue
        if merged and (tok.startswith(attach_prefix) or tok in attach_exact):
            merged[-1]["w"] = merged[-1]["w"] + tok
        else:
            merged.append({**item, "w": tok})
    return merged


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", default=".", help="Directory containing timing.json")
    ap.add_argument("--fps", type=int, default=int(os.environ.get("FPS", 30)))
    ap.add_argument("--cap-y", type=float, default=float(os.environ.get("CAP_Y", 0.63)))
    args = ap.parse_args()

    work = Path(args.work)
    timing = json.loads((work / "timing.json").read_text(encoding="utf-8"))
    dur = float(timing["duration"])
    W, H = 1080, 1920
    font_path = find_font()

    # Build 2-3 word chunks so Vietnamese phrases read naturally while active word pops yellow
    raw_words = [w for l in timing["lines"] for w in l["words"]]
    all_words = merge_caption_tokens(raw_words)
    items = []
    for i, w in enumerate(all_words):
        t0 = float(w["t"])
        t1 = min(float(all_words[i + 1]["t"]) if i + 1 < len(all_words) else t0 + 0.8, t0 + 1.2)
        group_start = (i // 3) * 3
        phrase = all_words[group_start: group_start + 3]
        active_idx = i - group_start
        items.append((t0, t1, phrase, active_idx))

    cuts = sorted({0.0, dur, *[round(x, 3) for it in items for x in it[:2] if 0.0 <= x < dur]})
    cap_dir = work / "cap"
    cap_dir.mkdir(parents=True, exist_ok=True)
    concat_lines = []
    cache = {}

    for a, b in zip(cuts, cuts[1:]):
        mid = (a + b) / 2
        active = next((it for it in items if it[0] <= mid < it[1]), None)
        key = (
            tuple(x["w"] for x in active[2]),
            active[3],
        ) if active else ("__empty__", -1)

        if key not in cache:
            im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
            if active:
                d = ImageDraw.Draw(im)
                words = [x["w"].strip('"“”') for x in active[2]]
                size = 86
                f = ImageFont.truetype(font_path, size)
                full_text = " ".join(words)
                while d.textlength(full_text, font=f) > W - 160 and size > 48:
                    size -= 4
                    f = ImageFont.truetype(font_path, size)
                total_w = d.textlength(full_text, font=f)
                x = (W - total_w) / 2
                y = H * args.cap_y
                space_w = d.textlength(" ", font=f)
                for idx, tok in enumerate(words):
                    fill = (255, 212, 0, 255) if idx == active[3] else (255, 255, 255, 255)
                    d.text(
                        (x, y),
                        tok,
                        font=f,
                        fill=fill,
                        anchor="lm",
                        stroke_width=max(7, size // 9),
                        stroke_fill=(0, 0, 0, 255),
                    )
                    x += d.textlength(tok, font=f) + space_w
            p = cap_dir / f"s{len(cache):04d}.png"
            im.save(p)
            cache[key] = p.name

        concat_lines += [f"file '{cache[key]}'", f"duration {max(0.001, b - a):.3f}"]

    if concat_lines:
        last_name = concat_lines[-2].split("'")[1]
        concat_lines.append(f"file '{last_name}'")
    (cap_dir / "list.txt").write_text("\n".join(concat_lines) + "\n", encoding="utf-8")

    out_mov = cap_dir / "overlay.mov"
    subprocess.run([
        "ffmpeg", "-v", "error", "-y",
        "-f", "concat", "-safe", "0", "-i", str(cap_dir / "list.txt"),
        "-vf", f"fps={args.fps},format=rgba",
        "-c:v", "png", "-t", f"{dur:.3f}", str(out_mov),
    ], check=True)
    print(f"OK: {out_mov} ({len(cache)} unique caption frames @ {args.fps}fps)")


if __name__ == "__main__":
    main()
