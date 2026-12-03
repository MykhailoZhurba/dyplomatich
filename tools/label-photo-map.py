"""Розмічає фото мапи спільноти за насінням з tools/data/photo-seeds.json.
Багатоджерельний обхід: межі (тонкі темні лінії) зупиняють ріст, потім добирає решту.
Вихід: tools/data/photo-labels.bin (uint16, масштаб 2×, 0xFFFF = порожньо) і tools/data/photo-labels.png для огляду."""
import json
from collections import deque
import numpy as np
from PIL import Image, ImageFilter, ImageDraw

SCALE = 2
im = Image.open('tools/data/community-map.jpg').convert('RGB')
W, H = im.size
rgb = np.asarray(im).astype(int)
seeds = json.load(open('tools/data/photo-seeds.json'))
land, sea = seeds['land'], seeds['sea']

sea_col = np.array([181, 182, 203])
dist = np.abs(rgb - sea_col).sum(2)
seamask = np.asarray(Image.fromarray(((dist < 40) * 255).astype('uint8')).filter(ImageFilter.MedianFilter(5))) > 0
landmask = ~seamask
# тонкі лінії в морі не суходіл: відкриття маски прибирає все тонше за ~5 пікселів
_l = Image.fromarray((landmask * 255).astype('uint8')).filter(ImageFilter.MinFilter(5)).filter(ImageFilter.MaxFilter(5))
landmask = np.asarray(_l) > 0
seamask = ~landmask
# малі «моря» (сірі диски юнітів, озера) — це суходіл
_seen = np.zeros_like(seamask)
for _y0, _x0 in zip(*np.nonzero(seamask)):
    if _seen[_y0, _x0]:
        continue
    _comp = [(_y0, _x0)]
    _seen[_y0, _x0] = True
    _i = 0
    while _i < len(_comp):
        _y, _x = _comp[_i]
        _i += 1
        for _dy, _dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            _yy, _xx = _y + _dy, _x + _dx
            if 0 <= _yy < H and 0 <= _xx < W and seamask[_yy, _xx] and not _seen[_yy, _xx]:
                _seen[_yy, _xx] = True
                _comp.append((_yy, _xx))
    if len(_comp) < 600:
        for _y, _x in _comp:
            seamask[_y, _x] = False
landmask = ~seamask
g = np.asarray(im.convert('L')).astype(int)
med = np.asarray(im.convert('L').filter(ImageFilter.MedianFilter(5))).astype(int)
landline = landmask & ((med - g) > 14)
near_land = np.asarray(Image.fromarray((landmask * 255).astype('uint8')).filter(ImageFilter.MaxFilter(7))) > 0
sealine = seamask & ~near_land & (dist >= 15)
barrier = landline | sealine

label = np.full((H, W), -1, np.int32)
q = deque()
NL = len(land)
def stamp(k, x, y, r):
    for yy in range(max(0, y - r), min(H, y + r + 1)):
        for xx in range(max(0, x - r), min(W, x + r + 1)):
            if (xx - x) ** 2 + (yy - y) ** 2 <= r * r and label[yy, xx] == -1:
                label[yy, xx] = k
                q.append((yy, xx))
for k, s in enumerate(land):
    if not landmask[s[3], s[2]]:
        print('насіння не на суходолі:', s[0])
    stamp(k, s[2], s[3], 8)
for k, s in enumerate(sea):
    if not seamask[s[3], s[2]]:
        print('насіння не в морі:', s[0])
    stamp(NL + k, s[2], s[3], 8)

def grow(allow_barrier):
    global q
    while q:
        y, x = q.popleft()
        k = label[y, x]
        island = k < NL
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            yy, xx = y + dy, x + dx
            if not (0 <= yy < H and 0 <= xx < W) or label[yy, xx] != -1:
                continue
            if landmask[yy, xx] != island:
                continue
            if barrier[yy, xx] and not allow_barrier:
                continue
            label[yy, xx] = k
            q.append((yy, xx))
grow(False)
# фаза 2: пускаємо через лінії, джерело — усе вже розмічене
q = deque((int(y), int(x)) for y, x in zip(*np.nonzero(label >= 0)))
grow(True)
# фаза 3: острівці без насіння стають частиною сусіда (море)
q = deque((int(y), int(x)) for y, x in zip(*np.nonzero(label >= 0)))
while q:
    y, x = q.popleft()
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        yy, xx = y + dy, x + dx
        if 0 <= yy < H and 0 <= xx < W and label[yy, xx] == -1:
            label[yy, xx] = label[y, x] if label[y, x] >= NL else -2
            if label[yy, xx] >= 0:
                q.append((yy, xx))
label[label == -2] = -1

big = np.kron(label, np.ones((SCALE, SCALE), np.int32))
(big.astype(np.int32) & 0xFFFF).astype('<u2').tofile('tools/data/photo-labels.bin')
json.dump(dict(width=W * SCALE, height=H * SCALE, scale=SCALE), open('tools/data/photo-labels.json', 'w'))

rng = np.random.default_rng(5)
pal = rng.integers(70, 240, (NL + len(sea) + 1, 3)).astype(np.uint8)
vis = Image.fromarray(pal[label]).convert('RGB')
d = ImageDraw.Draw(vis)
for k, s in enumerate(land + sea):
    d.text((s[2] - 12, s[3] - 5), s[0][:8], fill=(0, 0, 0))
vis.resize((W * 2, H * 2), Image.NEAREST).save('tools/data/photo-labels.png')
print('готово', (label == -1).sum(), 'порожніх пікселів')
