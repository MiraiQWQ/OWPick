"""Locate hero portrait boxes on a Tab scoreboard screenshot (colour-agnostic).

Each scoreboard row starts with a bright, saturated role-icon strip (blue/teal for allies,
red/yellow/... for enemies). We find that strip column, read the two vertical blocks of
strip pixels (ally above, enemy below), split each into n rows, and place a square portrait
box right of the strip. Returns {'ally': [...], 'enemy': [...], 'strip': (x0, x1)}.
"""
import numpy as np


def runs(on):
    out, cur = [], None
    for i, v in enumerate(list(on) + [False]):
        if v and cur is None:
            cur = i
        elif not v and cur is not None:
            out.append((cur, i))
            cur = None
    return out


def find_slots(img, n, pad=0.04):
    a = np.asarray(img.convert("RGB")).astype(np.int16)
    H, W = a.shape[:2]
    mx, mn = a.max(axis=2), a.min(axis=2)
    strong = (mx - mn > 90) & (mx > 120)
    yl, yh = int(H * 0.08), int(H * 0.95)
    col = strong[yl:yh].sum(axis=0).astype(float)
    col[: int(W * 0.04)] = 0
    col[int(W * 0.5):] = 0
    cand = col > 0.22 * H
    rs = [r for r in runs(cand) if r[1] - r[0] >= W * 0.004]
    if not rs:
        raise ValueError("no strip")
    x0, x1 = rs[0]
    # vertical profile inside the strip
    prof = strong[:, x0:x1].mean(axis=1) > 0.5
    # close small gaps (white role icons) – up to 1.2% of H
    g = int(H * 0.035)
    blocks = [r for r in runs(prof) if True]
    merged = []
    for r in blocks:
        if merged and r[0] - merged[-1][1] <= g:
            merged[-1] = (merged[-1][0], r[1])
        else:
            merged.append(r)
    merged = [r for r in merged if r[1] - r[0] > H * 0.08]
    merged.sort(key=lambda r: r[1] - r[0], reverse=True)
    E = merged[0] if merged else None
    if E and E[0] > H * 0.4 and 0.035 < (E[1] - E[0]) / n / H < 0.075 and (
            len(merged) < 2 or merged[1][1] - merged[1][0] < 0.8 * (E[1] - E[0])):
        # webcam/overlay hides most of the ally strip: take the ally block from the top of its first visible
        # strip row (usually row 1 is still uncovered), with the same height as the enemy block
        eh = E[1] - E[0]
        tops = [r[0] for r in runs(prof) if r[0] > H * 0.08 and r[0] + eh <= E[0] and r[1] - r[0] > H * 0.012]
        if not tops:
            raise ValueError(f"blocks {merged}")
        A = (tops[0], tops[0] + eh)
    elif len(merged) < 2:
        raise ValueError(f"blocks {merged}")
    else:
        A, E = sorted(merged[:2])
        E = (E[0], E[0] + (A[1] - A[0]))  # both teams have the same row height; enemy run may overshoot
    if not (0.035 < (A[1] - A[0]) / n / H < 0.075):
        raise ValueError(f"odd row height {(A[1]-A[0])/n/H:.3f}")
    out = {"strip": (int(x0), int(x1))}
    for team, (y0, y1) in (("ally", A), ("enemy", E)):
        h = (y1 - y0) / n
        side = h * (1 - 2 * pad)
        left = x1 + h * 0.02
        out[team] = [(round(left), round(y0 + i * h + h * pad), round(left + side), round(y0 + i * h + h * pad + side))
                     for i in range(n)]
    return out
