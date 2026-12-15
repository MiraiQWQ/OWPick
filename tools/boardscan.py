"""Pick Tab-scoreboard frames from an owshot.py scan: run the slot finder on every low-res thumb.

python -I tools/boardscan.py SCAN_DIR [--top N]  -> prints the times (s) of frames that look like a full
board (both teams found, row height sane), best spread first, at most one per 20 s.
"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image
from slots import find_slots


def main():
    d = sys.argv[1]
    top = int(sys.argv[sys.argv.index("--top") + 1]) if "--top" in sys.argv else 6
    hits = []
    for s in json.load(open(os.path.join(d, "scores.json"))):
        im = Image.open(os.path.join(d, "thumbs", s["thumb"]))
        try:
            r = find_slots(im)
        except ValueError:
            continue
        hits.append((s["t"], r["n"]))
    picked = []
    for t, n in hits:
        if all(abs(t - p) >= 20 for p, _ in picked):
            picked.append((t, n))
    print(json.dumps(picked[:top] if len(picked) <= top else picked[:: max(1, len(picked) // top)][:top]))


if __name__ == "__main__":
    main()
