import {
  ApiOutlined,
  DeleteOutlined,
  KeyOutlined,
  LinkOutlined,
  LoadingOutlined,
  LoginOutlined,
  PlusOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons'
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  Empty,
  Form,
  Input,
  Modal,
  Row,
  Space,
  Spin,
  Tag,
  Typography,
} from 'antd'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { rpc } from '@/api/client'
import { useServiceCredentials } from '@/api/hooks'
import type { ServiceCredentialRow } from '@/api/types'
import { PageHeader } from '@/components/PageHeader'
import { errorText } from '@/lib/queryClient'
import {
  pollProviderDevice,
  saveProviderCredential,
  startProviderDevice,
  type DeviceSession,
} from '@/lib/providerAuth'
import {
  OAUTH_SERVICES,
  SERVICES,
  TRACKER_SERVICES,
  serviceDefinition,
  serviceName,
  type ServiceDefinition,
} from '@/lib/services'
import { useActiveProfile } from '@/profiles/ProfileProvider'

const { Paragraph, Text } = Typography

// The services whose apps sign in with a device code; the hub mirrors the flow.
const DEVICE_PROVIDERS = new Set(['debrid:torbox', 'debrid:premiumize'])

interface Editing {
  service: ServiceDefinition
  mode: 'add' | 'replace'
}

function StatusTag({ row }: { row?: ServiceCredentialRow }) {
  if (!row) return <Tag>Not configured</Tag>
  if (row.verified_at) return <Tag color="green">Verified</Tag>
  return <Tag color="gold">Configured</Tag>
}

function DetailLines({ row }: { row?: ServiceCredentialRow }) {
  if (!row) return null
  return (
    <div style={{ marginTop: 6 }}>
      {row.account ? (
        <div>
          <Text type="secondary">Connected as {row.account}</Text>
        </div>
      ) : null}
      <div>
        <Text type="secondary">
          {row.verified_at
            ? `Verified ${new Date(row.verified_at).toLocaleString()}`
            : `Saved ${new Date(row.updated_at).toLocaleString()}`}
        </Text>
      </div>
    </div>
  )
}

function DeviceSignInModal({
  open,
  profileId,
  service,
  onClose,
  onAuthorized,
}: {
  open: boolean
  profileId: number
  service: ServiceDefinition | null
  onClose: () => void
  onAuthorized: (account: string | null) => void
}) {
  const [session, setSession] = useState<DeviceSession | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)

  useEffect(() => {
    if (!open || !service) return
    let cancelled = false
    setSession(null)
    setError(null)
    setStarting(true)
    void startProviderDevice(profileId, service.id).then((result) => {
      if (cancelled) return
      setStarting(false)
      if (!result.ok || !result.device_code || !result.user_code) {
        setError(result.message ?? 'Could not start sign-in')
        return
      }
      setSession(result)
    })
    return () => {
      cancelled = true
    }
  }, [open, profileId, service])

  useEffect(() => {
    if (!open || !service || !session?.device_code) return
    let cancelled = false
    let finished = false
    const interval = Math.max(2, session.interval ?? 5) * 1000
    const timer = setInterval(() => {
      if (finished) return
      void pollProviderDevice(profileId, service.id, session.device_code as string).then((result) => {
        if (cancelled) return
        if (result.status === 'authorized') {
          finished = true
          onAuthorized(result.account ?? null)
          return
        }
        if (result.status === 'expired') {
          setError('The code expired. Start the sign-in again.')
          setSession(null)
        }
        if (result.status === 'error') {
          setError(result.message ?? 'Sign-in failed')
          setSession(null)
        }
      })
    }, interval)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [open, profileId, service, session, onAuthorized])

  return (
    <Modal
      open={open}
      title={service ? `Sign in to ${service.name}` : 'Device sign-in'}
      footer={<Button onClick={onClose}>Close</Button>}
      onCancel={onClose}
      destroyOnHidden
    >
      {starting ? (
        <Space>
          <Spin indicator={<LoadingOutlined spin />} />
          <Text>Starting sign-in…</Text>
        </Space>
      ) : null}
      {error ? (
        <Alert type="error" showIcon message={error} />
      ) : null}
      {session?.user_code ? (
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Paragraph style={{ marginBottom: 0 }}>
            Open{' '}
            <a href={session.complete_url ?? session.verification_url} target="_blank" rel="noreferrer">
              {session.verification_url}
            </a>{' '}
            and enter this code:
          </Paragraph>
          <Text strong style={{ fontSize: 28, letterSpacing: '0.18em' }}>
            {session.user_code}
          </Text>
          <Space>
            <Spin indicator={<LoadingOutlined spin />} />
            <Text type="secondary">Waiting for approval…</Text>
          </Space>
        </Space>
      ) : null}
    </Modal>
  )
}

