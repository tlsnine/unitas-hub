import { DeleteOutlined, EditOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons'
import {
  Alert,
  App,
  Button,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
  Switch,
  Tag,
  Typography,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useState } from 'react'
import { useIptvPlaylists, usePushIptvPlaylists } from '@/api/hooks'
import type { IptvPlaylist, IptvPushResult } from '@/api/types'
import { AsyncBoundary } from '@/components/AsyncBoundary'
import { CopyField } from '@/components/CopyField'
import { DataTable } from '@/components/DataTable'
import { PageHeader } from '@/components/PageHeader'
import { runtimeConfig } from '@/config/runtime'
import { errorText } from '@/lib/queryClient'
import { safeRandomUUID } from '@/lib/uuid'
import { useActiveProfile } from '@/profiles/ProfileProvider'

const { Paragraph, Text } = Typography

type SourceType = IptvPlaylist['source_type']

interface PlaylistForm {
  name: string
  source_type: SourceType
  base_url?: string
  url?: string
  username?: string
  password?: string
  mac?: string
  epg_url?: string
  enabled: boolean
  auto_refresh_hours?: number
}

function endpointOf(row: IptvPlaylist): string {
  return row.url || row.portal_url || row.base_url || row.file_name || '—'
}

function typeLabel(value: SourceType): string {
  switch (value) {
    case 'm3u_url':
      return 'M3U URL'
    case 'm3u_file':
      return 'M3U file'
    case 'stalker':
      return 'Stalker'
    default:
      return 'Xtream'
  }
}

export function IPTVPage() {
  const profile = useActiveProfile()
  const profileId = profile?.profile_index ?? 1
  const query = useIptvPlaylists(profileId)
  const push = usePushIptvPlaylists(profileId)
  const { message } = App.useApp()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<IptvPlaylist | null>(null)
  const [form] = Form.useForm<PlaylistForm>()
  const sourceType = Form.useWatch('source_type', form) ?? 'xtream'
  const state = query.data

  const handleResult = (result: IptvPushResult) => {
    if (result.status === 'ok') {
      message.success(result.deduped ? 'Already up to date' : 'Playlists saved')
      setOpen(false)
      setEditing(null)
      return
    }
    if (result.status === 'conflict' || result.status === 'stale_generation') {
      message.warning('Playlists changed on another device. Reloaded the latest revision.')
      setOpen(false)
      setEditing(null)
      void query.refetch()
      return
    }
    message.error(result.message || 'The server rejected the playlist update')
  }

  const submit = async (values: PlaylistForm) => {
    if (!state) return
    const existing = editing
    const type = values.source_type
    const baseUrl = values.base_url?.trim() || null
    const url = values.url?.trim() || null
    const row: IptvPlaylist = {
      ...existing,
      playlist_key: existing?.playlist_key ?? safeRandomUUID(),
      source_type: type,
      name: values.name.trim(),
      enabled: values.enabled,
      sort_order: existing?.sort_order ?? state.playlists.length,
      base_url: type === 'xtream' || type === 'stalker' ? baseUrl : url,
      username: type === 'xtream' ? values.username?.trim() || null : null,
      password: type === 'xtream' ? values.password?.trim() || existing?.password || null : null,
      epg_url: values.epg_url?.trim() || null,
      url: type === 'm3u_url' ? url : null,
      file_name: null,
      portal_url: type === 'stalker' ? baseUrl : null,
      mac_address: type === 'stalker' ? values.mac?.trim() || existing?.mac_address || null : null,
      dns_provider: existing?.dns_provider ?? 'system',
      auto_refresh_hours: values.auto_refresh_hours ?? existing?.auto_refresh_hours ?? 24,
      content_types: existing?.content_types ?? ['live', 'movies', 'series'],
      category_selections: existing?.category_selections ?? null,
      user_agent: existing?.user_agent ?? null,
      backup_urls: existing?.backup_urls ?? [],
      profile_id: profileId,
      stalker_username: existing?.stalker_username ?? null,
      stalker_password: existing?.stalker_password ?? null,
      serial_number: existing?.serial_number ?? null,
      device_id: existing?.device_id ?? null,
      send_device_id: existing?.send_device_id ?? true,
      device_id2: existing?.device_id2 ?? null,
      signature: existing?.signature ?? null,
      stb_model: existing?.stb_model ?? null,
      hw_version: existing?.hw_version ?? null,
    }

    const next = existing
      ? state.playlists.map((item) =>
          item.playlist_key === existing.playlist_key ? row : item,
        )
      : [...state.playlists, row]

    push.mutate(
      { state, playlists: next, deleteAll: next.length === 0 },
      { onSuccess: handleResult, onError: (error) => message.error(errorText(error)) },
    )
  }

  const remove = (row: IptvPlaylist) => {
    if (!state) return
    const next = state.playlists.filter((item) => item.playlist_key !== row.playlist_key)
    push.mutate(
      { state, playlists: next, deleteAll: next.length === 0 },
      { onSuccess: handleResult, onError: (error) => message.error(errorText(error)) },
    )
  }

  const toggle = (row: IptvPlaylist, enabled: boolean) => {
    if (!state) return
    const next = state.playlists.map((item) =>
      item.playlist_key === row.playlist_key ? { ...item, enabled } : item,
    )
    push.mutate(
      { state, playlists: next },
      { onSuccess: handleResult, onError: (error) => message.error(errorText(error)) },
    )
  }

  const columns: ColumnsType<IptvPlaylist> = [
    {
      title: 'Playlist',
      dataIndex: 'name',
      key: 'name',
      render: (value: string | null, row) => (
        <div>
          <Text strong>{value || 'Untitled playlist'}</Text>
          <div>
            <Text type="secondary" ellipsis style={{ maxWidth: 420, display: 'inline-block' }}>
              {endpointOf(row)}
            </Text>
          </div>
        </div>
      ),
    },
    {
      title: 'Type',
      dataIndex: 'source_type',
      key: 'source_type',
      width: 120,
      render: (value: SourceType) => <Tag>{typeLabel(value)}</Tag>,
    },
    {
      title: 'EPG',
      dataIndex: 'epg_url',
      key: 'epg_url',
      render: (value: string | null) =>
        value ? (
          <Text ellipsis style={{ maxWidth: 280 }}>
            {value}
          </Text>
        ) : (
          <Text type="secondary">—</Text>
        ),
    },
    {
      title: 'Enabled',
      dataIndex: 'enabled',
      key: 'enabled',
      width: 100,
      render: (value: boolean, row) => (
        <Switch checked={value} onChange={(next) => toggle(row, next)} loading={push.isPending} />
      ),
    },
    {
      title: '',
      key: 'actions',
      width: 110,
      render: (_, row) => (
        <Space size={0}>
          <Button
            type="text"
            icon={<EditOutlined />}
            aria-label="Edit playlist"
            onClick={() => {
              setEditing(row)
              form.setFieldsValue({
                name: row.name ?? '',
                source_type: row.source_type,
                base_url: row.base_url ?? row.portal_url ?? undefined,
                url: row.url ?? undefined,
                username: row.username ?? undefined,
                password: undefined,
                mac: undefined,
                epg_url: row.epg_url ?? undefined,
                enabled: row.enabled,
                auto_refresh_hours: row.auto_refresh_hours,
              })
              setOpen(true)
            }}
          />
          <Popconfirm
            title="Remove this playlist?"
            description="Every device receives the removal on its next sync."
            okText="Remove"
            okButtonProps={{ danger: true }}
            onConfirm={() => remove(row)}
          >
            <Button danger type="text" icon={<DeleteOutlined />} aria-label="Remove playlist" />
          </Popconfirm>
        </Space>
      ),
    },
  ]

  return (
    <div>
      <PageHeader
        title="IPTV playlists"
        description="M3U, Xtream, and Stalker sources synced per profile."
        extra={
          <Space wrap>
            <Button icon={<ReloadOutlined />} onClick={() => void query.refetch()}>
              Refresh
            </Button>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => {
                setEditing(null)
                form.resetFields()
                form.setFieldsValue({
                  source_type: 'xtream',
                  enabled: true,
                  auto_refresh_hours: 24,
                })
                setOpen(true)
              }}
            >
              Add playlist
            </Button>
          </Space>
        }
      />

      {state ? (
        <Space style={{ marginBottom: 16 }} wrap>
          <Tag color="gold">revision {state.revision}</Tag>
          <Tag>generation {state.generation}</Tag>
          <Tag>{state.playlists.length} playlists</Tag>
        </Space>
      ) : null}

      {runtimeConfig.iptvBaseUrl ? (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message="Aggregated feed"
          description={<CopyField value={runtimeConfig.iptvBaseUrl} label="IPTV feed base URL" />}
        />
      ) : null}

      <AsyncBoundary
        loading={query.isLoading}
        error={query.error}
        empty={!state?.playlists.length}
        emptyText="No IPTV playlists for this profile"
        emptyExtra={
          <Button type="primary" onClick={() => setOpen(true)}>
            Add your first playlist
          </Button>
        }
        onRetry={() => void query.refetch()}
        what="IPTV playlists"
      >
        <DataTable columns={columns} dataSource={state?.playlists ?? []} pagination={false} />
      </AsyncBoundary>

      <Paragraph type="secondary" style={{ marginTop: 16 }}>
        Provider credentials are stored for the owning account only. The table never renders them,
        and editing leaves the saved password or MAC unchanged unless you enter a new value.
      </Paragraph>

      <Modal
        title={editing ? 'Edit playlist' : 'Add playlist'}
        open={open}
        onCancel={() => {
          setOpen(false)
          setEditing(null)
        }}
        okText={editing ? 'Save' : 'Add'}
        confirmLoading={push.isPending}
        onOk={() => void form.validateFields().then((values) => submit(values))}
        width={640}
      >
        <Form form={form} layout="vertical" requiredMark={false}>
          <Form.Item name="name" label="Name" rules={[{ required: true, max: 80 }]}>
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
              <Form.Item
                name="username"
                label="Username"
                rules={[{ required: !editing, message: 'Enter the Xtream username' }]}
              >
                <Input autoComplete="off" />
              </Form.Item>
              <Form.Item
                name="password"
                label="Password"
                rules={[{ required: !editing, message: 'Enter the Xtream password' }]}
                extra={editing ? 'Leave blank to keep the saved password.' : undefined}
              >
                <Input.Password autoComplete="new-password" />
              </Form.Item>
            </>
          ) : null}

          {sourceType === 'stalker' ? (
            <Form.Item
              name="mac"
              label="MAC address"
              rules={[{ required: !editing, message: 'Enter the Stalker MAC address' }]}
              extra={editing ? 'Leave blank to keep the saved MAC address.' : undefined}
            >
              <Input placeholder="00:1A:79:00:00:00" />
            </Form.Item>
          ) : null}

          <Form.Item name="epg_url" label="EPG URL" rules={[{ type: 'url', warningOnly: true }]}>
            <Input placeholder="Optional XMLTV guide URL" />
          </Form.Item>
          <Form.Item name="auto_refresh_hours" label="Refresh every (hours)">
            <InputNumber min={0} max={168} style={{ width: 160 }} />
          </Form.Item>
          <Form.Item name="enabled" label="Enabled" valuePropName="checked">
            <Switch />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  )
}
