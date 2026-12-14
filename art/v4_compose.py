# Compose screenshots/v4-gear-sheet.png from art/v4_shots.sh renders.
import sys, glob
from PIL import Image, ImageDraw, ImageFont
src, out = sys.argv[1], sys.argv[2]
fonts = sorted(glob.glob('/usr/share/fonts/**/*Bold*.ttf', recursive=True)) or glob.glob('/usr/share/fonts/**/*.ttf', recursive=True)
F = lambda s: ImageFont.truetype(fonts[0], s)
full = Image.open(f'{src}/full.png').convert('RGB')
heads = Image.open(f'{src}/heads.png').convert('RGB')
items = Image.open(f'{src}/items.png').convert('RGB')
thumbs = Image.open(f'{src}/thumbs.png').convert('RGB')
duel = Image.open(f'{src}/duel.png').convert('RGB')
W = 2400
def fit(im, w):
    return im.resize((w, int(im.size[1] * w / im.size[0])), Image.LANCZOS)
heads = fit(heads, W); thumbs = fit(thumbs, W); duel = fit(duel, W // 2)
parts = [('Full sets: plain vs full gear (front, 3/4, back)', full),
         ('Headgear on every species: slim helmet, soft-brim wizard hat, jewelled tiara, leaf cap', heads),
         ('Rarity at a glance: every tier has its own silhouette (weapons / shields / backs / charms)', items),
         ('3D gear icons used in the Bag, Cards and Shop (border = rarity)', thumbs)]
H = 150 + sum(70 + p[1].size[1] for p in parts) + 70 + duel.size[1] + 40
S = Image.new('RGB', (W, H), '#fff8f3'); d = ImageDraw.Draw(S)
d.text((40, 36), 'AI Desktop Pet v4: polished gear', fill='#5b3f2f', font=F(60))
d.text((44, 104), 'Rounded jewel tiara · slimmer helmet + soft wizard brim · steel blades · lined capes · iridescent wings · per-rarity shapes', fill='#9a7a6a', font=F(28))
y = 150
for title, im in parts:
    d.text((40, y + 18), title, fill='#5b3f2f', font=F(34)); y += 70
    S.paste(im, (0, y)); y += im.size[1]
d.text((40, y + 18), 'Duel arena (stars stay behind the pets)', fill='#5b3f2f', font=F(34)); y += 70
S.paste(duel, (0, y)); S.paste(fit(Image.open(f'{src}/duel-lunge.png').convert('RGB'), W // 2), (W // 2, y))
S.save(out, optimize=True); print(out, S.size)
