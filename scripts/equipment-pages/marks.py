"""
Render a looping "indication" clip for the equipment pages (D-180): a still
illustration with glowing rings (and optional +/- badges, or highlighted list
rows) that appear, pulse with a tap ripple and fade, so the loop starts and
ends on the clean picture.

    python -I scripts/equipment-pages/marks.py <spec.json> <out.mp4>

The specs used are in ./marks/. Their `base` paths are relative to the folder
you run from: `frames/<n>-0.png` is the first frame (no marks) of the zip's
`portatil/<n>-...mp4`, extracted with ffmpeg, and `frames/09m-0.png` the
first frame of `movil/09-...mp4` (clip 09 is cut from the vertical file and
needs no further cropping, D-185); `nuevas/` holds the founder's
corrected pictures (controllers for clip 03, headset with the right strap for
clips 06 and 15). Clips rendered over a 768x432 frame are then cut with
crop-clips.py, detecting the frame from the original clip.

The ring: a brand teal stroke with a white inner edge, a teal bloom (screen
blend, shows on the violet backgrounds) and a soft dark halo (multiply, shows
on the white headset), so it reads on both. (Orange was tried first and
dropped as too aggressive, D-181.)

Spec: {"base": path, "crop": [x, y, w, h] | null, "size": [W, H],
       "duration": s, "marks": [...]}, coordinates in base-image pixels.
Mark kinds:
  {"kind": "ring", "x", "y", "r", "t0", "t1", "badge": "+" | "-" | null, "bx", "by"}
  {"kind": "row", "x0", "y0", "x1", "y1", "dx", "dy", "t0", "t1"}   (list highlight)
"""
import json, math, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

FPS = 30
SS = 2  # supersampling for crisp strokes
# Brand chart-3 teal (oklch 0.72 0.12 172 / dark 0.78 0.11 172), a little brighter
# so it reads on the violet backgrounds; white inner edge; navy halo.
AMBER = (72, 214, 190)  # bloom
ORANGE = (88, 226, 202)  # stroke (names kept from the first, orange version)
CORE = (255, 255, 255)
SHADOW = (20, 16, 48)
NAVY = (27, 26, 58)


def smooth(a, b, t):
    if b == a:
        return 1.0 if t >= b else 0.0
    x = min(max((t - a) / (b - a), 0.0), 1.0)
    return x * x * (3 - 2 * x)


def ease_out(x):
    x = min(max(x, 0.0), 1.0)
    return 1 - (1 - x) ** 3


def envelope(m, t):
    return smooth(m["t0"], m["t0"] + 0.35, t) * (1 - smooth(m["t1"] - 0.3, m["t1"], t))


def draw_ring(glow, core, shadow, cx, cy, r, width, alpha, glow_alpha):
    """glow: blurred, screen-blended bloom (shows on dark); shadow: blurred dark
    halo (shows on light surfaces); core: the crisp saturated stroke."""
    if alpha <= 0.01:
        return
    gd, cd, sd = ImageDraw.Draw(glow), ImageDraw.Draw(core), ImageDraw.Draw(shadow)
    box = lambda rr: (cx - rr, cy - rr, cx + rr, cy + rr)
    gd.ellipse(box(r + width), outline=AMBER + (int(255 * glow_alpha),), width=max(1, int(width * 3)))
    sd.ellipse(box(r + width * 0.6), outline=SHADOW + (int(150 * alpha),), width=max(1, int(width * 2.6)))
    cd.ellipse(box(r + width / 2), outline=ORANGE + (int(255 * alpha),), width=max(1, int(width)))
    # a thin light line on the inner edge gives the stroke a lit, glassy edge
    cd.ellipse(box(r - width * 0.35), outline=CORE + (int(235 * alpha),), width=max(1, int(width * 0.3)))


