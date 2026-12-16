"""Add reviewed frames to train_shots/ (numbered after the last one) and append their labels to labels.json.

python -I tools/addshots.py DIR [LABELS.json]
  DIR          frames + prelabel.json from tools/prelabel.py
  LABELS.json  reviewer answers {slot key: hero id | "?" | "_unknown" | "covered" | "dead"} for the unsure slots
               (default DIR/labels_sonnet.json)
Sure slots keep the model's answer. A dead portrait gets the reviewer's hero (or None) with dead=True.
"?" leaves the hero empty (not used for training). Frames where every slot is empty are skipped.
"""
import json, os, shutil, sys

HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.join(HERE, "..", "train_shots")


def main():
    d = sys.argv[1]
    rev = json.load(open(sys.argv[2] if len(sys.argv) > 2 else os.path.join(d, "labels_sonnet.json"), encoding="utf-8"))
    pre = json.load(open(os.path.join(d, "prelabel.json"), encoding="utf-8"))
    L = json.load(open(os.path.join(SHOTS, "labels.json"), encoding="utf-8"))
    have = {l["source"] for l in L}
    nxt = max(int(l["file"][:-4]) for l in L) + 1
    added = slots = 0
    for f, r in pre.items():
        if r["source"] in have:
            continue
        rec = {"file": f"{nxt:03d}.png", "source": r["source"], "mode": r["mode"], "ally": [], "enemy": []}
        for team in ("ally", "enemy"):
            for x in r[team]:
                ans = x["pred"] if x["sure"] else rev.get(x.get("key"), "?")
                s = {"hero": None, "dead": bool(x["dead"]), "ult": False}
                if ans == "covered":
                    s["covered"] = True
                elif ans == "dead":  # reviewer saw a dead marker (skull / X / countdown) the model missed
                    s["dead"] = True
                elif ans not in ("?", None):
                    s["hero"] = ans
                rec[team].append(s)
        if not any(s["hero"] for t in ("ally", "enemy") for s in rec[t]):
            continue
        shutil.copy(os.path.join(d, f), os.path.join(SHOTS, rec["file"]))
        L.append(rec); have.add(r["source"]); nxt += 1; added += 1
        slots += sum(1 for t in ("ally", "enemy") for s in rec[t] if s["hero"])
    json.dump(L, open(os.path.join(SHOTS, "labels.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"added {added} frames, {slots} labelled slots; train_shots now has {len(L)} frames")


if __name__ == "__main__":
    main()
