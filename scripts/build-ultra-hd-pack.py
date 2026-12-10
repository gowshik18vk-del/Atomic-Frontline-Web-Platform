#!/usr/bin/env python3
"""
Build the Atomic Frontline Ultra HD texture pack.

Reads the bundled 1K/2K WebP material sets from public/assets/textures and writes:
  ultra-assets/textures-hd-4k/<set>/{Color,ColorA,NormalGL,Roughness}.png
  ultra-assets/textures-hd-8k/<set>/{Color,ColorA,NormalGL,Roughness}.png

The 4K lossless PNG archive is what brings the installed Ultra edition to ~2 GB. The game
uploads only the hero sets listed in src/core/Assets.js, so VRAM stays bounded. The 8K PNG
pack is used by the REALISM preset for the seven hero sets.

Usage:
  python scripts/build-ultra-hd-pack.py                 # 4K PNG (all) + 8K WebP (heroes)
  python scripts/build-ultra-hd-pack.py --tier 4k
  python scripts/build-ultra-hd-pack.py --tier 8k
"""
from __future__ import annotations

import argparse
import os
import shutil
import sys
import time
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "public" / "assets" / "textures"
OUT = ROOT / "ultra-assets"
MAPS = ("Color.webp", "ColorA.webp", "NormalGL.webp", "Roughness.webp")
HERO_8K = {"Ground110", "Asphalt031", "Concrete034", "Bricks097", "Plaster003", "Concrete048", "Concrete047A"}


def upscale(job: tuple[str, str, int, int, str]) -> tuple[str, int, float]:
    src_path, dst_path, size, quality, fmt = job
    src = Path(src_path)
    dst = Path(dst_path)
    if dst.exists() and dst.stat().st_mtime >= src.stat().st_mtime:
        return (dst_path, dst.stat().st_size, 0.0)
    dst.parent.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    with Image.open(src) as im:
        im = im.convert("RGBA" if "A" in im.getbands() else "RGB")
        w, h = im.size
        if w >= size and h >= size:
            out = im
        else:
            scale = size / max(w, h)
            out = im.resize((max(1, round(w * scale)), max(1, round(h * scale))), Image.Resampling.BICUBIC)
        if fmt == "png":
            out.save(dst, "PNG", compress_level=6)
        else:
            out.save(dst, "WEBP", quality=quality, method=4)
    return (dst_path, dst.stat().st_size, time.time() - t0)


def collect_jobs(tier: int, quality: int, fmt: str, sets: set[str] | None) -> list[tuple[str, str, int, int, str]]:
    jobs = []
    for set_dir in sorted(p for p in SRC.iterdir() if p.is_dir()):
        if sets is not None and set_dir.name not in sets:
            continue
        for map_name in MAPS:
            src = set_dir / map_name
            if not src.exists():
                continue
            out_name = Path(map_name).with_suffix(f".{fmt}").name
            dst = OUT / f"textures-hd-{tier}k" / set_dir.name / out_name
            jobs.append((str(src), str(dst), tier * 1024, quality, fmt))
    return jobs


def run_tier(tier: int, workers: int, quality: int, fmt: str, sets: set[str] | None, clean: bool) -> None:
    dest = OUT / f"textures-hd-{tier}k"
    if clean and dest.exists():
        shutil.rmtree(dest)
    jobs = collect_jobs(tier, quality, fmt, sets)
    if not jobs:
        print(f"[{tier}K] no source textures found at {SRC}")
        return
    print(f"[{tier}K] {len(jobs)} maps -> {dest} ({workers} workers, {fmt})")
    done = 0
    total_bytes = 0
    t0 = time.time()
    with ProcessPoolExecutor(max_workers=workers) as pool:
        futures = [pool.submit(upscale, job) for job in jobs]
        for fut in as_completed(futures):
            path, size, secs = fut.result()
            done += 1
            total_bytes += size
            if done % 10 == 0 or done == len(jobs):
                print(f"[{tier}K] {done}/{len(jobs)}  {total_bytes / (1024**3):.2f} GB  {time.time() - t0:.0f}s")
    print(f"[{tier}K] done: {total_bytes / (1024**3):.2f} GB in {time.time() - t0:.0f}s")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--tier", choices=("4k", "8k", "both"), default="both")
    parser.add_argument("--workers", type=int, default=0, help="0 = auto")
    parser.add_argument("--quality", type=int, default=95)
    parser.add_argument("--clean", action="store_true", help="delete the tier output first")
    args = parser.parse_args()

    if not SRC.exists():
        print(f"source texture directory not found: {SRC}", file=sys.stderr)
        return 1

    auto = max(1, min(16, (os.cpu_count() or 4)))
    if args.tier in ("4k", "both"):
        # Lossless PNG archive: this is the bulk of the ~2 GB installed edition.
        run_tier(4, args.workers or auto, 100, "png", None, args.clean)
    if args.tier in ("8k", "both"):
        # 8K PNG for the seven hero sets only: real 8K detail without a 30 GB VRAM bill.
        run_tier(8, args.workers or max(1, auto // 2), 100, "png", HERO_8K, args.clean)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
