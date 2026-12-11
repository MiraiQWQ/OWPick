"""Select <=80 verified shots maximising hero coverage, copy to train_shots/NNN.png, write labels.json + report.

python -I assemble.py RESULTS.json
RESULTS.json = the workflow's `results` array (entries with png,t,url,mode,ally,enemy[,rejected]).
"""
import json
import os
import re
import shutil
import sys
from collections import Counter

HEROES = "ana anran ashe baptiste bastion brigitte cassidy dmon doctrine domina doomfist dva echo emre freja genji hanzo hazard hudson illari jetpack-cat junker-queen junkrat juno kiriko lifeweaver lucio mauga mei mercy mizuki moira orisa pharah ramattra reaper reinhardt roadhog shion sierra sigma sojourn soldier-76 sombra symmetra torbjorn tracer vendetta venture widowmaker winston wrecking-ball wuyang zarya zenyatta".split()
OUT = r"E:\OWPick\train_shots"
MAX, MIN = 80, 40


def source(url, t):
    t = int(t)
    if "bilibili" in url:
        return re.sub(r"[?&]t=\d+", "", url) + ("&" if "?" in url else "?") + f"t={t}"
    m = re.search(r"v=([A-Za-z0-9_-]+)", url)
    return f"https://www.youtube.com/watch?v={m.group(1)}&t={t}s" if m else url


def main():
    res = json.load(open(sys.argv[1], encoding="utf-8"))
    good = [r for r in res if not r.get("rejected") and os.path.exists(r["png"].replace("/", "\\"))
            and len(r["ally"]) == len(r["enemy"]) == (5 if r["mode"] == "5v5" else 6)]
    cnt, side = Counter(), Counter()
    states = Counter()
    modes = Counter()
    chosen = []
    pool = list(good)
    while pool and len(chosen) < MAX:
        def gain(r):
            g = 0.0
            for sd in ("ally", "enemy"):
                for s in r[sd]:
                    h = s["hero"]
                    if not h:
                        continue
                    g += max(0, 3 - cnt[h]) * 3 + (2 if side[(h, sd)] == 0 else 0) + 0.2
                    if s["dead"] and s["ult"]:
                        g += 2 if states["both"] < 10 else 0.3
                    elif s["dead"]:
                        g += 1 if states["dead"] < 20 else 0.1
                    elif s["ult"]:
                        g += 1 if states["ult"] < 20 else 0.1
                    g -= 0  # null slots add nothing
            if modes[r["mode"]] < 8:
                g += 3
            return g
        pool.sort(key=gain, reverse=True)
        best = pool.pop(0)
        if gain(best) <= 0.5 and len(chosen) >= MIN:
            break
        chosen.append(best)
        modes[best["mode"]] += 1
        for sd in ("ally", "enemy"):
            for s in best[sd]:
                if s["hero"]:
                    cnt[s["hero"]] += 1
                    side[(s["hero"], sd)] += 1
                if s["dead"] and s["ult"]:
                    states["both"] += 1
                elif s["dead"]:
                    states["dead"] += 1
                elif s["ult"]:
                    states["ult"] += 1

    os.makedirs(OUT, exist_ok=True)
    existing = [f for f in os.listdir(OUT) if re.fullmatch(r"\d{3}\.png", f)]
    if existing:
        sys.exit(f"{OUT} already has {len(existing)} numbered PNGs; refusing to overwrite")
    labels = []
    for i, r in enumerate(chosen, 1):
        name = f"{i:03d}.png"
        shutil.copyfile(r["png"].replace("/", "\\"), os.path.join(OUT, name))
        labels.append({
            "file": name,
            "source": source(r["url"], r["t"]),
            "mode": r["mode"],
            "ally": [{"hero": s["hero"], "dead": bool(s["dead"]), "ult": bool(s["ult"])} for s in r["ally"]],
            "enemy": [{"hero": s["hero"], "dead": bool(s["dead"]), "ult": bool(s["ult"])} for s in r["enemy"]],
        })
    json.dump(labels, open(os.path.join(OUT, "labels.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)

    nulls = sum(1 for l in labels for s in l["ally"] + l["enemy"] if s["hero"] is None)
    rep = {
        "shots": len(labels), "candidates_verified": len(good), "rejected": len(res) - len(good),
        "modes": dict(modes), "channels": len({r.get("channel") for r in chosen}),
        "resolutions": dict(Counter(str(r.get("height")) for r in chosen)),
        "states": dict(states), "null_slots": nulls,
        "null_files": [l["file"] for l in labels if any(s["hero"] is None for s in l["ally"] + l["enemy"])],
        "hero_counts": {h: {"total": cnt[h], "ally": side[(h, "ally")], "enemy": side[(h, "enemy")]} for h in HEROES},
        "missing": [h for h in HEROES if cnt[h] == 0],
        "under3": [h for h in HEROES if 0 < cnt[h] < 3],
        "no_ally_or_no_enemy": [h for h in HEROES if cnt[h] and (side[(h, "ally")] == 0 or side[(h, "enemy")] == 0)],
    }
    json.dump(rep, open(os.path.join(OUT, "..", "work", "report.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print(json.dumps(rep, ensure_ascii=False))


if __name__ == "__main__":
    main()
