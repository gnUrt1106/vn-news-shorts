#!/usr/bin/env python3
"""Collect top 20 daily Vietnam economic news items + real article photos (with Nano Banana fallback).

Stdlib-only Python CLI (plus system ffprobe/ffmpeg for image validation & 896x448 cover-crop).
Supports 3 modes:
  1. Collect 20 daily VN news items from RSS feeds:
     python3 tools/collect_news.py --limit 20 --out content/digest/2026-12-26.json
  2. Download, validate & cover-crop a crawled image (or article URL -> og:image):
     python3 tools/collect_news.py --fetch-image "https://..." --save content/images/2026-12-26/vnindex.jpg
  3. Batch-download real photos for every scene in an episode JSON:
     python3 tools/collect_news.py --download-for-episode content/2026-12-26.json
"""
import argparse
import datetime as dt
import email.utils
import html
import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)

FEEDS = [
    ("VnExpress", "https://vnexpress.net/rss/kinh-doanh.rss"),
    ("CafeF", "https://cafef.vn/thi-truong-chung-khoan.rss"),
    ("CafeF", "https://cafef.vn/tai-chinh-ngan-hang.rss"),
    ("CafeF", "https://cafef.vn/vi-mo-dau-tu.rss"),
    ("Tuổi Trẻ", "https://tuoitre.vn/rss/kinh-doanh.rss"),
    ("Thanh Niên", "https://thanhnien.vn/rss/kinh-te.rss"),
    ("Dân Trí", "https://dantri.com.vn/rss/kinh-doanh.rss"),
    ("VnEconomy", "https://vneconomy.vn/tai-chinh.rss"),
    ("VnEconomy", "https://vneconomy.vn/chung-khoan.rss"),
    ("Vietstock", "https://vietstock.vn/761/kinh-te/vi-mo.rss"),
    ("Vietstock", "https://vietstock.vn/830/chung-khoan/co-phieu.rss"),
]

PILLAR_KEYWORDS = {
    "vnindex": [
        "vn-index", "vnindex", "chứng khoán", "cổ phiếu", "hose", "hnx", "upcom",
        "khối ngoại", "bán ròng", "mua ròng", "thanh khoản", "bất động sản",
        "tự doanh", "margin", "vốn hóa", "phiên giao dịch", "sắc xanh", "sắc đỏ",
        "đáo hạn phái sinh", "cổ tức", "ipo", "upcom",
    ],
    "banking_trade": [
        "ngân hàng", "nhnn", "nhtw", "lãi suất", "tỷ giá", "usd/vnd", "usd",
        "tiết kiệm", "huy động", "tín dụng", "tái cấp vốn", "nợ xấu", "kiều hối",
        "fed", "tiền gửi", "trái phiếu", "thanh khoản hệ thống", "vàng sjc",
        "vàng nhẫn", "giá vàng", "lạm phát", "cpi", "gdp",
    ],
    "import_export": [
        "xuất khẩu", "nhập khẩu", "xnk", "xuất siêu", "nhập siêu", "cảng biển",
        "container", "cước tàu", "logistics", "fdi", "dệt may", "thủy sản",
        "nông sản", "điện tử", "bán dẫn", "gạo", "cà phê", "sầu riêng",
        "đơn hàng", "chuỗi cung ứng", "hải quan",
    ],
    "tariffs": [
        "thuế quan", "thuế đối ứng", "chống bán phá giá", "phòng vệ thương mại",
        "cbam", "thuế nhập khẩu", "đàm phán thương mại", "art", "ustr",
        "trừng phạt thuế", "áp thuế", "miễn thuế", "gỡ thuế", "hiệp định thương mại",
        "wto", "fta", "evfta",
    ],
    "geopolitics_vn": [
        "địa chính trị", "mỹ - trung", "mỹ-trung", "mỹ trung", "biển đông",
        "chiến tranh", "xung đột", "trung đông", "giá dầu", "xăng dầu", "opec",
        "biển đỏ", "vận tải biển", "căng thẳng thương mại", "đình chiến thương mại",
        "trung quốc", "nga - ukraine", "năng lượng",
    ],
}

