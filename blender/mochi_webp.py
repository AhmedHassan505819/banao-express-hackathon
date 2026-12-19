"""
Turns the PNG renders from render_mochi.py into 320x320 transparent webp UI images.

    python3 blender/mochi_webp.py <render_dir> public/mascot

Every pose keeps the same scale: each is only shifted sideways so its silhouette is centred.
"""
import glob
import os
import sys

from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
SIZE = 320
os.makedirs(dst, exist_ok=True)
for path in sorted(glob.glob(os.path.join(src, "mochi*.png"))):
    im = Image.open(path).convert("RGBA")
    w, h = im.size
    x0, _, x1, _ = im.getchannel("A").getbbox()
    left = min(max(round((x0 + x1) / 2 - h / 2), 0), w - h)
    out = im.crop((left, 0, left + h, h)).resize((SIZE, SIZE), Image.LANCZOS)
    name = os.path.splitext(os.path.basename(path))[0] + ".webp"
    out.save(os.path.join(dst, name), "WEBP", quality=85, method=6, exact=False)
    print(name, f"bbox x {x0}-{x1} of {w}", os.path.getsize(os.path.join(dst, name)), "bytes")
