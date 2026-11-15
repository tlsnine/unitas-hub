import { Alert, Typography } from 'antd'

const { Paragraph, Text } = Typography

export function BackendNotReady({ detail }: { detail?: string }) {
  return (
    <Alert
      type="warning"
      showIcon
      message="This part of the portal is not available on this hub yet"
      description={
        <div>
          <Paragraph style={{ marginBottom: 8 }}>
            The portal is ready, but this hub is missing a required database update. Ask whoever
            runs this hub to apply the pending Unitas updates, then reload this page.
          </Paragraph>
          {detail ? <Text code>{detail}</Text> : null}
        </div>
      }
    />
  )
}
