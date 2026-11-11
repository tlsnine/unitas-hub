import { Alert, Typography } from 'antd'

const { Paragraph, Text } = Typography

export function BackendNotReady({ what, detail }: { what: string; detail?: string }) {
  return (
    <Alert
      type="warning"
      showIcon
      message={`${what} is not available on this hub yet`}
      description={
        <div>
          <Paragraph style={{ marginBottom: 8 }}>
            The portal is ready, but the database RPC for this surface has not been applied to
            this deployment. Run the pending Unitas migrations, then reload this page.
          </Paragraph>
          {detail ? <Text code>{detail}</Text> : null}
        </div>
      }
    />
  )
}