VN_BOOST_KEYWORDS = [
    "việt nam", "vn-index", "vnindex", "nhnn", "hà nội", "tp.hcm", "tphcm",
    "sài gòn", "bộ công thương", "chính phủ", "ngân hàng nhà nước", "vnd", "sjc",
    "hose", "hnx", "tết", "doanh nghiệp việt", "xuất khẩu", "nhập khẩu",
]

BAD_IMAGE_SUBSTRINGS = (
    "logo", "icon", "avatar", "default", "placeholder", ".svg", ".gif", "1x1",
    "favicon", "sprite", "banner_share", "blank.", "no-image", "no_image",
)

STOP_WORDS = {
    "và", "của", "cho", "với", "trong", "khi", "đã", "đang", "sẽ", "là", "có",
    "không", "những", "các", "một", "để", "từ", "tại", "về", "trên", "này", "đó",
    "ra", "lên", "vào", "lại", "theo", "sau", "trước", "năm", "tháng", "ngày",
}

TARGET_W = 896
TARGET_H = 448


def fetch_url_bytes(url: str, timeout: int = 10, max_bytes: int | None = None, referer: str | None = None):
    headers = {
        "User-Agent": USER_AGENT,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/*,*/*;q=0.8",
        "Accept-Language": "vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7",
    }
    if referer:
        headers["Referer"] = referer
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        ctype = resp.headers.get("Content-Type", "").lower()
        data = resp.read(max_bytes) if max_bytes else resp.read()
        return data, ctype, resp.geturl()


def strip_html(raw: str) -> str:
    if not raw:
        return ""
    txt = re.sub(r"<script[\s\S]*?</script>", " ", raw, flags=re.IGNORECASE)
    txt = re.sub(r"<style[\s\S]*?</style>", " ", txt, flags=re.IGNORECASE)
    txt = re.sub(r"<[^>]+>", " ", txt)
    txt = html.unescape(txt)
    return re.sub(r"\s+", " ", txt).strip()


def clean_image_url(raw_url: str, base_url: str = "") -> str:
    if not raw_url:
        return ""
    u = html.unescape(raw_url).strip()
    if u.startswith("//"):
        u = "https:" + u
    elif base_url and u.startswith("/"):
        u = urllib.parse.urljoin(base_url, u)
    if not u.startswith(("http://", "https://")):
        return ""
    low = u.lower()
    if any(bad in low for bad in BAD_IMAGE_SUBSTRINGS):
        return ""
    return u


def extract_img_from_html_snippet(snippet: str, base_url: str = "") -> str:
    if not snippet:
        return ""
    for m in re.finditer(r'<img[^>]+(?:data-src|src)=["\']([^"\']+)["\']', snippet, flags=re.IGNORECASE):
        cand = clean_image_url(m.group(1), base_url)
        if cand:
            return cand
    return ""


