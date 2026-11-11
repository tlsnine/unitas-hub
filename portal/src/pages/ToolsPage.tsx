import {
  CloudDownloadOutlined,
  CopyOutlined,
  ImportOutlined,
  ReloadOutlined,
  SwapOutlined,
} from '@ant-design/icons'
import { Alert, Button, Card, Col, Row, Steps, Tag, Typography } from 'antd'
import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/PageHeader'

const { Paragraph, Text } = Typography

const tools = [
  {
    key: 'backup',
    title: 'Backup and restore',
    description: 'Export the account as JSON, or replace it from a backup.',
    icon: <CloudDownloadOutlined />,
    status: 'available' as const,
    to: '/backup',
  },
  {
    key: 'nuvio',
    title: 'Nuvio migration',
    description: 'Import profiles, library, progress, addons, and settings from a Nuvio account.',
    icon: <ImportOutlined />,
    status: 'pending' as const,
  },
  {
    key: 'stremio',
    title: 'Stremio migration',
    description: 'Import addons and library entries from a Stremio account.',
    icon: <ImportOutlined />,
    status: 'pending' as const,
  },
  {
    key: 'clone',
    title: 'Clone a profile',
    description: 'Copy one profile’s library, progress, and settings into another slot.',
    icon: <CopyOutlined />,
    status: 'pending' as const,
  },
  {
    key: 'simkl',
    title: 'Export to Simkl',
    description: 'Send watched history to Simkl without leaving the hub.',
    icon: <SwapOutlined />,
    status: 'pending' as const,
  },
]

export function ToolsPage() {
  return (
    <div>
      <PageHeader
        title="Migration & tools"
        description="Move an account into Unitas, or take it with you."
      />

      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message="Migration tools are being enabled in stages"
        description="Backup and restore already use the hub contract. The import tools are disabled until their server jobs and audit logging are applied."
      />

      <Row gutter={[16, 16]}>
        {tools.map((tool) => (
          <Col xs={24} md={12} key={tool.key}>
            <Card
              title={
                <span>
                  {tool.icon} {tool.title}
                </span>
              }
              extra={
                tool.status === 'available' ? (
                  <Tag color="green">Ready</Tag>
                ) : (
                  <Tag>Pending</Tag>
                )
              }
              actions={
                tool.status === 'available' && tool.to
                  ? [
                      <Link key="open" to={tool.to}>
                        <Button type="link">Open</Button>
                      </Link>,
                    ]
                  : [
                      <Button key="disabled" type="text" disabled icon={<ReloadOutlined />}>
                        Awaiting migration
                      </Button>,
                    ]
              }
            >
              <Paragraph style={{ marginBottom: 0 }}>{tool.description}</Paragraph>
            </Card>
          </Col>
        ))}
      </Row>

      <Card title="Migration sequence" style={{ marginTop: 16 }}>
        <Steps
          direction="vertical"
          size="small"
          current={1}
          items={[
            { title: 'Export or connect', description: 'Sign in to the source account or upload a backup.' },
            { title: 'Dry run', description: 'The hub reports what would be created without writing.' },
            { title: 'Apply', description: 'Writes through the same RPCs the clients use.' },
            { title: 'Verify', description: 'Compare counts and open the affected profiles.' },
          ]}
        />
        <Text type="secondary">
          Import jobs are idempotent and write an audit record. Source credentials are never
          stored.
        </Text>
      </Card>
    </div>
  )
}
