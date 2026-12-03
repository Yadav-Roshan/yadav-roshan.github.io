# Hevy export

`workout_data.csv` is a plain Hevy export — one row per set, from Hevy's
**Profile → Settings → Export & Import Data → Export Workouts**. It exists in the
repo because the weekly sync runs on GitHub, which cannot reach this laptop.

The workflow `.github/workflows/hevy-sync.yml` runs twice a day (08:00 and 14:00
IST). It reads this file for the history (session counts, hours, barbell bests,
the recent-session list) and Hevy's public profile for the newest session and the
last 12 weeks of durations.

**The history freezes at the last export.** When the newest session on the page
is older than a week, drop a fresh export here under the same name and let the
next run pick it up:

```bash
cp ~/Hevy/exports/workout_data.csv data/hevy/workout_data.csv
git commit -am "Hevy export: refresh history" && git push
```

Nothing in this file is private beyond what the training page already shows —
session titles, times, notes and set loads. The measurements export (bodyweight)
is deliberately not here.
