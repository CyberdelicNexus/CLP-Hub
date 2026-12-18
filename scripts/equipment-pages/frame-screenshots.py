"""Set each headset screenshot, whole, on a 1280x720 frame (D-183).

The page's IMAGE block is always 16:9 and crops what does not fit, so a tall or
very wide screenshot would lose its edges. Each .png in <src> is scaled to fit
(97% of the width, 96% of the height), its edges feathered into a background of
its own border colour, and saved as .webp in <out>.

Usage: python -I frame-screenshots.py <src folder> <out folder>
"""
import sys, os
import numpy as np
from PIL import Image, ImageFilter
src, out = sys.argv[1], sys.argv[2]
W, H = 1280, 720
for name in sorted(os.listdir(src)):
    if not name.endswith(".png"): continue
    im = Image.open(os.path.join(src, name)).convert("RGB")
    a = np.asarray(im).astype(float)
    border = np.concatenate([a[:6].reshape(-1,3), a[-6:].reshape(-1,3), a[:, :6].reshape(-1,3), a[:, -6:].reshape(-1,3)])
    bg = tuple(int(v) for v in np.median(border, axis=0))
    s = min(W*0.97/im.width, H*0.96/im.height)
    w, h = round(im.width*s), round(im.height*s)
    im = im.resize((w, h), Image.LANCZOS)
    f = max(6, round(min(w, h)*0.04))
    mask = Image.new("L", (w, h), 0)
    mask.paste(255, (f, f, w-f, h-f))
    mask = mask.filter(ImageFilter.GaussianBlur(f/2))
    canvas = Image.new("RGB", (W, H), bg)
    canvas.paste(im, ((W-w)//2, (H-h)//2), mask)
    base = os.path.splitext(name)[0]
    canvas.save(os.path.join(out, base + ".webp"), "WEBP", quality=88, method=6)
    print(name, bg, (w, h), os.path.getsize(os.path.join(out, base + ".webp")))
