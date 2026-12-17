"""Collect validated final releases and a separately dated provisional snapshot."""
import csv
from datetime import date, datetime, timedelta, timezone
from io import StringIO
import json
import os
from pathlib import Path
import re
import tempfile
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
BASE = "https://health-infobase.canada.ca"
CURRENT = BASE + "/src/data/respiratory-virus-detections/download/RVD_CurrentWeekTable.csv"
ARCHIVE = BASE + "/src/data/covidLive/ArchiveDataNew.json"
DATA = BASE + "/src/data/respiratory-virus-detections/archive/{}/RVD_CurrentWeekTable.csv"
REPORT = BASE + "/respiratory-virus-surveillance/archive/crvsr/{}/index.html"


def fetch(url):
    with urlopen(Request(url, headers={"User-Agent": "CoolCode-RespiratorySeasons/1.0"}), timeout=60) as response:
        return response.read().decode("utf-8-sig")


def releases(records, first_year):
    stamps = {}
    for record in records:
        if record["prod"] != "CRVSR" or record["lang"] != "en":
            continue
        match = re.match(r"^(\d{4})-34\b", record["Surveillance_Week"])
        if match and int(match[1]) >= first_year:
            year = int(match[1])
            stamp = date.fromisoformat(record["date"]).isoformat()
            if stamp != record["date"]:
                raise ValueError("Unexpected archive date")
            stamps[year] = max(stamps.get(year, stamp), stamp)
    if sorted(stamps) != list(range(first_year, max(stamps, default=first_year) + 1)):
        raise ValueError("Missing season-ending PHAC archive")
    return stamps


def first_week_end(year):
    jan4 = date(year, 1, 4)
    return jan4 + timedelta(days=(5 - jan4.weekday()) % 7)


def count(raw):
    if raw.strip().upper() in {"", "N/A", "NA", "NULL"}:
        return None
    if not raw.strip().isdigit():
        raise ValueError(f"Unexpected laboratory count {raw!r}")
    return int(raw)


