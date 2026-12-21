from pathlib import Path

from PIL import Image, ImageDraw

icons = Path(__file__).resolve().parents[1] / "public" / "icons"
icons.mkdir(parents=True, exist_ok=True)

for name, size, maskable in (
    ("icon-192.png", 192, False),
    ("icon-512.png", 512, False),
    ("maskable.png", 512, True),
    ("apple.png", 180, False),
):
    canvas = Image.new("RGBA", (768, 768), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)
    blue = "#2864ef"
    if maskable:
        draw.rectangle((0, 0, 768, 768), fill=blue)
    else:
        draw.rounded_rectangle((0, 0, 767, 767), radius=192, fill=blue)
    factor = 0.78 if maskable else 1.0

    def xy(point):
        return tuple(round(384 + (value - 32) * 12 * factor) for value in point)

    width = round(60 * factor)
    for path in (
        [(18, 21), (40, 21)],
        [(18, 32), (34, 32)],
        [(18, 43), (29, 43)],
        [(39, 38), (45, 43), (39, 48)],
        [(45, 43), (34, 43)],
    ):
        points = [xy(point) for point in path]
        draw.line(points, fill="white", width=width, joint="curve")
        radius = width // 2
        for x, y in points:
            draw.ellipse((x-radius, y-radius, x+radius, y+radius), fill="white")
    canvas.resize((size, size), Image.Resampling.LANCZOS).save(icons / name)