export function ServicesPage() {
  const profile = useActiveProfile()
  const profileId = profile?.profile_index ?? 1
  const query = useServiceCredentials(profileId)
  const { message, modal } = App.useApp()
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState<Editing | null>(null)
  const [deviceService, setDeviceService] = useState<ServiceDefinition | null>(null)
  const [form] = Form.useForm<{ value: string }>()

  const rows = query.data ?? []
  const credentials = useMemo(() => {
    const map = new Map<string, ServiceCredentialRow>()
    for (const row of rows) {
      if (row.kind === 'credential') map.set(row.provider, row)
    }
    return map
  }, [rows])
  const trackers = useMemo(() => {
    const map = new Map<string, ServiceCredentialRow>()
    for (const row of rows) {
      if (row.kind === 'tracker') map.set(row.provider, row)
    }
    return map
  }, [rows])

  const unknownCredentials = useMemo(
    () => [...credentials.values()].filter((row) => !serviceDefinition(row.provider)),
    [credentials],
  )

  useEffect(() => {
    if (editing) {
      form.resetFields()
    }
  }, [editing, form])

  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['service-credentials', profileId] })
  }, [profileId, queryClient])

  const save = useMutation({
    mutationFn: async ({ service, value }: { service: ServiceDefinition; value: string }) => {
      const result = await saveProviderCredential(profileId, service.id, value)
      if (!result.ok) throw new Error(result.message ?? 'The provider rejected this value')
      return result
    },
    onSuccess: (result) => {
      message.success(
        result.verified
          ? `Verified${result.account ? ` as ${result.account}` : ''}. Apps pull it on the next sync.`
          : 'Saved. Apps pull it on the next sync.',
      )
      setEditing(null)
      refresh()
    },
    onError: (error) => message.error((error as Error).message),
  })

  const remove = useMutation({
    mutationFn: async (provider: string) => {
      await rpc('sync_delete_provider_credentials', {
        p_profile_id: profileId,
        p_provider: provider,
        p_origin_client_id: 'unitas-portal',
      })
    },
    onSuccess: () => {
      message.success('Credential removed')
      refresh()
    },
    onError: (error) => message.error(errorText(error)),
  })

  const disconnectTracker = useMutation({
    mutationFn: async (tracker: string) => {
      await rpc('clear_tracker_tokens', { p_profile_id: profileId, p_tracker: tracker })
    },
    onSuccess: () => {
      message.success('Tracker disconnected')
      refresh()
    },
    onError: (error) => message.error(errorText(error)),
  })

  const confirmRemove = (provider: string) => {
    modal.confirm({
      title: `Remove ${serviceName(provider)} credentials?`,
      content: 'Apps stop using the stored key on their next sync. You can add it again at any time.',
      okText: 'Remove',
      okButtonProps: { danger: true },
      onOk: () => remove.mutateAsync(provider),
    })
  }

  const onDeviceAuthorized = useCallback(
    (account: string | null) => {
      message.success(
        account
          ? `Connected as ${account}. Apps pull it on the next sync.`
          : 'Connected. Apps pull it on the next sync.',
      )
      setDeviceService(null)
      refresh()
    },
    [message, refresh],
  )

  const definition = editing?.service

  return (
    <div>
      <PageHeader
        title="Services"
        description="Third-party accounts and API keys shared with your clients."
      />

      <Alert
        type="info"
        showIcon
        icon={<SafetyCertificateOutlined />}
        style={{ marginBottom: 16 }}
        message="Keys are verified and write-only"
        description="The portal checks a pasted key against the provider, stores it for your account and profile, and never returns it. TorBox and Premiumize can sign in with a code instead. Apps receive the key over their normal sync within seconds."
      />

      <Row gutter={[16, 16]}>
        {SERVICES.map((service) => {
          const row = credentials.get(service.id)
          const deviceCapable = DEVICE_PROVIDERS.has(service.id)
          return (
            <Col xs={24} md={12} xl={8} key={service.id}>
              <Card
                title={
                  <Space>
                    <ApiOutlined />
                    {service.name}
                  </Space>
                }
                extra={<StatusTag row={row} />}
                actions={[
                  <Button
                    key="edit"
                    type="link"
                    icon={row ? <KeyOutlined /> : <PlusOutlined />}
                    onClick={() => setEditing({ service, mode: row ? 'replace' : 'add' })}
                  >
                    {row ? 'Replace key' : 'Add key'}
                  </Button>,
                  ...(deviceCapable
                    ? [
                        <Button
                          key="device"
                          type="link"
                          icon={<LoginOutlined />}
                          onClick={() => setDeviceService(service)}
                        >
                          Sign in
                        </Button>,
                      ]
                    : []),
                  ...(row
                    ? [
                        <Button
                          key="remove"
                          type="link"
                          danger
                          icon={<DeleteOutlined />}
                          onClick={() => confirmRemove(service.id)}
                        >
                          Remove
                        </Button>,
                      ]
                    : []),
                ]}
              >
                <Paragraph style={{ marginBottom: 8 }}>{service.description}</Paragraph>
                <Text type="secondary">{service.support}</Text>
                <DetailLines row={row} />
              </Card>
            </Col>
          )
        })}
      </Row>

      {unknownCredentials.length ? (
        <Card title="Other stored credentials" style={{ marginTop: 16 }}>
          {unknownCredentials.map((row) => (
            <div
              key={row.provider}
              style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0' }}
            >
              <Text strong>{row.provider}</Text>
              <Text type="secondary">not a current service id; left over from an older build</Text>
              <Button
                size="small"
                danger
                type="link"
                onClick={() => confirmRemove(row.provider)}
                style={{ marginLeft: 'auto' }}
              >
                Remove
              </Button>
            </div>
          ))}
        </Card>
      ) : null}

      <Card title="Trackers" style={{ marginTop: 16 }}>
        {TRACKER_SERVICES.map((tracker) => {
          const row = trackers.get(tracker.id)
          return (
            <div
              key={tracker.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '10px 0',
                borderTop: '1px solid rgba(255,255,255,0.06)',
              }}
            >
              <Text strong>{tracker.name}</Text>
              <Text type="secondary">
                {row ? `Connected${row.account ? ` as ${row.account}` : ''}` : 'Not connected'}
              </Text>
              {row ? (
                <Button
                  size="small"
                  danger
                  type="link"
                  style={{ marginLeft: 'auto' }}
                  loading={disconnectTracker.isPending}
                  onClick={() => disconnectTracker.mutate(tracker.id)}
                >
                  Disconnect
                </Button>
              ) : null}
            </div>
          )
        })}
        <Paragraph type="secondary" style={{ margin: '12px 0 0' }}>
          Trakt and Simkl connect through each app's sign-in; their tokens stay on the device, so
          there is nothing to store here.
        </Paragraph>
        <Space wrap style={{ marginTop: 8 }}>
          {OAUTH_SERVICES.map((service) => (
            <Tag key={service.id} icon={<LinkOutlined />}>
              {service.name}
            </Tag>
          ))}
        </Space>
      </Card>

      {!query.isLoading && !rows.length ? (
        <Card style={{ marginTop: 16 }}>
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="No service credentials have synced for this profile yet."
          />
        </Card>
      ) : null}

      <Modal
        open={Boolean(editing)}
        title={
          definition
            ? `${editing?.mode === 'add' ? 'Add' : 'Replace'} ${definition.name} ${
                definition.fieldLabel
              }`
            : 'Service credential'
        }
        okText="Save"
        confirmLoading={save.isPending}
        onCancel={() => setEditing(null)}
        onOk={() => form.submit()}
        destroyOnHidden
      >
        {definition ? (
          <Form
            form={form}
            layout="vertical"
            requiredMark={false}
            onFinish={({ value }) => save.mutate({ service: definition, value })}
          >
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 16 }}
              message="This value cannot be read back"
              description="It is stored for this account and profile, and the portal only keeps whether the provider accepted it."
            />
            <Form.Item
              name="value"
              label={definition.fieldLabel}
              rules={[{ required: true, whitespace: true, message: 'Enter the value' }]}
            >
              <Input.Password
                autoComplete="off"
                placeholder={`${definition.name} ${definition.fieldLabel}`}
              />
            </Form.Item>
            {definition.docsUrl ? (
              <Text type="secondary">
                Get it from{' '}
                <a href={definition.docsUrl} target="_blank" rel="noreferrer">
                  {new URL(definition.docsUrl).host}
                </a>
                .
              </Text>
            ) : null}
          </Form>
        ) : null}
      </Modal>

      <DeviceSignInModal
        open={Boolean(deviceService)}
        profileId={profileId}
        service={deviceService}
        onClose={() => setDeviceService(null)}
        onAuthorized={onDeviceAuthorized}
      />
    </div>
  )
}
