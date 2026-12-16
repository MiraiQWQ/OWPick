"""Collect more Tab-scoreboard frames for one hero from YouTube POV videos (for heroes with few samples).

python -I tools/collect.py HERO "search words" [--videos 4] [--per 2] [--skip ID,ID] [--out DIR]
  -> work/more/HERO/ (or DIR/HERO/)<video>_<t>.png + .json (url, t, title, n, boxes, self row) and a review sheet
     work/more/HERO/review.jpg: per frame the player's own row (highlighted) next to the hero name panel.

Only still frames are written (owshot.py reads the stream with ffmpeg). The player's own row is the
brightest ally row; in a one-trick POV video that row is the searched hero, which the review sheet lets a
person confirm against the name shown on the right-hand panel before the frame is labelled.
"""
import json, os, re, subprocess, sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from slots import find_slots  # noqa: E402

OUT = os.path.join(HERE, "..", "work", "more")


def sh(args, timeout=600):
    return subprocess.run([sys.executable, "-I"] + args, capture_output=True, text=True, timeout=timeout)


def search(q, n):
    r = subprocess.run([sys.executable, "-m", "yt_dlp", "--no-warnings", "--flat-playlist", "--print",
                        "%(id)s\t%(duration)s\t%(title)s", f"ytsearch{n}:{q}"], capture_output=True, text=True, timeout=180)
    out = []
    for line in r.stdout.splitlines():
        p = line.split("\t")
        if len(p) == 3 and p[1].replace(".", "").isdigit():
            out.append((p[0], float(p[1]), p[2]))
    return out


def self_row(a, boxes):
    """Index of the brightest ally row (the player's own row is highlighted), measured on the stats panel."""
    h = boxes[0][3] - boxes[0][1]
    x0 = boxes[0][2] + int(3 * h)
    x1 = min(a.shape[1], x0 + int(6 * h))
    v = [float(np.median(a[b[1]:b[3], x0:x1].mean(axis=2))) for b in boxes]
    order = np.argsort(v)[::-1]
    return int(order[0]), round(v[order[0]] - v[order[1]], 1)


