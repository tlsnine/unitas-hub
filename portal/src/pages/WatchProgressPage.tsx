import { Avatar, Progress, Select, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import dayjs from 'dayjs'
import { useMemo, useState } from 'react'
import { useAddons, useAddonArtwork, useContentMeta, useSyncOverview, useWatchProgress } from '@/api/hooks'
import { AsyncBoundary } from '@/components/AsyncBoundary'
import { DataTable } from '@/components/DataTable'
import { PageHeader } from '@/components/PageHeader'
import { addonBase } from '@/lib/addonArtwork'
import { listCapNotice } from '@/lib/listCoverage'
import { buildProgressRows, pickEdition, type ProgressTitleRow } from '@/lib/watchProgressRows'
import { useActiveProfile } from '@/profiles/ProfileProvider'

const { Text } = Typography

function TitleCell({
  row,
  title,
  selected,
  onSelect,
}: {
  row: ProgressTitleRow
  title: string
  selected: string | undefined
  onSelect: (key: string) => void
}) {
  const edition = pickEdition(row, selected)

  if (row.editions.length > 1) {
    return (
      <div>
        <Text strong>{title}</Text>
        <div style={{ marginTop: 4 }}>
          <Select
            size="small"
            aria-label={`Resume point for ${title}`}
            value={edition?.key}
            onChange={onSelect}
            style={{ minWidth: 200 }}
            options={row.editions.map((entry) => ({
              value: entry.key,
              label:
                entry.label === 'Default'
                  ? `${entry.percent}%`
                  : `${entry.label} · ${entry.percent}%`,
            }))}
          />
        </div>
      </div>
    )
  }

  const subtitle =
    edition && edition.label !== 'Default' ? edition.label : row.contentType

  return (
    <div>
      <Text strong>{title}</Text>
      <div>
        <Text type="secondary">{subtitle}</Text>
      </div>
    </div>
  )
}

export function WatchProgressPage() {
  const profile = useActiveProfile()
  const profileId = profile?.profile_index ?? 1
  const query = useWatchProgress(profileId)
  const overview = useSyncOverview(profileId)
  const rows = useMemo(() => buildProgressRows(query.data ?? []), [query.data])
  // sync_pull_watch_progress takes a limit but no offset, so this surface cannot
  // page further and has to state its cap instead (ADR-0011).
  const capNotice = listCapNotice(
    (query.data ?? []).length,
    overview.data?.watch_progress?.[String(profileId)],
  )

  // Resume rows pushed by an older client carry no poster or title, so ask the
  // catalog addon (through the hub's content-meta function) for what is missing.
  const requests = useMemo(
    () =>
      rows
        .filter((row) => row.contentType === 'movie' || row.contentType === 'series')
        .map((row) => ({
          content_type: row.contentType,
          content_id: row.contentId,
          addon_base_url: null,
        })),
    [rows],
  )
  const meta = useContentMeta(profileId, requests)
  const addons = useAddons(profileId)

  const addonBases = useMemo(() => {
    const seen = new Set<string>()
    const list: string[] = []
    for (const addon of addons.data ?? []) {
      if (addon.enabled === false) continue
      const base = addonBase(addon.url)
      if (base && !seen.has(base)) {
        seen.add(base)
        list.push(base)
      }
    }
    return list
  }, [addons.data])

  // The hub's content-meta is the normal source, but a deployment can be older
  // than the portal (or missing the function) and answer without artwork. Only
  // then ask the addons the account already configured, as the hub would.
  const missing = useMemo(
    () =>
      meta.isPending
        ? []
        : requests.filter(
            (request) =>
              !meta.data?.items[`${request.content_type}:${request.content_id}`]?.poster,
          ),
    [meta.isPending, meta.data, requests],
  )
  const artwork = useAddonArtwork(profileId, missing, addonBases)

  const artworkOf = (row: ProgressTitleRow) =>
    artwork.data?.[`${row.contentType}:${row.contentId}`]
  const metaOf = (row: ProgressTitleRow) =>
    meta.data?.items[`${row.contentType}:${row.contentId}`]
  const titleOf = (row: ProgressTitleRow) =>
    row.title || metaOf(row)?.name || artworkOf(row)?.name || row.contentId
  const posterOf = (row: ProgressTitleRow) =>
    row.poster ?? metaOf(row)?.poster ?? artworkOf(row)?.poster ?? undefined

  // Per-row edition choice, keyed by title so a refetch keeps the selection.
  const [selected, setSelected] = useState<Record<string, string>>({})

  const columns: ColumnsType<ProgressTitleRow> = [
    {
      title: '',
      key: 'poster',
      width: 64,
      render: (_, row) => (
        <Avatar
          shape="square"
          size={44}
          src={posterOf(row)}
          style={{ background: '#1f1c15' }}
        >
          {titleOf(row).slice(0, 1).toUpperCase()}
        </Avatar>
      ),
    },
    {
      title: 'Title',
      key: 'title',
      render: (_, row) => (
        <TitleCell
          row={row}
          title={titleOf(row)}
          selected={selected[row.id]}
          onSelect={(key) => setSelected((current) => ({ ...current, [row.id]: key }))}
        />
      ),
    },
    {
      title: 'Progress',
      key: 'progress',
      width: 220,
      render: (_, row) => (
        <Progress percent={pickEdition(row, selected[row.id])?.percent ?? 0} size="small" />
      ),
    },
    {
      title: 'Last watched',
      key: 'last_watched',
      width: 180,
      render: (_, row) => {
        const value = pickEdition(row, selected[row.id])?.row.last_watched ?? 0
        return value ? dayjs(value).format('YYYY-MM-DD HH:mm') : <Text type="secondary">—</Text>
      },
    },
  ]

  return (
    <div>
      <PageHeader
        title="Watch progress"
        description="Resume points synced across devices, one row per title. Pick an episode or edition to see its progress."
      />
      <AsyncBoundary
        loading={query.isLoading}
        error={query.error}
        empty={!rows.length}
        emptyText="No watch progress for this profile"
        onRetry={() => void query.refetch()}
        what="watch progress"
      >
        {capNotice ? (
          <Typography.Paragraph type="secondary" style={{ marginBottom: 16 }}>
            {capNotice} The portal cannot page past this window; the older entries are still
            on your devices.
          </Typography.Paragraph>
        ) : null}
        <DataTable
          columns={columns}
          dataSource={rows}
          totalCount={overview.data?.watch_progress?.[String(profileId)]}
        />
      </AsyncBoundary>
    </div>
  )
}
