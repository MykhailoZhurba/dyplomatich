import { describe, expect, it } from 'vitest'
import { createGame } from '../core'
import { testMap } from '../core/testkit'
import { botReactions, playerState } from './index'

describe('bot reactions and view', () => {
  it('gives no reactions when nothing changed', () => {
    const s = createGame(testMap)
    expect(botReactions(testMap, s, s, [], () => true)).toEqual([])
  })

  it('hides proposals of others from a player', () => {
    const s = { ...createGame(testMap), proposals: [{ from: 'Q', to: 'R' }] }
    expect(playerState(s, 'P').proposals).toEqual([])
  })
})
