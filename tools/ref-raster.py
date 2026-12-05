# Перетворює еталон межі 1914 (tools/data/reference-1914.png) на растр класів для gen-europe-map.mjs.
# Запуск: python3 tools/ref-raster.py   (потрібні Pillow і numpy). Результат: tools/data/ref-1914.bin.gz
# Формат: W*H байтів, молодші 4 біти клас (див. CLASSES), біт 0x80 означає «лінія» (межа провінції чи країни).
import gzip, sys
import numpy as np
from PIL import Image, ImageDraw

W = 1700
HERE = __file__.rsplit('/', 1)[0]
im = Image.open(HERE + '/data/reference-1914.png').convert('RGB')
H = round(im.height * W / im.width)
rgb = np.array(im.resize((W, H), Image.LANCZOS)).astype(np.int32)

# 0 море, 1 нейтральні, 2 GBR, 3 FRA, 4 GER, 5 AUH, 6 ITA, 7 RUS, 8 OTT, 9 Швейцарія (штрихування)
CLASSES = ['sea', 'neutral', 'GBR', 'FRA', 'GER', 'AUH', 'ITA', 'RUS', 'OTT', 'swiss']
PAL = [(181, 182, 203), (253, 242, 212), (43, 55, 167), (11, 233, 234), (211, 205, 205), (255, 255, 255), (123, 233, 13), (80, 144, 58), (218, 232, 13)]
pal = np.array(PAL)
d = ((rgb[:, :, None, :] - pal[None, None, :, :]) ** 2).sum(-1)
cls = d.argmin(-1).astype(np.int16)
# Лінії на темно-зеленому (Росія) слабко контрастні, тож поріг там нижчий
THRESH = np.array([30, 30, 30, 30, 30, 30, 30, 4, 8]) ** 2
other = d.min(-1) > THRESH[cls]

def box(m, k, mode):
    # erosion/dilation прямокутним вікном k x k через інтегральне зображення
    r = k // 2
    p = np.pad(m.astype(np.int32), r + 1)
    ii = p.cumsum(0).cumsum(1)
    s = ii[k:, k:] - ii[:-k, k:] - ii[k:, :-k] + ii[:-k, :-k]
    s = s[: m.shape[0], : m.shape[1]]
    return (s == k * k) if mode == 'erode' else (s > 0)

# Позначки еталона (кружечки юнітів і точки ЦС) малюються поверх карти, тому їх закриваємо за відомими координатами оригіналу 1280 x 984
CIRCLES = [(483, 702), (332, 336), (564, 844), (517, 792), (333, 606), (966, 809), (828, 825), (315, 406), (379, 686), (551, 476), (297, 572), (347, 471), (915, 861), (482, 571), (482, 509), (810, 456), (672, 543), (933, 572), (597, 612), (673, 656), (581, 719)]
DOTS = [(76, 734), (177, 739), (253, 548), (319, 433), (330, 375), (337, 484), (391, 522), (408, 497), (523, 428), (524, 299), (537, 491), (576, 637), (610, 313), (646, 737), (697, 759), (703, 880), (772, 316), (785, 793), (856, 619), (360, 584), (364, 703), (488, 472), (496, 602), (615, 659), (548, 690), (495, 681), (497, 780), (543, 816), (741, 717), (913, 423), (646, 521), (789, 884), (422, 900), (922, 803)]
S = W / im.width
yy, xx = np.mgrid[0:H, 0:W]
blob = np.zeros((H, W), bool)
for cx, cy in CIRCLES:
    blob |= (xx - cx * S) ** 2 + (yy - cy * S) ** 2 < (22 * S) ** 2
for cx, cy in DOTS:
    blob |= (xx - cx * S) ** 2 + (yy - cy * S) ** 2 < (9 * S) ** 2
other |= blob

def boxsum(m, k):
    r = k // 2
    pp = np.pad(m.astype(np.int32), r + 1)
    ii = pp.cumsum(0).cumsum(1)
    out = ii[k:, k:] - ii[:-k, k:] - ii[k:, :-k] + ii[:-k, :-k]
    return out[: m.shape[0], : m.shape[1]]

# Тонкі світлі лінії всередині країни інколи збігаються за кольором з іншою державою: такий піксель, якого мало в околі, теж лінія
KW = 9
cnt = np.stack([boxsum(cls == c, KW) for c in range(9)])
mine = np.take_along_axis(cnt, np.minimum(cls, 8)[None], 0)[0]
confuse = (mine < KW * KW * 0.30) & ~blob & np.isin(cls, (0, 1, 4, 5))
other |= confuse
line = other & ~blob

# Швейцарія: штрихований багатокутник (координати оригіналу 1280 x 984)
sw = Image.new('L', (W, H), 0)
SWISS = [(400, 640), (409, 631), (425, 626), (432, 623), (444, 622), (449, 630), (466, 626), (478, 632), (484, 646), (474, 654), (462, 660), (466, 668), (455, 676), (446, 676), (440, 666), (428, 666), (422, 656), (410, 652), (399, 650)]
ImageDraw.Draw(sw).polygon([(x * S, y * S) for x, y in SWISS], fill=1)
swiss = np.array(sw).astype(bool)

# Заповнюємо «інше» (лінії, плями) найближчим відомим класом
known = ~other
cur = cls.copy()
for _ in range(40):
    if known.all():
        break
    new = cur.copy()
    nk = known.copy()
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        sh = np.roll(np.roll(cur, dy, 0), dx, 1)
        sk = np.roll(np.roll(known, dy, 0), dx, 1)
        take = ~nk & sk
        new[take] = sh[take]
        nk |= take
    cur, known = new, nk
cls = cur
# Точка ЦС стоїть на суходолі. На малому острові (Зеландія) пляма точки більша за сам острів і залилася б морем:
# віддаємо її частину-море суходолу, що видно поруч
for cx, cy in DOTS:
    disk = (xx - cx * S) ** 2 + (yy - cy * S) ** 2 < (9 * S) ** 2
    near = ((xx - cx * S) ** 2 + (yy - cy * S) ** 2 < (18 * S) ** 2) & ~other & (cls > 0)
    if near.any():
        cls[disk & (cls == 0)] = np.bincount(cls[near]).argmax()
cnt = np.stack([boxsum(cls == c, KW) for c in range(9)])
cls = np.where(confuse, cnt.argmax(0), cls).astype(np.int16)
cls[swiss & (other | (cls == 5))] = 9
# Лінія в смузі Швейцарії не потрібна (її межа задана класом)
line[swiss] = False

out = (cls.astype(np.uint8) & 15) | (line.astype(np.uint8) << 7)
with gzip.open(HERE + '/data/ref-1914.bin.gz', 'wb') as f:
    f.write(out.tobytes())
print('растр', W, H, 'ліній', int(line.sum()))
Image.fromarray(np.where(line, 0, 255).astype(np.uint8)).save('/tmp/w/lines.png')
cols = np.array(PAL + [(120, 100, 100)], dtype=np.uint8)
Image.fromarray(cols[np.minimum(cls, 9)]).save('/tmp/w/classes.png')
