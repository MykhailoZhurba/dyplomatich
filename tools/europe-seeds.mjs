// Опорні точки провінцій карти «Європа, 1914» (наш власний поділ за еталоном спільноти tools/data/reference-1914.png).
// Координати X, Y подано в пікселях еталона (1280 x 984).
// Суходіл: [id, назва, X, Y, ЦС (1/0), рідна держава, юніт на старті, море берега для стартового флоту, X ЦС, Y ЦС]
// Моря: [id, назва, X, Y]. Провінція може мати кілька опорних точок (однаковий id), якщо межі еталона розривають її.
// Суходіл і море ділять за найближчою опорною точкою, але через тонкі лінії еталона потік не проходить.

export const POWERS = {
  GBR: { name: 'Велика Британія', nameEn: 'Great Britain', color: '#3f6fd0' },
  FRA: { name: 'Франція', nameEn: 'France', color: '#6cc3e6' },
  GER: { name: 'Німеччина', nameEn: 'Germany', color: '#8a8a8a' },
  AUH: { name: 'Австро-Угорщина', nameEn: 'Austria-Hungary', color: '#d9534f' },
  ITA: { name: 'Італія', nameEn: 'Italy', color: '#4caf6a' },
  OTT: { name: 'Османи', nameEn: 'Ottoman Empire', color: '#e0b23a' },
  RUS: { name: 'Росія', nameEn: 'Russia', color: '#9b59b6' }
}

/** Клас еталона для кожної держави: 2 GBR, 3 FRA, 4 GER, 5 AUH, 6 ITA, 7 RUS, 8 OTT; 1 нейтральні, 9 Швейцарія */
export const CLASS_OF = { GBR: 2, FRA: 3, GER: 4, AUH: 5, ITA: 6, RUS: 7, OTT: 8 }

