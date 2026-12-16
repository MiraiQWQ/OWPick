"""OW2 Tab-scoreboard frame tool. No video files are saved: ffmpeg reads the remote
stream and writes only still images.

  python owshot.py info  URL
  python owshot.py scan  URL --start 0 --end 600 [--every 2] --out DIR
        -> low-res thumbs (360p stream) + contact sheets DIR/sheet_###.jpg (timestamp on each tile)
           + DIR/scores.json (heuristic "scoreboard-likeness" per thumb, high = likely Tab board)
  python owshot.py grab  URL --t 754.5 --out FILE.png [--burst 0]
        -> full-resolution (>=1080p) PNG of the exact frame. --burst N also writes
           FILE_b{k}.png at t+k*0.25s for k=1..N so you can pick a frame with no fade animation.
  python owshot.py crop  FILE.png --out OUT.png [--box x0,y0,x1,y1] [--scale 2]
        -> zoomed crop (fractions 0-1 of width/height) for close inspection of portraits.

Stream URLs are cached in tools/_cache for 4h.
"""
import argparse
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import time

from PIL import Image, ImageDraw, ImageStat

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, "_cache")
os.makedirs(CACHE, exist_ok=True)


def run(cmd, **kw):
    return subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", **kw)


def resolve(url, kind):
    """kind: 'hi' (>=1080 best) or 'lo' (~360p). Returns (stream_url, height, title)."""
    key = hashlib.sha1((url + kind).encode()).hexdigest()[:16]
    cf = os.path.join(CACHE, key + ".json")
    if os.path.exists(cf) and time.time() - os.path.getmtime(cf) < 4 * 3600:
        d = json.load(open(cf, encoding="utf-8"))
        return d["u"], d["h"], d["title"]
    fmt = "bv*[height>=1080][vcodec!*=av01]/bv*[height>=1080]" if kind == "hi" else "bv*[height<=360]/wv*"
    r = run([sys.executable, "-m", "yt_dlp", "--no-warnings", "--no-playlist", "-f", fmt,
             "--print", "%(height)s\t%(title)s", "-g", url], timeout=180)
    lines = [l for l in r.stdout.strip().splitlines() if l.strip()]
    if r.returncode != 0 or len(lines) < 2:
        raise SystemExit(f"resolve failed ({kind}): {r.stderr.strip()[-600:]}")
    h, title = lines[0].split("\t", 1)
    u = lines[-1]
    json.dump({"u": u, "h": int(h) if h.isdigit() else 0, "title": title}, open(cf, "w", encoding="utf-8"))
    return u, int(h) if h.isdigit() else 0, title


def inp(stream):
    """ffmpeg input args. Bilibili's CDN refuses requests without a bilibili Referer."""
    if "bilivideo" in stream or "bilibili" in stream or "hdslb" in stream:
        return ["-headers", "Referer: https://www.bilibili.com/\r\nUser-Agent: Mozilla/5.0\r\n", "-i", stream]
    return ["-i", stream]


def ffmpeg_frame(stream, t, out):
    r = run(["ffmpeg", "-v", "error", "-y", "-ss", f"{t:.3f}", *inp(stream), "-frames:v", "1",
             "-update", "1", out], timeout=180)
    if r.returncode != 0 or not os.path.exists(out):
        raise SystemExit(f"ffmpeg failed at t={t}: {r.stderr.strip()[-400:]}")


def board_score(im):
    """Heuristic: Tab board = dark overlay, blue-ish band in upper-left half, red-ish band in lower-left half."""
    im = im.convert("RGB").resize((160, 90))
    px = im.load()
    blue = red = dark = 0
    for y in range(90):
        for x in range(10, 110):
            r, g, b = px[x, y]
            if r + g + b < 150:
                dark += 1
            if y < 45 and b > 120 and b > r + 40:
                blue += 1
            if y >= 45 and r > 120 and r > b + 40 and r > g + 30:
                red += 1
    return round((min(blue, red) * 2 + dark * 0.2) / 100, 2)


def cmd_info(a):
    u, h, title = resolve(a.url, "hi")
    print(json.dumps({"title": title, "height": h}, ensure_ascii=False))


