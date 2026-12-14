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


def strip_edge(a, x0, x1, A, E, n):
    """Right edge of the role strip = left edge of the portrait. The saturation run [x0, x1) can reach
    into the portrait (colourful hero art) or start in a flame/glow left of the strip, so look at colour:
    within a team every row's strip is the same flat colour, while glows differ per row (and rows
    without one are dark). Among the columns whose colour agrees across the most rows, take the colour
    shared by the most of them as the strip colour, then in each row find the longest stretch of columns in that colour; its right
    end is the edge (median over all rows)."""
    edges = []
    for y0, y1 in (A, E):
        h = (y1 - y0) / n
        xa, xb = max(0, int(x0 - 0.5 * h)), min(a.shape[1], int(x1 + 0.5 * h))
        # per row and column the median colour; the strip's columns have the same colour in every row
        rm = np.stack([np.median(a[int(y0 + i * h + h * 0.1):int(y0 + (i + 1) * h - h * 0.1), x0:x1], axis=0)
                       for i in range(n)])  # (n, x1-x0, 3)
        cm = np.median(rm, axis=0)
        cons = (np.abs(rm - cm).max(axis=2) < 30).sum(axis=0)
        best = cm[cons == cons.max()]
        close = (np.abs(best[:, None] - best[None]).max(axis=2) < 30).sum(axis=1)
        ref = best[int(close.argmax())]
        for i in range(n):
            ya, yb = int(y0 + i * h + h * 0.1), int(y0 + (i + 1) * h - h * 0.1)
            same = (np.abs(a[ya:yb, xa:xb] - ref).max(axis=2) < 40).mean(axis=0) > 0.4
            rs = []
            for r in runs(same):  # bridge the white role icon in the middle of the strip
                if rs and r[0] - rs[-1][1] <= 0.2 * h:
                    rs[-1] = (rs[-1][0], r[1])
                else:
                    rs.append(r)
            if rs:
                edges.append(xa + max(rs, key=lambda r: r[1] - r[0])[1])
    return int(np.median(edges)) if edges else x1


def team_blocks(prof, H, n):
    """Vertical strip profile -> (ally (y0, y1), enemy (y0, y1)), each block n rows tall."""
    # close small gaps (white role icons)
    g = int(H * 0.035)
    merged = []
    for r in runs(prof):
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
    return A, E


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
    # the strip is the densest column band; flame/glow effects left of it reach only about half its
    # density but can form their own run or merge into the strip's left side, so skip/trim those
    top = col.max()
    rs = [r for r in rs if col[r[0]:r[1]].max() > 0.6 * top]
    if not rs:
        raise ValueError("no strip")
    x0, x1 = rs[0]
    run0 = x0
    while col[x0] < 0.6 * top:
        x0 += 1
    A, E = team_blocks(strong[:, x0:x1].mean(axis=1) > 0.5, H, n)
    edge = strip_edge(a, run0, x1, A, E, n)
    # second pass: redo the vertical profile on the strip's own right part only. [x0, x1) can still hold
    # glow columns (dark on rows without a glow, e.g. the player's own highlighted row) or portrait columns
    h = (A[1] - A[0]) / n
    xa, xb = int(edge - 0.3 * h), int(edge - 0.05 * h)
    if xa >= run0 and xb > xa:
        try:
            A2, E2 = team_blocks(strong[:, xa:xb].mean(axis=1) > 0.5, H, n)
            A, E = A2, E2
            edge = strip_edge(a, run0, x1, A, E, n)
        except ValueError:
            pass
    x1 = edge
    out = {"strip": (int(x0), int(x1))}
    for team, (y0, y1) in (("ally", A), ("enemy", E)):
        h = (y1 - y0) / n
        side = h * (1 - 2 * pad)
        left = x1 + h * 0.02
        out[team] = [(round(left), round(y0 + i * h + h * pad), round(left + side), round(y0 + i * h + h * pad + side))
                     for i in range(n)]
    return out
