/**
 * Фільтр для режиму стрімера: на екрані стрімера чужі нікнейми, чат і назви юнітів із цими словами ховаються зірочками.
 * Лише те, за що Twitch, YouTube, Kick реально карають стрімера: образи за расою, нацією (зокрема всі антиукраїнські),
 * орієнтацією, гендером та інвалідністю, сексуальний контент, нацистські гасла й заклики до самогубства.
 * Звичайний мат (fuck, хуй, kurwa…) платформи дозволяють, тож його тут немає (рішення власника 2026-12-15).
 * Мови: українська, російська, англійська, польська, німецька, французька, іспанська, португальська, італійська, турецька.
 *
 * Перед порівнянням текст спрощується (див. `skeleton`): малі літери, без діакритики й розділювачів,
 * цифри-замінники (`4`→a, `0`→o, `1`→i…), кирилиця, схожа на латиницю (`х`→x, `у`→y…), зводиться до одного вигляду.
 * Тому `n.i.g.g.a`, `N1GG3R`, `niiigger` і `пiдор` (латинська i) ловляться так само, як і звичайне написання.
 */

/** Ловляться будь-де всередині слова (корені, які майже не трапляються в нормальних словах) */
const ROOTS = [
  // образи: раса, нація (зокрема антиукраїнські), орієнтація, гендер
  'ниггер', 'нігер', 'нигер', 'чурка', 'хохол', 'хохл', 'укроп', 'бандерлог', 'khokhol', 'hohol', 'ukrop',
  'підор', 'пидор', 'підар', 'пидар', 'пидр', 'підр', 'шлюх', 'шалав',
  'nigger', 'nigga', 'niggr', 'faggot', 'tranny', 'retard', 'chink', 'wetback', 'cunt', 'whore', 'slut',
  'schwuchtel', 'kanake', 'neger', 'bougnoul', 'salope', 'maricon', 'frocio', 'puttana', 'orospu', 'sudaca', 'ciota',
  // сексуальний контент
  'porn', 'blowjob', 'handjob', 'dildo', 'jizz', 'rapist', 'дроч', 'залуп',
  // нацизм і заклики до самогубства
  'hitler', 'heilhitler', 'siegheil', 'whitepower', '1488', 'killyourself', 'killurself'
]

/** Ловляться лише цілим словом (короткі, бо всередині нормальних слів трапляються часто: computer, Kherson, unique) */
const WORDS = [
  'жид', 'хач', 'педик', 'негр',
  'fag', 'kike', 'spic', 'gook', 'coon', 'paki', 'pede', 'puto', 'puta', 'putas', 'pute', 'viado', 'troia', 'ibne',
  'dick', 'cock', 'pussy', 'cum', 'anal', 'sex', 'rape', 'nazi', 'kkk', 'kys'
]

/** Звичайні слова, що містять корінь із ROOTS (проблема Scunthorpe). Вирізаються перед пошуком коренів */
const ALLOWED = ['nigeria', 'therapist', 'snigger', 'хохлома']

/** Цифри й знаки, якими підмінюють літери */
const LEET: Record<string, string> = { '0': 'o', '1': 'i', '!': 'i', '|': 'i', '3': 'e', '4': 'a', '@': 'a', '5': 's', '$': 's', '7': 't' }
/** Кирилиця, що виглядає як латиниця, і літери, що зливаються з іншими (l і 1, ß) */
const LOOK: Record<string, string> = {
  а: 'a', в: 'b', е: 'e', є: 'e', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', с: 'c', т: 't', у: 'y', х: 'x', і: 'i', ї: 'i', l: 'i', ł: 'i', ß: 'ss'
}

/** Знаки на краях слова (`kys!`, `(nazi)`) це пунктуація, а не підміна літер */
const EDGE = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu

function chars(s: string): string[] {
  return [...s.replace(EDGE, '').toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')].map((c) => LOOK[c] ?? LEET[c] ?? c)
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

/** Заборонене слово в тексті або `null`, якщо текст чистий */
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

/** Чат: кожне слово із забороненим замінюється зірочками тієї ж довжини, решта тексту лишається як є */
export function censor(text: string): string {
  return text.replace(/\S+/gu, (word) => (findBanword(word) ? '*'.repeat([...word].length) : word))
}
