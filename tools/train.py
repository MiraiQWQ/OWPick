"""Build an OWPick template pack from train_shots and measure accuracy (leave-one-video-out).

Mirrors index.html: 48x48 thumb -> 24x24 RGB zero-mean unit-norm feature; dead slots use the
grey outer-ring feature; +-3 steps (5% of box) shift search; per hero keep max cosine.
python -I tools/train.py   -> work/train/eval.json, work/train/owpick-templates.json
"""
import base64, io, json, re, sys
from collections import Counter, defaultdict
import numpy as np
from PIL import Image
sys.path.insert(0, r"E:\OWPick\tools")
from slots import find_slots

TS, FS = 48, 24
TH_HI, TH_LO = 0.88, 0.72
TH_MID, LEAD = 0.83, 0.10  # also sure: score >= TH_MID and ahead of the runner-up hero by LEAD (index.html isSure)
CORNER_R, DEAD_GUESS_MIN = 0.42, 0.6  # dead portraits: guess the hero from the grey corners outside the skull / countdown ring
DEAD = "_dead"      # pseudo-hero: dead portraits (skull or respawn countdown); matched like any hero
DEAD_MARGIN = 0.06  # slot is dead when its best _dead score beats the best real hero by this much
DEAD_CAP = 40
UNKNOWN = "_unknown"  # pseudo-hero: the "?" silhouette of an enemy not seen yet; labelled by hand, matched like any hero
UNKNOWN_MIN = 0.85   # ...but only when it is this close: a real hero that merely looks a bit like it must still be asked
UNKNOWN_CAP = 30


