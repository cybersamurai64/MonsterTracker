"""Az app ikonjai: alumíniumdoboz, közepén kameralencsével. Futtatás: python tools/make-icons.py"""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "icons"
SIZE = 2048  # nagyban rajzoljuk, kicsinyítéskor simulnak el az élek
GREEN, METAL, SHADE, INK = "#0a7a3a", "#eef2f1", "#b4bfbe", "#12181a"


def draw_icon(can_height):
    img = Image.new("RGB", (SIZE, SIZE), GREEN)
    d = ImageDraw.Draw(img)
    c, h = SIZE / 2, SIZE * can_height
    w, top, bottom = h * 0.56, c - h / 2, c + h / 2
    left, right, neck = c - w / 2, c + w / 2, w * 0.12
    shoulder = h * 0.09

    d.rounded_rectangle((left + neck, top, right - neck, top + h * 0.05), h * 0.02, fill=SHADE)
    d.rounded_rectangle((left + neck, bottom - h * 0.05, right - neck, bottom), h * 0.02, fill=SHADE)
    d.polygon(
        [
            (left + neck, top + h * 0.035), (right - neck, top + h * 0.035),
            (right, top + shoulder + h * 0.035), (right, bottom - shoulder),
            (right - neck, bottom - h * 0.035), (left + neck, bottom - h * 0.035),
            (left, bottom - shoulder), (left, top + shoulder + h * 0.035),
        ],
        fill=METAL,
    )
    for radius, color in ((0.36, INK), (0.25, GREEN), (0.12, INK)):
        r = w * radius
        d.ellipse((c - r, c - r, c + r, c + r), fill=color)
    r = w * 0.045
    d.ellipse((c + w * 0.09 - r, c - w * 0.09 - r, c + w * 0.09 + r, c - w * 0.09 + r), fill=METAL)
    return img


OUT.mkdir(exist_ok=True)
full, maskable = draw_icon(0.76), draw_icon(0.58)
for name, source, size in (
    ("icon-192.png", full, 192),
    ("icon-512.png", full, 512),
    ("apple-touch-icon.png", full, 180),
    ("icon-maskable-512.png", maskable, 512),
):
    source.resize((size, size), Image.LANCZOS).save(OUT / name, optimize=True)
