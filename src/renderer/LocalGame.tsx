import { useState } from 'react'
import type { Build, GameMap, GameState, Order, PowerId, RetreatChoice } from '../core'
import { areFriends, acceptAlliance, buildSlots, formStatus, announceAlliance, applyFormPhase, breakAlliance, declineAlliance, proposeAlliance, applyMovePhase, applyPaintPhase, applyRetreatPhase, createGame, provOf, retreatOptions, validateOrder } from '../core'
import { MapView } from './MapView'
import { OrderPanel } from './OrderPanel'
import { fleetNodes } from './orderDraft'
import type { MapView as View } from './mapData'

const PHASE_NAMES = { move: 'ХІД', retreat: 'ВІДСТУП', paint: 'ПОФАРБУВАННЯ', form: 'ФОРМ' } as const

interface Props {
  map: GameMap
  view: View
}

/** Локальна гра на одному ПК (для розробки): усі накази вводить одна людина */
export function LocalGame({ map, view }: Props) {
  const [game, setGame] = useState<GameState>(() => createGame(map))
  const [drafts, setDrafts] = useState<Record<string, Order>>({})
  const [selected, setSelected] = useState<string | null>(null)
  const [retreats, setRetreats] = useState<Record<string, string>>({})
  const [builds, setBuilds] = useState<Record<string, string>>({}) // "владелец:провінція" -> "army" | "fleet" | ""
  const [disbands, setDisbands] = useState<string[]>([])
  const [log, setLog] = useState<string[]>([])
  const [betrayals, setBetrayals] = useState<string[]>([]) // "a|b": розірвати союз у цей хід

  const [confirmRestart, setConfirmRestart] = useState(false)

  const restart = () => {
    setGame(createGame(map))
    setDrafts({})
    setSelected(null)
    setRetreats({})
    setBuilds({})
    setDisbands([])
    setLog([])
    setBetrayals([])
    setConfirmRestart(false)
  }

  const unitMap = new Map(game.units.map((u) => [u.id, u]))
  const note = (line: string) => setLog((l) => [line, ...l].slice(0, 30))
  const selectedUnit = selected ? unitMap.get(selected) : undefined
  const orders = Object.values(drafts).filter((o) => {
    const u = unitMap.get(o.unit)
    return u && !validateOrder(map, u, o, unitMap)
  })

  const resolveMove = () => {
    const pairs = betrayals.map((k) => k.split('|') as [string, string])
    const { state, result } = applyMovePhase(map, game, orders, pairs)
    const moved = Object.values(result.report).filter((r) => r.moved).length
    note(`Хід ${game.turn}: рухнулось ${moved}, вибито ${result.dislodged.length}`)
    setGame(state)
    setDrafts({})
    setSelected(null)
    setRetreats({})
    setBetrayals([])
  }
  const resolveRetreat = () => {
    const choices: RetreatChoice[] = Object.entries(retreats).filter(([, to]) => to).map(([unit, to]) => ({ unit, to }))
    setGame(applyRetreatPhase(map, game, choices))
    note('Відступ виконано')
  }
  const resolvePaint = () => {
    setGame(applyPaintPhase(map, game))
    note('Пофарбування виконано')
  }
  const resolveForm = () => {
    const list: Build[] = Object.entries(builds).filter(([, t]) => t).map(([key, type]) => {
      const [owner, at] = key.split(':') as [string, string]
      return { owner, type: type as 'army' | 'fleet', at: type === 'fleet' ? (fleetNodes(map, at)[0] ?? at) : at }
    })
    const next = applyFormPhase(map, game, { builds: list, disbands })
    note(next.winners.length ? `Перемога: ${next.winners.join(', ')}` : 'ФОРМ виконано')
    setGame(next)
    setBuilds({})
    setDisbands([])
  }

  const act = (f: () => GameState, text: string) => {
    try {
      setGame(f())
      note(text)
    } catch (e) {
      note(`Помилка: ${(e as Error).message}`)
    }
  }
  const pname = (p: string) => view.powers[p]?.name ?? p
  const [offer, setOffer] = useState<{ from: string; to: string }>({ from: map.powers[0] ?? '', to: map.powers[1] ?? '' })

  const powers: PowerId[] = map.powers.filter((p) => !game.eliminated.includes(p))
  return (
    <div className="game">
      <div className="map-card">
        <MapView map={map} view={view} state={game} orders={game.phase === 'move' ? orders : []} selected={selected} onSelectUnit={setSelected} />
      </div>
      <aside className="side">
        <h2>Хід {game.turn} <span className="pill">{PHASE_NAMES[game.phase]}</span></h2>
        {confirmRestart ? (
          <div className="row">
            <span>Почати партію спочатку? Прогрес буде втрачено.</span>
            <button onClick={restart}>Так, спочатку</button> <button className="ghost" onClick={() => setConfirmRestart(false)}>Скасувати</button>
          </div>
        ) : (
          <div className="row"><button className="ghost" onClick={() => setConfirmRestart(true)}>↺ Почати спочатку</button></div>
        )}
        {game.winners.length > 0 && <p className="winner"><b>Переможці: {game.winners.map((w) => view.powers[w]?.name ?? w).join(', ')}</b></p>}
        {!game.winners.length && game.phase === 'move' && (
          <>
            <p className="hint">Клікніть юніта на карті й задайте наказ. Без наказу юніт стоїть.</p>
            {selectedUnit && (
              <OrderPanel map={map} units={game.units} unit={selectedUnit} order={drafts[selectedUnit.id]}
                onChange={(o) => setDrafts({ ...drafts, [selectedUnit.id]: o })} />
            )}
            <button className="primary" onClick={resolveMove}>Порахувати хід</button>
          </>
        )}
        {!game.winners.length && game.phase === 'retreat' && (
          <>
            {game.retreats.map((r) => (
              <label key={r.unit.id} className="row">
                {r.unit.id} ({r.unit.owner}) відступає:{' '}
                <select value={retreats[r.unit.id] ?? ''} onChange={(e) => setRetreats({ ...retreats, [r.unit.id]: e.target.value })}>
                  <option value="">знищити</option>
                  {retreatOptions(map, game.units, r, (a, b) => areFriends(game, a, b)).map((n) => <option key={n} value={n}>{map.provinces[provOf(n)]?.name ?? n}</option>)}
                </select>
              </label>
            ))}
            <button className="primary" onClick={resolveRetreat}>Виконати відступ</button>
          </>
        )}
        {!game.winners.length && game.phase === 'paint' && <button className="primary" onClick={resolvePaint}>Пофарбувати</button>}
        {!game.winners.length && game.phase === 'form' && (
          <>
            {powers.map((p) => {
              const st = formStatus(game, p)
              return (
                <fieldset key={p}>
                  <legend>{view.powers[p]?.name ?? p}: юнітів {st.units} з {st.limit}</legend>
                  {st.excess > 0 && (
                    <div>Прибрати {st.excess}:{' '}
                      {game.units.filter((u) => u.owner === p).map((u) => (
                        <label key={u.id}><input type="checkbox" checked={disbands.includes(u.id)}
                          onChange={(e) => setDisbands(e.target.checked ? [...disbands, u.id] : disbands.filter((d) => d !== u.id))} />{u.id} </label>
                      ))}
                    </div>
                  )}
                  {st.room > 0 && buildSlots(map, game, p).map((slot) => (
                    <label key={slot}>
                      Збудувати в {map.provinces[slot]?.name}:{' '}
                      <select value={builds[`${p}:${slot}`] ?? ''} onChange={(e) => setBuilds({ ...builds, [`${p}:${slot}`]: e.target.value })}>
                        <option value="">нічого</option>
                        <option value="army">армію</option>
                        <option value="fleet">флот</option>
                      </select>
                    </label>
                  ))}
                </fieldset>
              )
            })}
            <button className="primary" onClick={resolveForm}>Виконати ФОРМ</button>
          </>
        )}
        <h3>Союзи</h3>
        <div className="row">
          <select value={offer.from} onChange={(e) => setOffer({ ...offer, from: e.target.value })}>
            {powers.map((p) => <option key={p} value={p}>{pname(p)}</option>)}
          </select>{' пропонує союз '}
          <select value={offer.to} onChange={(e) => setOffer({ ...offer, to: e.target.value })}>
            {powers.map((p) => <option key={p} value={p}>{pname(p)}</option>)}
          </select>{' '}
          <button onClick={() => act(() => proposeAlliance(game, offer.from, offer.to), `${pname(offer.from)} пропонує союз ${pname(offer.to)}`)}>Запропонувати</button>
        </div>
        {game.proposals.map((p) => (
          <div key={`${p.from}-${p.to}`} className="row">
            {pname(p.from)} → {pname(p.to)}{' '}
            <button onClick={() => act(() => acceptAlliance(game, p.to, p.from), 'Союз укладено')}>Прийняти</button>{' '}
            <button onClick={() => act(() => declineAlliance(game, p.to, p.from), 'Пропозицію відхилено')}>Відхилити</button>
          </div>
        ))}
        {game.alliances.map((s) => (
          <div key={`${s.a}-${s.b}`} className="row">
            {pname(s.a)} ⇄ {pname(s.b)} {s.announced ? '(оголошений)' : '(таємний)'}{' '}
            {!s.announced && <button onClick={() => act(() => announceAlliance(game, s.a, s.b), 'Союз оголошено')}>Оголосити</button>}{' '}
            <button onClick={() => act(() => breakAlliance(game, s.a, s.b), 'Союз розірвано')}>Розірвати зараз</button>{' '}
            <label><input type="checkbox" checked={betrayals.includes(`${s.a}|${s.b}`)}
              onChange={(e) => setBetrayals(e.target.checked ? [...betrayals, `${s.a}|${s.b}`] : betrayals.filter((k) => k !== `${s.a}|${s.b}`))} /> зрадити в цей хід</label>
          </div>
        ))}
        <h3>Журнал</h3>
        <ul>{log.map((l, i) => <li key={i}>{l}</li>)}</ul>
        <p className="hint">{powers.map((p) => `${view.powers[p]?.name ?? p}: ${Object.values(map.provinces).filter((x) => x.supplyCenter && game.owners[x.id] === p).length} ЦС`).join(' · ')}</p>
      </aside>
    </div>
  )
}
