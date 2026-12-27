import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import ts from 'typescript'
import { expect, it } from 'vitest'
import { translateMessage } from './messages'

const CYRILLIC = /[\u0400-\u04FF]/
/** Не повідомлення: словник лайки, імена юнітів, приклади для розробника, назви вбудованих карт (їх перекладає `mapTitle`) */
const SKIP = /\.test\.ts$|testkit|banwords|unitNames|fixtures|maps\.ts$/
/** Шматки, що на екран окремо не потрапляють (ціле речення має правило), і підписи в системних вікнах вибору файлу */
const PARTS = [
  'Хост встановив дедлайн фази: через 777', ', автоматичний розрахунок', ', повтор щофази',
  'Адмін додав 7 7 у 7', 'армію', 'флот', 'нейтральна', 'Перемога', 'Нічия',
  '7 порушила договір з 7 (7)', 'ненапад', 'провінція 7',
  'Збереження Diplomatych (JSON)', 'Карта Diplomatych (JSON)', 'завеликий файл'
]

/** Кириличні рядки з коду файлу: підстановка в шаблоні стає сімкою, а те, що йде в консоль, гравець не бачить */
function messagesIn(file: string): string[] {
  const found: string[] = []
  const visit = (n: ts.Node): void => {
    if (ts.isCallExpression(n) && n.expression.getText().startsWith('console.')) return
    if (ts.isStringLiteralLike(n)) found.push(n.text)
    if (ts.isTemplateExpression(n)) found.push(n.head.text + n.templateSpans.map((s) => `7${s.literal.text}`).join(''))
    ts.forEachChild(n, visit)
  }
  visit(ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true))
  return found.filter((m) => CYRILLIC.test(m))
}

it('кожне повідомлення рушія, хоста й main має англійський переклад', () => {
  const files = ['core', 'main', 'shared'].flatMap((d) => {
    const dir = resolve('src', d)
    return readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts') && !SKIP.test(f)).map((f) => join(dir, f))
  })
  const messages = files.flatMap(messagesIn)
  expect(messages.length).toBeGreaterThan(150)
  expect(messages.filter((m) => !PARTS.includes(m) && CYRILLIC.test(translateMessage(m)))).toEqual([])
})

it('причина всередині повідомлення теж перекладається', () => {
  expect(translateMessage('Не вдалося завантажити: Сервер відповів помилкою 404')).toBe('Could not download: The server answered with error 404')
  expect(translateMessage('Не вдалося створити гру: listen EADDRINUSE')).toBe('Could not create the game: listen EADDRINUSE')
})
