"""Build compact empirical outcome distributions and historical replay cards from nflverse."""
import argparse
import csv
import gzip
import json
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).parent
def integer(row, key):
    return int(float(row[key])) if row.get(key) not in (None, "", "NA") else 0

def rows(path):
    with gzip.open(path, "rt", encoding="utf-8", newline="") as source:
        yield from csv.DictReader(source)

def eligible(r):
    return (r["season_type"] == "REG" and r["qtr"] == "4"
            and 0 < integer(r, "game_seconds_remaining") <= 120
            and 1 <= integer(r, "down") <= 4 and integer(r, "ydstogo") > 0
            and 0 < integer(r, "yardline_100") < 100
            and (integer(r, "qb_dropback") == 1 or r["play_type"] == "run")
            and r["play_type"] in ("run", "pass")
            and not any(integer(r, k) for k in
                        ("penalty", "qb_spike", "qb_kneel", "aborted_play", "play_deleted")))

def sample(r):
    action = "pass" if integer(r, "qb_dropback") or r["play_type"] == "pass" else "run"
    down, distance = integer(r, "down"), integer(r, "ydstogo")
    yards = integer(r, "yards_gained")
    key = f'{action}/{"late" if down >= 3 else "early"}/{"short" if distance <= 4 else "mid" if distance <= 9 else "long"}'
    kind = ("turnover" if integer(r, "interception") or integer(r, "fumble_lost") else
            "incomplete" if integer(r, "incomplete_pass") else "boundary" if integer(r, "out_of_bounds") else
            "sack" if integer(r, "sack") else "inbounds")
    return action, key, yards, kind, distance

def artifact(train, test):
    groups = defaultdict(Counter)
    training_games = set()
    for r in train:
        if eligible(r):
            action, key, y, kind, _ = sample(r)
            groups[action][y, kind] += 1
            groups[key][y, kind] += 1
            training_games.add(r["game_id"])
    def probability(group, distance):
        return sum(n for (y, k), n in group.items() if y >= distance and k != "turnover") / sum(group.values())
    test_games = set()
    counts = Counter()
    scores = defaultdict(float)
    for r in test:
        if eligible(r):
            action, key, y, kind, distance = sample(r)
            actual = int(y >= distance and kind != "turnover")
            broad, specific = groups[action], groups[key]
            selected = specific if sum(specific.values()) >= 25 else broad
            for name, group in (("action", broad), ("context", selected)):
                scores[name] += (probability(group, distance) - actual) ** 2
            counts["plays"] += 1
            counts["specific"] += selected is specific
            test_games.add(r["game_id"])
    assert training_games.isdisjoint(test_games) and counts["plays"]
    return {"model": {k: {"n": sum(v.values()), "rows": [[y, kind, n] for (y, kind), n in sorted(v.items())]} for k, v in groups.items()},
            "benchmark": {"trainPlays": sum(sum(groups[a].values()) for a in ("pass", "run")),
                          "trainGames": len(training_games), "testPlays": counts["plays"], "testGames": len(test_games),
                          "specific": counts["specific"],
                          "brier": {k: round(v / counts["plays"], 5) for k, v in scores.items()}}}

def cards(test):
    drives = defaultdict(list)
    for r in test:
        if r["season_type"] == "REG" and r["qtr"] == "4" and r["posteam"] and r["fixed_drive"] not in ("", "NA"):
            drives[(r["game_id"], r["fixed_drive"])].append(r)
    options = []
    for (game, drive), plays in sorted(drives.items()):
        live = [r for r in plays if r["play_type"] in ("run", "pass", "field_goal", "punt", "qb_kneel", "qb_spike")]
        if not live:
            continue
        r = live[0]
        seconds = integer(r, "game_seconds_remaining")
        position = 100 - integer(r, "yardline_100")
        if not (eligible(r) and 16 <= seconds <= 105 and 16 <= position <= 55 and integer(r, "down") == 1
                and -3 <= integer(r, "score_differential") <= -1 and r["drive_start_transition"] in ("KICKOFF", "PUNT", "TURNOVER")):
            continue
        options.append({"id": f"{game}-{drive}", "offense": r["posteam"], "defense": r["defteam"],
                        "week": integer(r, "week"), "date": r["game_date"],
                        "score": [integer(r, "posteam_score"), integer(r, "defteam_score")],
                        "actual": r["fixed_drive_result"],
                        "start": {"seconds": seconds, "position": position, "down": 1,
                                  "toGo": integer(r, "ydstogo"),
                                  "timeouts": integer(r, "posteam_timeouts_remaining"), "running": False},
                        "history": [{"clock": p["time"], "id": p["play_id"], "action": p["play_type"].replace("_", " "),
                                     "yards": integer(p, "yards_gained")} for p in live]})
    return options

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("train", type=Path)
    parser.add_argument("test", type=Path)
    args = parser.parse_args()
    data = artifact(rows(args.train), rows(args.test))
    data["scenarios"] = cards(rows(args.test))
    (ROOT / "data.json").write_text(json.dumps(data, separators=(",", ":")) + "\n")
    print(data["benchmark"])
    print([(c["id"], c["start"]["seconds"], c["actual"]) for c in data["scenarios"]])

if __name__ == "__main__":
    main()
