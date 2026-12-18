"""
Cut each equipment clip out of its dark frame (D-179).

The clips in Clear-Light-Videos-en-Bucle.zip are a 4:3 illustration set inside
a navy frame: pillarboxed in `portatil/` (16:9) and letterboxed in `movil/`
(4:5), where the drawing can take less than half the picture. This finds the
drawing in each `portatil/` clip (ffmpeg cropdetect over every frame), frames
it 4:3 with a little air, pads with the clip's own navy where the drawing is
narrower or wider than 4:3, and writes a silent H.264 MP4 at 640x480.

Needs ffmpeg on PATH. Run:

    python -I scripts/equipment-pages/crop-clips.py <unzipped>/portatil <out folder> [<detect-from folder>]

With a third folder, the frame is found in the same-named clip there and the
cut is applied to the clip in the first folder: used for clips re-rendered
over the original picture (marks.py), whose glowing rings must not widen the
frame.

then pass <out folder> to scripts/seed-equipment-pages.ts as --clips.
"""
import re, subprocess, sys, os
src, out = sys.argv[1], sys.argv[2]
detect_from = sys.argv[3] if len(sys.argv) > 3 else src
W, H, NAVY = 768, 432, "0x16172e"
for f in sorted(os.listdir(src)):
    if not f.endswith(".mp4"):
        continue
    p = os.path.join(src, f)
    log = subprocess.run(["ffmpeg", "-i", os.path.join(detect_from, f), "-vf", "cropdetect=limit=40:round=2:reset=0", "-f", "null", "-"], capture_output=True, text=True).stderr
    w, h, x, y = map(int, re.findall(r"crop=(\d+):(\d+):(\d+):(\d+)", log)[-1])
    # A little air around the drawing.
    m = 12
    x, y, w, h = max(0, x - m), max(0, y - m), min(W, w + 2 * m), min(H, h + 2 * m)
    cx, cy = x + w / 2, y + h / 2
    if w / h > 4 / 3:
        bw, bh = w, w * 3 / 4
    else:
        bw, bh = h * 4 / 3, h
    bw, bh = int(round(bw / 2) * 2), int(round(bh / 2) * 2)
    # Crop what fits inside the frame, then pad the rest with the navy.
    cw, ch = min(bw, W), min(bh, H)
    bx = int(min(max(cx - cw / 2, 0), W - cw)) // 2 * 2
    by = int(min(max(cy - ch / 2, 0), H - ch)) // 2 * 2
    vf = f"crop={cw}:{ch}:{bx}:{by},pad={bw}:{bh}:(ow-iw)/2:(oh-ih)/2:color={NAVY},scale=640:480:flags=lanczos,setsar=1"
    dst = os.path.join(out, f)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", p, "-vf", vf, "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "24",
                    "-pix_fmt", "yuv420p", "-movflags", "+faststart", dst], check=True)
    print(f, f"content {w}x{h}@{x},{y}", f"box {bw}x{bh}", os.path.getsize(dst))
