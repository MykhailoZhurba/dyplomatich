/**
 * Фільтр нікнеймів гравців: щоб на стрімі (Twitch тощо) чужий нікнейм не підставив стрімера під бан.
 * Набір: мат, сексуальні слова, образи за ознакою раси, нації, орієнтації (зокрема всі антиукраїнські), нацистські гасла й заклики до самогубства.
 * Те саме для чату: `censor` ховає заборонені слова зірочками.
 * Мови: українська, російська, англійська, польська, німецька, французька, іспанська, португальська, італійська, турецька, нідерландська.
 *
 * Перед порівнянням текст спрощується (див. `skeleton`): малі літери, без діакритики й розділювачів,
 * цифри-замінники (`4`→a, `0`→o, `1`→i…), кирилиця, схожа на латиницю (`х`→x, `у`→y…), зводиться до одного вигляду.
 * Тому `Х у й`, `xyй`, `f.u.c.k`, `fuuuck` і `N1GG3R` ловляться так само, як і звичайне написання.
 */

/** Ловляться будь-де всередині імені (корені, які майже не трапляються в нормальних словах) */
const ROOTS = [
  // українська / російська
  'хуй', 'хуя', 'хує', 'хуе', 'хуї', 'хуи', 'пизд', 'пізд', 'ебан', 'ебат', 'ебал', 'ебло', 'ебну', 'заеб', 'заїб', 'уеб', 'уйоб',
  'выеб', 'виеб', 'наеб', 'наїб', 'поеб', 'їбан', 'їбат', 'їбал', 'йобан', 'ёбан', 'долбоеб', 'долбойоб', 'бляд', 'блят',
  'сука', 'суки', 'сучка', 'мудак', 'мудил', 'гандон', 'гондон', 'підор', 'пидор', 'підар', 'пидар', 'пидр', 'підр', 'залуп',
  'шлюх', 'шалав', 'дроч', 'херня', 'жопа', 'срака', 'дебіл', 'дебил', 'уебок', 'ниггер', 'нігер', 'нигер', 'чурка',
  // антиукраїнські образи (рішення власника 2026-12-15: банити всі)
  'хохол', 'хохл', 'укроп', 'бандерлог', 'khokhol', 'hohol', 'ukrop',
  // латинкою (транслітерація)
  'blyat', 'blyad', 'pizd', 'pidor', 'pidar', 'mudak', 'zaeb', 'yoban',
  // англійська
  'fuck', 'shit', 'bitch', 'cunt', 'whore', 'slut', 'pussy', 'asshole', 'bastard', 'motherf', 'nigger', 'nigga', 'niggr',
  'faggot', 'retard', 'rapist', 'porn', 'penis', 'vagina', 'dildo', 'blowjob', 'handjob', 'jizz', 'wanker', 'twat', 'chink',
  'wetback', 'tranny', 'hitler', 'heilhitler', 'siegheil', 'whitepower', '1488', 'killyourself', 'killurself',
  // польська
  'kurwa', 'kurwy', 'chuj', 'jebac', 'jeban', 'pierdol', 'skurwysyn', 'pizda',
  // німецька
  'scheisse', 'scheiss', 'fotze', 'hurensohn', 'wichser', 'arschloch', 'missgeburt', 'schwuchtel', 'kanake', 'neger',
  // французька
  'merde', 'putain', 'salope', 'connard', 'connasse', 'encule', 'niquetamere', 'tamere', 'bougnoul',
  // іспанська / португальська
  'mierda', 'pendejo', 'cabron', 'maricon', 'gilipollas', 'hijodeputa', 'chinga', 'culero', 'joder',
  'caralho', 'buceta', 'arrombado', 'filhodaputa', 'cuzao',
  // італійська
  'cazzo', 'vaffanculo', 'stronzo', 'puttana', 'frocio', 'minchia', 'coglion', 'porcodio', 'diocane',
  // турецька, нідерландська
  'orospu', 'siktir', 'sikerim', 'yarrak', 'kanker'
]

