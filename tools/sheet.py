"""Contact sheet: every portrait crop with its label, one row per screenshot -> work/train/sheet_*.png"""
import json, sys
from PIL import Image, ImageDraw
sys.path.insert(0, r"E:\OWPick\tools")
from slots import find_slots
L = json.load(open(r"E:\OWPick\train_shots\labels.json", encoding="utf-8"))
T = 64
rows = []
for l in L:
    im = Image.open(rf"E:\OWPick\train_shots\{l['file']}").convert("RGB")
    n = 5 if l["mode"] == "5v5" else 6
    try:
        s = find_slots(im, n)
    except ValueError as e:
        print(l["file"], e); continue
    row = Image.new("RGB", (60 + 13 * (T + 4), T + 14), (30, 30, 30))
    d = ImageDraw.Draw(row); d.text((2, 20), l["file"][:3], fill="white")
    for k, team in enumerate(("ally", "enemy")):
        for i, b in enumerate(s[team]):
            x = 60 + (k * 6.5 + i) * (T + 4)
            row.paste(im.crop(b).resize((T, T)), (int(x), 0))
            h = l[team][i]["hero"] or "?"
            d.text((int(x), T), h[:10], fill="cyan" if team == "ally" else "salmon")
    rows.append(row)
per = 18
for p in range(0, len(rows), per):
    chunk = rows[p:p + per]
    sh = Image.new("RGB", (chunk[0].width, sum(r.height for r in chunk)))
    y = 0
    for r in chunk:
        sh.paste(r, (0, y)); y += r.height
    sh.save(rf"E:\OWPick\work\train\sheet_{p // per + 1}.png")
print("ok")
