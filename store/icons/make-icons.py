# Draws the icon ideas (1024 px, no transparency) and sheets of them at small sizes.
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

def sum_points(x0, x1, y0, y1, bar, notch, arm, flat, lip=True):
    # A sum sign cut like the heavy digits: flat slab bars and a blunt notch, not a book's thin sigma.
    # bar: height of the slabs; notch: how far right the point reaches; arm: width of the diagonals;
    # flat: half the height of the point's blunt end.
    cy, drop = (y0 + y1) / 2, bar * 0.28
    end = x1 - arm * 0.42
    top = [(x1, y0), (x1, y0 + bar + drop), (end, y0 + bar + drop), (end, y0 + bar)] if lip else [(x1, y0), (x1, y0 + bar)]
    return ([(x0, y0)] + top +
            [(x0 + arm, y0 + bar), (notch, cy - flat), (notch, cy + flat), (x0 + arm, y1 - bar),
             (end, y1 - bar), (end, y1 - bar - drop), (x1, y1 - bar - drop), (x1, y1), (x0, y1),
             (x0, y1 - bar), (notch - arm, cy), (x0, y0 + bar)])

def shapes(points, boxes=(), ground=BLUE, ink=WHITE):
    img = Image.new('RGB', (S * K, S * K), ground)
    d = ImageDraw.Draw(img)
    d.polygon([(x * S * K, y * S * K) for x, y in points], fill=ink)
    for x0, y0, x1, y1 in boxes:
        d.rectangle([x0 * S * K, y0 * S * K, x1 * S * K - 1, y1 * S * K - 1], fill=ink)
    return img.resize((S, S), Image.LANCZOS)

MARGIN = 0.14  # iOS rounds the corners: nothing comes closer to an edge than this

def centre_of_weight(points):
    area = cx = cy = 0.0
    for i in range(len(points)):
        (x0, y0), (x1, y1) = points[i - 1], points[i]
        cross = x0 * y1 - x1 * y0
        area += cross; cx += (x0 + x1) * cross; cy += (y0 + y1) * cross
    return cx / (3 * area), cy / (3 * area)

def wide_points():
    # centred by weight, not by its box
    pts = sum_points(0.17, 0.83, 0.20, 0.80, bar=0.155, notch=0.585, arm=0.255, flat=0.035)
    cx, cy = centre_of_weight(pts)
    xs = [x for x, _ in pts]
    dx = max(MARGIN - min(xs), min(0.5 - cx, 1 - MARGIN - max(xs)))
    return [(x + dx, y + 0.5 - cy) for x, y in pts]

def icon_sum_wide(ground=BLUE, ink=WHITE):
    return shapes(wide_points(), ground=ground, ink=ink)

def icon_sum_tall():
    return shapes(sum_points(0.27, 0.73, 0.13, 0.87, bar=0.15, notch=0.575, arm=0.215, flat=0.04))

def icon_sum_plus_minus():
    # the top slab is the bar of a plus, the bottom slab a minus
    y0, y1, bar = 0.255, 0.845, 0.135
    cx, half, reach, mid = 0.665, bar / 2, 0.115, y0 + bar / 2
    return shapes(sum_points(0.17, 0.83, y0, y1, bar=bar, notch=0.545, arm=0.235, flat=0.03, lip=False),
                  boxes=[(cx - half, mid - half - reach, cx + half, mid + half + reach)])

ICONS = [('a-cal', 'A  CAL', icon_cal), ('b-plus-minus', 'B  Plus and minus', icon_plus_minus), ('c-zero', 'C  Zero', icon_zero),
         ('d1-sum-wide', 'D1  Sum, wide', icon_sum_wide), ('d2-sum-tall', 'D2  Sum, tall', icon_sum_tall),
         ('d3-sum-plus-minus', 'D3  Sum, plus and minus', icon_sum_plus_minus)]
made = {}
for slug, title, fn in ICONS:
    img = fn()
    img.save(os.path.join(here, slug + '.png'), optimize=True)
    made[slug] = (title, img)

def rounded(img, size):
    small = img.resize((size, size), Image.LANCZOS)
    m = Image.new('L', (size * 4, size * 4), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, size * 4 - 1, size * 4 - 1], radius=size * 4 * 0.2237, fill=255)
    small.putalpha(m.resize((size, size), Image.LANCZOS))
    return small

SIZES = [180, 120, 60, 40]
try:
    label = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 24)
except OSError:
    label = ImageFont.load_default(24)

def sheet_of(slugs, path):
    half = sum(SIZES) + 40 * (len(SIZES) + 1)
    row = 280
    sheet = Image.new('RGB', (half * 2, row * len(slugs)), WHITE)
    d = ImageDraw.Draw(sheet)
    for r, (title, img) in enumerate(made[s] for s in slugs):
        for side, (ground, ink) in enumerate((((242, 242, 247), (0, 0, 0)), ((18, 18, 20), (255, 255, 255)))):
            x0, y0 = side * half, r * row
            d.rectangle([x0, y0, x0 + half - 1, y0 + row - 1], fill=ground)
            d.text((x0 + 40, y0 + 22), title, font=label, fill=ink)
            x = x0 + 40
            for size in SIZES:
                icon = rounded(img, size)
                sheet.paste(icon, (x, y0 + 70 + 180 - size), icon)
                x += size + 40
    sheet.save(path, optimize=True)

sheet_of(['a-cal', 'b-plus-minus', 'c-zero'], SHEET)
sheet_of(['a-cal', 'b-plus-minus', 'd1-sum-wide', 'd2-sum-tall', 'd3-sum-plus-minus'],
         os.path.join(os.path.dirname(SHEET), 'icons-d.png'))
# the chosen one (D1) goes into the app: as it is, on a deeper blue for dark mode, and grey for tinting
assets = os.path.join(here, '..', '..', 'assets')
icon_sum_wide().save(os.path.join(assets, 'icon-only.png'), optimize=True)
icon_sum_wide(ground=(0x0B, 0x1A, 0x7A)).save(os.path.join(assets, 'icon-dark.png'), optimize=True)
icon_sum_wide(ground=(0, 0, 0)).convert('L').save(os.path.join(assets, 'icon-tinted.png'), optimize=True)
pts = wide_points()
print('made', ', '.join(made))
print('D1 weight centre %.4f %.4f, box x %.3f..%.3f y %.3f..%.3f' % (*centre_of_weight(pts),
      min(x for x, _ in pts), max(x for x, _ in pts), min(y for _, y in pts), max(y for _, y in pts)))
