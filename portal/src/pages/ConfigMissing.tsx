import { Alert, Card, Typography } from 'antd'

const { Title, Paragraph, Text } = Typography

export function ConfigMissing() {
  return (
    <div className="center-screen">
      <Card style={{ maxWidth: 720 }}>
        <Title level={3}>Unitas is not configured</Title>
        <Paragraph>
          The portal started without a Supabase URL or publishable key. Set these variables on
          the container and restart it:
        </Paragraph>
        <Paragraph>
          <Text code>UNITAS_SUPABASE_URL</Text>
          <br />
          <Text code>UNITAS_SUPABASE_ANON_KEY</Text>
        </Paragraph>
        <Alert
          type="info"
          showIcon
          message="Self-hosted defaults"
          description={
            <Paragraph style={{ margin: 0 }}>
              For the bundled Docker stack, use <Text code>http://localhost:8000</Text> and the
              generated <Text code>ANON_KEY</Text> from <Text code>./nuvio credentials</Text>.
            </Paragraph>
          }
        />
      </Card>
    </div>
  )
}
