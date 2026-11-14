import { describe, expect, it } from 'vitest'
import type { RadarCatalog, RadarFollow, RadarPrefs, RadarTeam } from '@/api/types'
import {
  buildRadarPush,
  catalogSelectGroups,
  leagueDisplay,
  moveItem,
  teamFollowFromSearch,
  upcomingFixtures,
} from '@/lib/radar'

const prefs: RadarPrefs = {
  featured_event_id: '',
  opt_in_state: 'accepted',
  promo_dismissed: true,
}

const catalogFollow: RadarFollow = {
  league_id: '4328',
  sport: 'Soccer',
  name: null,
  badge: null,
  banner: null,
  keywords: null,
  custom: false,
  sort_order: 0,
}

const customFollow: RadarFollow = {
  league_id: '9999',
  sport: 'Soccer',
  name: 'Local League',
  badge: 'https://example.com/badge.png',
  banner: null,
  keywords: ['local'],
  custom: true,
  sort_order: 1,
}

const catalog: RadarCatalog = {
  version: 1,
  categories: [
    {
      name: 'Football',
      leagues: [
        { id: '4328', name: 'Premier League', sport: 'Soccer', badge: 'b.png', banner: null, keywords: [] },
        { id: '4335', name: 'La Liga', sport: 'Soccer', badge: null, banner: null, keywords: [] },
      ],
    },
  ],
  featured: [],
}

describe('radar helpers', () => {
  it('sends catalog follows as id/sport only and keeps custom metadata', () => {
    const push = buildRadarPush([catalogFollow, customFollow], [], prefs)

    expect(push.p_follows).toEqual([
      { league_id: '4328', sport: 'Soccer', sort_order: 0 },
      {
        league_id: '9999',
        sport: 'Soccer',
        sort_order: 1,
        custom: true,
        name: 'Local League',
        badge: 'https://example.com/badge.png',
        keywords: ['local'],
      },
    ])
    expect(push.p_prefs).toEqual({
      featured_event_id: '',
      opt_in_state: 'accepted',
      promo_dismissed: true,
    })
  })

  it('renumbers teams and keeps their display fields', () => {
    const team: RadarTeam = {
      id: '133604',
      name: 'Arsenal',
      sport: 'Soccer',
      country: 'England',
      badge: 'https://example.com/arsenal.png',
      leagueId: '4328',
      league: 'English Premier League',
      keywords: ['arsenal', 'afc'],
    }

    const push = buildRadarPush([], [teamFollowFromSearch(team, 4)], prefs)

    expect(push.p_teams).toEqual([
      {
        team_id: '133604',
        name: 'Arsenal',
        sport: 'Soccer',
        badge: 'https://example.com/arsenal.png',
        league_id: '4328',
        league: 'English Premier League',
        keywords: ['arsenal', 'afc'],
        sort_order: 0,
      },
    ])
  })

  it('groups the catalog and hides already followed leagues', () => {
    const groups = catalogSelectGroups(catalog, new Set(['4328']))
    expect(groups).toHaveLength(1)
    expect(groups[0]!.options.map((option) => option.value)).toEqual(['4335'])
  })

  it('resolves a followed league name from the catalog, then the row', () => {
    expect(leagueDisplay(catalog, catalogFollow).name).toBe('Premier League')
    expect(leagueDisplay(catalog, customFollow).name).toBe('Local League')
  })

  it('moves an item without mutating the original', () => {
    const list = ['a', 'b', 'c']
    expect(moveItem(list, 0, 1)).toEqual(['b', 'a', 'c'])
    expect(moveItem(list, 2, 1)).toEqual(list)
    expect(list).toEqual(['a', 'b', 'c'])
  })
})

describe('upcomingFixtures', () => {
  const now = Date.parse('2026-11-13T12:00:00Z')
  const fixture = (overrides: Partial<import('@/api/types').RadarFixture>) => ({
    id: 'x',
    leagueId: '4380',
    league: 'NHL',
    sport: 'Ice Hockey',
    home: 'Home',
    away: 'Away',
    event: null,
    ts: '2026-11-14T18:00:00Z',
    status: 'Scheduled',
    homeScore: null,
    awayScore: null,
    homeBadge: null,
    awayBadge: null,
    venue: null,
    ...overrides,
  })

  it('merges both lanes, drops old games and duplicates, and sorts by kick-off', () => {
    const league = {
      '4380': [fixture({ id: 'a', ts: '2026-11-15T18:00:00Z' })],
    }
    const team = {
      '133604': [
        fixture({ id: 'a', ts: '2026-11-15T18:00:00Z' }),
        fixture({ id: 'b', ts: '2026-11-14T18:00:00Z' }),
        fixture({ id: 'old', ts: '2026-11-10T18:00:00Z' }),
      ],
    }

    const upcoming = upcomingFixtures(league, team, now)

    expect(upcoming.map((entry) => entry.id)).toEqual(['b', 'a'])
  })

  it('caps the list', () => {
    const list = Array.from({ length: 20 }, (_, index) =>
      fixture({ id: `f${index}`, ts: `2026-11-${14 + (index % 5)}T18:00:00Z` }),
    )
    expect(upcomingFixtures({ '4380': list }, {}, now, 5)).toHaveLength(5)
  })
})
