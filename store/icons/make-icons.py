# Draws the three icon ideas (1024 px, no transparency) and a sheet of them at small sizes.
#   python3 store/icons/make-icons.py path/to/anybody-latin-standard-normal.woff2 [sheet.png]
# The font is Anybody (SIL Open Font License), from @fontsource-variable/anybody.
import os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.basePen import BasePen

BLUE, WHITE = (0x10, 0x29, 0xC9), (255, 255, 255)
S, K = 1024, 4  # drawn four times larger, then reduced, for clean edges
here = os.path.dirname(os.path.abspath(__file__))
FONT = sys.argv[1]
SHEET = sys.argv[2] if len(sys.argv) > 2 else os.path.join(here, 'sheet.png')

class Flat(BasePen):
    def __init__(self, glyphs):
        super().__init__(glyphs)
        self.contours, self.cur = [], []
    def _moveTo(self, p): self.cur = [p]
    def _lineTo(self, p): self.cur.append(p)
    def _curveToOne(self, a, b, c):
        p = self.cur[-1]
        for i in range(1, 33):
            t = i / 32; u = 1 - t
            self.cur.append(tuple(u**3 * p[j] + 3 * u * u * t * a[j] + 3 * u * t * t * b[j] + t**3 * c[j] for j in (0, 1)))
    def _closePath(self): self.contours.append(self.cur); self.cur = []
    _endPath = _closePath

instances = {}
def instance(width):
    if width not in instances:
        instances[width] = instantiateVariableFont(TTFont(FONT), {'wght': 900, 'wdth': width})
    return instances[width]

def outline(char, width):
    f = instance(width)
    name = f.getBestCmap()[ord(char)]
    glyphs = f.getGlyphSet()
    pen = Flat(glyphs)
    glyphs[name].draw(pen)
    pts = [p for c in pen.contours for p in c]
    box = (min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts))
    return pen.contours, box

def best(char, aspect):
    """The width of the typeface whose natural shape is nearest the wanted one."""
    def off(w):
        _, b = outline(char, w)
        return abs((b[2] - b[0]) / (b[3] - b[1]) - aspect)
    return min(range(50, 151, 5), key=off)

def put_glyph(winding, char, x, bottom, w, h):
    contours, b = outline(char, best(char, w / h))
    sx, sy = w * S * K / (b[2] - b[0]), h * S * K / (b[3] - b[1])
    for c in contours:
        pts = [(x * S * K + (px - b[0]) * sx, bottom * S * K - (py - b[1]) * sy) for px, py in c]
        area = sum(pts[i][0] * pts[i - 1][1] - pts[i - 1][0] * pts[i][1] for i in range(len(pts)))
        mask = Image.new('L', (S * K, S * K), 0)
        ImageDraw.Draw(mask).polygon(pts, fill=1)
        winding += np.asarray(mask, dtype=np.int8) * (1 if area > 0 else -1)

def finish(winding):
    mask = Image.fromarray(((winding != 0) * 255).astype(np.uint8))
    img = Image.new('RGB', (S * K, S * K), BLUE)
    img.paste(WHITE, mask=mask)
    return img.resize((S, S), Image.LANCZOS)

def blank():
    return np.zeros((S * K, S * K), dtype=np.int8)

def icon_cal():
    # three letters on one baseline, each shorter than the one before, like the number through a day
    w = blank()
    base, x = 0.775, 0.095
    for char, width, height in (('C', 0.232, 0.55), ('A', 0.290, 0.42), ('L', 0.254, 0.30)):
        put_glyph(w, char, x, base, width, height)
        x += width + 0.017
    return finish(w)

def icon_plus_minus():
    img = Image.new('RGB', (S * K, S * K), BLUE)
    d = ImageDraw.Draw(img)
    def bar(x0, y0, x1, y1):
        d.rectangle([x0 * S * K, y0 * S * K, x1 * S * K - 1, y1 * S * K - 1], fill=WHITE)
    t = 0.135
    bar(0.21, 0.355 - t / 2, 0.79, 0.355 + t / 2)                # plus, across
    bar(0.5 - t / 2, 0.355 - 0.215, 0.5 + t / 2, 0.355 + 0.215)  # plus, down
    bar(0.21, 0.79 - t / 2, 0.79, 0.79 + t / 2)                  # minus
    return img.resize((S, S), Image.LANCZOS)

def icon_zero():
    # one very wide zero filling the square: the number, and nothing else
    w = blank()
    put_glyph(w, '0', 0.13, 0.80, 0.74, 0.60)
    return finish(w)

ICONS = [('a-cal', 'A  CAL', icon_cal), ('b-plus-minus', 'B  Plus and minus', icon_plus_minus), ('c-zero', 'C  Zero', icon_zero)]
made = []
for slug, title, fn in ICONS:
    img = fn()
    img.save(os.path.join(here, slug + '.png'), optimize=True)
    made.append((title, img))

def rounded(img, size):
    small = img.resize((size, size), Image.LANCZOS)
    m = Image.new('L', (size * 4, size * 4), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, size * 4 - 1, size * 4 - 1], radius=size * 4 * 0.2237, fill=255)
    small.putalpha(m.resize((size, size), Image.LANCZOS))
    return small

SIZES = [180, 120, 60, 40]
half = sum(SIZES) + 40 * (len(SIZES) + 1)
row = 280
sheet = Image.new('RGB', (half * 2, row * len(made)), WHITE)
d = ImageDraw.Draw(sheet)
try:
    label = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 24)
except OSError:
    label = ImageFont.load_default(24)
for r, (title, img) in enumerate(made):
    for side, (ground, ink) in enumerate((((242, 242, 247), (0, 0, 0)), ((18, 18, 20), (255, 255, 255)))):
        x0, y0 = side * half, r * row
        d.rectangle([x0, y0, x0 + half - 1, y0 + row - 1], fill=ground)
        d.text((x0 + 40, y0 + 22), title, font=label, fill=ink)
        x = x0 + 40
        for size in SIZES:
            icon = rounded(img, size)
            sheet.paste(icon, (x, y0 + 70 + 180 - size), icon)
            x += size + 40
sheet.save(SHEET, optimize=True)
print('made', ', '.join(s for s, _, _ in ICONS))
