import { Tag, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import dayjs from 'dayjs'
import { useWatched } from '@/api/hooks'
import type { WatchedItem } from '@/api/types'
import { AsyncBoundary } from '@/components/AsyncBoundary'
import { DataTable } from '@/components/DataTable'
import { PageHeader } from '@/components/PageHeader'
import { useActiveProfile } from '@/profiles/ProfileProvider'

const { Text } = Typography

export function WatchedPage() {
  const profile = useActiveProfile()
  const profileId = profile?.profile_index ?? 1
  const query = useWatched(profileId)

  const columns: ColumnsType<WatchedItem> = [
    {
      title: 'Title',
      dataIndex: 'title',
      key: 'title',
      render: (value: string, row) => (
        <div>
          <Text strong>{value || row.content_id}</Text>
          <div>
            <Text type="secondary">{row.content_type}</Text>
          </div>
        </div>
      ),
    },
    {
      title: 'Episode',
      key: 'episode',
      width: 140,
      render: (_, row) =>
        row.season != null || row.episode != null ? (
          <Tag>
            {row.season != null ? `S${row.season}` : ''}
            {row.episode != null ? `E${row.episode}` : ''}
          </Tag>
        ) : (
          <Text type="secondary">—</Text>
        ),
    },
    {
      title: 'Watched at',
      dataIndex: 'watched_at',
      key: 'watched_at',
      width: 180,
      render: (value: number) => (value ? dayjs(value).format('YYYY-MM-DD HH:mm') : '—'),
    },
  ]

  return (
    <div>
      <PageHeader title="Watched" description="Everything marked watched on this account." />
      <AsyncBoundary
        loading={query.isLoading}
        error={query.error}
        empty={!query.data?.length}
        emptyText="Nothing marked watched yet"
        onRetry={() => void query.refetch()}
        what="watched items"
      >
        <DataTable columns={columns} dataSource={query.data ?? []} />
      </AsyncBoundary>
    </div>
  )
}
