#!/usr/bin/env python3
"""hevy-sync.py — pull the Hevy log into the site.

Sources
  1. Public Hevy profile (free, no Pro): workout count, 12 weeks of durations,
     and the newest session with every set.
  2. Hevy's CSV export (Settings > Export & Import Data), for history.

Writes
  pages/training/data.json          the numbers, for anything else that wants them
  pages/training/index.html         blocks between <!--HEVY:X--> markers
  index.html                        the same, for the Training section

Run it from anywhere; it finds the repo from its own location.

    python scripts/hevy-sync.py --csv ~/Hevy/exports/workout_data.csv --check
    python scripts/hevy-sync.py --csv ~/Hevy/exports/workout_data.csv
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import json
import os
import re
import sys
import urllib.request
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CSV_IN_REPO = ROOT / "data" / "hevy" / "workout_data.csv"
USER = "yadavroshan"
PROFILE_URL = f"https://api.hevyapp.com/public_user_profile/{USER}"
HEADERS = {"x-api-key": os.environ.get("HEVY_PUBLIC_KEY") or "shelobs_hevy_web",
           "Hevy-Platform": "web", "User-Agent": "Mozilla/5.0"}
DATE_FMT = "%d %b %Y, %H:%M"
# every timestamp is rendered in IST, so a run on GitHub (UTC) produces the same
# bytes as a run on this laptop — otherwise every run looks like a change
IST = dt.timezone(dt.timedelta(hours=5, minutes=30))

# sets with neither a load nor reps are warm-ups / cardio / stretching
def is_working(weight, reps):
    return bool(weight) and bool(reps)


# ---------------------------------------------------------------- sources
def fetch_profile() -> dict:
    req = urllib.request.Request(PROFILE_URL, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=25) as r:
        return json.load(r)


def read_csv(path: Path) -> list[dict]:
    with path.open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def parse_dt(s: str) -> dt.datetime | None:
    s = (s or "").strip()
    for fmt in (DATE_FMT, "%d %b %Y %H:%M", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d %H:%M", "%Y-%m-%d"):
        try:
            return dt.datetime.strptime(s, fmt)
        except ValueError:
            pass
    return None


# ---------------------------------------------------------------- history from CSV
def csv_sessions(rows: list[dict]) -> list[dict]:
    """One dict per workout, oldest first."""
    by_start: dict[str, dict] = {}
    for r in rows:
        start = (r.get("start_time") or "").strip()
        when = parse_dt(start)
        if not when:
            continue
        # the export writes wall-clock IST with no offset; tag it so it can be
        # compared with the epoch timestamps from the public profile
        when = when.replace(tzinfo=IST)
        s = by_start.setdefault(start, {
            "date": when.date().isoformat(),
            "when": when,
            "start": start,
            "name": (r.get("title") or "Workout").strip(),
            "note": (r.get("description") or "").strip(),
            "sets": 0,
            "volume": 0.0,
            "exercises": set(),
            "seconds": 0,
        })
        s["exercises"].add((r.get("exercise_title") or "").strip())
        if r.get("description") and not s["note"]:
            s["note"] = r["description"].strip()
        try:
            w, rp = float(r.get("weight_kg") or 0), int(float(r.get("reps") or 0))
        except ValueError:
            continue
        # a "set" in the recent list means a weighted working set, the same thing
        # the live session reports — warm-up and stretch rows are not counted
        if is_working(w, rp):
            s["sets"] += 1
            s["volume"] += w * rp
    for s in by_start.values():
        end = parse_dt(next((r["end_time"] for r in rows if r.get("start_time") == s["start"]), ""))
        end = end.replace(tzinfo=IST) if end else None
        if end and end > s["when"]:
            s["seconds"] = int((end - s["when"]).total_seconds())
    return sorted(by_start.values(), key=lambda s: s["when"])


def barbell_bests(rows: list[dict], min_sets: int = 8) -> list[dict]:
    """Best top set per compound lift, barbells and dumbbells only.

    Machine loads depend on which machine was used, and assisted machines log
    the *assistance* weight, so neither belongs in a best-set table. Main lifts
    lead the table; anything else fills in by estimated 1RM.
    """
    skip = re.compile(r"assisted|machine|smith|cable|pulldown|push.?down|pressdown|pec.?deck|sled|face pull|shrug|calf|curl|extension|raise", re.I)
    main = ["Squat (Barbell)", "Deadlift (Barbell)", "Bench Press (Barbell)", "Overhead Press (Barbell)",
            "Bent Over Row (Barbell)", "Romanian Deadlift (Barbell)"]
    logged = Counter()
    best: dict[str, tuple[float, int, str]] = {}
    for r in rows:
        name = (r.get("exercise_title") or "").strip()
        try:
            w, rp = float(r.get("weight_kg") or 0), int(float(r.get("reps") or 0))
        except ValueError:
            continue
        if not is_working(w, rp) or skip.search(name):
            continue
        logged[name] += 1
        cur = best.get(name)
        if cur is None or w > cur[0] or (w == cur[0] and rp > cur[1]):
            best[name] = (w, rp, (r.get("start_time") or "")[:11].strip())
    out = [{"lift": k, "weight": v[0], "reps": v[1], "date": v[2], "sets": logged[k]}
           for k, v in best.items() if logged[k] >= min_sets]

    def e1rm(b: dict) -> float:
        # Epley, only where the set is short enough for it to mean anything
        return b["weight"] * (1 + b["reps"] / 30) if b["reps"] <= 12 else 0.0

    out.sort(key=lambda b: (main.index(b["lift"]) if b["lift"] in main else len(main), -e1rm(b)))
    return out[:6]


# ---------------------------------------------------------------- the newest session
def live_session(lw: dict) -> dict | None:
    if not lw:
        return None
    when = dt.datetime.fromtimestamp(lw.get("end_time") or lw.get("start_time") or 0, IST)
    started = dt.datetime.fromtimestamp(lw.get("start_time") or lw.get("end_time") or 0, IST)
    exercises, working = 0, 0
    for ex in lw.get("exercises") or []:
        exercises += 1
        for st in ex.get("sets") or []:
            if is_working(st.get("weight_kg"), st.get("reps")):
                working += 1
    return {
        "date": when.date().isoformat(),
        "when": started,
        "name": (lw.get("name") or "Workout").strip(),
        "note": (lw.get("description") or "").strip(),
        "exercises": exercises,
        "sets": working,
        "volume": float(lw.get("estimated_volume_kg") or 0),
        "seconds": int((when - started).total_seconds()),
        "short_id": lw.get("short_id"),
    }


# ---------------------------------------------------------------- assemble
def build(profile: dict, csv_rows: list[dict] | None) -> dict:
    hist = csv_sessions(csv_rows) if csv_rows else []
    new = live_session(profile.get("last_workout") or {})

    sessions = list(hist)
    if new and not any(s["date"] == new["date"] for s in sessions):
        sessions.append(new)
    sessions.sort(key=lambda s: s["when"])

    # Hevy's own count can be ahead of the export. The page says "in this log"
    # and means exactly this number; the gap is named in the footer.
    total_sessions = len(sessions)
    app_sessions = int(profile.get("workout_count") or len(sessions))
    hours = sum(s.get("seconds") or 0 for s in sessions) / 3600
    volume = sum(s.get("volume") or 0 for s in sessions)
    # the CSV's own sessions carry the hours; the live one is added above already
    median_min = sorted(s["seconds"] for s in sessions if s.get("seconds"))
    median_min = int(median_min[len(median_min) // 2] / 60) if median_min else 0

    today = dt.date.today()
    last7 = sum(1 for s in sessions if (today - s["when"].date()).days < 7)
    last28 = sum(1 for s in sessions if (today - s["when"].date()).days < 28)

    weeks = []
    for w in profile.get("weekly_workout_durations") or []:
        start = dt.datetime.fromisoformat(w["week_start_date"].replace("Z", ""))
        secs = int(w.get("total_seconds") or 0)
        weeks.append({"start": start.date().isoformat(), "hours": round(secs / 3600, 1), "seconds": secs})
    weeks.sort(key=lambda x: x["start"])
    peak = max((w["hours"] for w in weeks), default=0)
    # consecutive weeks ending with the most recent week that has any work
    streak = 0
    for w in reversed(weeks):
        if w["hours"] > 0:
            streak += 1
        else:
            break

    names = Counter((s.get("name") or "").strip() for s in sessions)
    split = [{"name": k, "count": v} for k, v in names.most_common(6) if k]

    return {
        "generated": dt.datetime.now(IST).isoformat(timespec="seconds"),
        "username": profile.get("username") or USER,
        "profile_url": f"https://hevy.com/user/{profile.get('username') or USER}",
        "workouts": total_sessions,
        "workouts_hevy": app_sessions,
        "not_exported": max(0, app_sessions - total_sessions),
        "hours": round(hours, 1),
        "volume_kg": round(volume),
        "median_minutes": median_min,
        "last7": last7,
        "last28": last28,
        "first_seen": sessions[0]["date"] if sessions else None,
        "history_through": hist[-1]["date"] if hist else None,
        "weeks": weeks,
        "peak_week_hours": peak,
        "week_streak": streak,
        "last_session": new,
        "recent": [{k: s.get(k) for k in ("date", "name", "sets", "volume", "note")} for s in sessions[-12:]][::-1],
        "split": split,
        "bests": barbell_bests(csv_rows) if csv_rows else [],
    }


# ---------------------------------------------------------------- rendering
def fmt_int(n) -> str:
    return f"{int(round(n)):,}"


def fmt_date(iso: str | None) -> str:
    if not iso:
        return "—"
    d = dt.date.fromisoformat(iso)
    return f"{d.day} {d.strftime('%b %Y')}"


def block_home(d: dict) -> str:
    last = d.get("last_session") or {}
    last_line = ""
    if last:
        bits = [b for b in (f"{last.get('exercises')} exercises" if last.get("exercises") else "",
                            f"{fmt_int(last.get('volume', 0))} kg moved" if last.get("volume") else "") if b]
        last_line = (f'<p class="tlast">Last logged: <b>{last.get("name")}</b> · '
                     f'{fmt_date(last.get("date"))}' + (" · " + " · ".join(bits) if bits else "") + "</p>")
    thru = fmt_date(d["generated"][:10])
    gap = d.get("not_exported") or 0
    count_label = "sessions in the log" + (f" · {d['workouts_hevy']} on Hevy" if gap else "")
    return f"""<div class="tstrip">
          <div><b>{d['workouts']}</b><span>{count_label}</span></div>
          <div><b>{d['hours']:.0f} h</b><span>under the bar, all-time</span></div>
          <div><b>{d['last7']}</b><span>logged in the 7 days to {thru}</span></div>
        </div>
        {last_line}"""


def block_strip(d: dict) -> str:
    gap = d.get("not_exported") or 0
    scope = f"sessions in this log · {d['workouts_hevy']} on Hevy" if gap else "sessions in the log"
    return f"""<div class="nums">
        <div><b>{d['workouts']}</b><span>{scope}</span></div>
        <div><b>{d['hours']:.0f} h</b><span>under the bar, all-time</span></div>
        <div><b>{d['median_minutes']} min</b><span>median session</span></div>
        <div><b>{d['volume_kg'] / 1000:,.0f} t</b><span>moved, working sets</span></div>
      </div>"""


def block_chart(d: dict) -> str:
    weeks = d["weeks"]
    if not weeks:
        return ""
    peak = max(w["hours"] for w in weeks) or 1
    peak_secs = max((w.get("seconds") or 0) for w in weeks) or 1
    bars = []
    for w in weeks:
        h = w["hours"]
        pct = max(2, round((w.get("seconds") or 0) / max(1, peak_secs) * 100))
        d0 = dt.date.fromisoformat(w["start"])
        label = f"{d0.day} {d0.strftime('%b')}"
        cls = "bar" + (" zero" if h == 0 else "")
        bars.append(
            f'<div class="{cls}" title="week of {label}: {h:g} h">'
            f'<span class="h">{h:g}</span>'
            f'<span class="fill" style="height:{pct}%"></span>'
            f'<span class="lb">{label}</span></div>')
    trained = [w["hours"] for w in weeks if w["hours"]]
    avg = sum(trained) / len(trained) if trained else 0
    streak = d["week_streak"]
    tail = f" The last {streak} weeks both had sessions in them." if streak == 2 else (f" The last {streak} weeks all had sessions in them." if streak > 2 else "")
    return f"""<div class="chart" role="img" aria-label="Hours trained per week over the last {len(weeks)} weeks">{
        ''.join(bars)}</div>
    <p class="cap">Hours under the bar, week by week, straight out of Hevy — the first bar is the week of
    {fmt_date(weeks[0]['start'])} and the last the week of {fmt_date(weeks[-1]['start'])}. Best week
    {d['peak_week_hours']:g} h; weeks I train average {avg:.1f} h; the empty bars are trips and gaps I did not work
    around.{tail}</p>"""


def block_recent(d: dict) -> str:
    items = []
    for s in d["recent"]:
        note = (s.get("note") or "").strip()
        meta = " · ".join(b for b in (f"{s.get('sets')} sets" if s.get("sets") else "",
                                      f"{fmt_int(s.get('volume') or 0)} kg" if s.get("volume") else "") if b)
        items.append(
            f'<li><span class="d">{fmt_date(s["date"])}</span>'
            f'<span class="nm">{s["name"]}</span>'
            f'<span class="vol">{meta or "—"}</span>'
            f'<span class="q">{note if note else ""}</span></li>')
    return '<ol class="sessions">' + "".join(items) + "</ol>"


def block_bests(d: dict) -> str:
    items = "".join(
        f'<li><span class="lift">{b["lift"]}</span>'
        f'<span class="set"><b>{b["weight"]:g} × {b["reps"]}</b></span>'
        f'<span class="cnt">{b["sets"]} sets logged</span>'
        f'<span class="d">{b["date"]}</span></li>'
        for b in d["bests"])
    return '<ol class="bests">' + items + "</ol>"


def block_meta(d: dict) -> str:
    thru = fmt_date(d.get("history_through"))
    gap = d.get("not_exported") or 0
    tail = (f'<span class="dot">·</span><span>Hevy counts {d["workouts_hevy"]}: '
            f'{gap} logged after the export have not been pulled in</span>') if gap else ""
    return (f'<span>Generated from Hevy on {fmt_date(d["generated"][:10])}</span>'
            f'<span class="dot">·</span><span>{d["workouts"]} workouts in the history</span>'
            f'<span class="dot">·</span><span>export covers it through {thru}</span>{tail}')


def block_split(d: dict) -> str:
    return "".join(f'<span>{s["name"]} <i>&times;{s["count"]}</i></span>' for s in d.get("split") or [])


BLOCKS = {
    "HOME": block_home,
    "STRIP": block_strip,
    "CHART": block_chart,
    "SPLIT": block_split,
    "RECENT": block_recent,
    "BESTS": block_bests,
    "META": block_meta,
}


def write_blocks(path: Path, data: dict) -> list[str]:
    if not path.exists():
        return []
    src = path.read_text(encoding="utf-8")
    touched = []
    for name, fn in BLOCKS.items():
        pat = re.compile(rf"(<!--HEVY:{name}-->)(.*?)(<!--/HEVY:{name}-->)", re.S)
        if not pat.search(src):
            continue
        src = pat.sub(lambda m: m.group(1) + fn(data) + m.group(3), src, count=1)
        touched.append(name)
    path.write_text(src, encoding="utf-8", newline="\n")
    return touched


def main() -> int:
    ap = argparse.ArgumentParser()
    # the export committed to the repo is what CI reads; the home copy is the fallback
    ap.add_argument("--csv", default=str(CSV_IN_REPO if CSV_IN_REPO.exists()
                                         else Path.home() / "Hevy" / "exports" / "workout_data.csv"))
    ap.add_argument("--check", action="store_true", help="compute and print, write nothing")
    args = ap.parse_args()

    profile = fetch_profile()
    csv_path = Path(args.csv).expanduser()
    rows = read_csv(csv_path) if csv_path.exists() else None
    if rows is None:
        print(f"! no CSV at {csv_path} — history numbers will be thin", file=sys.stderr)

    data = build(profile, rows)
    if args.check:
        print(f"workouts {data['workouts']} (Hevy says {data['workouts_hevy']}) · hours {data['hours']} · "
              f"median {data['median_minutes']} min · last7 {data['last7']}")
        return 0
    out = ROOT / "pages" / "training"
    out.mkdir(parents=True, exist_ok=True)
    target = out / "data.json"
    # keep the old "generated" stamp when nothing else moved, so a quiet week
    # does not produce a commit that only changes a timestamp
    if target.exists():
        try:
            old = json.loads(target.read_text(encoding="utf-8"))
            if {k: v for k, v in old.items() if k != "generated"} == \
               {k: v for k, v in json.loads(json.dumps(data, default=str)).items() if k != "generated"}:
                data["generated"] = old.get("generated", data["generated"])
        except (ValueError, TypeError):
            pass
    target.write_text(json.dumps(data, indent=1, default=str), encoding="utf-8", newline="\n")

    print(f"workouts {data['workouts']} · hours {data['hours']} · median {data['median_minutes']} min · "
          f"last7 {data['last7']} · weeks {len(data['weeks'])} (streak {data['week_streak']})")
    if data["last_session"]:
        ls = data["last_session"]
        print(f"last: {ls['name']} {ls['date']} · {ls['exercises']} ex · {ls['volume']:.0f} kg")
    if args.check:
        return 0

    for rel in ("index.html", "pages/training/index.html"):
        t = write_blocks(ROOT / rel, data)
        if t:
            print(f"wrote {rel}: {', '.join(t)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