def hue_variants(thumb, steps=6):
    """The "?" silhouette is tinted with the team colour, and team colours are configurable (red, yellow,
    teal, blue, purple, green...): rotate the hue so a few labelled ones cover every colour."""
    hsv = np.asarray(thumb.convert("HSV")).copy()
    out = []
    for k in range(1, steps):
        v = hsv.copy(); v[..., 0] = (v[..., 0].astype(int) + 256 * k // steps) % 256
        out.append(Image.fromarray(v, "HSV").convert("RGB"))
    return out
c = (FS - 1) / 2
yy, xx = np.mgrid[0:FS, 0:FS]
R = np.hypot(xx - c, yy - c)
RING = R > FS * 0.30


def small(thumb):
    return np.asarray(thumb.resize((FS, FS), Image.BILINEAR), dtype=np.float32)


def feature(thumb):
    v = small(thumb).reshape(-1)
    v = v - v.mean()
    return v / (np.linalg.norm(v) or 1)


def ring(thumb):
    d = small(thumb)
    g = (0.299 * d[..., 0] + 0.587 * d[..., 1] + 0.114 * d[..., 2])[RING]
    g = g - g.mean()
    return g / (np.linalg.norm(g) or 1)


CORNER = R > FS * CORNER_R


def corner(thumb):
    """grey corners outside the skull / countdown ring, zero-mean unit-norm (index.html cornerFeat)"""
    d = small(thumb)
    g = (0.299 * d[..., 0] + 0.587 * d[..., 1] + 0.114 * d[..., 2])[CORNER]
    g = g - g.mean()
    return g / (np.linalg.norm(g) or 1)


def is_dead(thumb):
    d = small(thumb)
    mx, mn = d.max(axis=2), d.min(axis=2)
    cen, out = R < FS * 0.22, R > FS * 0.35
    white = ((mn > 150) & (mx - mn < 60))[cen].mean()
    return white >= 0.25 and d.mean(axis=2)[out].mean() < 80


def crop(im, b, dx=0, dy=0):
    return im.crop((b[0] + dx, b[1] + dy, b[2] + dx, b[3] + dy)).resize((TS, TS), Image.BILINEAR, reducing_gap=2.0)


# frames whose board layout the slot finder mis-crops (checked by eye on the contact sheet): (video id, t) -> teams to skip
SKIP = {}  # all 83 frames line up since the stats-panel row finder (2026-12-14)


def vid(src):
    m = re.search(r"v=([A-Za-z0-9_-]+)", src) or re.search(r"/video/(BV[A-Za-z0-9]+)", src)  # YouTube or Bilibili
    return m.group(1) if m else src


def load():
    L = json.load(open(r"E:\OWPick\train_shots\labels.json", encoding="utf-8"))
    slots = []
    for l in L:
        im = Image.open(rf"E:\OWPick\train_shots\{l['file']}").convert("RGB")
        n = 5 if l["mode"] == "5v5" else 6
        try:
            S = find_slots(im, n)
        except ValueError:
            continue
        t = int(re.search(r"[?&]t=(\d+)", l["source"]).group(1))
        skip = SKIP.get((vid(l["source"]), t), ())
        for team in ("ally", "enemy"):
            if team in skip:
                continue
            for i, b in enumerate(S[team]):
                lab = l[team][i]
                if lab.get("covered"):  # portrait hidden by a webcam / overlay: neither a template nor a test case
                    continue
                step = max(1, round((b[2] - b[0]) * 0.05))
                shifts = {(ox, oy): crop(im, b, ox * step, oy * step) for oy in range(-3, 4) for ox in range(-3, 4)}
                th = shifts[(0, 0)]
                slots.append(dict(file=l["file"], vid=vid(l["source"]), team=team, i=i, hero=lab["hero"],
                                  dead=lab["dead"], ult=lab["ult"], thumb=th, feat=feature(th), ring=ring(th),
                                  pred_dead=bool(is_dead(th)),
                                  qf=np.stack([feature(t) for t in shifts.values()]),
                                  qr=np.stack([ring(t) for t in shifts.values()])))
    return slots


def build(pool, cap=12):
    """learn() in index.html: skip near-duplicates (>0.97); keep the most varied <=cap per hero.
    Dead slots (any hero, even unlabeled) become the _dead pseudo-hero."""
    by = defaultdict(list)
    for s in pool:
        if s["dead"]:
            by[DEAD].append(s)
        elif s["hero"]:
            by[s["hero"]].append(s)
    out = []
    for h, xs in by.items():
        keep = []
        for s in xs:
            if all(float(s["feat"] @ k["feat"]) <= 0.97 for k in keep):
                keep.append(s)
        while len(keep) > (DEAD_CAP if h == DEAD else cap):  # drop the one most similar to another kept template
            F = np.stack([k["feat"] for k in keep]); S = F @ F.T; np.fill_diagonal(S, -1)
            keep.pop(int(S.max(axis=1).argmax()))
        if h == UNKNOWN:  # recoloured copies for team colours we have no "?" sample of
            for k in list(keep):
                for t in hue_variants(k["thumb"]):
                    f = feature(t)
                    if all(float(f @ x["feat"]) <= 0.97 for x in keep):
                        keep.append(dict(k, thumb=t, feat=f))
            while len(keep) > UNKNOWN_CAP:
                F = np.stack([k["feat"] for k in keep]); S = F @ F.T; np.fill_diagonal(S, -1)
                keep.pop(int(S.max(axis=1).argmax()))
        out += [dict(k, hero=h) for k in keep]
    return out


TOPK = 0  # shift search only over the TOPK heroes (plus _dead) that best match the unshifted crop


def match(q, T, topk=TOPK):
    """-> (hero, score, dead). Dead slots are not recognised (hero None).
    Coarse-to-fine like index.html: compare the unshifted crop with every template, then run the +-3 step
    shift search only against templates of the top-k heroes and _dead."""
    if not T:
        return None, -1, False
    M = np.stack([t["feat"] for t in T])
    if topk:
        c0 = q["qf"][24] @ M.T  # index 24 = (0, 0) shift
        b0 = {}
        for t, v in zip(T, c0):
            b0[t["hero"]] = max(b0.get(t["hero"], -9), float(v))
        keep = {h for h, _ in sorted(((h, v) for h, v in b0.items() if h != DEAD), key=lambda kv: -kv[1])[:topk]} | {DEAD}
        idx = [i for i, t in enumerate(T) if t["hero"] in keep]
        T = [T[i] for i in idx]; M = M[idx]
    sc = (q["qf"] @ M.T).max(axis=0)
    best = {}
    for t, v in zip(T, sc):
        best[t["hero"]] = max(best.get(t["hero"], -9), float(v))
    d = best.pop(DEAD, -9)
    u = best.pop(UNKNOWN, -9)
    if not best:
        return None, -1, False
    h, v = max(best.items(), key=lambda kv: kv[1])
    v2 = max([x for k, x in best.items() if k != h] or [-1])  # runner-up hero: a clear lead means a sure match
    match.second = v2
    if d > v + DEAD_MARGIN:
        return None, v, True
    if u > v and u >= UNKNOWN_MIN:
        return UNKNOWN, u, False
    return h, v, False


def main():
    global TOPK
    if len(sys.argv) > 1:
        TOPK = int(sys.argv[1])
    slots = load()
    vids = sorted({s["vid"] for s in slots})
    rows, dstat = [], []
    for v in vids:
        T = build([s for s in slots if s["vid"] != v])
        known = {t["hero"] for t in T}
        for q in slots:
            if q["vid"] != v:
                continue
            if not q["hero"]:
                dstat.append((q["dead"], match(q, T, TOPK)[2]))
                continue
            h, sc, dead = match(q, T, TOPK)
            filled = h is not None and sc >= TH_LO
            sure = sc >= TH_HI or (sc >= TH_MID and sc - match.second >= LEAD)
            rows.append(dict(file=q["file"], team=q["team"], i=q["i"], truth=q["hero"], dead=q["dead"],
                             pred=h, score=round(sc, 3), second=round(match.second, 3), pred_dead=dead, filled=bool(filled), sure=bool(filled and sure),
                             known=q["hero"] in known))
    json.dump(rows, open(r"E:\OWPick\work\train\eval.json", "w"), indent=0)

    def stats(rs, name):
        n = len(rs)
        if not n:
            return
        top1 = sum(r["pred"] == r["truth"] for r in rs)
        filled = [r for r in rs if r["filled"]]
        fok = sum(r["pred"] == r["truth"] for r in filled)
        sure = [r for r in rs if r["sure"]]
        sok = sum(r["pred"] == r["truth"] for r in sure)
        print(f"{name:28s} n={n:4d} top1={top1/n:6.1%} | auto-filled {len(filled)/n:6.1%} of which right {fok/max(1,len(filled)):6.1%}"
              f" | green(sure) {len(sure)/n:6.1%} of which right {sok/max(1,len(sure)):6.1%}")

    unk = [r for r in rows if r["truth"] == UNKNOWN]
    print(f"unknown '?' slots: {sum(r['pred'] == UNKNOWN for r in unk)}/{len(unk)} recognised as unknown;"
          f" real heroes taken for unknown: {sum(r['pred'] == UNKNOWN and r['truth'] != UNKNOWN for r in rows)}")
    rows = [r for r in rows if r["truth"] != UNKNOWN]
    kn = [r for r in rows if r["known"]]
    stats(kn, "all (hero seen elsewhere)")
    stats([r for r in kn if not r["dead"]], "  alive")
    stats([r for r in kn if r["dead"]], "  dead")
    stats([r for r in rows if not r["known"]], "hero never seen elsewhere")
    allr = [(r["dead"], r["pred_dead"]) for r in rows] + dstat
    nd = sum(a for a, _ in allr)
    print(f"dead detector (all slots): caught {sum(a and b for a, b in allr)}/{nd}, alive flagged dead {sum(b and not a for a, b in allr)}/{len(allr)-nd}",
          [(r["file"], r["team"], r["i"], r["truth"]) for r in rows if r["pred_dead"] and not r["dead"]])
    # dead portraits: guess from the corners (index.html deadGuess), templates from the other videos only
    ok = n = 0
    for v in vids:
        alive = [s for s in slots if s["vid"] != v and s["hero"] and not s["dead"] and s["hero"] != UNKNOWN]
        F = np.stack([corner(s["thumb"]) for s in alive])
        for q in slots:
            if q["vid"] != v or not q["dead"] or not q["hero"] or q["hero"] == UNKNOWN:
                continue
            best = {}
            for s, x in zip(alive, F @ corner(q["thumb"])):
                best[s["hero"]] = max(best.get(s["hero"], -9), float(x))
            h, x = max(best.items(), key=lambda kv: kv[1])
            n += 1; ok += x >= DEAD_GUESS_MIN and h == q["hero"]
    print(f"dead portraits guessed from the corners: {ok}/{n} right")
    md = [r for r in kn if r["dead"] and not r["pred_dead"]]
    print(f"missed dead slots: {len(md)}; auto-filled {sum(r['filled'] for r in md)} (right {sum(r['filled'] and r['pred']==r['truth'] for r in md)}), green {sum(r['sure'] for r in md)}")
    conf = Counter((r["truth"], r["pred"]) for r in kn if not r["dead"] and r["pred"] != r["truth"] and r["filled"])
    print("most common wrong auto-fills (alive):", conf.most_common(12))
    per = defaultdict(lambda: [0, 0])
    for r in kn:
        if not r["dead"]:
            per[r["truth"]][0] += r["pred"] == r["truth"]; per[r["truth"]][1] += 1
    print("worst heroes (alive top1):", sorted(((round(a / b, 2), h, b) for h, (a, b) in per.items()))[:12])

    # final pack from every shot
    T = build(slots)
    pack = []
    for t in T:
        buf = io.BytesIO(); t["thumb"].save(buf, "PNG")
        pack.append({"hero": t["hero"], "url": "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()})
    json.dump({"app": "OWPick", "version": 1, "templates": pack},
              open(r"E:\OWPick\work\train\owpick-templates.json", "w"))
    # built-in pack for the website: one lossless WebP atlas of 24x24 tiles + an index of heroes (tile order)
    import hashlib, math, os
    os.makedirs("E:/OWPick/tpl", exist_ok=True)
    cols = 20
    atlas = Image.new("RGB", (cols * FS, math.ceil(len(T) / cols) * FS))
    for i, t in enumerate(T):
        atlas.paste(t["thumb"].resize((FS, FS), Image.BILINEAR), ((i % cols) * FS, (i // cols) * FS))
    buf = io.BytesIO(); atlas.save(buf, "WEBP", lossless=True, quality=100, method=6)
    data = buf.getvalue()
    open("E:/OWPick/tpl/atlas.webp", "wb").write(data)
    json.dump({"size": FS, "cols": cols, "version": hashlib.sha1(data).hexdigest()[:10], "heroes": [t["hero"] for t in T]},
              open("E:/OWPick/tpl/index.json", "w"), separators=(",", ":"))
    print(f"atlas: {len(data)//1024} KB")
    cnt = Counter(t["hero"] for t in T)
    print(f"pack: {len(T)} templates, {len(cnt)} heroes;", dict(sorted(cnt.items())))


if __name__ == "__main__":
    main()
