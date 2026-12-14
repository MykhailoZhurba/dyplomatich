import { pick, type Rng } from './rng'

export type Lang = 'uk' | 'en'

/** Події, на які бот відповідає в чаті */
export type Trigger =
  | 'allyAccepted'
  | 'allyDeclined'
  | 'allyBroken'
  | 'betrayed'
  | 'unitDislodged'
  | 'centreLost'
  | 'centreTaken'
  | 'eliminated'
  | 'win'
  | 'lose'
  | 'helpYes'
  | 'helpNo'
  | 'helpNotAlly'

/** Позитивні події: решта говорять сердито. `{other}` це назва держави, якої стосується подія */
const HAPPY: ReadonlySet<Trigger> = new Set(['allyAccepted', 'centreTaken', 'win', 'helpYes'])

/** Основна фраза мовою гравця. Грубощі спрямовані на поведінку гравця, не на народи чи групи */
const MAIN: Record<Trigger, Record<Lang, readonly string[]>> = {
  allyAccepted: {
    uk: ['Союз із {other} укладено. Не підведи мене, друже.', 'Домовились, {other}. Тримаймося разом.', 'Союз прийнято. Тільки не зрадь, {other}.'],
    en: ['The alliance with {other} is sealed. Do not let me down.', 'Deal, {other}. We stand together.', 'Alliance accepted. Just do not betray me, {other}.']
  },
  allyDeclined: {
    uk: ['Ти відмовив мені, {other}? Ну й дурень.', 'Відмовляєшся від союзу, {other}? Пошкодуєш, йолопе.', 'Нехай так, {other}. Але не прохай допомоги.'],
    en: ['You turned me down, {other}? What a fool.', 'No alliance, {other}? You will regret it, you dolt.', 'Fine, {other}. Do not come begging for help later.']
  },
  allyBroken: {
    uk: ['Ти розірвав союз, {other}! Боягузе!', 'Союз розірвано, {other}. Ти ще пошкодуєш.', 'Так ось яка твоя вірність, {other}? Нікчема.'],
    en: ['You broke the alliance, {other}! Coward!', 'The alliance is over, {other}. You will regret this.', 'So much for your loyalty, {other}. Worthless.']
  },
  betrayed: {
    uk: ['Ти мене зрадив, {other}, мерзенний зраднику!', 'Союзник, кажеш? {other}, ти нікчемний боягуз!', 'Зрада від {other}! Ти ще пожалкуєш, ідіоте!'],
    en: ['You betrayed me, {other}, you filthy traitor!', 'Some ally you are, {other}, you spineless coward!', 'Betrayal from {other}! You will regret this, you idiot!']
  },
  unitDislodged: {
    uk: ['Мій юніт вибили! Хто це зробив, недоумки?', 'Мене відкинули! Ви мені за це заплатите.', 'Вибили моїх! Ну тримайтеся, падлюки.'],
    en: ['They knocked my unit out! Who did that, you morons?', 'I was pushed back! You will pay for this.', 'My men were thrown out! Just you wait, you wretches.']
  },
  centreLost: {
    uk: ['Мій центр забрали! Злодії!', 'Втратив ТЦК. Хто наступний, що вкрав моє?', 'Забрали моє! Верніть, мерзотники.'],
    en: ['They took my centre! Thieves!', 'I lost a recruitment centre. Who is next to steal from me?', 'You took what is mine! Give it back, scoundrels.']
  },
  centreTaken: {
    uk: ['Центр мій! Хто тут кращий полководець, невдахи?', 'Ще один центр у моїй кишені. Слабаки.', 'Захопив центр. Дякую за допомогу, {other}, ніколи б не впорався без твоєї дурості.'],
    en: ['The centre is mine! Who is the better general now, losers?', 'Another centre in my pocket. Weaklings.', 'I took the centre. Thanks for the help, {other}, your blunder made it easy.']
  },
  eliminated: {
    uk: ['Мене знищили... але ви ще пожалкуєте, пси.', 'Кінець. Бодай вам усім пусто.', 'Я вибув. Грайте далі, горе-стратеги.'],
    en: ['I am done for... but you will regret this, dogs.', 'It is over. A curse on you all.', 'I am out. Carry on, you sorry strategists.']
  },
  win: {
    uk: ['Перемога моя! Схиліться, нікчеми.', 'Я виграв! Дякую, що були такими легкими, слабаки.', 'Гру завершено, і я на вершині. Вдалого вам програшу.'],
    en: ['Victory is mine! Bow down, worms.', 'I won! Thanks for being so easy, weaklings.', 'The game is over and I am on top. Enjoy losing.']
  },
  lose: {
    uk: ['Програв... але реванш буде, зарозумілі виродки.', 'Ви виграли. Підозріло легко, шахраї.', 'Ну й нехай. Наступного разу вам так не пощастить.'],
    en: ['I lost... but there will be a rematch, you arrogant brutes.', 'You won. Suspiciously easy, cheats.', 'Fine. You will not be so lucky next time.']
  },
  helpYes: {
    uk: ['Добре, {other}, підтримаю. Тільки не зверни з дороги.', 'Домовились, допоможу. Не підведи, {other}.', 'Гаразд, мої хлопці з тобою, {other}.'],
    en: ['Fine, {other}, you have my support. Just do not change course.', 'Deal, I will help. Do not let me down, {other}.', 'All right, my men are with you, {other}.']
  },
  helpNo: {
    uk: ['Ні, {other}, мені зараз не до тебе.', 'Не можу, {other}. Сам якось, не маленький.', 'Нема кому тобі допомагати, {other}. Відчепися.'],
    en: ['No, {other}, I have my own troubles.', 'Cannot do it, {other}. Manage on your own, you are a big boy.', 'Nobody free to help you, {other}. Leave me be.']
  },
  helpNotAlly: {
    uk: ['Ми не союзники, {other}. З якого дива?', 'Допомоги захотів, {other}? Спершу союз, нахабо.', 'Чужим не допомагаю, {other}.'],
    en: ['We are not allies, {other}. Why would I?', 'Want help, {other}? Alliance first, you cheeky sod.', 'I do not help strangers, {other}.']
  }
}

