"""Pre-label new scoreboard frames with the current templates, so a reviewer only has to look at the unsure slots.

python -I tools/prelabel.py DIR      (DIR = frames from collect.py: <id>_<t>.png + .json)
  -> DIR/prelabel.json   per frame: mode, source, per slot {hero, score, second, sure, dead, guess, cands}
  -> DIR/review_###.png  one tile per unsure slot: the portrait (big) next to reference portraits of the
                         3 most similar heroes, with a slot key like "0007:enemy:3"
Sure slots (train.py rule: score >= 0.88, or >= 0.83 and 0.10 ahead of the runner-up; never wrong in
cross-validation or the adversarial test) are taken as labels without review.
"""
import json, os, sys
from collections import defaultdict
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import train  # noqa: E402
from slots import find_slots  # noqa: E402

FONT = ImageFont.truetype("C:/Windows/Fonts/msyh.ttc", 15)


def frames_in(d):
    """(file, image, meta) for collect.py frames in d"""
    for f in sorted(f for f in os.listdir(d) if f.endswith(".png") and not f.startswith(("review", "_"))):
        meta = json.load(open(os.path.join(d, f[:-4] + ".json"), encoding="utf-8"))
        yield f, Image.open(os.path.join(d, f)).convert("RGB"), meta, None


def unlabeled_in_train():
    """--unlabeled: alive slots in train_shots/labels.json that were left without a hero (not dead, not covered)"""
    for l in json.load(open(os.path.join(HERE, "..", "train_shots", "labels.json"), encoding="utf-8")):
        todo = {(t, i) for t in ("ally", "enemy") for i, s in enumerate(l[t]) if s["hero"] is None and not s["dead"] and not s.get("covered")}
        if todo:
            yield l["file"], Image.open(os.path.join(HERE, "..", "train_shots", l["file"])).convert("RGB"), \
                {"url": l["source"], "t": None, "n": 5 if l["mode"] == "5v5" else 6}, todo


def main():
    d = sys.argv[1]
    src = unlabeled_in_train() if "--unlabeled" in sys.argv else frames_in(d)
    os.makedirs(d, exist_ok=True)
    T = train.build(train.load())
    real = [t for t in T if t["hero"] not in (train.DEAD, train.UNKNOWN)]
    ref = {}  # hero -> one reference portrait (the first kept template)
    for t in real:
        ref.setdefault(t["hero"], t["thumb"])
    CF = np.stack([train.corner(t["thumb"]) for t in real])
    out, tiles = {}, []
    for k, (f, im, meta, todo) in enumerate(src):
        try:
            S = find_slots(im, meta.get("n") if todo else None)
        except ValueError:
            continue
        src_url = meta["url"] if meta["t"] is None else (f"{meta['url']}&t={meta['t']}" if "?" in meta["url"] else f"{meta['url']}?t={meta['t']}")
        rec = {"file": f, "source": src_url, "mode": f"{S['n']}v{S['n']}", "self": meta.get("self"), "ally": [], "enemy": []}
        for team in ("ally", "enemy"):
            for i, b in enumerate(S[team]):
                if todo is not None and (team, i) not in todo:
                    rec[team].append(None)  # already labelled in labels.json
                    continue
                step = max(1, round((b[2] - b[0]) * 0.05))
                shifts = [train.crop(im, b, ox * step, oy * step) for oy in range(-3, 4) for ox in range(-3, 4)]
                th = shifts[24]
                q = {"qf": np.stack([train.feature(t) for t in shifts])}
                h, sc, dead = train.match(q, T)
                second = train.match.second
                sure = bool(h and h != train.UNKNOWN and not dead and (sc >= train.TH_HI or (sc >= train.TH_MID and sc - second >= train.LEAD)))
                # top-3 candidate heroes for the reviewer (corners for dead portraits, full portrait otherwise)
                if dead:
                    sim = CF @ train.corner(th)
                else:
                    sim = (q["qf"] @ np.stack([t["feat"] for t in real]).T).max(axis=0)
                best = defaultdict(lambda: -9.0)
                for t, v in zip(real, sim):
                    best[t["hero"]] = max(best[t["hero"]], float(v))
                cands = [hh for hh, _ in sorted(best.items(), key=lambda kv: -kv[1])[:3]]
                slot = {"hero": h if sure else None, "pred": h, "score": round(sc, 3), "second": round(second, 3),
                        "sure": sure, "dead": bool(dead), "unknown": h == train.UNKNOWN, "cands": cands}
                rec[team].append(slot)
                if not sure or "--all" in sys.argv:
                    key = f"{k:04d}:{team}:{i}"
                    slot["key"] = key
                    tile = Image.new("RGB", (470, 112), (20, 20, 20))
                    tile.paste(im.crop(tuple(b)).resize((96, 96), Image.LANCZOS), (4, 12))
                    dr = ImageDraw.Draw(tile)
                    dr.text((4, -4), key + ("  阵亡" if dead else "") + ("  ?" if h == train.UNKNOWN else ""), fill="yellow", font=FONT)
                    for j, c in enumerate(cands):
                        tile.paste(ref[c].resize((80, 80), Image.LANCZOS), (120 + j * 116, 12))
                        dr.text((120 + j * 116, 92), f"{chr(65 + j)} {c}", fill="white", font=FONT)
                    tiles.append(tile)
        out[f] = rec
    json.dump(out, open(os.path.join(d, "prelabel.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    per = 24  # 2 columns x 12 rows per sheet
    for s in range(0, len(tiles), per):
        sheet = Image.new("RGB", (2 * 474, 12 * 116), "black")
        for j, t in enumerate(tiles[s:s + per]):
            sheet.paste(t, ((j % 2) * 474, (j // 2) * 116))
        sheet.save(os.path.join(d, f"review_{s // per + 1:03d}.png"))
    n = sum(1 for r in out.values() for t in ("ally", "enemy") for x in r[t] if x)
    print(f"{len(out)} frames, {n} slots, {len(tiles)} to review, {(len(tiles) + per - 1) // per} sheets")


if __name__ == "__main__":
    main()
