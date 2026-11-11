import { Progress, Typography } from 'antd'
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

export function WatchProgressPage() {
  const profile = useActiveProfile()
  const profileId = profile?.profile_index ?? 1
  const query = useWatchProgress(profileId)

  const columns: ColumnsType<WatchProgressRow> = [
    {
      title: 'Title',
      dataIndex: 'content_id',
      key: 'content_id',
      render: (value: string, row) => (
        <div>
          <Text strong>{value}</Text>
          <div>
            <Text type="secondary">
              {row.content_type}
              {row.season != null ? ` · S${row.season}` : ''}
              {row.episode != null ? `E${row.episode}` : ''}
            </Text>
          </div>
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