/** Вигуки й лайка рідною мовою держави: сердиті й радісні. Міцні вирази ввімкнено завжди (рішення власника) */
const INTERJECTIONS: Record<string, { angry: readonly string[]; happy: readonly string[] }> = {
  GBR: { angry: ['Bloody hell!', 'Bollocks!', 'Bugger!'], happy: ['Splendid!', 'Cheers!', 'Jolly good!'] },
  FRA: { angry: ['Merde!', 'Putain!', 'Zut alors!'], happy: ['Magnifique!', 'Bravo!', 'Sacrebleu, quelle joie!'] },
  GER: { angry: ['Scheiße!', 'Verdammt!', 'Donnerwetter!'], happy: ['Wunderbar!', 'Prima!', 'Sehr gut!'] },
  AUH: { angry: ['Kruzifix!', 'Sakra!', 'A fene egye meg!'], happy: ['Servus!', 'Szép!', 'Wunderbar!'] },
  ITA: { angry: ['Cazzo!', 'Porca miseria!', 'Madonna!'], happy: ['Bellissimo!', 'Evviva!', 'Perfetto!'] },
  OTT: { angry: ['Kahretsin!', 'Lanet olsun!', 'Hay aksi!'], happy: ['Maşallah!', 'Harika!', 'Çok güzel!'] },
  RUS: { angry: ['Блядь!', 'Твою мать!', 'Чорт!'], happy: ['Отлично!', 'Ура!', 'Ну наконец!'] }
}
const FALLBACK = { angry: ['Damn!'], happy: ['Nice!'] }

export const TRIGGERS = Object.keys(MAIN) as Trigger[]

/**
 * Фраза-реакція: основна частина мовою гравця й вигук рідною мовою держави бота.
 * `other` це вже готова назва держави, якої стосується подія.
 */
export function phraseFor(trigger: Trigger, power: string, lang: Lang, rng: Rng, other = ''): string {
  const main = (pick(rng, MAIN[trigger][lang]) ?? '').replaceAll('{other}', other)
  const set = INTERJECTIONS[power] ?? FALLBACK
  const interjection = pick(rng, HAPPY.has(trigger) ? set.happy : set.angry) ?? ''
  return `${main} ${interjection}`.trim()
}
