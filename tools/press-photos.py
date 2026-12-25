"""Архівні фото для газет: завантажує негативи Bain News Service з Бібліотеки Конгресу США, обрізає їх
до 3:2 (без рамки й рукописних позначок агентства) і складає перелік джерел docs/press-photos.md.

Запуск: python3 tools/press-photos.py   (потрібен Pillow; негативи кешуються в теці тимчасових файлів)

Нове фото: рядок тут, id у src/shared/pressPhotos.ts, підписи в src/renderer/i18n/photos.{uk,en}.ts.
Брати лише записи колекції з «Rights Advisory: No known restrictions on publication» і без імені
фотографа на негативі: для анонімних знімків строк охорони в ЄС теж давно минув.
"""
import tempfile
import urllib.request
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "src/renderer/assets/press"
DOC = ROOT / "docs/press-photos.md"
CACHE = Path(tempfile.gettempdir()) / "press-photos"
SIZE = (720, 480)

# id, номер негатива ggbain, кадр (x, y, ширина) у файлі шириною 1024 px, назва в каталозі, дата в каталозі
PHOTOS = [
    ("british-train", "17300", (30, 75, 930), "British troops in France", "ca. 1914–1915"),
    ("british-cavalry", "24636", (70, 85, 890), "British Cavalry passing thro' wrecked village", "1917"),
    ("british-guns", "25253", (60, 70, 880), "British guns bombard Germans", "1916"),
    ("british-letter", "25007", (50, 50, 880), "Tommy writing home after battle", "1917"),
    ("british-bridge", "25288", (95, 75, 880), "British military bridge, Flanders", "1917"),
    ("british-battleship", "29184", (40, 105, 880), "RAMILLIES", "ca. 1915–1920"),
    ("french-march", "17054", (60, 90, 890), "French troops on march", "ca. 1914–1915"),
    ("french-field", "17072", (100, 145, 840), "French troops entrenched", "ca. 1914–1915"),
    ("french-autos", "16959", (170, 90, 780), "Autos requisitioned -- Paris", "ca. 1914–1915"),
    ("french-column", "26064", (70, 90, 900), "Champagne -- troops leaving for front", "ca. 1915–1918"),
    ("french-senegalese", "24160", (60, 90, 860), "Senegalese troops in France", "1914–1918"),
    ("french-nurses", "17067", (30, 65, 930), "French Red Cross nurses", "ca. 1914–1915"),
    ("german-station", "18128", (40, 95, 880), "Germans going to front", "1914"),
    ("german-battery", "19374", (80, 90, 880), "German Battery in Galicia", "1914–ca. 1915"),
    ("german-christmas", "18338", (65, 70, 870), "German soldier's Christmas", "1914–ca. 1915"),
    ("german-cavalry", "19740", (40, 75, 900), "Germans in Lowicz", "1914–ca. 1915"),
    ("german-submarines", "17782", (60, 80, 800), "German Submarines in harbor", "ca. 1914–1915"),
    ("german-factory", "17887", (105, 75, 810), "Gun Shops, Krupps, Essen", "1917"),
    ("austrian-skis", "21122", (40, 75, 880), "Austrians on skis", "ca. 1915–1920"),
    ("austrian-river", "19640", (45, 90, 880), "Austrians crossing the Wislocka River", "1914–ca. 1915"),
    ("austrian-mortar", "25330", (50, 85, 890), "Austrians loading 30.5 cm gun", "ca. 1915–1918"),
    ("austrian-staff", "20451", (60, 95, 880), "Austrian Staff studying maps", "1915"),
    ("austrian-train", "19471", (95, 110, 820), "Austrian armored train in Galicia", "1914–ca. 1915"),
    ("austrian-monitor", "18137", (175, 150, 780), "Austrian monitor BODROG on the Save", "1914"),
    ("italian-infantry", "19373", (30, 60, 900), "Italian Infantry leaving Venice", "1914–ca. 1915"),
    ("italian-motorcycles", "19376", (30, 75, 930), "Italian Motor Cycle Squad", "1914–ca. 1915"),
    ("italian-gun", "28223", (40, 95, 900), "Italian gun on Adriatic", "1918 or 1919"),
    ("italian-artillery", "27571", (70, 75, 900), "Italy -- Artillery", "ca. 1915–1920"),
    ("italian-mountains", "24655", (65, 85, 860), "Italian soldiers' amusements at mountain outpost", "ca. 1915–1920"),
    ("italian-venice", "25667", (40, 85, 900), "Grand Canal, Venice", "ca. 1915–1920"),
    ("ottoman-rest", "18814", (30, 75, 930), "Turkish Infantry Column at rest", "ca. 1914–1915"),
    ("ottoman-review", "18813", (40, 75, 920), "Turkish Army", "ca. 1914–1915"),
    ("ottoman-camp", "20342", (40, 90, 850), "Turk soldiers, Gallipoli", "1915–1916"),
    ("ottoman-battery", "20341", (50, 70, 880), "Turk battery, Gallipoli", "1915–1916"),
    ("ottoman-palace", "18565", (30, 85, 900), "Sultan's Palace, Constantinople", "ca. 1910–1915"),
    ("ottoman-sophia", "11274", (40, 90, 910), "Mosque of St. Sophia, Constantinople", "ca. 1910–1915"),
    ("russian-artillery", "17439", (60, 110, 880), "Russian artillery", "1914–1918"),
    ("russian-infantry", "17301", (60, 75, 840), "Russian infantry", "ca. 1914–1915"),
    ("russian-parade", "17081", (50, 90, 880), "Russian infantry", "ca. 1914–1915"),
    ("russian-cossacks", "17082", (30, 80, 880), "Russian Cossacks", "ca. 1914–1915"),
    ("russian-shield", "23026", (40, 70, 900), "Russian Barricade", "ca. 1915–1920"),
    ("russian-queue", "26091", (30, 75, 930), "Milk line, Petrograd", "ca. 1915–1920"),
    ("landing-boats", "18999", (40, 80, 900), "Naval landing party coming to Kum Kaleh (Dardanelles)", "1915"),
    ("landing-gun", "19425", (50, 70, 890), "Landing a 155 mm gun at Sedd-ul Bahr", "1915"),
    ("trench", "24280", (60, 75, 900), "France - in a front line trench", "1917"),
    ("observers", "25108", (130, 80, 860), "British watch shelling near Wancourt", "1917"),
    ("barbed-wire", "18359", (40, 75, 900), "Germans fixing barbed wire tangle", "ca. 1914–1915"),
    ("balloon", "25744", (60, 60, 880), "Observation balloon -- U.S.A.", "1917"),
    ("aeroplane-gunner", "15770", (60, 60, 890), "War Aeroplane", "1914"),
    ("belgian-gun", "17670", (135, 80, 760), "Belgian Gunners before Antwerp", "1914"),
    ("abandoned-shells", "17676", (60, 90, 900), "German ammunition abandoned at Battle of the Marne", "1914"),
    ("brussels", "17237", (45, 70, 920), "Brussels -- Germans crossing Place Charles Rogier", "1914"),
    ("munition-women", "26397", (60, 70, 870), "Ring facing", "ca. 1915–1920"),
    ("knitting", "18341", (60, 100, 890), "Berlin -- knitting for soldiers", "1914–ca. 1915"),
    ("red-cross-dogs", "18296", (30, 65, 930), "German Red Cross dogs", "1914–ca. 1915"),
    ("refugees-station", "17416", (60, 80, 830), "Refugees, Gare de Lyon, Paris", "ca. 1914–1915"),
    ("refugees-family", "18993", (60, 75, 900), "Polish peasant refugees", "ca. 1914–1915"),
    ("bombed-houses", "18317", (90, 90, 850), "Bomb wrecked houses, Yarmouth", "1915"),
    ("newsboys", "17043", (85, 70, 860), 'Paris -- Newsboys waiting for "Extras"', "ca. 1914–1915"),
    ("bank-run", "16892", (30, 70, 930), "Run on Berlin Bank when war declared", "1914"),
]

