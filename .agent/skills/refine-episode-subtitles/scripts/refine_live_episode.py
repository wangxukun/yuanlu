# -*- coding: utf-8 -*-
"""
refine_live_episode.py — Download a published Yuanlu episode's audio + bilingual word JSON,
refine word/segment timestamps with WWBE (Where Words Begin and End, Whisper + LoRA)
on local GPU, back up the original JSON, and overwrite the same OSS object key.

Supports:
  - Episode URL (https://www.wxkzd.com/episode/<id>) or bare episodeId
  - Multiple episodes in one command (strictly serial on single RTX 4090)
  - --dry-run (refine & print diff without touching OSS)
  - --rollback (restore backed-up original subtitle JSON to OSS)

Usage:
  c:\\Users\\wangx\\.conda\\envs\\whisperx\\python.exe -B -s refine_live_episode.py \\
      https://www.wxkzd.com/episode/<episodeId> [--dry-run] [--rollback]
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
from typing import List

import requests

BASE_URL = os.environ.get("YUANLU_BASE_URL", "https://www.wxkzd.com").rstrip("/")
WHISPER_PY = r"c:\Users\wangx\.conda\envs\whisperx\python.exe"
WWBE_REFINE_PY = r"D:\wxkzd\AI-Podcast-Studio\播客收录控制\scripts\wwbe_refine.py"
YUANLU_ROOT = r"d:\yuanlu-workspace\yuanlu"
DEFAULT_WORK_ROOT = r"D:\wxkzd\AI-Podcast-Studio\播客收录控制\tmp\refine_live"


def parse_episode_id(raw: str) -> str:
    s = raw.strip().rstrip("/")
    m = re.search(r"/episode/([a-zA-Z0-9_-]+)", s)
    return m.group(1) if m else s


def fetch_detail(ep_id: str) -> dict:
    r = requests.get(f"{BASE_URL}/api/episode/detail", params={"id": ep_id}, timeout=20)
    r.raise_for_status()
    data = r.json()
    if not data.get("episodeid"):
        raise RuntimeError(f"Episode not found or invalid response: {ep_id}")
    return data


def oss_overwrite(local_file: str, oss_key: str) -> None:
    """Overwrite an existing OSS object key using yuanlu's node + ali-oss + .env."""
    js = (
        "const fs = require('fs');"
        "const OSS = require('ali-oss');"
        "const client = new OSS({"
        "  region: process.env.OSS_REGION,"
        "  accessKeyId: process.env.OSS_ACCESS_KEY_ID,"
        "  accessKeySecret: process.env.OSS_ACCESS_KEY_SECRET,"
        "  bucket: process.env.OSS_BUCKET,"
        "  secure: true"
        "});"
        "const [filePath, key] = process.argv.slice(1);"
        "const buf = fs.readFileSync(filePath);"
        "client.put(key, buf, { mime: 'application/json' })"
        ".then(res => console.log('OSS_OVERWRITE_OK:', res.name, 'status=', res.res && res.res.status, 'bytes=', buf.length))"
        ".catch(e => { console.error(e); process.exit(1); });"
    )
    r = subprocess.run(
        ["node", "--env-file=.env", "-e", js, local_file, oss_key],
        cwd=YUANLU_ROOT,
        capture_output=True,
        text=True,
    )
    if r.returncode != 0:
        raise RuntimeError(f"OSS overwrite failed ({r.returncode}): {r.stderr or r.stdout}")
    print(r.stdout.strip())


def print_segment_diff(orig_path: str, ref_path: str, limit: int = 20) -> None:
    with open(orig_path, encoding="utf-8") as f:
        orig = json.load(f)
    with open(ref_path, encoding="utf-8") as f:
        ref = json.load(f)

    diffs = []
    for s0, s1 in zip(orig, ref):
        ds = abs(float(s1["start"]) - float(s0["start"]))
        de = abs(float(s1["end"]) - float(s0["end"]))
        diffs.append((max(ds, de), s0, s1))
    diffs.sort(key=lambda x: -x[0])

    print(f"--- 句段起止变化最大 Top {min(limit, len(diffs))} (共 {len(orig)} 段) ---")
    for _, s0, s1 in diffs[:limit]:
        sid = s0.get("id", "?")
        txt = str(s0.get("textEn", ""))[:55]
        print(
            f"  #{str(sid):>3} orig=[{s0['start']:7.3f},{s0['end']:7.3f}] "
            f"-> ref=[{s1['start']:7.3f},{s1['end']:7.3f}] | {txt}"
        )