def extract_og_image_from_html(page_html: str, base_url: str = "") -> str:
    patterns = [
        r'<meta[^>]+property=["\']og:image(?::secure_url)?["\'][^>]+content=["\']([^"\']+)["\']',
        r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+property=["\']og:image(?::secure_url)?["\']',
        r'<meta[^>]+name=["\']twitter:image(?::src)?["\'][^>]+content=["\']([^"\']+)["\']',
        r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+name=["\']twitter:image(?::src)?["\']',
    ]
    for pat in patterns:
        m = re.search(pat, page_html, flags=re.IGNORECASE)
        if m:
            cand = clean_image_url(m.group(1), base_url)
            if cand:
                return cand
    return ""


def resolve_article_og_image(article_url: str, timeout: int = 8) -> str:
    try:
        parsed = urllib.parse.urlparse(article_url)
        origin = f"{parsed.scheme}://{parsed.netloc}/"
        raw, ctype, final_url = fetch_url_bytes(article_url, timeout=timeout, max_bytes=160_000, referer=origin)
        if "image/" in ctype:
            return clean_image_url(final_url)
        text = raw.decode("utf-8", errors="ignore")
        return extract_og_image_from_html(text, final_url)
    except Exception:
        return ""


def local_tag(tag: str) -> str:
    return tag.split("}", 1)[-1].lower() if "}" in tag else tag.lower()


def parse_pub_timestamp(pub_str: str) -> float:
    if not pub_str:
        return 0.0
    try:
        parsed = email.utils.parsedate_to_datetime(pub_str)
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=dt.timezone.utc)
        return parsed.timestamp()
    except Exception:
        return 0.0


def parse_rss_items(xml_bytes: bytes, source: str, feed_url: str) -> list[dict]:
    items = []
    # Strip invalid XML control chars some VN feeds emit
    xml_text = xml_bytes.decode("utf-8", errors="ignore")
    xml_text = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", xml_text)
    root = ET.fromstring(xml_text.encode("utf-8"))

    for el in root.iter():
        if local_tag(el.tag) != "item":
            continue
        title = ""
        link = ""
        pub_date = ""
        desc_raw = ""
        content_raw = ""
        img_url = ""

        for ch in el:
            tag = local_tag(ch.tag)
            txt = (ch.text or "").strip()
            if tag == "title" and not title:
                title = strip_html(txt)
            elif tag == "link" and not link:
                link = txt
            elif tag in ("pubdate", "published", "updated") and not pub_date:
                pub_date = txt
            elif tag == "description":
                desc_raw = txt
            elif tag == "encoded":
                content_raw = txt
            elif tag in ("enclosure", "content", "thumbnail") and not img_url:
                url_attr = ch.attrib.get("url", "")
                typ_attr = ch.attrib.get("type", "").lower()
                if url_attr and (not typ_attr or typ_attr.startswith("image/") or tag == "thumbnail"):
                    cand = clean_image_url(url_attr, link or feed_url)
                    if cand:
                        img_url = cand

        if not title or not link:
            continue
        if not img_url:
            img_url = extract_img_from_html_snippet(content_raw or desc_raw, link or feed_url)
        summary = strip_html(desc_raw or content_raw)
        if len(summary) > 360:
            summary = summary[:357].rstrip() + "..."
        items.append({
            "source": source,
            "title": title,
            "summary": summary,
            "link": link,
            "published": pub_date,
            "_ts": parse_pub_timestamp(pub_date),
            "image_url": img_url,
        })
    return items


def classify_and_score(item: dict) -> tuple[str, bool, int]:
    blob = f"{item['title']} {item['summary']}".lower()
    best_pillar = "general_vn"
    best_hits = 0
    total_hits = 0
    for pillar, kws in PILLAR_KEYWORDS.items():
        hits = sum(1 for kw in kws if kw in blob)
        total_hits += hits
        if hits > best_hits:
            best_hits = hits
            best_pillar = pillar
    vn_boost = sum(1 for kw in VN_BOOST_KEYWORDS if kw in blob)
    has_pillar = best_hits > 0
    score = best_hits * 12 + total_hits * 3 + vn_boost * 5 + (6 if item.get("image_url") else 0)
    return best_pillar, has_pillar, score


def title_tokens(title: str) -> set[str]:
    clean = re.sub(r"[^0-9a-zà-ỹđ\s]", " ", title.lower())
    return {t for t in clean.split() if len(t) > 1 and t not in STOP_WORDS}


def is_duplicate(cand: dict, chosen: list[dict]) -> bool:
    norm = re.sub(r"\s+", " ", cand["title"].lower()).strip()
    prefix = norm[:42]
    toks = title_tokens(cand["title"])
    for ex in chosen:
        if ex["link"] == cand["link"]:
            return True
        ex_norm = re.sub(r"\s+", " ", ex["title"].lower()).strip()
        if prefix and ex_norm[:42] == prefix:
            return True
        ex_toks = ex["_tokens"]
        if toks and ex_toks:
            inter = len(toks & ex_toks)
            union = len(toks | ex_toks)
            if union and (inter / union) >= 0.62:
                return True
    return False


def collect_news(limit: int = 20, out_path: Path | None = None, resolve_og: bool = True) -> dict:
    raw_items = []
    sources_ok = []
    sources_failed = []

    for source, url in FEEDS:
        try:
            data, _, _ = fetch_url_bytes(url, timeout=10)
            parsed = parse_rss_items(data, source, url)
            if parsed:
                raw_items.extend(parsed)
                if source not in sources_ok:
                    sources_ok.append(source)
                print(f"[RSS OK] {source}: {len(parsed)} items ({url})", flush=True)
            else:
                sources_failed.append({"source": source, "url": url, "reason": "0 items"})
        except Exception as e:
            sources_failed.append({"source": source, "url": url, "reason": f"{type(e).__name__}: {e}"})
            print(f"[RSS SKIP] {source}: {type(e).__name__}: {e}", file=sys.stderr, flush=True)

    for it in raw_items:
        pillar, has_pillar, score = classify_and_score(it)
        it["pillar"] = pillar
        it["_has_pillar"] = has_pillar
        it["_score"] = score
        it["_tokens"] = title_tokens(it["title"])

    raw_items.sort(key=lambda x: (x["_has_pillar"], x["_score"], x["_ts"]), reverse=True)

    chosen = []
    for it in raw_items:
        if is_duplicate(it, chosen):
            continue
        chosen.append(it)
        if len(chosen) >= limit:
            break

    if resolve_og:
        for it in chosen:
            if not it.get("image_url"):
                og = resolve_article_og_image(it["link"], timeout=8)
                if og:
                    it["image_url"] = og

    clean_items = []
    for idx, it in enumerate(chosen, start=1):
        clean_items.append({
            "rank": idx,
            "pillar": it["pillar"],
            "source": it["source"],
            "title": it["title"],
            "summary": it["summary"],
            "link": it["link"],
            "published": it["published"],
            "image_url": it.get("image_url", ""),
        })

    today = dt.datetime.now().strftime("%Y-%m-%d")
    result = {
        "date": today,
        "collected_at": dt.datetime.now(dt.timezone.utc).isoformat(),
        "count": len(clean_items),
        "sources_ok": sources_ok,
        "items": clean_items,
    }
    if out_path:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"Saved {len(clean_items)} items -> {out_path}")

    with_img = sum(1 for x in clean_items if x["image_url"])
    print(f"\nDigest summary: {len(clean_items)} news items ({with_img} with real image URLs, {len(sources_ok)} sources OK)")
    for x in clean_items:
        flag = "[IMG]" if x["image_url"] else "[NO_IMG]"
        print(f"  {x['rank']:02d}. [{x['pillar']:<14}] {x['source']:<10} {flag:<8} {x['title']}")
    return result


