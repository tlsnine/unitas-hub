import { DeleteOutlined } from '@ant-design/icons'
import { App, Avatar, Button, Dropdown, Progress, Select, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import dayjs from 'dayjs'
import { useMemo, useState, type ReactNode } from 'react'
import {
  useDeleteWatchProgress,
  useSyncOverview,
  useTitleArtwork,
  useWatchProgress,
} from '@/api/hooks'
import { AsyncBoundary } from '@/components/AsyncBoundary'
import { DataTable } from '@/components/DataTable'
import { PageHeader } from '@/components/PageHeader'
import { listCapNotice } from '@/lib/listCoverage'
import { humanError } from '@/lib/queryClient'
import {
  buildProgressRows,
  pickEdition,
  progressDeleteKeys,
  type ProgressTitleRow,
} from '@/lib/watchProgressRows'
import { useActiveProfile } from '@/profiles/ProfileProvider'

const { Text } = Typography

function TitleCell({
  row,
  title,
  selected,
  onSelect,
  actions,
}: {
  row: ProgressTitleRow
  title: string
  selected: string | undefined
  onSelect: (key: string) => void
  actions: ReactNode
}) {
  const edition = pickEdition(row, selected)

  if (row.editions.length > 1) {
    return (
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 4 }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <Text strong>{title}</Text>
          <div style={{ marginTop: 4 }}>
            <Select
              size="small"
              aria-label={`Resume point for ${title}`}
              value={edition?.key}
              onChange={onSelect}
              style={{ minWidth: 200, width: '100%' }}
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
        {actions}
      </div>
    )
  }

  const subtitle =
    edition && edition.label !== 'Default' ? edition.label : row.contentType

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
      <div style={{ minWidth: 0, flex: 1 }}>
        <Text strong>{title}</Text>
        <div>
          <Text type="secondary">{subtitle}</Text>
        </div>
      </div>
      {actions}
    </div>
  )
}

export function WatchProgressPage() {
  const profile = useActiveProfile()
  const profileId = profile?.profile_index ?? 1
  const { message, modal } = App.useApp()
  const query = useWatchProgress(profileId)
  const remove = useDeleteWatchProgress(profileId)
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
  const { titleOf, posterOf } = useTitleArtwork(profileId, requests)

  // Per-row edition choice, keyed by title so a refetch keeps the selection.
  const [selected, setSelected] = useState<Record<string, string>>({})

  const confirmRemove = (row: ProgressTitleRow, scope: 'selected' | 'all') => {
    const edition = pickEdition(row, selected[row.id])
    const keys = scope === 'all' ? progressDeleteKeys(row) : edition ? [edition.key] : []
    if (!keys.length) return
    const title = titleOf(row.contentType, row.contentId, row.title)
    const target =
      scope === 'all'
        ? `${keys.length} resume ${keys.length === 1 ? 'point' : 'points'} of “${title}”`
        : edition && edition.label !== 'Default'
          ? `${edition.label} of “${title}”`
          : `the resume point for “${title}”`
    modal.confirm({
      title: `Remove ${target}?`,
      content: 'The title stays in your library; only this watch progress is removed.',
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
          message.success('Watch progress removed')
        } catch (error) {
          message.error(humanError(error))
          throw error
        }
      },
    })
  }

  const actionsFor = (row: ProgressTitleRow) => {
    const edition = pickEdition(row, selected[row.id])
    return (
      <Dropdown
        trigger={['click']}
        menu={{
          items: [
            {
              key: 'selected',
              label:
                edition && edition.label !== 'Default'
                  ? `Remove ${edition.label}`
                  : 'Remove this resume point',
              danger: true,
            },
            ...(row.editions.length > 1
              ? [
                  {
                    key: 'all',
                    label: `Remove all ${row.editions.length} resume points`,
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
          title="Remove watch progress"
          icon={<DeleteOutlined />}
          aria-label={`Remove actions for ${titleOf(row.contentType, row.contentId, row.title)}`}
        />
      </Dropdown>
    )
  }

  const columns: ColumnsType<ProgressTitleRow> = [
    {
      title: '',
      key: 'poster',
      width: 64,
      render: (_, row) => (
        <Avatar
          shape="square"
          size={44}
          src={posterOf(row.contentType, row.contentId, row.poster)}
          style={{ background: '#1f1c15' }}
        >
          {titleOf(row.contentType, row.contentId, row.title).slice(0, 1).toUpperCase()}
        </Avatar>
      ),
    },
    {
      title: 'Title',
      key: 'title',
      render: (_, row) => (
        <TitleCell
          row={row}
          title={titleOf(row.contentType, row.contentId, row.title)}
          selected={selected[row.id]}
          onSelect={(key) => setSelected((current) => ({ ...current, [row.id]: key }))}
          actions={actionsFor(row)}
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
        description="Resume points synced across devices, one row per title. Pick an episode or edition to see its progress, then use its menu to remove that resume point or the whole title."
      />
      <AsyncBoundary
        loading={query.isLoading}
        error={query.error}
        empty={!rows.length}
        emptyText="No watch progress for this profile. Start watching in an app and resume points appear here."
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
