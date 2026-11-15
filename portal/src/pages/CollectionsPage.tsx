import { AppstoreOutlined } from '@ant-design/icons'
import { Card, Col, Row, Space, Tag, Typography } from 'antd'
import { useCollections } from '@/api/hooks'
import type { Collection, CollectionFolder, CollectionSource } from '@/api/types'
import { AsyncBoundary } from '@/components/AsyncBoundary'
import { PageHeader } from '@/components/PageHeader'
import { useActiveProfile } from '@/profiles/ProfileProvider'

const { Paragraph, Text } = Typography

function folderSources(folder: CollectionFolder): CollectionSource[] {
  return [...(folder.sources ?? []), ...(folder.catalogSources ?? [])]
}

function sourceLabel(source: CollectionSource): { label: string; color: string } {
  if (source.traktListId != null || source.provider === 'trakt') {
    return {
      label: `Trakt: ${source.title ?? source.traktListId ?? 'list'}${
        source.traktListId ? ` (${source.traktListId})` : ''
      }`,
      color: 'magenta',
    }
  }
  if (source.tmdbId != null || source.provider === 'tmdb' || source.sourceType) {
    return {
      label: `${source.sourceType ?? 'TMDB'}: ${source.title ?? 'list'}${
        source.tmdbId ? ` (${source.tmdbId})` : ''
      }`,
      color: 'blue',
    }
  }
  if (source.addonId || source.catalogId) {
    const parts = [
      source.addonId,
      source.catalogId ? `${source.type ?? 'catalog'}/${source.catalogId}` : null,
      source.genre,
    ].filter(Boolean)
    return { label: parts.join(' · '), color: 'geekblue' }
  }
  return { label: source.title ?? source.provider ?? 'source', color: 'default' }
}

function CollectionCard({ collection }: { collection: Collection }) {
  const folders = collection.folders ?? []
  return (
    <Card
      title={
        <Space>
          <AppstoreOutlined />
          <Text strong>{collection.title || collection.id}</Text>
        </Space>
      }
      extra={
        <Space wrap>
          {collection.pinToTop ? <Tag color="gold">Pinned</Tag> : null}
          <Tag>{folders.length} folders</Tag>
        </Space>
      }
    >
      {folders.length ? (
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          {folders.map((folder) => {
            const sources = folderSources(folder)
            return (
              <div key={folder.id}>
                <Text strong>{folder.title || folder.id}</Text>
                {sources.length ? (
                  <div style={{ marginTop: 6 }}>
                    <Space wrap>
                      {sources.map((source, index) => {
                        const { label, color } = sourceLabel(source)
                        return (
                          <Tag key={`${folder.id}-${index}`} color={color}>
                            {label}
                          </Tag>
                        )
                      })}
                    </Space>
                  </div>
                ) : (
                  <div>
                    <Text type="secondary">No sources</Text>
                  </div>
                )}
              </div>
            )
          })}
        </Space>
      ) : (
        <Text type="secondary">No folders in this collection</Text>
      )}
    </Card>
  )
}

export function CollectionsPage() {
  const profile = useActiveProfile()
  const profileId = profile?.profile_index ?? 1
  const query = useCollections(profileId)
  const collections = query.data?.[0]?.collections_json ?? []

  return (
    <div>
      <PageHeader
        title="Collections"
        description="Folders and sources synced from the clients."
      />
      <Paragraph type="secondary">
        Collections are built in the app from addon catalogs, TMDB lists and collections, and Trakt
        lists. The hub stores and syncs the structure; the items themselves are resolved by each
        client.
      </Paragraph>
      <AsyncBoundary
        loading={query.isLoading}
        error={query.error}
        empty={!collections.length}
        emptyText="No collections for this profile. Build one in an app and it syncs here."
        onRetry={() => void query.refetch()}
        what="collections"
      >
        <Row gutter={[16, 16]}>
          {collections.map((collection) => (
            <Col xs={24} xl={12} key={collection.id}>
              <CollectionCard collection={collection} />
            </Col>
          ))}
        </Row>
      </AsyncBoundary>
    </div>
  )
}
