/**
 * What a windowed list may say about itself.
 *
 * ADR-0011: a truncated list must say it is truncated. `showTotal` on a windowed
 * fetch reports the number of *rows fetched*, which reads as the account total — a
 * user with 3,000 library items was told they had 500 and had no control that
 * reached row 501.
 *
 * The trustworthy total comes from `get_sync_overview`, which counts per profile
 * (`jsonb_object_agg(profile_id::text, cnt)`). Where it is unavailable the label
 * falls back to the old wording rather than inventing a number: a wrong total is
 * worse than an unqualified one.
 */

export interface ListCoverage {
  loaded: number
  /** `null` when no trustworthy total is known. */
  total: number | null
  truncated: boolean
  remaining: number
  /** Table footer text. */
  label: string
  /** Button text for a surface that can fetch more; empty when it cannot. */
  loadMoreLabel: string
}

function itemCount(count: number): string {
  return `${count} ${count === 1 ? 'item' : 'items'}`
}

export function listCoverage(loaded: number, total?: number | null): ListCoverage {
  const have = Number.isFinite(loaded) ? Math.max(0, Math.floor(loaded)) : 0
  const known = typeof total === 'number' && Number.isFinite(total) && total >= 0

  if (!known) {
    return {
      loaded: have,
      total: null,
      truncated: false,
      remaining: 0,
      label: itemCount(have),
      loadMoreLabel: '',
    }
  }

  const all = Math.floor(total)
  if (have >= all) {
    return {
      loaded: have,
      total: all,
      truncated: false,
      remaining: 0,
      label: itemCount(all),
      loadMoreLabel: '',
    }
  }

  const remaining = all - have
  return {
    loaded: have,
    total: all,
    truncated: true,
    remaining,
    label: `${have} of ${itemCount(all)}`,
    loadMoreLabel: `Load more (${remaining} remaining)`,
  }
}

/**
 * One-line statement of a cap on a surface that cannot fetch further, or `null`
 * when there is nothing to disclose. `sync_pull_watch_progress` takes a limit but
 * no offset, so that list cannot page and has to say so instead.
 */
export function listCapNotice(loaded: number, total?: number | null): string | null {
  const coverage = listCoverage(loaded, total)
  return coverage.truncated ? `Showing the ${coverage.loaded} most recent of ${coverage.total}.` : null
}
