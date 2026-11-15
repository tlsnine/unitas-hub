import { CheckCircleOutlined, LinkOutlined } from '@ant-design/icons'
import { Alert, App, Button, Card, Form, Input, Result, Select, Space, Typography } from 'antd'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { rpc } from '@/api/client'
import { PageHeader } from '@/components/PageHeader'
import { humanError } from '@/lib/queryClient'
import { safeRandomUUID } from '@/lib/uuid'

const { Text } = Typography

type SourceType = 'xtream' | 'm3u_url' | 'stalker'

interface PairForm {
  code: string
  name: string
  source_type: SourceType
  base_url?: string
  url?: string
  username?: string
  password?: string
  mac?: string
  epg_url?: string
}

export function PairPage() {
  const [params] = useSearchParams()
  const initialCode = (params.get('code') ?? '').toUpperCase()
  const [code, setCode] = useState(initialCode)
  const [form] = Form.useForm<PairForm>()
  const { message } = App.useApp()
  const [submitted, setSubmitted] = useState<string | null>(null)
  const sourceType = Form.useWatch('source_type', form) ?? 'xtream'

  const submit = useMutation({
    mutationFn: async (values: PairForm) => {
      const baseUrl = values.base_url?.trim() || null
      const url = values.url?.trim() || null
      const payload = {
        playlist_key: safeRandomUUID(),
        source_type: values.source_type,
        name: values.name.trim(),
        enabled: true,
        sort_order: 0,
        base_url: values.source_type === 'm3u_url' ? url : baseUrl,
        username: values.source_type === 'xtream' ? values.username?.trim() || null : null,
        password: values.source_type === 'xtream' ? values.password?.trim() || null : null,
        epg_url: values.epg_url?.trim() || null,
        url: values.source_type === 'm3u_url' ? url : null,
        portal_url: values.source_type === 'stalker' ? baseUrl : null,
        mac_address: values.source_type === 'stalker' ? values.mac?.trim() || null : null,
        dns_provider: 'system',
        auto_refresh_hours: 24,
        content_types: ['live', 'movies', 'series'],
        category_selections: null,
        user_agent: null,
        backup_urls: [],
        send_device_id: true,
      }
      await rpc('submit_iptv_pairing', {
        p_code: values.code.trim().toUpperCase(),
        p_playlist: payload,
      })
      return values.code.trim().toUpperCase()
    },
    onSuccess: (submittedCode) => setSubmitted(submittedCode),
    onError: (error) => message.error(humanError(error)),
  })

  if (submitted) {
    return (
      <div>
        <PageHeader title="Pair a device" description="Send an IPTV playlist to a TV." />
        <Result
          status="success"
          icon={<CheckCircleOutlined />}
          title="Playlist sent"
          subTitle={`The TV with code ${submitted} will import it on its next poll.`}
          extra={
            <Button
              type="primary"
              onClick={() => {
                setSubmitted(null)
                form.resetFields()
              }}
            >
              Pair another device
            </Button>
          }
        />
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        title="Pair a device"
        description="Enter the code shown on the TV and send it a playlist."
      />

      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message="Pairing happens before the TV signs in"
        description="The code is short-lived. The TV receives the playlist once, then the code is consumed."
      />

      <Card style={{ maxWidth: 720 }}>
        <Form
          form={form}
          layout="vertical"
          requiredMark={false}
          initialValues={{ code: initialCode, source_type: 'xtream' }}
          onFinish={(values) => submit.mutate(values)}
        >
          <Form.Item
            name="code"
            label="Device code"
            rules={[{ required: true, min: 4, max: 12, message: 'Enter the code shown on the TV' }]}
          >
            <Input
              prefix={<LinkOutlined />}
              placeholder="AB12CD"
              style={{ textTransform: 'uppercase', letterSpacing: '0.16em' }}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
            />
          </Form.Item>

          <Form.Item name="name" label="Playlist name" rules={[{ required: true, max: 80 }]}>
            <Input placeholder="Living room provider" />
          </Form.Item>

          <Form.Item name="source_type" label="Source type" rules={[{ required: true }]}>
            <Select
              options={[
                { value: 'xtream', label: 'Xtream Codes' },
                { value: 'm3u_url', label: 'M3U URL' },
                { value: 'stalker', label: 'Stalker portal' },
              ]}
            />
          </Form.Item>

          {sourceType === 'm3u_url' ? (
            <Form.Item
              name="url"
              label="M3U URL"
              rules={[{ required: true, type: 'url', message: 'Enter the playlist URL' }]}
            >
              <Input placeholder="https://provider.example.com/playlist.m3u" />
            </Form.Item>
          ) : (
            <Form.Item
              name="base_url"
              label={sourceType === 'stalker' ? 'Portal URL' : 'Server URL'}
              rules={[
                {
                  required: true,
                  type: 'url',
                  message: `Enter the ${sourceType === 'stalker' ? 'portal' : 'server'} URL`,
                },
              ]}
            >
              <Input placeholder="http://provider.example.com:8080" />
            </Form.Item>
          )}

          {sourceType === 'xtream' ? (
            <>
              <Form.Item name="username" label="Username" rules={[{ required: true }]}>
                <Input autoComplete="off" />
              </Form.Item>
              <Form.Item name="password" label="Password" rules={[{ required: true }]}>
                <Input.Password autoComplete="new-password" />
              </Form.Item>
            </>
          ) : null}

          {sourceType === 'stalker' ? (
            <Form.Item name="mac" label="MAC address" rules={[{ required: true }]}>
              <Input placeholder="00:1A:79:00:00:00" />
            </Form.Item>
          ) : null}

          <Form.Item name="epg_url" label="EPG URL" rules={[{ type: 'url', warningOnly: true }]}>
            <Input placeholder="Optional XMLTV guide URL" />
          </Form.Item>

          <Space>
            <Button type="primary" htmlType="submit" loading={submit.isPending}>
              Send to device {code ? `(${code})` : ''}
            </Button>
            <Text type="secondary">Credentials are sent once and never shown in the portal.</Text>
          </Space>
        </Form>
      </Card>
    </div>
  )
}