/** Ловляться лише цілим словом (короткі, бо всередині нормальних слів трапляються часто: computer, Kherson, unique) */
const WORDS = [
  'хер', 'манда', 'лох', 'чмо', 'жид', 'хач', 'педик', 'негр', 'уйобок',
  'hui', 'huy', 'xuy', 'suka', 'eban',
  'fuk', 'fck', 'dick', 'cock', 'cum', 'anal', 'anus', 'sex', 'rape', 'nazi', 'kkk', 'fag', 'kike', 'spic', 'gook', 'coon', 'paki',
  'kys', 'cipa', 'pute', 'pede', 'nique', 'ntm', 'fdp', 'puta', 'puto', 'putas', 'coño', 'verga', 'porra', 'viado', 'troia', 'amk', 'kut'
]

/** Звичайні слова, що містять корінь із ROOTS (проблема Scunthorpe). Вирізаються перед пошуком коренів */
const ALLOWED = ['scunthorpe', 'penistone', 'nigeria', 'cocktail', 'shiitake', 'therapist', 'snigger', 'хохлома']

/** Цифри й знаки, якими підмінюють літери */
const LEET: Record<string, string> = { '0': 'o', '1': 'i', '!': 'i', '|': 'i', '3': 'e', '4': 'a', '@': 'a', '5': 's', '$': 's', '7': 't' }
/** Кирилиця, що виглядає як латиниця, і літери, що зливаються з іншими (l і 1, ß) */
const LOOK: Record<string, string> = {
  а: 'a', в: 'b', е: 'e', є: 'e', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', с: 'c', т: 't', у: 'y', х: 'x', і: 'i', ї: 'i', l: 'i', ł: 'i', ß: 'ss'
}

function chars(s: string): string[] {
  return [...s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')].map((c) => LOOK[c] ?? LEET[c] ?? c)
}

/** Спрощений вигляд: лише літери й цифри, підміни зведені. Токени розділяються пробілом */
export function skeleton(s: string): string {
  return chars(s).map((c) => (/[\p{L}\p{N}]/u.test(c) ? c : ' ')).join('').trim().replace(/\s+/g, ' ')
}

/** Повтори літер в одну: fuuuck → fuck */
const squeeze = (s: string) => s.replace(/(.)\1+/gu, '$1')

const ROOT_KEYS = ROOTS.map((w) => skeleton(w).replace(/ /g, ''))
const WORD_KEYS = WORDS.map((w) => skeleton(w))
const ALLOWED_KEYS = ALLOWED.map((w) => skeleton(w))

/** Шукає `key` у `text` як є і зі стиснутими повторами (якщо стиснутий ключ не надто короткий) */
function hasIn(text: string, key: string, whole: boolean): boolean {
  const eq = (a: string, b: string) => (whole ? a === b : a.includes(b))
  if (eq(text, key)) return true
  const k = squeeze(key)
  return k.length >= 3 && eq(squeeze(text), k)
}

/** Заборонене слово в імені або `null`, якщо ім'я чисте */
export function findBanword(name: string): string | null {
  const sk = skeleton(name)
  if (!sk) return null
  const tokens = sk.split(' ')
  const joined = tokens.join('')
  for (const [i, key] of WORD_KEYS.entries()) {
    if (tokens.some((tok) => hasIn(tok, key, true)) || hasIn(joined, key, true)) return WORDS[i] as string
  }
  const clean = ALLOWED_KEYS.reduce((s, a) => s.split(a).join(' '), joined)
  for (const [i, key] of ROOT_KEYS.entries()) {
    if (clean.split(' ').some((part) => hasIn(part, key, false))) return ROOTS[i] as string
  }
  return null
}

export const isNameAllowed = (name: string): boolean => findBanword(name) === null

/** Чат: кожне слово із забороненим замінюється зірочками тієї ж довжини, решта тексту лишається як є */
export function censor(text: string): string {
  return text.replace(/\S+/gu, (word) => (findBanword(word) ? '*'.repeat([...word].length) : word))
}
