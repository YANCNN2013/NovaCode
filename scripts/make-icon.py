#!/usr/bin/env python3
"""Generate NovaCode app icons (build/icon.png + build/icon.ico) from the brand mark."""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
BUILD = ROOT / "build"
BUILD.mkdir(exist_ok=True)

S = 1024          # supersampled canvas
OUT = 512         # final PNG size
K = OUT / 48.0    # SVG viewBox units -> output px
SS = S / OUT      # supersample factor


def lerp(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


def gradient_color(t):
    """#9184ff -> #6f7cff at 0.52 -> #22d3ee"""
    stops = [(0.0, (0x91, 0x84, 0xFF)), (0.52, (0x6F, 0x7C, 0xFF)), (1.0, (0x22, 0xD3, 0xEE))]
    t = max(0.0, min(1.0, t))
    for (t0, c0), (t1, c1) in zip(stops, stops[1:]):
        if t <= t1:
            return lerp(c0, c1, (t - t0) / (t1 - t0))
    return stops[-1][1]


def px(v):
    return v * K * SS


# 1) Diagonal gradient backdrop
grad = Image.new("RGB", (S, S))
gp = grad.load()
for y in range(S):
    for x in range(S):
        # projection along (6,4) -> (42,44) direction, in 48-unit viewBox coordinates
        vx, vy = x * 48.0 / S, y * 48.0 / S
        t = ((vx - 6) * 36 + (vy - 4) * 40) / (36 * 36 + 40 * 40)
        gp[x, y] = gradient_color(t)
grad = grad.convert("RGBA")

# 2) Rounded-square mask (x=4,y=4,w=40,h=40,rx=12 in viewBox units)
mask = Image.new("L", (S, S), 0)
md = ImageDraw.Draw(mask)
md.rounded_rectangle([px(4), px(4), px(44), px(44)], radius=px(12), fill=255)

# 3) Soft top highlight (white .26 -> 0 toward bottom-right)
hi = Image.new("RGBA", (S, S), (0, 0, 0, 0))
hp = hi.load()
for y in range(S):
    for x in range(S):
        vx, vy = x * 48.0 / S, y * 48.0 / S
        t = ((vx - 12) * 22 + (vy - 6) * 22) / (22 * 22 + 22 * 22)
        a = int(round(255 * 0.26 * (1 - max(0.0, min(1.0, t)))))
        hp[x, y] = (255, 255, 255, a)
grad.alpha_composite(hi)
grad.putalpha(mask)

# 4) White "N" stroke (round caps + joins) and dot
d = ImageDraw.Draw(grad)
w = int(round(px(4)))
pts = [(px(16.5), px(32.5)), (px(16.5), px(16.4)), (px(31.4), px(32.4)), (px(31.4), px(15.5))]
d.line(pts, fill=(255, 255, 255, 255), width=w, joint="curve")
r = w // 2
for p in (pts[0], pts[-1]):
    d.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=(255, 255, 255, 255))
# smooth the joints by adding round caps on inner vertices too
for p in pts[1:-1]:
    d.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=(255, 255, 255, 255))
# dot top-right
cx, cy, dr = px(36.2), px(11.8), px(2.6)
d.ellipse([cx - dr, cy - dr, cx + dr, cy + dr], fill=(255, 255, 255, 235))

icon = grad.resize((OUT, OUT), Image.LANCZOS)
icon.save(BUILD / "icon.png")
icon.save(BUILD / "icon.ico", format="ICO", sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)])
print("written:", BUILD / "icon.png", BUILD / "icon.ico")