def process_one(
    ep_id: str,
    work_root: str,
    dry_run: bool,
    rollback: bool,
    batch_size: int,
    seg_pad: float,
) -> None:
    work = os.path.join(work_root, ep_id)
    os.makedirs(work, exist_ok=True)

    detail = fetch_detail(ep_id)
    title = detail.get("title", "")
    oss_key = detail.get("subtitleBilingualFileName") or ""
    sub_url = detail.get("subtitleBilingualUrl") or ""
    audio_url = detail.get("audioUrl") or ""
    duration = detail.get("duration")

    print(f"\n== [{ep_id}] {title} ({duration}s) ==")
    if not oss_key or not oss_key.endswith(".json") or not sub_url:
        raise RuntimeError(f"Episode {ep_id} has no bilingual JSON subtitle on OSS (key={oss_key!r})")

    sub_orig = os.path.join(work, "subtitle_orig.backup.json")
    sub_ref = os.path.join(work, "subtitle_refined.json")
    audio_path = os.path.join(work, "audio.m4a")
    metrics_path = os.path.join(work, "metrics.json")

    if rollback:
        if not os.path.exists(sub_orig):
            raise FileNotFoundError(f"Backup not found for rollback: {sub_orig}")
        if dry_run:
            print(f"[dry-run] Would rollback {oss_key} from {sub_orig}")
            return
        oss_overwrite(sub_orig, oss_key)
        live = requests.get(fetch_detail(ep_id)["subtitleBilingualUrl"], timeout=20).json()
        bak = json.load(open(sub_orig, encoding="utf-8"))
        print(f"[rollback] LIVE_MATCH={live == bak} ({len(live)} segs)")
        return

    with open(os.path.join(work, "detail.json"), "w", encoding="utf-8") as f:
        json.dump(detail, f, ensure_ascii=False, indent=2)

    # 1. Download audio & preserve first-seen original subtitle backup (never overwrite existing backup)
    if not os.path.exists(audio_path):
        with open(audio_path, "wb") as f:
            f.write(requests.get(audio_url, timeout=120).content)
    if not os.path.exists(sub_orig):
        with open(sub_orig, "wb") as f:
            f.write(requests.get(sub_url, timeout=30).content)
        print(f"[backup] saved original subtitle -> {sub_orig}")
    else:
        print(f"[backup] keeping existing backup -> {sub_orig}")

    # 2. Run WWBE refinement offline on GPU
    env = dict(os.environ, HF_HUB_OFFLINE="1")
    r = subprocess.run(
        [
            WHISPER_PY, "-B", "-s", WWBE_REFINE_PY,
            audio_path, sub_orig, sub_ref,
            "--batch-size", str(batch_size),
            "--seg-pad", str(seg_pad),
            "--report", metrics_path,
        ],
        env=env,
    )
    if r.returncode != 0 or not os.path.exists(sub_ref):
        raise RuntimeError(f"WWBE refinement failed for {ep_id}")

    print_segment_diff(sub_orig, sub_ref, limit=12)

    if dry_run:
        print(f"[dry-run] Skipped OSS overwrite for {oss_key}. Refined JSON: {sub_ref}")
        return

    # 3. Overwrite same OSS object key & verify live readback
    oss_overwrite(sub_ref, oss_key)
    live_detail = fetch_detail(ep_id)
    live_data = requests.get(live_detail["subtitleBilingualUrl"], timeout=20).json()
    ref_data = json.load(open(sub_ref, encoding="utf-8"))
    if live_data != ref_data:
        raise RuntimeError(f"Live verification mismatch after OSS overwrite for {ep_id}!")
    print(f"[verify] LIVE_MATCH=True ({len(live_data)} segs) | {BASE_URL}/episode/{ep_id}")


def main() -> None:
    ap = argparse.ArgumentParser(description="Refine live Yuanlu episode bilingual word JSON with WWBE and overwrite OSS.")
    ap.add_argument("episodes", nargs="+", help="One or more episode URLs or episodeIds.")
    ap.add_argument("--dry-run", action="store_true", help="Refine locally and show diff without overwriting OSS.")
    ap.add_argument("--rollback", action="store_true", help="Restore local subtitle_orig.backup.json back to OSS.")
    ap.add_argument("--batch-size", type=int, default=16, help="WWBE align_batch size (default: 16).")
    ap.add_argument("--seg-pad", type=float, default=0.25, help="Segment window padding in seconds (default: 0.25).")
    ap.add_argument("--work-root", default=DEFAULT_WORK_ROOT, help=f"Backup/work root (default: {DEFAULT_WORK_ROOT}).")
    args = ap.parse_args()

    ids: List[str] = [parse_episode_id(x) for x in args.episodes]
    for ep_id in ids:
        process_one(
            ep_id=ep_id,
            work_root=args.work_root,
            dry_run=args.dry_run,
            rollback=args.rollback,
            batch_size=args.batch_size,
            seg_pad=args.seg_pad,
        )


if __name__ == "__main__":
    main()
