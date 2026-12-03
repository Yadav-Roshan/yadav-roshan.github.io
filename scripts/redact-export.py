#!/usr/bin/env python3
"""redact-export.py — keep the committed Hevy export publishable.

Hevy's export carries a free-text `description` (the note you type between sets)
and a per-exercise `exercise_notes` column. The training page shows the newest
dozen notes on purpose; the other ~1,600 rows should not sit in a public repo
where a crawler can hoover them up.

This blanks both note columns for every session except the newest N, leaving the
numbers (weights, reps, timestamps, titles) untouched — the sync only needs those
to rebuild the page.

Usage:
    python scripts/redact-export.py                      # newest 12 kept
    python scripts/redact-export.py --keep 20
    python scripts/redact-export.py --csv other.csv --in-place
    python scripts/redact-export.py --check               # report, write nothing
"""

from __future__ import annotations

import argparse
import csv
import datetime as dt
import io
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_CSV = ROOT / "data" / "hevy" / "workout_data.csv"
NOTE_COLS = ("description", "exercise_notes")
DATE_FMT = "%d %b %Y, %H:%M"


def parse_start(s: str) -> dt.datetime:
    s = (s or "").strip()
    for fmt in (DATE_FMT, "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d %H:%M", "%d/%m/%Y %H:%M", "%Y-%m-%d"):
        try:
            return dt.datetime.strptime(s, fmt)
        except ValueError:
            continue
    return dt.datetime.min


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--csv", default=str(DEFAULT_CSV))
    ap.add_argument("--keep", type=int, default=12, help="newest sessions whose notes survive")
    ap.add_argument("--in-place", action="store_true", help="overwrite the input file")
    ap.add_argument("--out", help="write here instead")
    ap.add_argument("--check", action="store_true", help="report only, write nothing")
    args = ap.parse_args()

    src = Path(args.csv).expanduser()
    if not src.exists():
        print(f"! no such file: {src}", file=sys.stderr)
        return 2

    with src.open(encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        fields = reader.fieldnames or []
        rows = list(reader)

    starts = {r.get("start_time", "") for r in rows}
    newest = sorted(starts, key=parse_start, reverse=True)[: args.keep]
    keep = set(newest)

    missing = [c for c in NOTE_COLS if c not in fields]
    if missing:
        print(f"! columns not present, nothing to redact: {missing}", file=sys.stderr)
        return 1

    blanked = 0
    for r in rows:
        if r.get("start_time", "") in keep:
            continue
        for col in NOTE_COLS:
            if r.get(col):
                blanked += 1
                r[col] = ""

    print(f"{len(rows)} rows · {len(starts)} sessions · notes kept for the newest {len(keep)} "
          f"· {blanked} note cells blanked")

    if args.check:
        return 0

    out = Path(args.out) if args.out else (src if args.in_place or args.out is None else src)
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=fields, quoting=csv.QUOTE_ALL, lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
    out.write_text(buf.getvalue(), encoding="utf-8", newline="\n")
    print(f"wrote {out} ({out.stat().st_size:,} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