export const LAND = [
  // Британські острови
  ['highlands', 'Гайленд', 330, 328, 0, 'GBR'],
  ['edinburgh', 'Лотіан', 330, 372, 1, 'GBR', 'fleet', 'north_sea', 330, 375],
  ['liverpool', 'Ланкашир', 328, 408, 1, 'GBR', 'fleet', 'irish_sea'],
  ['yorkshire', 'Йоркшир', 340, 420, 0, 'GBR'],
  ['midlands', 'Мерсія', 320, 437, 1, 'GBR', 'army', undefined, 319, 433],
  ['wales', 'Уельс', 300, 470, 0, 'GBR'],
  ['london', 'Південна Англія', 337, 475, 1, 'GBR', 'fleet', undefined, 337, 484],
  ['dublin', 'Ірландія', 235, 395, 0, 'GBR'],
  // Франція
  ['bretagne', 'Бретань', 285, 565, 1, 'FRA', 'fleet', undefined, 253, 548],
  ['picardy', 'Пікардія', 360, 545, 0, 'FRA'],
  ['paris', 'Іль-де-Франс', 350, 598, 1, 'FRA', 'army', undefined, 360, 584],
  ['burgundy', 'Бургундія', 405, 605, 0, 'FRA'],
  ['bordeaux', 'Аквітанія', 285, 660, 1, 'FRA', 'army'],
  ['toulouse', 'Окситанія', 322, 708, 0, 'FRA'],
  ['marseille', 'Прованс', 385, 690, 1, 'FRA', 'fleet', undefined, 364, 703],
  ['corsica', 'Корсика', 433, 750, 0, 'FRA'],
  // Нижні землі
  ['amsterdam', 'Голландія', 408, 490, 1, undefined, undefined, undefined, 408, 497],
  ['brussels', 'Брабант', 395, 525, 1, undefined, undefined, undefined, 391, 522],
  // Німеччина
  ['hamburg', 'Нижня Саксонія', 468, 490, 1, 'GER', 'fleet', 'heligoland', 488, 472],
  ['pomerania', 'Померанія', 540, 485, 1, 'GER', 'army', undefined, 537, 491],
  ['prussia', 'Пруссія', 600, 492, 0, 'GER'],
  ['silesia', 'Сілезія', 585, 545, 0, 'GER'],
  ['berlin', 'Бранденбург', 510, 525, 1, 'GER', 'army'],
  ['rhineland', 'Рейнланд', 440, 545, 0, 'GER'],
  ['munich', 'Баварія', 480, 588, 1, 'GER', 'army', undefined, 496, 602],
  ['bern', 'Гельвеція', 450, 645, 0],
  // Австро-Угорщина
  ['prague', 'Богемія', 560, 588, 1, 'AUH', 'army'],
  ['lviv', 'Галичина', 660, 600, 0, 'AUH'],
  ['vienna', 'Нижня Австрія', 580, 628, 1, 'AUH', 'army', undefined, 576, 637],
  ['tyrol', 'Тіроль', 522, 628, 0, 'AUH'],
  ['budapest', 'Паннонія', 660, 668, 1, 'AUH', 'army', undefined, 615, 659],
  ['zagreb', 'Хорватія', 552, 695, 1, 'AUH', 'fleet', 'adriatic', 548, 690],
  // Італія
  ['milan', 'Ломбардія', 430, 690, 0, 'ITA'],
  ['venice', 'Венето', 485, 690, 1, 'ITA', 'army', undefined, 495, 681],
  ['tuscany', 'Тоскана', 470, 738, 0, 'ITA'],
  ['romagna', 'Романья', 497, 733, 0, 'ITA'],
  ['rome', 'Лаціо', 505, 785, 1, 'ITA', 'army', undefined, 497, 780],
  ['apulia', 'Апулія', 548, 790, 0, 'ITA'],
  ['naples', 'Кампанія', 535, 815, 1, 'ITA', 'fleet', 'tyrrhenian', 543, 816],
  ['calabria', 'Калабрія', 565, 850, 1, 'ITA', 'fleet', undefined, 564, 844],
  ['sicily', 'Сицилія', 522, 890, 0, 'ITA'],
  ['sardinia', 'Сардинія', 415, 805, 0, 'ITA'],
  // Піренеї
  ['lisbon', 'Лузітанія', 80, 735, 1, undefined, undefined, undefined, 76, 734],
  ['madrid', 'Кастилія', 200, 745, 1, undefined, undefined, undefined, 177, 739],
  // Скандинавія
  ['norway', 'Норвегія', 500, 255, 1, undefined, undefined, undefined, 524, 299],
  ['sweden', 'Свеаланд', 590, 320, 1, undefined, undefined, undefined, 610, 313],
  ['copenhagen', 'Зеландія', 523, 428, 1],
  ['jutland', 'Ютландія', 490, 415, 0],
  ['iceland', 'Ісландія', 265, 80, 0],
  // Росія
  ['finland', 'Фінляндія', 700, 200, 0, 'RUS'],
  ['riga', 'Лівонія', 700, 400, 0, 'RUS'],
  ['warsaw', 'Мазовія', 655, 520, 1, 'RUS', 'army', undefined, 646, 521],
  ['petersburg', 'Інгрія', 850, 250, 1, 'RUS', 'fleet', 'bothnia', 772, 316],
  ['moscow', 'Московія', 870, 430, 1, 'RUS', 'army', undefined, 913, 423],
  ['kyiv', 'Київщина', 750, 575, 0, 'RUS'],
  ['rostov', 'Донщина', 950, 610, 1, 'RUS', 'fleet', 'black_sea', 856, 619],
  // Балкани
  ['belgrade', 'Шумадія', 655, 750, 1, undefined, undefined, undefined, 646, 737],
  ['albania', 'Албанія', 633, 805, 0],
  ['sofia', 'Фракія', 725, 770, 1, undefined, undefined, undefined, 697, 759],
  ['bucharest', 'Валахія', 745, 700, 1, undefined, undefined, undefined, 741, 717],
  ['athens', 'Еллада', 690, 845, 1, undefined, undefined, undefined, 703, 880],
  ['crete', 'Крит', 735, 957, 0],
  // Османи
  ['istanbul', 'Східна Фракія', 765, 795, 1, 'OTT', 'fleet', 'marmara', 785, 793],
  ['bursa', 'Віфінія', 825, 835, 0, 'OTT'],
  ['izmir', 'Іонія', 790, 885, 1, 'OTT', 'fleet', 'aegean'],
  ['ankara', 'Галатія', 940, 800, 1, 'OTT', 'army', undefined, 922, 803],
  ['konya', 'Лікаонія', 915, 865, 1, 'OTT', 'army'],
  ['anatolia_e', 'Вірменське нагір’я', 1100, 800, 0, 'OTT'],
  ['aleppo', 'Сирія', 1100, 920, 0, 'OTT'],
  ['cyprus', 'Кіпр', 920, 935, 0, 'OTT'],
  // Північна Африка
  ['algiers', 'Магриб', 200, 930, 0],
  ['tunis', 'Ифрикія', 420, 930, 1, undefined, undefined, undefined, 422, 900]
]

