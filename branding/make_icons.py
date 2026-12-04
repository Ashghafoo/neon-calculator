"""Cuts the launcher artwork out of the supplied icon sheet. Run from the project root."""
from PIL import Image, ImageChops, ImageDraw, ImageFilter

sheet = Image.open('branding/neon-calculator-icons.png').convert('RGB')
RES = 'app/src/main/res/'
BOXES = {'silver': (33, 27, 345, 339), 'blue': (33, 406, 345, 718), 'black': (33, 786, 345, 1098)}

# One shape for all three, taken from the blue tile, which contrasts best with the sheet.
blue = sheet.crop(BOXES['blue'])
diff = ImageChops.difference(blue, Image.new('RGB', blue.size, (30, 30, 30))).convert('L')
mask = diff.point(lambda v: 255 if v > 14 else 0).filter(ImageFilter.MinFilter(5))
SIDE = blue.width
inside = mask.load()
c = (SIDE - 1) / 2

def full_bleed(tile):
    """Extend the tile's own edge colours outward so any launcher mask is covered."""
    canvas = round(SIDE * 108 / 74)          # the artwork fills slightly more than the 72dp window
    off = (canvas - SIDE) // 2
    out = Image.new('RGB', (canvas, canvas))
    src, dst = tile.load(), out.load()
    for y in range(canvas):
        for x in range(canvas):
            px, py = x - off, y - off
            if not (0 <= px < SIDE and 0 <= py < SIDE and inside[px, py]):
                lo, hi = 0.0, 1.0            # walk toward the centre until inside the tile
                for _ in range(14):
                    m = (lo + hi) / 2
                    tx, ty = c + (px - c) * m, c + (py - c) * m
                    ok = 0 <= tx < SIDE and 0 <= ty < SIDE and inside[int(tx), int(ty)]
                    lo, hi = (m, hi) if ok else (lo, m)
                px, py = int(c + (px - c) * lo), int(c + (py - c) * lo)
            dst[x, y] = src[px, py]
    return out.resize((432, 432), Image.LANCZOS)

full_bleed(sheet.crop(BOXES['silver'])).save(RES + 'drawable-xxxhdpi/ic_launcher_art.png')
full_bleed(sheet.crop(BOXES['black'])).save(RES + 'drawable-night-xxxhdpi/ic_launcher_art.png')
