import { Alert, App, Button, Card, Descriptions, Space, Typography } from 'antd'
import { useSettings } from '@/api/hooks'
import { AsyncBoundary } from '@/components/AsyncBoundary'
import { PageHeader } from '@/components/PageHeader'
import { useActiveProfile } from '@/profiles/ProfileProvider'

const { Paragraph, Text } = Typography

const labels: Record<string, string> = {
  tv: 'TV',
  desktop: 'Desktop',
  mobile: 'Mobile',
}

export function SettingsPage({ platform }: { platform: 'tv' | 'desktop' | 'mobile' }) {
  const profile = useActiveProfile()
  const profileId = profile?.profile_index ?? 1
  const query = useSettings(profileId, platform)
  const row = query.data?.[0]
  const settings = (row?.settings_json ?? {}) as Record<string, unknown>
  const { message } = App.useApp()

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(settings, null, 2))
      message.success('Settings JSON copied')
    } catch {
      message.warning('Copy failed')
    }
  }

  return (
    <div>
      <PageHeader
        title={`${labels[platform] ?? platform} settings`}
        description="The settings blob the client reads for this profile."
        extra={<Button onClick={copy}>Copy JSON</Button>}
      />

      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message="Read-only settings snapshot"
        description="Editing uses the client's guarded settings write path. The form editor lands with the settings migration."
      />

      <AsyncBoundary
        loading={query.isLoading}
        error={query.error}
        empty={!row}
        emptyText={`No ${labels[platform] ?? platform} settings saved yet`}
        onRetry={() => void query.refetch()}
        what={`${labels[platform] ?? platform} settings`}
      >
        <Space direction="vertical" style={{ width: '100%' }}>
          <Descriptions bordered size="small" column={1}>
            <Descriptions.Item label="Profile">{profile?.name ?? profileId}</Descriptions.Item>
            <Descriptions.Item label="Platform">{platform}</Descriptions.Item>
            <Descriptions.Item label="Updated">
              {row?.updated_at ? new Date(row.updated_at).toLocaleString() : '—'}
            </Descriptions.Item>
            <Descriptions.Item label="Keys">{Object.keys(settings).length}</Descriptions.Item>
          </Descriptions>
          <Card title="Settings JSON">
            <Paragraph>
              <pre className="json-block">{JSON.stringify(settings, null, 2)}</pre>
            </Paragraph>
          </Card>
          <Text type="secondary">
            Unknown keys are preserved exactly as the client wrote them.
          </Text>
        </Space>
      </AsyncBoundary>
    </div>
  )
}