def cmd_scan(a):
    u, h, title = resolve(a.url, "lo")
    os.makedirs(a.out, exist_ok=True)
    tdir = os.path.join(a.out, "thumbs")
    os.makedirs(tdir, exist_ok=True)
    # Continuous reads are throttled by YouTube; parallel single-frame seeks are much faster.
    from concurrent.futures import ThreadPoolExecutor
    times = []
    t = a.start
    while t < a.end:
        times.append(round(t, 2))
        t += a.every

    # Long VODs: the stream URL expires or gets refused after a while. Then every frame fails, so after a run of
    # failures fetch a fresh URL (at most every 60 s); if that keeps failing, stop and keep what was scanned.
    import threading
    st = {"u": u, "fails": 0, "renewed": time.time(), "gave_up": False}
    lock = threading.Lock()

    def one(i_t):
        i, tt = i_t
        f = os.path.join(tdir, f"t_{i:05d}.jpg")
        if os.path.exists(f) or st["gave_up"]:
            return
        for _ in range(2):
            try:
                r = run(["ffmpeg", "-v", "error", "-y", "-ss", f"{tt:.2f}", *inp(st["u"]), "-frames:v", "1",
                         "-vf", "scale=384:-2", "-q:v", "4", "-update", "1", f], timeout=60)
                ok = r.returncode == 0 and os.path.exists(f)
            except subprocess.TimeoutExpired:
                ok = False
            with lock:
                if ok:
                    st["fails"] = 0
                    return
                st["fails"] += 1
                if st["fails"] >= 40 and time.time() - st["renewed"] > 60:
                    if st["fails"] >= 400:
                        st["gave_up"] = True
                        print(f"scan: stream keeps failing, stopping at t={tt:.0f}s", file=sys.stderr)
                        return
                    try:
                        os.remove(os.path.join(CACHE, hashlib.sha1((a.url + "lo").encode()).hexdigest()[:16] + ".json"))
                    except OSError:
                        pass
                    try:
                        st["u"] = resolve(a.url, "lo")[0]
                    except SystemExit:
                        pass
                    st["renewed"] = time.time()

    with ThreadPoolExecutor(a.jobs) as ex:
        list(ex.map(one, enumerate(times)))
    files, scores = [], []
    for i, tt in enumerate(times):
        f = f"t_{i:05d}.jpg"
        if not os.path.exists(os.path.join(tdir, f)):
            continue
        files.append(f)
        im = Image.open(os.path.join(tdir, f))
        scores.append({"t": tt, "thumb": f, "score": board_score(im)})
    json.dump(scores, open(os.path.join(a.out, "scores.json"), "w"), indent=0)
    # contact sheets 5x6, 384x216 tiles
    cols, rows = 5, 6
    per = cols * rows
    n = 0
    for s in range(0, len(files), per):
        sheet = Image.new("RGB", (cols * 384, rows * 216), "black")
        d = ImageDraw.Draw(sheet)
        for k, f in enumerate(files[s:s + per]):
            im = Image.open(os.path.join(tdir, f)).resize((384, 216))
            x, y = (k % cols) * 384, (k // cols) * 216
            sheet.paste(im, (x, y))
            sc = scores[s + k]
            d.rectangle([x, y, x + 90, y + 20], fill="black")
            d.text((x + 4, y + 4), f"t={sc['t']:.0f}s", fill="yellow")
        n += 1
        sheet.save(os.path.join(a.out, f"sheet_{n:03d}.jpg"), quality=85)
    top = sorted(scores, key=lambda x: -x["score"])[:15]
    print(json.dumps({"title": title, "scan_height": h, "thumbs": len(files), "sheets": n,
                      "top_scores": top}, ensure_ascii=False))


def cmd_grab(a):
    u, h, title = resolve(a.url, "hi")
    if h < 1080:
        raise SystemExit(f"best available height {h} < 1080, rejected")
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    ffmpeg_frame(u, a.t, a.out)
    outs = [a.out]
    base, ext = os.path.splitext(a.out)
    for k in range(1, a.burst + 1):
        o = f"{base}_b{k}{ext}"
        ffmpeg_frame(u, a.t + 0.25 * k, o)
        outs.append(o)
    res = []
    for o in outs:
        im = Image.open(o)
        res.append({"file": o, "size": im.size})
    print(json.dumps({"title": title, "height": h, "frames": res}, ensure_ascii=False))


def cmd_crop(a):
    im = Image.open(a.file)
    W, H = im.size
    x0, y0, x1, y1 = [float(v) for v in a.box.split(",")]
    c = im.crop((int(x0 * W), int(y0 * H), int(x1 * W), int(y1 * H)))
    if a.scale != 1:
        c = c.resize((int(c.width * a.scale), int(c.height * a.scale)), Image.LANCZOS)
    c.save(a.out)
    print(json.dumps({"out": a.out, "size": c.size}))


def main():
    p = argparse.ArgumentParser()
    sp = p.add_subparsers(dest="cmd", required=True)
    s = sp.add_parser("info"); s.add_argument("url"); s.set_defaults(f=cmd_info)
    s = sp.add_parser("scan"); s.add_argument("url"); s.add_argument("--start", type=float, default=0)
    s.add_argument("--end", type=float, required=True); s.add_argument("--every", type=float, default=2)
    s.add_argument("--out", required=True); s.add_argument("--jobs", type=int, default=12)
    s.set_defaults(f=cmd_scan)
    s = sp.add_parser("grab"); s.add_argument("url"); s.add_argument("--t", type=float, required=True)
    s.add_argument("--out", required=True); s.add_argument("--burst", type=int, default=0); s.set_defaults(f=cmd_grab)
    s = sp.add_parser("crop"); s.add_argument("file"); s.add_argument("--out", required=True)
    s.add_argument("--box", default="0,0,0.5,1"); s.add_argument("--scale", type=float, default=2)
    s.set_defaults(f=cmd_crop)
    a = p.parse_args()
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")  # titles with emoji / ‹ broke the GBK console
    a.f(a)


if __name__ == "__main__":
    main()
