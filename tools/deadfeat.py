"""Per-slot cheap image statistics (24x24 thumb) used to tell dead portraits from alive ones."""
import numpy as np
from PIL import Image
FS = 24
c = (FS - 1) / 2
yy, xx = np.mgrid[0:FS, 0:FS]
R = np.hypot(xx - c, yy - c) / FS


def stats(thumb):
    d = np.asarray(thumb.resize((FS, FS), Image.BILINEAR), dtype=np.float32)
    mx, mn = d.max(axis=2), d.min(axis=2)
    sat, lum = mx - mn, d.mean(axis=2)
    white = (mn > 150) & (sat < 60)
    cen, ann, out = R < 0.22, (R >= 0.25) & (R < 0.45), R >= 0.35
    return dict(cwhite=white[cen].mean(), awhite=white[ann].mean(), outlum=lum[out].mean(), lum=lum.mean(),
                sat=sat.mean(), csat=sat[cen].mean(), osat=sat[out].mean(), lumstd=lum.std())
