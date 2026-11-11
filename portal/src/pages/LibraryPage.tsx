import { Avatar, Rate, Tag, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import dayjs from 'dayjs'
import { useLibrary } from '@/api/hooks'
import type { LibraryItem } from '@/api/types'
import { AsyncBoundary } from '@/components/AsyncBoundary'
import { DataTable } from '@/components/DataTable'
import { PageHeader } from '@/components/PageHeader'
import { useActiveProfile } from '@/profiles/ProfileProvider'

const { Text } = Typography

interface LibraryPageProps {
  favorites?: boolean
}

export function LibraryPage({ favorites = false }: LibraryPageProps) {
  const profile = useActiveProfile()
  const profileId = profile?.profile_index ?? 1
  const query = useLibrary(profileId)
  const rows = favorites
    ? (query.data ?? []).filter((item) => item.content_type === 'favorite')
    : (query.data ?? [])

  const columns: ColumnsType<LibraryItem> = [
    {
      title: '',
      key: 'poster',
      width: 64,
      render: (_, row) => (
        <Avatar shape="square" size={44} src={row.poster} style={{ background: '#1f1c15' }}>
          {(row.name || '?').slice(0, 1).toUpperCase()}
        </Avatar>
      ),
    },
    {
      title: 'Title',
      dataIndex: 'name',
      key: 'name',
      render: (value: string, row) => (
        <div>
          <Text strong>{value || row.content_id}</Text>
          {row.release_info ? (
            <div>
              <Text type="secondary">{row.release_info}</Text>
            </div>
          ) : null}
        </div>
      ),
    },
    {
      title: 'Type',
      dataIndex: 'content_type',
      key: 'content_type',
      width: 120,
      render: (value: string) => <Tag>{value}</Tag>,
    },
    {
      title: 'Rating',
      dataIndex: 'imdb_rating',
      key: 'imdb_rating',
      width: 160,
      render: (value: number | null) =>
        value ? <Rate disabled allowHalf count={5} value={value / 2} /> : <Text type="secondary">—</Text>,
    },
    {
      title: 'Added',
      dataIndex: 'added_at',
      key: 'added_at',
      width: 160,
      render: (value: number) => (value ? dayjs(value).format('YYYY-MM-DD') : '—'),
    },
  ]

  return (
    <div>
      <PageHeader
        title={favorites ? 'Favorites' : 'Library'}
        description={
          favorites
            ? 'Items marked as favorites in the synced library.'
            : 'Saved movies, series, and channels for this profile.'
        }
      />
      <AsyncBoundary
        loading={query.isLoading}
        error={query.error}
        empty={!rows.length}
        emptyText={favorites ? 'No favorites synced yet' : 'Your library is empty'}
        onRetry={() => void query.refetch()}
        what={favorites ? 'favorites' : 'library items'}
      >
        <DataTable columns={columns} dataSource={rows} />
      </AsyncBoundary>
    </div>
  )
}
