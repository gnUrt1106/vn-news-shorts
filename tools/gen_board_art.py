"""Generate stylized editorial board illustrations on L4 GPU (24GB VRAM) for 3D news scenes.

Supports:
  - black-forest-labs/FLUX.1-schnell (Apache 2.0, gated on HF — requires HF_TOKEN; default)
  - Tongyi-MAI/Z-Image-Turbo         (Apache 2.0, ungated, 8 steps, fast 6B DiT — auto fallback)
  - stabilityai/sdxl-turbo           (ungated fallback, 4 steps)
  - none                             (skip AI generation; uses clean typographic board or custom images)

If a custom image already exists at content/images/<episode_id>/<scene_id>.{jpg,png}, it is
automatically used instead of generating a new image!

Usage:
  python3 tools/gen_board_art.py --episode-json outputs/2026-12-26/episode_synced.json \
      --art-dir content/_art --model black-forest-labs/FLUX.1-schnell
"""
import argparse
import gc
import hashlib
import json
import os
from pathlib import Path

# Guard against Drive FUSE cache corruption
if os.environ.get("HF_HOME", "").startswith("/content/drive"):
    os.environ["HF_HOME"] = "/content/hf_cache"
    os.environ["HUGGINGFACE_HUB_CACHE"] = "/content/hf_cache/hub"
    os.makedirs("/content/hf_cache/hub", exist_ok=True)


STYLE_SUFFIX = (
    ", bold stylized 3D editorial news illustration, clear iconic central visual metaphor, "
    "bright sunlit studio lighting, vivid high-contrast colors, clean panoramic wide composition, "
    "no text, no words, no letters, no numbers, no watermark"
)


def default_prompt_for(scene: dict) -> str:
    if scene.get("art_prompt"):
        return scene["art_prompt"] + STYLE_SUFFIX
    title = scene.get("headline", "")
    badge = scene.get("badge", "")
    return f"Vietnamese economic news editorial illustration representing {badge} {title}" + STYLE_SUFFIX


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--episode-json", required=True, help="Path to episode_synced.json")
    ap.add_argument("--art-dir", default="content/_art", help="Directory under repo to store generated JPGs")
    ap.add_argument("--custom-dir", default="content/images", help="Optional user-supplied images root")
    ap.add_argument("--model", default="black-forest-labs/FLUX.1-schnell", help="Diffusers model ID or 'none'")
    ap.add_argument("--force", action="store_true", help="Regenerate cached AI board illustrations")
    args = ap.parse_args()

    ep_path = Path(args.episode_json)
    ep = json.loads(ep_path.read_text(encoding="utf-8"))
    ep_id = ep.get("id", "ep")
    repo_root = Path(__file__).resolve().parent.parent
    art_dir = Path(args.art_dir)
    art_dir.mkdir(parents=True, exist_ok=True)
    custom_root = Path(args.custom_dir) / ep_id

    scenes = ep.get("scenes", [])
    to_generate = []
    for idx, sc in enumerate(scenes):
        sid = sc.get("id") or f"s{idx}"
        # Skip bumper cards unless an explicit art_prompt was provided
        if sc.get("type") in ("intro", "outro_card") and not sc.get("art_prompt"):
            continue
        # 1. Check explicit scene "image" field relative to repo root
        explicit_img = sc.get("image")
        if explicit_img:
            rel_path = Path(explicit_img)
            cand_path = rel_path if rel_path.is_absolute() else (repo_root / rel_path)
            if cand_path.exists():
                sc["art"] = explicit_img if explicit_img.startswith("../") else f"../{explicit_img.lstrip('./')}"
                print(f"[{sid}] Using explicit scene image: {cand_path}")
                continue
        # 2. Check user-supplied / crawled / Nano-Banana image in content/images/<ep_id>/<sid>.*
        found_custom = None
        for ext in (".jpg", ".jpeg", ".png", ".webp"):
            p = custom_root / f"{sid}{ext}"
            if p.exists():
                found_custom = p
                break
        if found_custom:
            sc["art"] = f"../content/images/{ep_id}/{found_custom.name}"
            print(f"[{sid}] Using custom image: {found_custom}")
            continue

        prompt = default_prompt_for(sc)
        h8 = hashlib.sha1(f"{args.model}|{prompt}".encode("utf-8")).hexdigest()[:8]
        out_jpg = art_dir / f"{ep_id}_{sid}_{h8}.jpg"
        if out_jpg.exists() and not args.force:
            sc["art"] = f"../content/_art/{out_jpg.name}"
            print(f"[{sid}] Reusing cached art: {out_jpg}")
            continue

        if args.model.lower() != "none":
            to_generate.append((sc, sid, out_jpg, prompt))

    if to_generate:
        import torch
        from diffusers import DiffusionPipeline

        if not torch.cuda.is_available():
            print("CUDA not available; skipping AI board art generation.")
        else:
            token = os.environ.get("HF_TOKEN") or None
            raw_candidates = [args.model, "Tongyi-MAI/Z-Image-Turbo", "stabilityai/sdxl-turbo"]
            candidates = list(dict.fromkeys(raw_candidates))
            pipe = None
            chosen_model = None
            for cand in candidates:
                dtype = torch.float16 if "sdxl-turbo" in cand.lower() else torch.bfloat16
                print(f"Loading {cand} on GPU ({torch.cuda.get_device_name(0)}, {dtype})...", flush=True)
                try:
                    try:
                        pipe = DiffusionPipeline.from_pretrained(cand, torch_dtype=dtype, token=token)
                    except TypeError:
                        pipe = DiffusionPipeline.from_pretrained(cand, dtype=dtype, token=token)
                    chosen_model = cand
                    break
                except Exception as e:
                    msg = f"{type(e).__name__}: {e}"
                    print(f"Warning: could not load {cand} ({msg[:220]}). Trying next fallback...", flush=True)
                    pipe = None

            if pipe is None or chosen_model is None:
                print("Warning: all board art models failed to load; continuing without AI board art.", flush=True)
            else:
                if "flux" in chosen_model.lower() and hasattr(pipe, "enable_model_cpu_offload"):
                    pipe.enable_model_cpu_offload()
                else:
                    pipe.to("cuda")

                steps = 8 if "z-image" in chosen_model.lower() else 4
                with torch.inference_mode():
                    for i, (sc, sid, out_jpg, prompt) in enumerate(to_generate):
                        print(f"[{sid}] Generating with {chosen_model} ({steps} steps): {prompt[:90]}...", flush=True)
                        gen = torch.Generator(device="cuda").manual_seed(1000 + i)
                        img = pipe(
                            prompt=prompt,
                            width=896,
                            height=448,
                            num_inference_steps=steps,
                            guidance_scale=0.0,
                            generator=gen,
                        ).images[0]
                        img.convert("RGB").save(out_jpg, quality=92)
                        sc["art"] = f"../content/_art/{out_jpg.name}"
                        print(f"[{sid}] Saved -> {out_jpg}", flush=True)

                del pipe
                gc.collect()
                torch.cuda.empty_cache()
    else:
        print("All scenes already have crawled/Nano-Banana images — skipping GPU diffusion model!", flush=True)

    ep["scenes"] = scenes
    ep_path.write_text(json.dumps(ep, ensure_ascii=False, indent=2), encoding="utf-8")
    print("OK: updated scene art references in", ep_path)


if __name__ == "__main__":
    main()
