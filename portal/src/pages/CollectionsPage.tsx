import { Card, Col, Empty, Row, Tag, Typography } from 'antd'
import { useCollections } from '@/api/hooks'
import { AsyncBoundary } from '@/components/AsyncBoundary'
import { PageHeader } from '@/components/PageHeader'
import { useActiveProfile } from '@/profiles/ProfileProvider'

const { Text } = Typography

export function CollectionsPage() {
  const profile = useActiveProfile()
  const profileId = profile?.profile_index ?? 1
  const query = useCollections(profileId)
  const collections = query.data?.[0]?.collections_json ?? []

  return (
    <div>
      <PageHeader
        title="Collections"
        description="Grouped titles synced from the clients."
      />
      <AsyncBoundary
        loading={query.isLoading}
        error={query.error}
        empty={!collections.length}
        emptyText="No collections for this profile"
        onRetry={() => void query.refetch()}
        what="collections"
      >
        <Row gutter={[16, 16]}>
          {collections.map((collection) => (
            <Col xs={24} sm={12} lg={8} key={collection.id}>
              <Card>
                <Text strong>{collection.name || 'Untitled collection'}</Text>
                <div style={{ marginTop: 8 }}>
                  <Tag color="gold">{String(collection.id)}</Tag>
                </div>
              </Card>
            </Col>
          ))}
        </Row>
      </AsyncBoundary>
    </div>
  )
}

export function FavoritesPage() {
  const profile = useActiveProfile()
  const profileId = profile?.profile_index ?? 1
  const query = useCollections(profileId)
  const collections = (query.data?.[0]?.collections_json ?? []).filter((collection) =>
    /favorite/i.test(collection.name ?? ''),
  )

  return (
    <div>
      <PageHeader title="Favorites" description="Your synced favorites collection." />
      <AsyncBoundary
        loading={query.isLoading}
        error={query.error}
        empty={!collections.length}
        emptyText="No favorites collection yet"
        onRetry={() => void query.refetch()}
        what="favorites"
      >
        <Row gutter={[16, 16]}>
          {collections.map((collection) => (
            <Col xs={24} sm={12} lg={8} key={collection.id}>
              <Card>
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={collection.name} />
              </Card>
            </Col>
          ))}
        </Row>
      </AsyncBoundary>
    </div>
  )
}