export const SEA = [
  ['norwegian_sea', 'Норвезьке море', 400, 150],
  ['barents', 'Баренцове море', 800, 40],
  ['atlantic_n', 'Північна Атлантика', 150, 250],
  ['north_sea', 'Північне море', 410, 385],
  ['skagerrak', 'Скагеррак', 490, 398],
  ['heligoland', 'Гельґоландська затока', 455, 462],
  ['baltic_s', 'Південна Балтика', 580, 450],
  ['baltic_n', 'Центральна Балтика', 620, 395],
  ['bothnia', 'Ботнічна затока', 630, 280],
  ['irish_sea', 'Ірландське море', 245, 440],
  ['channel', 'Ла-Манш', 320, 512],
  ['biscay', 'Біскайська затока', 200, 600],
  ['atlantic_w', 'Західна Атлантика', 60, 600],
  ['atlantic_s', 'Південна Атлантика', 60, 830],
  ['alboran', 'Альборанське море', 150, 845],
  ['balearic', 'Балеарське море', 300, 840],
  ['lion', 'Ліонська затока', 330, 750],
  ['tyrrhenian', 'Тірренське море', 470, 830],
  ['adriatic', 'Адріатика', 570, 760],
  ['ionian', 'Іонічне море', 600, 900],
  ['aegean', 'Егейське море', 740, 905],
  ['levantine', 'Левантійське море', 900, 960],
  ['black_sea', 'Чорне море', 780, 700],
  ['marmara', 'Мармурове море', 792, 809]
]

/** Непрохідні провінції: без сусідів, без ЦС і власника */
export const IMPASSABLE = ['bern']

/** Зв'язки, яких не видно з геометрії (протоки, мости), для армій */
export const EXTRA_ARMY_EDGES = [
  ['copenhagen', 'jutland'],
  ['corsica', 'sardinia'],
  ['istanbul', 'bursa'],
  ['calabria', 'sicily'],
  ['london', 'picardy'],
  ['copenhagen', 'sweden'],
  ['madrid', 'algiers']
]

/** Протоки для флоту, які не видно з геометрії (Босфор і Дарданелли) */
export const EXTRA_FLEET_EDGES = [
  ['black_sea', 'marmara'],
  ['marmara', 'aegean']
]

