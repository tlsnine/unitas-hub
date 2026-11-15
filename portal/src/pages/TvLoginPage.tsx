import { CheckCircleOutlined, QrcodeOutlined } from '@ant-design/icons'
import { Alert, App, Button, Card, Descriptions, Form, Input, Result, Space, Typography } from 'antd'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { rpc } from '@/api/client'
import { PageHeader } from '@/components/PageHeader'
import { humanError } from '@/lib/queryClient'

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

// The TV's QR link carries the short user_code; the server normalises too, so
// this only keeps the field readable and the request tidy.
function normalizeCode(value: string | null | undefined): string {
  return (value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
}

export function TvLoginPage() {
  const { message } = App.useApp()
  const [params, setParams] = useSearchParams()
  const scannedCode = normalizeCode(params.get('code'))
  const [form] = Form.useForm<{ code: string }>()
  const [session, setSession] = useState<DeviceSession | null>(null)
  const [approved, setApproved] = useState<ApprovalResult | null>(null)
  const [busy, setBusy] = useState(false)
  const autoLookup = useRef(false)

  const lookup = useCallback(
    async ({ code }: { code: string }) => {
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
        message.error(humanError(error))
      } finally {
        setBusy(false)
      }
    },
    [message],
  )

  // A scanned QR lands here with ?code=; look it up once, without an extra tap.
  useEffect(() => {
    if (autoLookup.current || !scannedCode) return
    autoLookup.current = true
    form.setFieldsValue({ code: scannedCode })
    void lookup({ code: scannedCode })
  }, [form, lookup, scannedCode])

  const clearScannedCode = () => {
    if (!params.has('code')) return
    const next = new URLSearchParams(params)
    next.delete('code')
    setParams(next, { replace: true })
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
      clearScannedCode()
    } catch (error) {
      message.error(humanError(error))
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
                clearScannedCode()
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
          On the device, choose <Text strong>Sign in with a code</Text>, or scan the QR it shows
          with your phone. Enter the code here to link it to your account.
        </Paragraph>

        <Form form={form} layout="inline" onFinish={(values) => void lookup(values)}>
          <Form.Item
            name="code"
            label="Device code"
            rules={[{ required: true, min: 4, message: 'Enter the code shown on the device' }]}
          >
            <Input
              prefix={<QrcodeOutlined />}
              placeholder="AB12CD"
              maxLength={12}
              style={{ width: 220, textTransform: 'uppercase', letterSpacing: '0.16em' }}
              onChange={(event) => form.setFieldValue('code', normalizeCode(event.target.value))}
            />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={busy}>
            Find device
          </Button>
        </Form>

        {session ? (
          <>
            <Alert
              type="info"
              showIcon
              style={{ marginTop: 20 }}
              message={scannedCode ? 'Scanned from a TV' : 'Confirm this is your device'}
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
                  clearScannedCode()
                }}
              >
                Cancel sign-in
              </Button>
            </Space>
          </>
        ) : null}
      </Card>
    </div>
  )
}