def parse_season(text, end_year, stamp, config, through=None):
    start = first_week_end(end_year - 1) + timedelta(weeks=34)
    stop = first_week_end(end_year) + timedelta(weeks=34)
    dates = [start + timedelta(weeks=i) for i in range((stop - start).days // 7)]
    if through:
        dates = [d for d in dates if d <= through]
        if not dates or dates[-1] != through:
            raise ValueError("Invalid provisional week")
    weeks = [[1 + (day - first_week_end(end_year if day >= first_week_end(end_year) else end_year - 1)).days // 7,
              day.isoformat()] for day in dates]
    offsets = {day: i for i, (_, day) in enumerate(weeks)}
    viruses = config["viruses"]
    values = {area: {virus: [None] * len(weeks) for virus in viruses} for area in config["areas"]}
    seen = set()
    reader = csv.DictReader(StringIO(text))
    required = {"week", "date", "ReportingLaboratory"} | {f"{p}_{v}" for p in ("test", "pos") for v in viruses}
    if not required.issubset(reader.fieldnames or []):
        raise ValueError("PHAC CSV columns changed")
    for row in reader:
        area = row["ReportingLaboratory"]
        if area not in values:
            continue
        day = row["date"]
        if day not in offsets or int(row["week"]) != weeks[offsets[day]][0] or (area, day) in seen:
            raise ValueError(f"Unexpected or duplicate PHAC week for {area} {day}")
        seen.add((area, day))
        for virus in viruses:
            pos, tests = count(row[f"pos_{virus}"]), count(row[f"test_{virus}"])
            if pos is not None and tests is not None and pos > tests:
                raise ValueError(f"More detections than tests for {area} {day} {virus}")
            values[area][virus][offsets[day]] = [pos, tests]
    if any(("Canada", d) not in seen for _, d in weeks) or set(values) - {a for a, d in seen}:
        raise ValueError("The CSV is missing a reporting area or national week")
    for series in values["Canada"].values():
        if not any(pair and pair[0] is not None and pair[1] for pair in series):
            raise ValueError("No usable national counts")
    return {"label": f"{end_year - 1}-{end_year % 100:02d}", "released": stamp, "source": DATA.format(stamp),
            "report": REPORT.format(stamp), "weeks": weeks, "values": values}


def provisional(text, config, finished):
    rows = [r for r in csv.DictReader(StringIO(text)) if r["ReportingLaboratory"]=="Canada"]
    latest = max(date.fromisoformat(r["date"]) for r in rows)
    year = latest.year + int(latest >= first_week_end(latest.year)+timedelta(weeks=34))
    if year <= max(finished):
        return None
    season = parse_season(text, year, "", config, through=latest)
    season.update(partial=True, source=CURRENT, report=BASE+"/respiratory-virus-surveillance/", released=None)
    return season


def retain_capture(history, season, checked, commit=None):
    """Keep changes to the rolling PHAC table, including withdrawn rows.

    Each season starts with all configured weekly values. A later entry has
    only differences from its predecessor, plus the time of the successful
    check even when nothing changed. A null pair is an unavailable report.
    """
    if not season:
        return
    entries = history.setdefault(season["label"], [])
    through = season["weeks"][-1][1]
    latest = {}
    for capture in entries:
        for day, area, virus, pair in capture["rows"]:
            latest[day, area, virus] = pair
    incoming = {
        (day, area, virus): pairs[i]
        for area, series in season["values"].items()
        for virus, pairs in series.items()
        for i, (_, day) in enumerate(season["weeks"])
    }
    # If a configured series disappears, never carry its last values forward.
    changes = [[*key, incoming.get(key)] for key in sorted(latest.keys() | incoming.keys())
               if key not in latest or incoming.get(key) != latest[key]]
    if entries:
        last = entries[-1]
        if checked == last["checked"] and not changes and through == last["through"]:
            return
        if checked <= last["checked"] or through < last["through"]:
            raise ValueError("Refusing to replace a saved provisional capture")
    item = {"checked": checked, "through": through, "rows": changes}
    if commit:
        item["commit"] = commit
    entries.append(item)


def refresh():
    config = json.loads((ROOT / "config.json").read_text())
    archive = releases(json.loads(fetch(ARCHIVE)), config["first_end_year"])
    seasons = [parse_season(fetch(DATA.format(stamp)), year, stamp, config) for year, stamp in sorted(archive.items(), reverse=True)]
    current = provisional(fetch(CURRENT),config,archive)
    target = ROOT / "web/data/index.json"
    history = {}
    saved = {}
    if target.exists():
        saved = json.loads(target.read_text())
        history = saved.get("revisions", {})
        retain_capture(history, saved.get("current"), saved["checked_at"])
        previous = {s["label"] for s in saved["seasons"]}
        prior = saved.get("current")
        if prior and prior["label"] not in {s["label"] for s in seasons}:
            if not current or current["weeks"][-1][1] < prior["weeks"][-1][1]:
                raise ValueError("Refresh would move the latest observation backwards")
        if previous - {s["label"] for s in seasons}:
            raise ValueError("Refresh would discard an existing season")
    snapshot = {"checked_at": datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
                "source_edition": seasons[0]["released"], "count": sum(len(s["weeks"]) for s in seasons),
                "areas": config["areas"], "viruses": config["viruses"], "seasons": seasons, "current":current}
    retain_capture(history, current, snapshot["checked_at"])
    snapshot["revisions"] = history
    from hospital import collect, verify
    try:
        snapshot["hospital"] = collect(fetch, saved.get("hospital"))
    except (OSError, ValueError, KeyError, TypeError, ArithmeticError) as exc:
        if not saved.get("hospital"):
            raise
        verify(saved["hospital"])
        snapshot["hospital"] = dict(saved["hospital"], stale=True)
        print("::warning::Retained prior hospital report after failed validation:", type(exc).__name__)
    target.parent.mkdir(exist_ok=True)
    with tempfile.NamedTemporaryFile("w", dir=target.parent, delete=False) as output:
        json.dump(snapshot, output, ensure_ascii=False, separators=(",", ":"))
        output.write("\n")
    os.replace(output.name, target)
    print(f"Saved {len(seasons)} seasons, {snapshot['count']} national reporting weeks")


if __name__ == "__main__":
    refresh()