def render(spec, out):
    base = Image.open(spec["base"]).convert("RGB")
    cx0, cy0 = 0, 0
    if spec.get("crop"):
        x, y, w, h = spec["crop"]
        base = base.crop((x, y, x + w, y + h))
        cx0, cy0 = x, y
    W, H = spec["size"]
    k = W / base.width  # base pixels -> output pixels
    base_out = base.resize((W, H), Image.LANCZOS)
    base_np = np.asarray(base_out).astype(np.float32) / 255
    S = k * SS
    n = int(round(spec["duration"] * FPS))
    proc = subprocess.Popen(
        ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
         "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "22", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out],
        stdin=subprocess.PIPE,
    )
    for i in range(n):
        t = i / FPS
        glow = Image.new("RGBA", (W * SS, H * SS), (0, 0, 0, 0))
        core = Image.new("RGBA", (W * SS, H * SS), (0, 0, 0, 0))
        fill = Image.new("RGBA", (W * SS, H * SS), (0, 0, 0, 0))
        shadow = Image.new("RGBA", (W * SS, H * SS), (0, 0, 0, 0))
        for m in spec["marks"]:
            a = envelope(m, t)
            if a <= 0.005:
                continue
            if m["kind"] == "ring":
                cx, cy, r = (m["x"] - cx0) * S, (m["y"] - cy0) * S, m["r"] * S
                width = max(W * SS / 150, r * 0.07)
                pop = 1 + 0.35 * (1 - ease_out((t - m["t0"]) / 0.45))
                breathe = 0.8 + 0.2 * math.sin(2 * math.pi * (t - m["t0"]) / 1.1)
                # soft warm wash inside the ring, so the target itself lifts
                ImageDraw.Draw(fill).ellipse(
                    (cx - r * pop, cy - r * pop, cx + r * pop, cy + r * pop), fill=AMBER + (int(30 * a),)
                )
                draw_ring(glow, core, shadow, cx, cy, r * pop, width, a, a * breathe)
                # "tap" ripples
                out_env = 1 - smooth(m["t1"] - 0.3, m["t1"], t)
                for d in (0.0, 0.75):
                    p = (t - (m["t0"] + 0.3 + d)) / 0.9
                    if 0 <= p <= 1:
                        rr = r * (1 + 0.75 * ease_out(p))
                        ra = (1 - p) ** 2 * 0.85 * out_env
                        ImageDraw.Draw(core).ellipse(
                            (cx - rr, cy - rr, cx + rr, cy + rr), outline=ORANGE + (int(255 * ra),), width=max(1, int(width * 0.6))
                        )
                if m.get("badge"):
                    bx, by = (m["bx"] - cx0) * S, (m["by"] - cy0) * S
                    br = max(r * 0.62, W * SS / 60)
                    bp = 1 + 0.3 * (1 - ease_out((t - m["t0"] - 0.1) / 0.4))
                    br *= bp
                    ImageDraw.Draw(glow).ellipse((bx - br * 1.15, by - br * 1.15, bx + br * 1.15, by + br * 1.15), fill=AMBER + (int(200 * a),))
                    ImageDraw.Draw(shadow).ellipse((bx - br * 1.1, by - br * 1.1, bx + br * 1.1, by + br * 1.1), fill=SHADOW + (int(150 * a),))
                    cd = ImageDraw.Draw(core)
                    cd.ellipse((bx - br, by - br, bx + br, by + br), fill=ORANGE + (int(255 * a),), outline=CORE + (int(255 * a),), width=max(1, int(br * 0.12)))
                    bar_w, bar_h = br * 1.0, max(2, br * 0.22)
                    cd.rounded_rectangle((bx - bar_w / 2, by - bar_h / 2, bx + bar_w / 2, by + bar_h / 2), radius=bar_h / 2, fill=NAVY + (int(255 * a),))
                    if m["badge"] == "+":
                        cd.rounded_rectangle((bx - bar_h / 2, by - bar_w / 2, bx + bar_h / 2, by + bar_w / 2), radius=bar_h / 2, fill=NAVY + (int(255 * a),))
            elif m["kind"] == "row":
                x0, y0, x1, y1 = [(v - o) * S for v, o in ((m["x0"], cx0), (m["y0"], cy0), (m["x1"], cx0), (m["y1"], cy0))]
                slide = (1 - ease_out((t - m["t0"]) / 0.4)) * 18 * S
                fd = ImageDraw.Draw(fill)
                fd.rounded_rectangle((x0 - slide, y0, x1, y1), radius=10 * S, fill=(150, 130, 255, int(52 * a)))
                ImageDraw.Draw(core).rounded_rectangle((x0 - slide, y0, x1, y1), radius=10 * S, outline=AMBER + (int(230 * a),), width=max(1, int(1.6 * S)))
                dx, dy = (m["dx"] - cx0) * S, (m["dy"] - cy0) * S
                dr = 5.5 * S
                ImageDraw.Draw(glow).ellipse((dx - dr * 2.4, dy - dr * 2.4, dx + dr * 2.4, dy + dr * 2.4), fill=AMBER + (int(230 * a),))
                ImageDraw.Draw(core).ellipse((dx - dr, dy - dr, dx + dr, dy + dr), fill=CORE + (int(255 * a),))
        frame = base_np.copy()

        def over(layer, blur=0):
            nonlocal frame
            L = layer.resize((W, H), Image.LANCZOS)
            if blur:
                L = L.filter(ImageFilter.GaussianBlur(blur))
            arr = np.asarray(L).astype(np.float32) / 255
            rgb, al = arr[..., :3], arr[..., 3:4]
            return rgb, al

        # dark halo first (multiply), so the ring separates from light surfaces
        rgb, al = over(shadow, max(2, W / 200))
        frame = frame * (1 - al * (1 - rgb))
        # warm wash inside the ring: screen, so it lightens and never greys
        rgb, al = over(fill)
        frame = 1 - (1 - frame) * (1 - rgb * al)
        # glow: screen blend, two blur radii for a soft bloom
        for blur, strength in ((max(3, W / 160), 1.1), (max(8, W / 50), 1.0)):
            rgb, al = over(glow, blur)
            g = rgb * al * strength
            frame = 1 - (1 - frame) * (1 - np.clip(g, 0, 1))
        rgb, al = over(core)
        frame = frame * (1 - al) + rgb * al
        proc.stdin.write((np.clip(frame, 0, 1) * 255).astype(np.uint8).tobytes())
    proc.stdin.close()
    if proc.wait() != 0:
        raise SystemExit("ffmpeg failed")


if __name__ == "__main__":
    render(json.load(open(sys.argv[1], encoding="utf8")), sys.argv[2])
