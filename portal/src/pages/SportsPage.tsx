import { StarOutlined } from '@ant-design/icons'
import { Alert, Tag, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useRadar } from '@/api/hooks'
import type { RadarFollow } from '@/api/types'
import { AsyncBoundary } from '@/components/AsyncBoundary'
import { DataTable } from '@/components/DataTable'
import { PageHeader } from '@/components/PageHeader'
import { useActiveProfile } from '@/profiles/ProfileProvider'

const { Paragraph, Text } = Typography

export function SportsPage() {
  const profile = useActiveProfile()
  const profileId = profile?.profile_index ?? 1
  const query = useRadar(profileId)

  const columns: ColumnsType<RadarFollow> = [
    {
      title: 'League',
      dataIndex: 'name',
      key: 'name',
      render: (value: string | null, row) => (
        <div>
          <Text strong>{value || row.league_id}</Text>
          {row.custom ? (
            <div>
              <Tag color="gold">Custom</Tag>
            </div>
          ) : null}
        </div>
      ),
    },
    {
      title: 'Sport',
      dataIndex: 'sport',
      key: 'sport',
      width: 160,
      render: (value: string) => (value ? <Tag>{value}</Tag> : <Text type="secondary">—</Text>),
    },
  ]

  return (
    <div>
      <PageHeader
        title="Sports"
        description="Leagues and teams followed in Sports Centre."
      />
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message="Follows are read-only until the Radar migration is applied"
        description="Fixtures and playback remain on the clients. The hub only stores follows and preferences."
      />
      <AsyncBoundary
        loading={query.isLoading}
        error={query.error}
        empty={!query.data?.length}
        emptyText="No followed leagues yet"
        onRetry={() => void query.refetch()}
        what="sports follows"
      >
        <DataTable columns={columns} dataSource={query.data ?? []} pagination={false} />
      </AsyncBoundary>
      <Paragraph type="secondary" style={{ marginTop: 16 }}>
        <StarOutlined /> The portal never fetches fixtures; that stays on the client.
      </Paragraph>
    </div>
  )
}
