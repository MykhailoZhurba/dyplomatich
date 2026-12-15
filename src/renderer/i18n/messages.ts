/**
 * Повідомлення, які народжуються в рушії, хості й main-процесі українською (помилки, нотатки журналу).
 * В англійському режимі відомі рядки перекладаються за цією таблицею; невідомі лишаються як є.
 * Захоплені групи підставляються в переклад як $1, $2.
 */
const RULES: [RegExp, string][] = [
  // Помилки хоста (src/main/host.ts)
  [/^Некоректне повідомлення$/, 'Malformed message'],
  [/^Спершу приєднайтесь до гри$/, 'Join the game first'],
  [/^Ви вже приєднані$/, 'You have already joined'],
  [/^Забагато невдалих спроб, зачекайте хвилину$/, 'Too many failed attempts, wait a minute'],
  [/^Версії програми не збігаються, оновіть застосунок$/, 'App versions do not match, please update the app'],
  [/^Неправильний пароль гри$/, 'Wrong game password'],
  [/^Гра заповнена$/, 'The game is full'],
  [/^Писати в чат можна після вибору держави$/, 'You can chat after choosing a power'],
  [/^Такого отримувача немає$/, 'No such recipient'],
  [/^Забагато повідомлень, зачекайте кілька секунд$/, 'Too many messages, wait a few seconds'],
  [/^Забагато дій, зачекайте кілька секунд$/, 'Too many actions, wait a few seconds'],
  [/^Зв’язок із грою втрачено, перепідключаюся…$/, 'Connection to the game lost, reconnecting…'],
  [/^Збереженої гри немає$/, 'There is no saved game'],
  [/^Гру вже розпочато$/, 'The game has already started'],
  [/^Такої держави немає$/, 'No such power'],
  [/^Державу вже зайнято$/, 'This power is already taken'],
  [/^Гру ще не розпочато$/, 'The game has not started yet'],
  [/^У вас немає держави$/, 'You have no power'],
  [/^Зараз фаза (\S+)$/, 'The current phase is $1'],
  [/^Гру завершено$/, 'The game is over'],
  [/^Такого юніта немає$/, 'No such unit'],
  [/^Юніт уже там$/, 'The unit is already there'],
  [/^Туди не можна поставити цей юніт$/, 'This unit cannot be placed there'],
  [/^Провінцію зайнято$/, 'The province is occupied'],
  [/^Такої провінції немає$/, 'No such province'],
  [/^Морем ніхто не володіє$/, 'Nobody owns the sea'],
  [/^Такої точки відкату немає$/, 'No such rollback point'],
  [/^Це може лише хост гри$/, 'Only the game host can do this'],
  [/^Некоректна правка$/, 'Invalid edit'],
  [/^Некоректна точка відкату$/, 'Invalid rollback point'],
  // Журнал хоста
  [/^Гру розпочато$/, 'Game started'],
  [/^Адмін переставив юніт (\S+) \((\S+)\): (\S+) → (\S+)$/, 'Admin moved unit $1 ($2): $3 → $4'],
  [/^Адмін додав армію (\S+) у (\S+)$/, 'Admin added an army of $1 in $2'],
  [/^Адмін додав флот (\S+) у (\S+)$/, 'Admin added a fleet of $1 in $2'],
  [/^Адмін прибрав юніт (\S+)$/, 'Admin removed unit $1'],
  [/^Адмін змінив власника (\S+): нейтральна$/, 'Admin changed the owner of $1: neutral'],
  [/^Адмін змінив власника (\S+): (\S+)$/, 'Admin changed the owner of $1: $2'],
  [/^Адмін відкотив гру до початку фази (\S+) ходу (\d+)$/, 'Admin rolled the game back to the start of phase $1 of turn $2'],
  [/^Накази цієї фази скинуто, здайте їх знову$/, 'This phase\'s orders were cleared, submit them again'],
  [/^Союз (\S+) і (\S+) розірвано$/, 'Alliance between $1 and $2 broken'],
  [/^Хід (\d+): рухнулось (\d+), вибито (\d+)$/, 'Turn $1: $2 moved, $3 dislodged'],
  [/^Відступ виконано$/, 'Retreat resolved'],
  [/^Пофарбування виконано$/, 'Paint resolved'],
  [/^ФОРМ виконано$/, 'FORM resolved'],
  [/^Перемога: (.+)$/, 'Victory: $1'],
  // Рушій (core)
  [/^Не можна укласти союз із собою$/, 'A power cannot ally with itself'],
  [/^Держава вибула$/, 'This power has been eliminated'],
  [/^Союз уже є$/, 'The alliance already exists'],
  [/^Такої пропозиції немає$/, 'No such proposal'],
  [/^Зараз фаза (\S+), а не (\S+)$/, 'The current phase is $1, not $2'],
  [/^Це не ваш юніт$/, 'This is not your unit'],
  [/^Просити допомоги можна лише в бота$/, 'You can only ask a bot for help'],
  [/^Для цього юніта вже просили допомоги$/, 'Help was already asked for this unit'],
  [/^Ім'я довше за (\d+) символів$/, 'Name is longer than $1 characters'],
  // Перевірка карти (core/map.ts)
  [/^Армійське ребро з неправильною провінцією (.+)$/, 'Army edge with an invalid province $1'],
  [/^Армійське ребро (\S+)-(\S+) веде у воду або в нікуди$/, 'Army edge $1-$2 leads into water or nowhere'],
  [/^Сусідство (\S+)-(\S+) несиметричне$/, 'Adjacency $1-$2 is not symmetric'],
  [/^Флот не може стояти в (.+)$/, 'A fleet cannot stand in $1'],
  [/^Флотське ребро (\S+)-(\S+) веде на суходіл$/, 'Fleet edge $1-$2 leads onto land'],
  [/^Флотське сусідство (\S+)-(\S+) несиметричне$/, 'Fleet adjacency $1-$2 is not symmetric'],
  [/^Стартовий юніт невідомої держави (.+)$/, 'Start unit of an unknown power $1'],
  [/^Стартовий юніт у неіснуючій провінції (.+)$/, 'Start unit in a nonexistent province $1'],
  [/^Непрохідна провінція (\S+) має сусідів$/, 'Impassable province $1 has neighbours'],
  [/^Непрохідна провінція (\S+) не може мати ТЦК чи власника$/, 'Impassable province $1 cannot have a TRC or an owner'],
  [/^Провінція (\S+) має невідомого власника$/, 'Province $1 has an unknown owner'],
  [/^Море (\S+) не може мати ТЦК чи власника$/, 'Sea $1 cannot have a TRC or an owner'],
  // main-процес: помилки створення гри й з'єднання
  [/^Вкажіть ім’я$/, 'Enter your name'],
  [/^Вкажіть ім’я та код запрошення$/, 'Enter your name and the invite code'],
  [/^Адреса реле має виглядати як (.+)$/, 'The relay address must look like $1'],
  [/^Некоректний код запрошення\. Він починається з (.+)\.$/, 'Invalid invite code. It starts with $1.'],
  [/^Не вдалося створити гру: (.+)$/, 'Could not create the game: $1'],
  [/^Хост зараз не в мережі\. Нехай запустить гру й спробуйте ще раз\.$/, 'The host is offline right now. Ask them to start the game and try again.'],
  [/^У грі забагато підключень\.$/, 'Too many connections to the game.'],
  [/^З’єднання закрито до приєднання до гри\.$/, 'The connection was closed before joining the game.'],
  [/^Не вдалося з’єднатися з реле (\S+): (.+)\. Перевірте інтернет і код запрошення\.$/, 'Could not connect to the relay $1: $2. Check your internet connection and the invite code.'],
  [/^Не вдалося з'єднатися з (\S+):(\d+)\. .*$/, 'Could not connect to $1:$2. Most often the host has not opened port $2 on the router. The host needs to set up TCP port forwarding for $2 to their PC and check the Windows firewall.'],
  [/^Адресу (\S+) не знайдено\. Перевірте код запрошення\.$/, 'Address $1 was not found. Check the invite code.'],
  [/^Помилка з'єднання: (.+)$/, 'Connection error: $1'],
  [/^Реле недоступне: (.+)$/, 'The relay is unavailable: $1'],
  [/^Реле відхилило хоста: кімната вже зайнята іншим\.$/, 'The relay rejected the host: the room is already taken by someone else.'],
  [/^Хост цієї кімнати вже підключений до реле\.$/, 'This room\'s host is already connected to the relay.'],
  [/^Реле відмовило в підключенні \(код (\d+)\)\.$/, 'The relay refused the connection (code $1).'],
  [/^Порт не відкрито автоматично\. У коді вказано вашу публічну адресу (\S+), тож відкрийте на роутері проброс порту TCP (\d+) на цей ПК і дозвольте програму в брандмауері Windows\.$/, 'The port was not opened automatically. The code contains your public address $1, so set up TCP port forwarding for $2 to this PC on your router and allow the app in the Windows firewall.'],
  [/^(.*)Публічну адресу визначити не вдалося, тож код працює лише в локальній мережі \((.+)\)\.$/, '$1 Could not determine the public address, so the code only works on the local network ($2).'],
  [/^Роутер не дозволив відкрити порт автоматично \((.+)\)\. Відкрийте на роутері проброс порту TCP (\d+) на цей ПК, дозвольте програму в брандмауері Windows, а свою публічну адресу дізнайтесь на сайті на кшталт 2ip\.ua\.$/, 'The router did not allow opening the port automatically ($1). Set up TCP port forwarding for $2 to this PC on your router, allow the app in the Windows firewall, and look up your public address on a site like whatismyip.com.'],
  [/^Невідома помилка$/, 'Unknown error'],
  [/^Файл завеликий( \(понад 20 МБ\))?$/, 'The file is too large (over 20 MB)']
]

/** Англійський переклад відомого повідомлення або вихідний рядок */
export function translateMessage(text: string): string {
  for (const [re, en] of RULES) {
    if (re.test(text)) return text.replace(re, en)
  }
  return text
}
