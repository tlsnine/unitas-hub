import type {
  RadarCatalog,
  RadarFixture,
  RadarFollow,
  RadarPrefs,
  RadarTeam,
  RadarTeamFollow,
} from '@/api/types'

export interface RadarPush {
  p_follows: Array<Record<string, unknown>>
  p_teams: Array<Record<string, unknown>>
  p_prefs: Record<string, unknown>
}

/**
 * Mirrors RadarSyncService.pushToRemote: catalog leagues travel as id + sport only
 * (the catalog owns their artwork and keywords), user-added leagues carry their
 * own metadata, and teams always carry every display field.
 */
export function buildRadarPush(
  follows: RadarFollow[],
  teams: RadarTeamFollow[],
  prefs: RadarPrefs,
): RadarPush {
  return {
    p_follows: follows.map((follow, index) => {
      const row: Record<string, unknown> = {
        league_id: follow.league_id,
        sport: follow.sport ?? '',
        sort_order: index,
      }
      if (follow.custom) {
        row.custom = true
        if (follow.name) row.name = follow.name
        if (follow.badge) row.badge = follow.badge
        if (follow.banner) row.banner = follow.banner
        if (follow.keywords?.length) row.keywords = follow.keywords
      }
      return row
    }),
    p_teams: teams.map((team, index) => ({
      team_id: team.team_id,
      name: team.name,
      sport: team.sport ?? '',
      badge: team.badge,
      league_id: team.league_id,
      league: team.league,
      keywords: team.keywords ?? [],
      sort_order: index,
    })),
    p_prefs: {
      featured_event_id: prefs.featured_event_id ?? '',
      opt_in_state: prefs.opt_in_state || 'unset',
      promo_dismissed: Boolean(prefs.promo_dismissed),
    },
  }
}

/** Grouped options for the league picker, minus leagues already followed. */
export function catalogSelectGroups(
  catalog: RadarCatalog | undefined,
  followed: Set<string>,
): Array<{ label: string; options: Array<{ value: string; label: string }> }> {
  if (!catalog) return []
  return catalog.categories
    .map((category) => ({
      label: category.name,
      options: category.leagues
        .filter((league) => !followed.has(league.id))
        .map((league) => ({
          value: league.id,
          label: league.sport ? `${league.name} · ${league.sport}` : league.name,
        })),
    }))
    .filter((group) => group.options.length)
}

export function moveItem<T>(items: T[], index: number, delta: number): T[] {
  const target = index + delta
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) return items
  const next = [...items]
  const [item] = next.splice(index, 1)
  if (item === undefined) return items
  next.splice(target, 0, item)
  return next
}

/** The display fields for a followed league: catalog data first, custom row second. */
export function leagueDisplay(
  catalog: RadarCatalog | undefined,
  follow: RadarFollow,
): { name: string; sport: string; badge: string | null } {
  const league = catalog?.categories
    .flatMap((category) => category.leagues)
    .find((entry) => entry.id === follow.league_id)
  return {
    name: league?.name ?? follow.name ?? follow.league_id,
    sport: league?.sport ?? follow.sport ?? '',
    badge: league?.badge ?? follow.badge ?? null,
  }
}

export function teamFollowFromSearch(team: RadarTeam, index: number): RadarTeamFollow {
  return {
    team_id: team.id,
    name: team.name,
    sport: team.sport ?? '',
    badge: team.badge,
    league_id: team.leagueId,
    league: team.league,
    keywords: team.keywords,
    sort_order: index,
  }
}


/**
 * Merge the league and team fixture lanes into one upcoming list: dedupe by id,
 * drop anything that started more than four hours ago (same grace the client
 * uses), sort by kick-off, cap the card.
 */
export function upcomingFixtures(
  leagueFixtures: Record<string, RadarFixture[]>,
  teamFixtures: Record<string, RadarFixture[]>,
  nowMs: number = Date.now(),
  cap = 12,
): RadarFixture[] {
  const seen = new Set<string>()
  const all = [...Object.values(leagueFixtures), ...Object.values(teamFixtures)].flat()
  return all
    .filter((fixture) => {
      const key = fixture.id ?? `${fixture.home}/${fixture.away}/${fixture.ts}`
      if (seen.has(key)) return false
      seen.add(key)
      const start = fixture.ts ? Date.parse(fixture.ts) : Number.NaN
      return Number.isFinite(start) && start >= nowMs - 4 * 60 * 60 * 1000
    })
    .sort((a, b) => String(a.ts ?? '').localeCompare(String(b.ts ?? '')))
    .slice(0, cap)
}