def probe_image_dimensions(path: Path) -> tuple[int, int]:
    proc = subprocess.run(
        [
            "ffprobe", "-v", "error", "-select_streams", "v:0",
            "-show_entries", "stream=width,height", "-of", "csv=p=0:s=x", str(path),
        ],
        capture_output=True,
        text=True,
    )
    if proc.returncode != 0 or not proc.stdout.strip():
        raise RuntimeError(f"ffprobe failed: {proc.stderr.strip() or 'no stream info'}")
    line = proc.stdout.strip().splitlines()[0]
    w_s, h_s = line.split("x", 1)
    return int(w_s), int(h_s)


def fetch_and_normalize_image(url_or_article: str, save_path: Path) -> tuple[bool, str]:
    target_url = clean_image_url(url_or_article)
    if not target_url:
        return False, "FALLBACK_NANO_BANANA: invalid or disallowed image/article URL"

    parsed = urllib.parse.urlparse(target_url)
    origin = f"{parsed.scheme}://{parsed.netloc}/"
    is_direct_img = parsed.path.lower().endswith((".jpg", ".jpeg", ".png", ".webp"))

    try:
        raw, ctype, final_url = fetch_url_bytes(target_url, timeout=12, referer=origin)
        if not is_direct_img and "text/html" in ctype:
            html_txt = raw.decode("utf-8", errors="ignore")
            og_url = extract_og_image_from_html(html_txt, final_url)
            if not og_url:
                return False, "FALLBACK_NANO_BANANA: no og:image found on article page"
            op = urllib.parse.urlparse(og_url)
            raw, ctype, final_url = fetch_url_bytes(
                og_url, timeout=12, referer=f"{op.scheme}://{op.netloc}/"
            )
            target_url = og_url

        if "text/html" in ctype or len(raw) < 2048:
            return False, f"FALLBACK_NANO_BANANA: response is not a usable image (type={ctype}, bytes={len(raw)})"

        suffix = ".img"
        if "webp" in ctype or target_url.lower().endswith(".webp"):
            suffix = ".webp"
        elif "png" in ctype or target_url.lower().endswith(".png"):
            suffix = ".png"
        elif "jpeg" in ctype or "jpg" in ctype or target_url.lower().endswith((".jpg", ".jpeg")):
            suffix = ".jpg"

        with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tf:
            tf.write(raw)
            tmp_in = Path(tf.name)

        try:
            w, h = probe_image_dimensions(tmp_in)
            if w < 480 or h < 240:
                return False, f"FALLBACK_NANO_BANANA: image too small ({w}x{h} < 480x240)"
            save_path.parent.mkdir(parents=True, exist_ok=True)
            proc = subprocess.run(
                [
                    "ffmpeg", "-v", "error", "-y", "-i", str(tmp_in),
                    "-vf", f"scale={TARGET_W}:{TARGET_H}:force_original_aspect_ratio=increase,crop={TARGET_W}:{TARGET_H}",
                    "-frames:v", "1", "-q:v", "3", str(save_path),
                ],
                capture_output=True,
                text=True,
            )
            if proc.returncode != 0 or not save_path.exists() or save_path.stat().st_size < 2048:
                return False, f"FALLBACK_NANO_BANANA: ffmpeg crop failed ({proc.stderr.strip()})"
            out_w, out_h = probe_image_dimensions(save_path)
            return True, f"OK_CRAWLED: {save_path} ({w}x{h} -> {out_w}x{out_h}, {save_path.stat().st_size} bytes)"
        finally:
            try:
                tmp_in.unlink(missing_ok=True)
            except Exception:
                pass
    except Exception as e:
        return False, f"FALLBACK_NANO_BANANA: {type(e).__name__}: {e}"