/** Англійські назви провінцій за id (поле nameEn у map.json) */
export const EN_NAMES = {
  highlands: 'Highlands',
  edinburgh: 'Lothian',
  liverpool: 'Lancashire',
  yorkshire: 'Yorkshire',
  midlands: 'Mercia',
  wales: 'Wales',
  london: 'Southern England',
  dublin: 'Ireland',
  bretagne: 'Brittany',
  picardy: 'Picardy',
  paris: 'Île-de-France',
  burgundy: 'Burgundy',
  bordeaux: 'Aquitaine',
  toulouse: 'Occitania',
  marseille: 'Provence',
  corsica: 'Corsica',
  amsterdam: 'Holland',
  brussels: 'Brabant',
  hamburg: 'Lower Saxony',
  pomerania: 'Pomerania',
  prussia: 'Prussia',
  silesia: 'Silesia',
  berlin: 'Brandenburg',
  rhineland: 'Rhineland',
  munich: 'Bavaria',
  bern: 'Helvetia',
  prague: 'Bohemia',
  lviv: 'Galicia',
  vienna: 'Lower Austria',
  tyrol: 'Tyrol',
  budapest: 'Pannonia',
  zagreb: 'Croatia',
  milan: 'Lombardy',
  venice: 'Veneto',
  tuscany: 'Tuscany',
  romagna: 'Romagna',
  rome: 'Latium',
  apulia: 'Apulia',
  naples: 'Campania',
  calabria: 'Calabria',
  sicily: 'Sicily',
  sardinia: 'Sardinia',
  lisbon: 'Lusitania',
  madrid: 'Castile',
  norway: 'Norway',
  sweden: 'Svealand',
  copenhagen: 'Zealand',
  jutland: 'Jutland',
  iceland: 'Iceland',
  finland: 'Finland',
  riga: 'Livonia',
  warsaw: 'Masovia',
  petersburg: 'Ingria',
  moscow: 'Muscovy',
  kyiv: 'Kyiv Land',
  rostov: 'Don Land',
  belgrade: 'Sumadija',
  albania: 'Albania',
  sofia: 'Thrace',
  bucharest: 'Wallachia',
  athens: 'Hellas',
  crete: 'Crete',
  istanbul: 'Eastern Thrace',
  bursa: 'Bithynia',
  izmir: 'Ionia',
  ankara: 'Galatia',
  konya: 'Lycaonia',
  anatolia_e: 'Armenian Highlands',
  aleppo: 'Syria',
  cyprus: 'Cyprus',
  algiers: 'Maghreb',
  tunis: 'Ifriqiya',
  norwegian_sea: 'Norwegian Sea',
  barents: 'Barents Sea',
  atlantic_n: 'North Atlantic',
  north_sea: 'North Sea',
  skagerrak: 'Skagerrak',
  heligoland: 'Heligoland Bight',
  baltic_s: 'Southern Baltic',
  baltic_n: 'Central Baltic',
  bothnia: 'Gulf of Bothnia',
  irish_sea: 'Irish Sea',
  channel: 'English Channel',
  biscay: 'Bay of Biscay',
  atlantic_w: 'Western Atlantic',
  atlantic_s: 'Southern Atlantic',
  alboran: 'Alboran Sea',
  balearic: 'Balearic Sea',
  lion: 'Gulf of Lion',
  tyrrhenian: 'Tyrrhenian Sea',
  adriatic: 'Adriatic Sea',
  ionian: 'Ionian Sea',
  aegean: 'Aegean Sea',
  levantine: 'Levantine Sea',
  black_sea: 'Black Sea',
  marmara: 'Sea of Marmara'
}

/** Картографічні назви берегів провінцій із кількома берегами: id → суфікс → { name, nameEn } (поле coastNames у map.json) */
export const COAST_NAMES = {
  petersburg: {
    w2c: { name: 'Мурманський берег', nameEn: 'Murman Coast' },
    wc: { name: 'Балтійський берег', nameEn: 'Baltic Coast' }
  },
  hamburg: {
    n2c: { name: 'Північноморське узбережжя', nameEn: 'North Sea Coast' },
    nc: { name: 'Балтійське узбережжя', nameEn: 'Baltic Coast' }
  },
  edinburgh: {
    ec: { name: 'Ферт-оф-Форт', nameEn: 'Firth of Forth' },
    wc: { name: 'Ферт-оф-Клайд', nameEn: 'Firth of Clyde' }
  },
  liverpool: {
    ec: { name: 'Йоркширське узбережжя', nameEn: 'Yorkshire Coast' },
    wc: { name: 'Ланкаширське узбережжя', nameEn: 'Lancashire Coast' }
  },
  madrid: {
    nc: { name: 'Кантабрійське узбережжя', nameEn: 'Cantabrian Coast' },
    sc: { name: 'Середземноморське узбережжя', nameEn: 'Mediterranean Coast' }
  },
  rome: {
    ec: { name: 'Адріатичне узбережжя', nameEn: 'Adriatic Coast' },
    sc: { name: 'Тірренське узбережжя', nameEn: 'Tyrrhenian Coast' }
  },
  apulia: {
    ec: { name: 'Адріатичне узбережжя', nameEn: 'Adriatic Coast' },
    sc: { name: 'Тірренське узбережжя', nameEn: 'Tyrrhenian Coast' }
  },
  sofia: {
    ec: { name: 'Чорноморське узбережжя', nameEn: 'Black Sea Coast' },
    sc: { name: 'Егейське узбережжя', nameEn: 'Aegean Coast' }
  }
}