def frames_for(vid, dur, title, hero, d, per, url=None):
    url = url or f"https://www.youtube.com/watch?v={vid}"
    scan = os.path.join(d, "_scan_" + vid)
    r = sh([os.path.join(HERE, "owshot.py"), "scan", url, "--end", str(int(dur) - 5), "--every", "4", "--out", scan, "--jobs", "16"], timeout=4 * 3600)  # multi-hour VODs; resumes from saved thumbs
    if r.returncode:
        return f"{vid}: scan failed {r.stderr[-200:]}"
    cands = []
    for s in json.load(open(os.path.join(scan, "scores.json"))):
        try:
            r = find_slots(Image.open(os.path.join(scan, "thumbs", s["thumb"])))
        except ValueError:
            continue
        # on 384px thumbs the finder also fires on plain gameplay (score 0, no stats panel): keep only board-like ones
        if r["panel"] and r["score"] >= 0.2:
            cands.append(s["t"])
    # spread the candidates over the video (different rounds), at most 10 grabs
    picked = []
    for t in cands:
        if all(abs(t - p) >= 60 for p in picked):
            picked.append(t)
    cap = max(10, per * 2)
    picked = picked[:: max(1, len(picked) // cap)][:cap]

    def grab(t):
        f = os.path.join(d, f"{vid}_{int(t)}.png")
        if not os.path.exists(f):
            sh([os.path.join(HERE, "owshot.py"), "grab", url, "--t", str(t), "--out", f])
        return f if os.path.exists(f) else None

    with ThreadPoolExecutor(6) as ex:
        files = [f for f in ex.map(grab, picked) if f]
    kept = []
    for f in files:
        im = Image.open(f).convert("RGB")
        try:
            s = find_slots(im)
        except ValueError:
            os.remove(f)
            continue
        if not s["panel"] or s["score"] < 0.3:
            os.remove(f)
            continue
        a = np.asarray(im).astype(np.int16)
        me, gap = self_row(a, s["ally"])
        t = int(os.path.basename(f)[len(vid) + 1:-4])
        if any(abs(t - k["t"]) < 120 for k in kept) or len(kept) >= per:
            os.remove(f)
            continue
        meta = {"url": url, "t": t, "title": title, "hero": hero, "n": s["n"], "ally": s["ally"], "enemy": s["enemy"],
                "self": me, "self_gap": gap, "size": im.size}
        json.dump(meta, open(f[:-4] + ".json", "w", encoding="utf-8"), ensure_ascii=False)
        kept.append(meta)
    return f"{vid}: {len(cands)} board-like thumbs, grabbed {len(files)}, kept {len(kept)}"


def review(d):
    metas = sorted(f for f in os.listdir(d) if f.endswith(".json") and not f.startswith("_") and os.path.exists(os.path.join(d, f[:-5] + ".png")))
    tiles = []
    for m in metas:
        meta = json.load(open(os.path.join(d, m), encoding="utf-8"))
        im = Image.open(os.path.join(d, m[:-5] + ".png")).convert("RGB")
        b = meta["ally"][meta["self"]]
        h = b[3] - b[1]
        row = im.crop((b[0] - h, b[1] - h // 4, b[0] + 5 * h, b[3] + h // 4)).resize((360, 90))
        W, H = im.size
        panel = im.crop((int(W * 0.62), int(H * 0.08), int(W * 0.88), int(H * 0.40))).resize((250, 154))
        t = Image.new("RGB", (620, 160), "black")
        t.paste(row, (0, 30)); t.paste(panel, (366, 2))
        ImageDraw.Draw(t).text((4, 4), f"{m[:-5]} self={meta['self']} gap={meta['self_gap']}", fill="yellow")
        tiles.append(t)
    if not tiles:
        return
    sheet = Image.new("RGB", (2 * 622, ((len(tiles) + 1) // 2) * 162), "black")
    for i, t in enumerate(tiles):
        sheet.paste(t, ((i % 2) * 622, (i // 2) * 162))
    sheet.save(os.path.join(d, "review.jpg"), quality=88)


def from_urls(listfile, outdir, per):
    """--urls FILE OUTDIR: scan every video link in FILE (one per line, YouTube or Bilibili) for Tab boards.
    Frames go to OUTDIR/<video id>_<t>.png + .json, like the per-hero mode."""
    urls = [l.split()[0] for l in open(listfile, encoding="utf-8") if l.strip() and not l.startswith("#")]
    os.makedirs(outdir, exist_ok=True)

    def one(url):
        r = subprocess.run([sys.executable, "-m", "yt_dlp", "--no-warnings", "--no-playlist", "--print",
                            "%(id)s\t%(duration)s\t%(title)s", url], capture_output=True, text=True, timeout=180,
                           encoding="utf-8", errors="replace")
        p = r.stdout.strip().split("\t")
        if len(p) < 3:
            return f"{url}: info failed {r.stderr[-200:]}"
        vid, dur, title = p[0], float(p[1] or 0), p[2]
        try:
            return frames_for(vid, dur, title, "", outdir, per, url=url)
        except Exception as e:  # one bad video must not stop the rest
            return f"{url}: error {e}"

    with ThreadPoolExecutor(3) as ex:
        for line in ex.map(one, urls):
            print(line, flush=True)
    review(outdir)


def main():
    if sys.argv[1] == "--urls":
        per = int(sys.argv[sys.argv.index("--per") + 1]) if "--per" in sys.argv else 6
        return from_urls(sys.argv[2], sys.argv[3], per)
    hero, q = sys.argv[1], sys.argv[2]
    nv = int(sys.argv[sys.argv.index("--videos") + 1]) if "--videos" in sys.argv else 4
    per = int(sys.argv[sys.argv.index("--per") + 1]) if "--per" in sys.argv else 2
    skip = set(sys.argv[sys.argv.index("--skip") + 1].split(",")) if "--skip" in sys.argv else set()
    d = os.path.join(sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else OUT, hero)
    os.makedirs(d, exist_ok=True)
    key = re.sub(r"[^a-z0-9]", "", hero.split("-")[0].lower())
    vids = [v for v in search(q, 15) if v[0] not in skip and 240 <= v[1] <= 3600
            and key in re.sub(r"[^a-z0-9]", "", v[2].lower())]
    for vid, dur, title in vids[:nv]:
        try:
            print(frames_for(vid, dur, title, hero, d, per), flush=True)
        except Exception as e:  # one bad video must not stop the rest
            print(f"{vid}: error {e}", flush=True)
    review(d)


if __name__ == "__main__":
    main()
