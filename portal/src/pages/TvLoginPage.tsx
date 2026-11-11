import { CheckCircleOutlined, QrcodeOutlined } from '@ant-design/icons'
import { Alert, App, Button, Card, Descriptions, Form, Input, Result, Space, Typography } from 'antd'
import { useState } from 'react'
import { rpc } from '@/api/client'
import { PageHeader } from '@/components/PageHeader'
import { errorText } from '@/lib/queryClient'

const { Paragraph, Text } = Typography

interface DeviceSession {
  success: boolean
  message: string
  user_code: string
  device_name: string | null
  device_type: string | null
  expires_at: string | null
}

interface ApprovalResult {
  success: boolean
  message: string
  device_name: string | null
  device_type: string | null
}

export function TvLoginPage() {
  const { message } = App.useApp()
  const [form] = Form.useForm<{ code: string }>()
  const [session, setSession] = useState<DeviceSession | null>(null)
  const [approved, setApproved] = useState<ApprovalResult | null>(null)
  const [busy, setBusy] = useState(false)

  const lookup = async ({ code }: { code: string }) => {
    setBusy(true)
    setApproved(null)
    setSession(null)
    try {
      const rows = await rpc<DeviceSession[]>('get_device_login_session', {
        p_user_code: code.trim().toUpperCase(),
      })
      const row = rows[0]
      if (!row?.success) {
        message.error(row?.message || 'Code not found or expired')
        return
      }
      setSession(row)
    } catch (error) {
      message.error(errorText(error))
    } finally {
      setBusy(false)
    }
  }

  const approve = async () => {
    if (!session) return
    setBusy(true)
    try {
      const rows = await rpc<ApprovalResult[]>('approve_device_login_session', {
        p_user_code: session.user_code,
      })
      const row = rows[0]
      if (!row?.success) {
        message.error(row?.message || 'Could not approve this device')
        return
      }
      setApproved(row)
      setSession(null)
      form.resetFields()
    } catch (error) {
      message.error(errorText(error))
    } finally {
      setBusy(false)
    }
  }

  if (approved) {
    return (
      <div>
        <PageHeader title="TV sign-in" description="Approve a device that is signing in to Unitas." />
        <Result
          status="success"
          icon={<CheckCircleOutlined />}
          title="Device approved"
          subTitle={`${approved.device_name || 'The device'} can finish signing in.`}
          extra={
            <Button
              type="primary"
              onClick={() => {
                setApproved(null)
                setSession(null)
              }}
            >
              Approve another device
            </Button>
          }
        />
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        title="TV sign-in"
        description="Enter the code shown on the TV or streaming device."
      />

      <Card style={{ maxWidth: 640 }}>
        <Paragraph>
          On the device, choose <Text strong>Sign in with a code</Text>. Enter the code here to
          link it to your account.
        </Paragraph>

        <Form form={form} layout="inline" onFinish={(values) => void lookup(values)}>
          <Form.Item
            name="code"
            rules={[{ required: true, min: 4, message: 'Enter the code shown on the device' }]}
          >
            <Input
              prefix={<QrcodeOutlined />}
              placeholder="AB12CD"
              maxLength={12}
              style={{ width: 220, textTransform: 'uppercase', letterSpacing: '0.16em' }}
            />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={busy}>
            Look up
          </Button>
        </Form>

        {session ? (
          <>
            <Alert
              type="info"
              showIcon
              style={{ marginTop: 20 }}
              message="Confirm this is your device"
              description="Approving signs the device in as you. Only approve a device you control."
            />
            <Descriptions bordered size="small" column={1} style={{ marginTop: 16 }}>
              <Descriptions.Item label="Code">{session.user_code}</Descriptions.Item>
              <Descriptions.Item label="Device">{session.device_name || 'Unknown'}</Descriptions.Item>
              <Descriptions.Item label="Type">{session.device_type || 'Unknown'}</Descriptions.Item>
              <Descriptions.Item label="Expires">
                {session.expires_at ? new Date(session.expires_at).toLocaleString() : '—'}
              </Descriptions.Item>
            </Descriptions>
            <Space style={{ marginTop: 16 }}>
              <Button type="primary" loading={busy} onClick={() => void approve()}>
                Approve device
              </Button>
              <Button
                onClick={() => {
                  setSession(null)
                  form.resetFields()
                }}
              >
                Cancel
              </Button>
            </Space>
          </>
        ) : null}
      </Card>
    </div>
  )
}
