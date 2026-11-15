import { describe, expect, it } from 'vitest'
import { listCapNotice, listCoverage } from './listCoverage'

describe('listCoverage', () => {
  it('reports a complete list as its total', () => {
    const coverage = listCoverage(120, 120)
    expect(coverage.truncated).toBe(false)
    expect(coverage.label).toBe('120 items')
    expect(coverage.loadMoreLabel).toBe('')
  })

  it('names both numbers when the window is short, so the count is reachable', () => {
    const coverage = listCoverage(500, 3000)
    expect(coverage.truncated).toBe(true)
    expect(coverage.remaining).toBe(2500)
    expect(coverage.label).toBe('500 of 3000 items')
    expect(coverage.loadMoreLabel).toBe('Load more (2500 remaining)')
  })

  it('never claims completeness without a trustworthy total', () => {
    for (const total of [null, undefined, Number.NaN, Number.POSITIVE_INFINITY, -1]) {
      const coverage = listCoverage(500, total as number | null | undefined)
      expect(coverage.truncated).toBe(false)
      expect(coverage.total).toBeNull()
      expect(coverage.label).toBe('500 items')
    }
  })

  it('treats a total below the loaded count as complete rather than negative', () => {
    const coverage = listCoverage(500, 400)
    expect(coverage.truncated).toBe(false)
    expect(coverage.label).toBe('400 items')
  })

  it('handles an empty list', () => {
    expect(listCoverage(0, 0).label).toBe('0 items')
    expect(listCoverage(0).label).toBe('0 items')
    expect(listCoverage(1, 1).label).toBe('1 item')
    expect(listCoverage(1, 3).label).toBe('1 of 3 items')
  })
})

describe('listCapNotice', () => {
  it('is null when everything is loaded', () => {
    expect(listCapNotice(500, 500)).toBeNull()
    expect(listCapNotice(500)).toBeNull()
  })

  it('states the cap when the surface cannot page further', () => {
    expect(listCapNotice(500, 3000)).toBe('Showing the 500 most recent of 3000.')
  })
})
