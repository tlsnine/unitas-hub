import { describe, expect, it } from 'vitest'
import {
  formatPartyCode,
  formatSentAt,
  isCompletePartyCode,
  normalizePartyCode,
  partyErrorText,
  partyMediaFromLibrary,
  partyMediaTitle,
} from '@/lib/party'

describe('party code', () => {
  it('keeps only alphabet characters and upper-cases them', () => {
    expect(normalizePartyCode('ab0c1d')).toBe('ABCD')
    expect(normalizePartyCode('a-b c!')).toBe('ABC')
    // 0, O, 1 and I are not in the alphabet: they cannot be part of a code.
    expect(normalizePartyCode('O0I1')).toBe('')
  })

  it('caps at six characters', () => {
    expect(normalizePartyCode('ABCDEFGH')).toBe('ABCDEF')
  })

  it('is complete only at six characters', () => {
    expect(isCompletePartyCode('ABC')).toBe(false)
    expect(isCompletePartyCode('ABC DEF')).toBe(true)
  })

  it('groups the code as ABC DEF for display', () => {
    expect(formatPartyCode('abcdef')).toBe('ABC DEF')
    expect(formatPartyCode('abc')).toBe('ABC')
  })
})

describe('party errors', () => {
  it('translates the codes the server sends in band', () => {
    expect(partyErrorText('party_full')).toBe('That party is full.')
    expect(partyErrorText('not_host')).toBe('Only the host can do that.')
    expect(partyErrorText('rate_limited')).toContain('Too many messages')
  })

  it('falls back to a plain message for an unknown one', () => {
    expect(partyErrorText('weird_new_code')).toBe('Something went wrong. Try again.')
    expect(partyErrorText(null)).toBe('Something went wrong. Try again.')
  })
})

describe('party media', () => {
  it('adds the episode to the title line', () => {
    expect(partyMediaTitle({ title: 'Severance', season: 1, episode: 2 })).toBe(
      'Severance · S1E2',
    )
    expect(
      partyMediaTitle({ title: 'Severance', season: 1, episode: 2, episode_title: 'Half Loop' }),
    ).toBe('Severance · S1E2 · Half Loop')
    expect(partyMediaTitle(null)).toBe('Unknown title')
  })

  it('maps a library row to the wire media object', () => {
    expect(
      partyMediaFromLibrary({
        content_id: 'tt1234',
        content_type: 'movie',
        name: 'Dune',
        poster: 'https://cdn.example.com/dune.jpg',
      }),
    ).toEqual({
      type: 'movie',
      meta_id: 'tt1234',
      meta_type: 'movie',
      title: 'Dune',
      poster: 'https://cdn.example.com/dune.jpg',
      background: null,
      description: null,
    })
  })
})

describe('message times', () => {
  it('formats a server timestamp and ignores a missing one', () => {
    expect(formatSentAt(0)).toBe('')
    expect(formatSentAt(Number.NaN)).toBe('')
    expect(formatSentAt(Date.UTC(2026, 0, 1, 12, 30))).not.toBe('')
  })
})
