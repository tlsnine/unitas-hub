import { Avatar, Progress, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import dayjs from 'dayjs'
import { useWatchProgress } from '@/api/hooks'
import type { WatchProgressRow } from '@/api/types'
import { AsyncBoundary } from '@/components/AsyncBoundary'
import { DataTable } from '@/components/DataTable'
import { PageHeader } from '@/components/PageHeader'
import { useActiveProfile } from '@/profiles/ProfileProvider'

const { Text } = Typography

function percent(row: WatchProgressRow): number {
  if (!row.duration) return 0
  return Math.min(100, Math.round((row.position / row.duration) * 100))
}

function subtitle(row: WatchProgressRow): string {
  const episode =
    row.season != null && row.episode != null
      ? `S${row.season}E${row.episode}`
      : row.season != null
        ? `S${row.season}`
        : row.episode != null
          ? `E${row.episode}`
          : null
  return [row.content_type, episode, row.episode_title].filter(Boolean).join(' · ')
}

export function WatchProgressPage() {
  const profile = useActiveProfile()
  const profileId = profile?.profile_index ?? 1
  const query = useWatchProgress(profileId)

  const columns: ColumnsType<WatchProgressRow> = [
    {
      title: '',
      key: 'poster',
      width: 64,
      render: (_, row) => (
        <Avatar
          shape="square"
          size={44}
          src={row.poster ?? undefined}
          style={{ background: '#1f1c15' }}
        >
          {(row.name || '?').slice(0, 1).toUpperCase()}
        </Avatar>
      ),
    },
    {
      title: 'Title',
      key: 'title',
      render: (_, row) => (
        <div>
          <Text strong>{row.name || row.content_id}</Text>
          {subtitle(row) ? (
            <div>
              <Text type="secondary">{subtitle(row)}</Text>
            </div>
          ) : null}
        </div>
      ),
    },
    {
      title: 'Progress',
      key: 'progress',
      width: 220,
      render: (_, row) => <Progress percent={percent(row)} size="small" />,
    },
    {
      title: 'Last watched',
      dataIndex: 'last_watched',
      key: 'last_watched',
      width: 180,
      render: (value: number) =>
        value ? dayjs(value).format('YYYY-MM-DD HH:mm') : <Text type="secondary">—</Text>,
    },
  ]

  return (
    <div>
      <PageHeader title="Watch progress" description="Resume points synced across devices." />
      <AsyncBoundary
        loading={query.isLoading}
        error={query.error}
        empty={!query.data?.length}
        emptyText="No watch progress for this profile"
        onRetry={() => void query.refetch()}
        what="watch progress"
      >
        <DataTable columns={columns} dataSource={query.data ?? []} />
      </AsyncBoundary>
    </div>
  )
}
