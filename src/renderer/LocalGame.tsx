import { useState } from 'react'
import type { Build, GameMap, GameState, Order, PowerId, RetreatChoice } from '../core'
import { areFriends, acceptAlliance, buildSlots, formStatus, announceAlliance, applyFormPhase, breakAlliance, declineAlliance, proposeAlliance, applyMovePhase, applyPaintPhase, applyRetreatPhase, createGame, provOf, renameUnit, unitLabel, retreatOptions, validateOrder } from '../core'
import { MapView } from './MapView'
import { OrderPanel } from './OrderPanel'
import { PHASE_HINTS, PHASE_NAMES } from './gameText'
import { fleetNodes, moveOptions, supportableUnits, withConvoys } from './orderDraft'
import type { MapView as View } from './mapData'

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

  const unitMap = new Map(game.units.map((u) => [u.id, u]))
  const note = (line: string) => setLog((l) => [line, ...l].slice(0, 30))
  const selectedUnit = selected ? unitMap.get(selected) : undefined
  const validOrders = Object.values(drafts).filter((o) => {
    const u = unitMap.get(o.unit)
    return u && !validateOrder(map, u, o, unitMap, (a, b) => areFriends(game, a, b))
  })
  // Куди може піти вибраний юніт: підсвічується на карті, клік ставить Мув
  const showTargets = game.phase === 'move' && !game.winners.length && selectedUnit && ['hold', 'move'].includes(drafts[selectedUnit.id]?.type ?? 'hold')
  const targets = showTargets && selectedUnit ? moveOptions(map, selectedUnit, game.units, drafts) : []
  const pickTarget = (to: string) => {
    if (selectedUnit) setDrafts({ ...drafts, [selectedUnit.id]: { type: 'move', unit: selectedUnit.id, to } })
  }
  // Режим вибору підтримуваного: сапмув обрано, але юніта ще не названо
  const draftOfSelected = selectedUnit ? drafts[selectedUnit.id] : undefined
  const pickable = game.phase === 'move' && selectedUnit && draftOfSelected?.type === 'supportMove' && !draftOfSelected.target
    ? supportableUnits(game.units, selectedUnit, (a, b) => areFriends(game, a, b)).map((u) => u.id)
    : []
  const selectUnit = (id: string) => {
    if (selectedUnit && pickable.includes(id)) setDrafts({ ...drafts, [selectedUnit.id]: { type: 'supportMove', unit: selectedUnit.id, target: id } })
    else setSelected(id)
  }
  // Накази Конвой для флотів на шляху армії додаються автоматично
  const orders = withConvoys(map, game.units, validOrders)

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
  const pcolor = (p: string) => view.powers[p]?.color ?? '#888'
  const [offer, setOffer] = useState<{ from: string; to: string }>({ from: map.powers[0] ?? '', to: map.powers[1] ?? '' })

  const powers: PowerId[] = map.powers.filter((p) => !game.eliminated.includes(p))
  const totalSc = Object.values(map.provinces).filter((x) => x.supplyCenter).length
  const scOf = (p: string) => Object.values(map.provinces).filter((x) => x.supplyCenter && game.owners[x.id] === p).length
  const over = game.winners.length > 0
  return (
    <div className="game">
      <div className="board">
        <MapView map={map} view={view} state={game} orders={game.phase === 'move' ? orders : []} selected={selected} onSelectUnit={selectUnit} targets={targets} onPickTarget={pickTarget} pickableUnits={pickable} />
      </div>
      <aside className="sidebar">
        <section className="card">
          <div className="phase">
            <span className="turn">Хід {game.turn}</span>
            <span className="badge">{PHASE_NAMES[game.phase]}</span>
          </div>
          {!game.winners.length && <p className="phase-hint">{PHASE_HINTS[game.phase]}</p>}
          {over && <div className="winner" role="status">🏆 Переможці: {game.winners.map(pname).join(', ')}</div>}
        </section>

        <section className="card">
          <h3>Держави</h3>
          <div className="scores">
            {powers.map((p) => {
              const n = scOf(p)
              return (
                <div className="score" key={p}>
                  <span className="dot" style={{ background: pcolor(p) }} aria-hidden="true" />
                  <span className="name">{pname(p)}</span>
                  <span className="bar" aria-hidden="true"><span style={{ width: `${(n / totalSc) * 100}%`, background: pcolor(p) }} /></span>
                  <span className="num">{n} / {totalSc} ЦС</span>
                </div>
              )
            })}
          </div>
        </section>

        {!over && game.phase === 'move' && (
          <section className="card">
            <h3>Накази</h3>
            {selectedUnit
              ? <OrderPanel powerName={pname} map={map} units={game.units} unit={selectedUnit} order={drafts[selectedUnit.id]} drafts={drafts}
                  onRename={(name) => setGame(renameUnit(game, selectedUnit.owner, selectedUnit.id, name))}
                  onChange={(o) => setDrafts({ ...drafts, [selectedUnit.id]: o })} />
              : <p>Клікніть юніта на карті (або оберіть клавішею Tab і Enter): підсвітяться провінції, куди він може піти. Клік по підсвіченій ставить Мув (конвой для армії додається сам). Без наказу юніт стоїть.</p>}
            <button className="primary" onClick={resolveMove}>Порахувати хід</button>
          </section>
        )}
        {!over && game.phase === 'retreat' && (
          <section className="card">
            <h3>Відступ</h3>
            {game.retreats.map((r) => (
              <label key={r.unit.id}>
                {unitLabel(r.unit)} ({pname(r.unit.owner)}) відступає:{' '}
                <select value={retreats[r.unit.id] ?? ''} onChange={(e) => setRetreats({ ...retreats, [r.unit.id]: e.target.value })}>
                  <option value="">знищити</option>
                  {retreatOptions(map, game.units, r, (a, b) => areFriends(game, a, b)).map((n) => <option key={n} value={n}>{map.provinces[provOf(n)]?.name ?? n}</option>)}
                </select>
              </label>
            ))}
            <button className="primary" onClick={resolveRetreat}>Виконати відступ</button>
          </section>
        )}
        {!over && game.phase === 'paint' && (
          <section className="card">
            <h3>Пофарбування</h3>
            <button className="primary" onClick={resolvePaint}>Пофарбувати</button>
          </section>
        )}
        {!over && game.phase === 'form' && (
          <section className="card">
            <h3>Формування</h3>
            {powers.map((p) => {
              const st = formStatus(game, p)
              const slots = st.room > 0 ? buildSlots(map, game, p) : []
              return (
                <fieldset key={p}>
                  <legend style={{ color: pcolor(p) }}>{pname(p)}: юнітів {st.units} з {st.limit}</legend>
                  {st.excess > 0 && (
                    <div>Прибрати {st.excess}:{' '}
                      {game.units.filter((u) => u.owner === p).map((u) => (
                        <label key={u.id}><input type="checkbox" checked={disbands.includes(u.id)}
                          onChange={(e) => setDisbands(e.target.checked ? [...disbands, u.id] : disbands.filter((d) => d !== u.id))} />{unitLabel(u)}</label>
                      ))}
                    </div>
                  )}
                  {slots.map((slot) => (
                    <label key={slot}>
                      Збудувати в {map.provinces[slot]?.name}:{' '}
                      <select value={builds[`${p}:${slot}`] ?? ''} onChange={(e) => setBuilds({ ...builds, [`${p}:${slot}`]: e.target.value })}>
                        <option value="">нічого</option>
                        <option value="army">армію</option>
                        <option value="fleet">флот</option>
                      </select>
                    </label>
                  ))}
                  {st.excess <= 0 && slots.length === 0 && <span className="empty">Без змін</span>}
                </fieldset>
              )
            })}
            <button className="primary" onClick={resolveForm}>Виконати ФОРМ</button>
          </section>
        )}

        <section className="card">
          <h3>Союзи</h3>
          <div className="row">
            <select value={offer.from} onChange={(e) => setOffer({ ...offer, from: e.target.value })}>
              {powers.map((p) => <option key={p} value={p}>{pname(p)}</option>)}
            </select>
            <span>→</span>
            <select value={offer.to} onChange={(e) => setOffer({ ...offer, to: e.target.value })}>
              {powers.map((p) => <option key={p} value={p}>{pname(p)}</option>)}
            </select>
            <button className="small" onClick={() => act(() => proposeAlliance(game, offer.from, offer.to), `${pname(offer.from)} пропонує союз ${pname(offer.to)}`)}>Запропонувати</button>
          </div>
          {game.proposals.map((p) => (
            <div className="alliance" key={`${p.from}-${p.to}`}>
              <div className="who">{pname(p.from)} → {pname(p.to)} <span className="tag">пропозиція</span></div>
              <div className="row">
                <button className="small" onClick={() => act(() => acceptAlliance(game, p.to, p.from), 'Союз укладено')}>Прийняти</button>
                <button className="small danger" onClick={() => act(() => declineAlliance(game, p.to, p.from), 'Пропозицію відхилено')}>Відхилити</button>
              </div>
            </div>
          ))}
          {game.alliances.map((s) => (
            <div className="alliance" key={`${s.a}-${s.b}`}>
              <div className="who">{pname(s.a)} ⇄ {pname(s.b)} <span className="tag">{s.announced ? 'оголошений' : 'таємний'}</span></div>
              <div className="row">
                {!s.announced && <button className="small" onClick={() => act(() => announceAlliance(game, s.a, s.b), 'Союз оголошено')}>Оголосити</button>}
                <button className="small danger" onClick={() => act(() => breakAlliance(game, s.a, s.b), 'Союз розірвано')}>Розірвати зараз</button>
                <label><input type="checkbox" checked={betrayals.includes(`${s.a}|${s.b}`)}
                  onChange={(e) => setBetrayals(e.target.checked ? [...betrayals, `${s.a}|${s.b}`] : betrayals.filter((k) => k !== `${s.a}|${s.b}`))} />зрадити в цей хід</label>
              </div>
            </div>
          ))}
          {!game.proposals.length && !game.alliances.length && <p className="empty">Союзів поки немає</p>}
        </section>

        <section className="card">
          <h3>Журнал</h3>
          {log.length ? <ul className="log" aria-live="polite">{log.map((l, i) => <li key={i}>{l}</li>)}</ul> : <p className="empty">Поки порожньо</p>}
        </section>
      </aside>
    </div>
  )
}
