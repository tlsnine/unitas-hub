import { Alert, Button, Card, Col, Row, Statistic, Tag, Typography } from 'antd'
import { useAnnouncements, useSyncOverview } from '@/api/hooks'
import { AsyncBoundary } from '@/components/AsyncBoundary'
import { PageHeader } from '@/components/PageHeader'
import { useActiveProfile } from '@/profiles/ProfileProvider'

const { Paragraph, Text } = Typography

type AlertKind = 'success' | 'info' | 'warning' | 'error'

function alertKind(kind: string | null): AlertKind {
  return kind === 'success' || kind === 'warning' || kind === 'error' ? kind : 'info'
}

export function OverviewPage() {
  const profile = useActiveProfile()
  const profileId = profile?.profile_index ?? 1
  const query = useSyncOverview(profileId)
  const announcements = useAnnouncements()
  const announcement = announcements.data?.[0]

  const countFor = (map: Record<string, number> | undefined) =>
    map?.[String(profileId)] ?? 0

  return (
    <div>
      {announcement ? (
        <Alert
          type={alertKind(announcement.kind)}
          showIcon
          style={{ marginBottom: 16 }}
          message={announcement.title}
          description={announcement.body}
          action={
            announcement.cta_url && announcement.cta_label ? (
              <Button size="small" href={announcement.cta_url} target="_blank" rel="noreferrer">
                {announcement.cta_label}
              </Button>
            ) : undefined
          }
        />
      ) : null}

      <PageHeader
        title="Overview"
        description="Synced data for the active profile."
        extra={profile ? <Tag color="gold">{profile.name}</Tag> : null}
      />

      <AsyncBoundary
        loading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        what="the sync overview"
      >
        <Row gutter={[16, 16]}>
          <Col xs={24} sm={12} lg={8}>
            <Card>
              <Statistic title="Watch progress" value={countFor(query.data?.watch_progress)} />
            </Card>
          </Col>
          <Col xs={24} sm={12} lg={8}>
            <Card>
              <Statistic title="Watched items" value={countFor(query.data?.watched_items)} />
            </Card>
          </Col>
          <Col xs={24} sm={12} lg={8}>
            <Card>
              <Statistic title="Library items" value={countFor(query.data?.library_items)} />
            </Card>
          </Col>
          <Col xs={24} sm={12} lg={8}>
            <Card>
              <Statistic title="Addons" value={countFor(query.data?.addons)} />
            </Card>
          </Col>
          <Col xs={24} sm={12} lg={8}>
            <Card>
              <Statistic title="Plugins" value={countFor(query.data?.plugins)} />
            </Card>
          </Col>
          <Col xs={24} sm={12} lg={8}>
            <Card>
              <Statistic
                title="Profiles"
                value={Object.keys(query.data?.profiles ?? {}).length}
              />
            </Card>
          </Col>
        </Row>

        <Card style={{ marginTop: 16 }}>
          <Paragraph style={{ marginBottom: 4 }}>
            This hub syncs the same account data the native clients use. Changes made in a client
            appear here after the next sync, and changes made here are picked up by the clients.
          </Paragraph>
          <Text type="secondary">
            IPTV, Sports, and tools appear once their backend migrations are applied.
          </Text>
        </Card>
      </AsyncBoundary>
    </div>
  )
}
