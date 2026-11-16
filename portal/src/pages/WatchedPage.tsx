import { DeleteOutlined } from '@ant-design/icons'
import { App, Avatar, Button, Dropdown, Select, Tag, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import dayjs from 'dayjs'
import { useMemo, useState, type ReactNode } from 'react'
import {
  WATCHED_PAGE_SIZE,
  useDeleteWatchedItems,
  useSyncOverview,
  useTitleArtwork,
  useWatched,
} from '@/api/hooks'
import { AsyncBoundary } from '@/components/AsyncBoundary'
import { DataTable } from '@/components/DataTable'
import { PageHeader } from '@/components/PageHeader'
import { listCoverage } from '@/lib/listCoverage'
import { humanError } from '@/lib/queryClient'
import {
  buildWatchedRows,
  pickEpisode,
  watchedDeleteKey,
  watchedDeleteKeys,
  type WatchedTitleRow,
} from '@/lib/watchedRows'
import { useActiveProfile } from '@/profiles/ProfileProvider'

const { Text } = Typography

function EpisodeCell({
  row,
  title,
  selected,
  onSelect,
  actions,
}: {
  row: WatchedTitleRow
  title: string
  selected: string | undefined
  onSelect: (key: string) => void
  actions: ReactNode
}) {
  const episode = pickEpisode(row, selected)

  if (row.episodes.length <= 1) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
        {episode && episode.label !== '—' ? (
          <Tag>{episode.label}</Tag>
        ) : (
          <Text type="secondary">—</Text>
        )}
        {actions}
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
      <Select
        size="small"
        aria-label={`Watched episode of ${title}`}
        value={episode?.key}
        onChange={onSelect}
        style={{ minWidth: 200, flex: 1 }}
        options={row.episodes.map((entry) => ({
          value: entry.key,
          label: `${entry.label} · ${dayjs(entry.watchedAt).format('YYYY-MM-DD')}`,
        }))}
      />
      {actions}
    </div>
  )
}

export function WatchedPage() {
  const profile = useActiveProfile()
  const profileId = profile?.profile_index ?? 1
  const { message, modal } = App.useApp()
  const [pageSize, setPageSize] = useState(WATCHED_PAGE_SIZE)
  const query = useWatched(profileId, pageSize)
  const remove = useDeleteWatchedItems(profileId)
  const overview = useSyncOverview(profileId)
  const rows = useMemo(() => buildWatchedRows(query.data ?? []), [query.data])
  // Coverage of the fetch window against the account's real total (ADR-0011).
  const coverage = listCoverage((query.data ?? []).length, overview.data?.watched_items?.[String(profileId)])

  // The watched RPC carries no artwork, so resolve it the same way Watch
  // progress does: the hub's content-meta first, the account's own addons when
  // a deployment answers without it.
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
  const { titleOf, posterOf } = useTitleArtwork(profileId, requests)

  // Per-row episode choice, keyed by title so a refetch keeps the selection.
  const [selected, setSelected] = useState<Record<string, string>>({})

  const confirmRemove = (row: WatchedTitleRow, scope: 'selected' | 'all') => {
    const episode = pickEpisode(row, selected[row.id])
    const keys =
      scope === 'all' ? watchedDeleteKeys(row) : episode ? [watchedDeleteKey(row, episode)] : []
    if (!keys.length) return
    const title = titleOf(row.contentType, row.contentId, row.title)
    const target =
      scope === 'all'
        ? `${keys.length} watched ${keys.length === 1 ? 'episode' : 'episodes'} of “${title}”`
        : row.episodes.length > 1 && episode && episode.label !== '—'
          ? `${episode.label} of “${title}”`
          : `“${title}”`
    modal.confirm({
      title: `Remove ${target} from watched?`,
      content: 'The title stays in your library; only this watched entry is removed.',
      okText: 'Remove',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await remove.mutateAsync(keys)
          setSelected((current) => {
            const next = { ...current }
            delete next[row.id]
            return next
          })
          message.success('Watched entry removed')
        } catch (error) {
          message.error(humanError(error))
          throw error
        }
      },
    })
  }

  const actionsFor = (row: WatchedTitleRow) => {
    const episode = pickEpisode(row, selected[row.id])
    return (
      <Dropdown
        trigger={['click']}
        menu={{
          items: [
            {
              key: 'selected',
              label:
                row.episodes.length > 1
                  ? `Remove ${episode?.label ?? 'selected episode'}`
                  : 'Remove from watched',
              danger: true,
            },
            ...(row.episodes.length > 1
              ? [
                  {
                    key: 'all',
                    label: `Remove all ${row.episodes.length} episodes`,
                    danger: true,
                  },
                ]
              : []),
          ],
          onClick: ({ key }) => confirmRemove(row, key as 'selected' | 'all'),
        }}
      >
        <Button
          type="text"
          size="small"
          danger
          title="Remove from watched"
          icon={<DeleteOutlined />}
          aria-label={`Remove actions for ${titleOf(row.contentType, row.contentId, row.title)}`}
        />
      </Dropdown>
    )
  }

  const columns: ColumnsType<WatchedTitleRow> = [
    {
      title: '',
      key: 'poster',
      width: 64,
      render: (_, row) => {
        const title = titleOf(row.contentType, row.contentId, row.title)
        return (
          <Avatar
            shape="square"
            size={44}
            src={posterOf(row.contentType, row.contentId)}
            style={{ background: '#1f1c15' }}
          >
            {title.slice(0, 1).toUpperCase()}
          </Avatar>
        )
      },
    },
    {
      title: 'Title',
      key: 'title',
      render: (_, row) => {
        const title = titleOf(row.contentType, row.contentId, row.title)
        return (
          <div>
            <Text strong>{title}</Text>
            <div>
              <Text type="secondary">
                {row.episodes.length > 1
                  ? `${row.contentType} · ${row.episodes.length} episodes`
                  : row.contentType}
              </Text>
            </div>
          </div>
        )
      },
    },
    {
      title: 'Episode',
      key: 'episode',
      width: 280,
      render: (_, row) => (
        <EpisodeCell
          row={row}
          title={titleOf(row.contentType, row.contentId, row.title)}
          selected={selected[row.id]}
          onSelect={(key) => setSelected((current) => ({ ...current, [row.id]: key }))}
          actions={actionsFor(row)}
        />
      ),
    },
    {
      title: 'Watched at',
      key: 'watched_at',
      width: 180,
      render: (_, row) => {
        const value = pickEpisode(row, selected[row.id])?.watchedAt ?? 0
        return value ? dayjs(value).format('YYYY-MM-DD HH:mm') : '—'
      },
    },
  ]

  return (
    <div>
      <PageHeader
        title="Watched"
        description="Everything marked watched on this account, one row per title. Pick an episode to see when it was watched, then use its menu to remove that episode or the whole title."
      />
      <AsyncBoundary
        loading={query.isLoading}
        error={query.error}
        empty={!rows.length}
        emptyText="Nothing marked watched yet. Mark something watched in an app and it appears here."
        onRetry={() => void query.refetch()}
        what="watched items"
      >
        <DataTable
          columns={columns}
          dataSource={rows}
          totalCount={overview.data?.watched_items?.[String(profileId)]}
        />
        {coverage.truncated ? (
          <div style={{ marginTop: 16, textAlign: 'center' }}>
            <Button
              onClick={() => setPageSize((current) => current + WATCHED_PAGE_SIZE)}
              loading={query.isFetching}
            >
              {coverage.loadMoreLabel}
            </Button>
          </div>
        ) : null}
      </AsyncBoundary>
    </div>
  )
}