HEAD = """# Фото для газет

Архівні знімки, які гравець може додати до своєї газети в грі з ведучим. Усі вони з
[George Grantham Bain Collection](https://www.loc.gov/collections/bain/about-this-collection/)
(агентство Bain News Service) Бібліотеки Конгресу США. Для кожного запису бібліотека вказує
«No known restrictions on publication», тобто про обмеження на публікацію не відомо.

Файли в `src/renderer/assets/press/` обрізані до 3:2 й зменшені. Цей перелік і файли робить
`tools/press-photos.py`, вручну їх не правити.

| Файл | Назва в каталозі | Дата | Негатив |
|---|---|---|---|
"""


def negative(number: str) -> Path:
    path = CACHE / f"{number}.jpg"
    if not path.exists():
        url = f"https://tile.loc.gov/storage-services/service/pnp/ggbain/{number[:3]}00/{number}v.jpg"
        with urllib.request.urlopen(url, timeout=60) as reply:
            path.write_bytes(reply.read())
    return path


def main() -> None:
    CACHE.mkdir(exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    rows = []
    for name, number, (x, y, w), title, date in PHOTOS:
        h = round(w * SIZE[1] / SIZE[0])
        photo = Image.open(negative(number)).convert("L")
        if x + w > photo.width or y + h > photo.height:
            raise ValueError(f"{name}: кадр виходить за межі {photo.size}")
        frame = ImageOps.autocontrast(photo.crop((x, y, x + w, y + h)), cutoff=0.5)
        frame.resize(SIZE, Image.Resampling.LANCZOS).save(OUT / f"{name}.webp", quality=56, method=6)
        rows.append(f"| `{name}` | {title} | {date} | [ggbain {number}](https://hdl.loc.gov/loc.pnp/ggbain.{number}) |\n")
    DOC.write_text(HEAD + "".join(rows), encoding="utf-8")


if __name__ == "__main__":
    main()