def download_for_episode(ep_path: Path, force: bool = False):
    ep = json.loads(ep_path.read_text(encoding="utf-8"))
    ep_id = ep.get("id", ep_path.stem)
    repo_root = Path(__file__).resolve().parent.parent
    out_dir = repo_root / "content" / "images" / ep_id

    ok_scenes = []
    need_banana = []
    for idx, sc in enumerate(ep.get("scenes", [])):
        sid = sc.get("id") or f"s{idx}"
        if sc.get("type") in ("intro", "outro_card"):
            continue
        dest = out_dir / f"{sid}.jpg"
        if dest.exists() and not force:
            ok_scenes.append((sid, f"EXISTS: {dest}"))
            continue
        src_url = sc.get("source_image_url") or sc.get("source_url") or ""
        if not src_url:
            need_banana.append((sid, "no source_image_url/source_url set"))
            continue
        ok, msg = fetch_and_normalize_image(src_url, dest)
        if ok:
            ok_scenes.append((sid, msg))
        else:
            need_banana.append((sid, msg))

    print(f"Episode '{ep_id}' image manifest:")
    for sid, msg in ok_scenes:
        print(f"  [OK_CRAWLED]       {sid}: {msg}")
    for sid, msg in need_banana:
        print(f"  [NEED_NANO_BANANA] {sid}: {msg}")
    if not ok_scenes and not need_banana:
        print("  (No spoken scenes found)")


def main():
    ap = argparse.ArgumentParser(description="Daily VN 20-news collector & real photo crawler")
    ap.add_argument("--limit", type=int, default=20, help="Number of daily news items to collect")
    ap.add_argument("--out", default=None, help="Output JSON path for collected digest")
    ap.add_argument("--no-resolve-og", action="store_true", help="Skip fetching article HTML for missing og:image")
    ap.add_argument("--fetch-image", default=None, help="Single image or article URL to download & normalize (896x448)")
    ap.add_argument("--save", default=None, help="Output JPEG path for --fetch-image")
    ap.add_argument("--download-for-episode", default=None, help="Batch-download real photos for scenes in an episode JSON")
    ap.add_argument("--force", action="store_true", help="Overwrite existing downloaded images")
    args = ap.parse_args()

    if args.fetch_image:
        if not args.save:
            ap.error("--save is required when using --fetch-image")
        ok, msg = fetch_and_normalize_image(args.fetch_image, Path(args.save))
        print(msg)
        sys.exit(0 if ok else 1)

    if args.download_for_episode:
        download_for_episode(Path(args.download_for_episode), force=args.force)
        return

    out_path = Path(args.out) if args.out else Path("content/digest") / f"{dt.datetime.now().strftime('%Y-%m-%d')}.json"
    result = collect_news(limit=args.limit, out_path=out_path, resolve_og=not args.no_resolve_og)
    if result["count"] == 0:
        sys.exit(2)


if __name__ == "__main__":
    main()
