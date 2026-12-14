# Compose screenshots/v2-sheet.png from preview renders (see art/preview/shot.sh).
import sys, glob
from PIL import Image, ImageDraw, ImageFont
views_f, poses_f, out = sys.argv[1:4]
fonts = [f for f in glob.glob('/usr/share/fonts/**/*.ttf', recursive=True) if 'Bold' in f] or glob.glob('/usr/share/fonts/**/*.ttf', recursive=True)
F = lambda s: ImageFont.truetype(fonts[0], s)
views = Image.open(views_f).convert('RGB'); poses = Image.open(poses_f).convert('RGB')
W = 3000; vw, vh = views.size; rowh = vh // 3; ph = poses.size[1] // 3
names = [('Mochi', 'the Cloud Pup'), ('Lumi', 'the Star Kitten'), ('Bamboo', 'the Leaf Bunny')]
labels = ['idle', 'sit', 'lie', 'sleep', 'walk', 'run', 'jump', 'play', 'tilt', 'excited']
S = Image.new('RGB', (W, 160 + 3 * (rowh + ph + 80)), '#ffffff'); d = ImageDraw.Draw(S)
d.text((40, 40), 'AI Desktop Pet v2: character sheet (front / 3/4 / side + pose strip)', fill='#5b3f2f', font=F(56))
y = 160
for i, (n, sub) in enumerate(names):
    d.line((40, y - 20, W - 40, y - 20), fill='#f0e4dc', width=3)
    d.text((60, y + 30), n, fill='#5b3f2f', font=F(72)); d.text((60, y + 120), sub, fill='#9a7a6a', font=F(40))
    row = views.crop((0, i * rowh, vw, (i + 1) * rowh))
    for k, lab in enumerate(['front', '3/4', 'side']):
        S.paste(row.crop((k * vw // 3, 0, (k + 1) * vw // 3, rowh)), (700 + k * (vw // 3), y))
        d.text((700 + k * (vw // 3) + 20, y + 10), lab, fill='#b09080', font=F(32))
    y += rowh
    strip = poses.crop((0, i * ph, poses.size[0], (i + 1) * ph))
    S.paste(strip, (0, y))
    for k, lab in enumerate(labels): d.text((k * 300 + 16, y + 8), lab, fill='#b09080', font=F(28))
    y += ph + 80
S.crop((0, 0, W, y)).save(out); print(out, S.size)
