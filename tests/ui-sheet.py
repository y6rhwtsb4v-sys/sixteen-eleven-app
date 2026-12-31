# One contact sheet per theme from the pictures of ui-shots.mjs.  python3 tests/ui-sheet.py <folder>
import glob, os, sys
from PIL import Image, ImageDraw
folder = sys.argv[1]
W, H, COLS, PAD, CAP = 393, 852, 6, 14, 26
for scheme in ('light', 'dark'):
    files = sorted(glob.glob(os.path.join(folder, scheme + '-*.png')))
    rows = (len(files) + COLS - 1) // COLS
    sheet = Image.new('RGB', (COLS * (W + PAD) + PAD, rows * (H + CAP + PAD) + PAD), '#9aa0b4')
    draw = ImageDraw.Draw(sheet)
    for i, f in enumerate(files):
        x, y = PAD + (i % COLS) * (W + PAD), PAD + (i // COLS) * (H + CAP + PAD)
        draw.text((x, y + 6), os.path.basename(f)[:-4], fill='#000000')
        sheet.paste(Image.open(f).convert('RGB').resize((W, H), Image.LANCZOS), (x, y + CAP))
    sheet.save(os.path.join(folder, 'sheet-' + scheme + '.png'))
