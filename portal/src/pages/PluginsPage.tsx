import { DeleteOutlined, PlusOutlined } from '@ant-design/icons'
import { App, Button, Form, Input, Modal, Popconfirm, Switch, Tag, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { rpc } from '@/api/client'
import { queryKeys, usePlugins } from '@/api/hooks'
import type { PluginRow } from '@/api/types'
import { AsyncBoundary } from '@/components/AsyncBoundary'
import { DataTable } from '@/components/DataTable'
import { PageHeader } from '@/components/PageHeader'
import { humanError } from '@/lib/queryClient'
import { safeRandomUUID } from '@/lib/uuid'
import { useActiveProfile } from '@/profiles/ProfileProvider'

const { Text } = Typography

interface PluginForm {
  url: string
  name?: string
  repo_type?: string
}

async function pushPlugins(profileId: number, rows: PluginRow[]) {
  await rpc('sync_push_plugins', {
    p_profile_id: profileId,
    p_plugins: rows.map((row, index) => ({
      url: row.url,
      name: row.name,
      enabled: row.enabled,
      sort_order: index,
      repo_type: row.repo_type,
    })),
  })
}

export function PluginsPage() {
  const profile = useActiveProfile()
  const profileId = profile?.profile_index ?? 1
  const query = usePlugins(profileId)
  const client = useQueryClient()
  const { message } = App.useApp()
  const [open, setOpen] = useState(false)
  const [form] = Form.useForm<PluginForm>()

  const save = useMutation({
    mutationFn: async (rows: PluginRow[]) => pushPlugins(profileId, rows),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: queryKeys.plugins(profileId) })
      void client.invalidateQueries({ queryKey: queryKeys.overview(profileId) })
    },
    onError: (error) => message.error(humanError(error)),
  })

  const rows = query.data ?? []

  const columns: ColumnsType<PluginRow> = [
    {
      title: 'Name',
      dataIndex: 'name',
      key: 'name',
      render: (value: string | null, row) => (
        <div>
          <Text strong>{value || 'Unnamed plugin'}</Text>
          <div>
            <Text type="secondary" ellipsis style={{ maxWidth: 420, display: 'inline-block' }}>
              {row.url}
            </Text>
          </div>
        </div>
      ),
    },
    {
      title: 'Type',
      dataIndex: 'repo_type',
      key: 'repo_type',
      width: 140,
      render: (value: string | null) => (value ? <Tag>{value}</Tag> : <Text type="secondary">—</Text>),
    },
    {
      title: 'Enabled',
      dataIndex: 'enabled',
      key: 'enabled',
      width: 110,
      render: (enabled: boolean, row) => (
        <Switch
          aria-label={`Enable ${row.name || 'plugin'}`}
          checked={enabled}
          onChange={(next) =>
            save.mutate(rows.map((item) => (item.id === row.id ? { ...item, enabled: next } : item)))
          }
        />
      ),
    },
    {
      title: <span className="visually-hidden">Actions</span>,
      key: 'actions',
      width: 72,
      render: (_, row) => (
        <Popconfirm
          title="Remove this plugin?"
          okText="Remove"
          okButtonProps={{ danger: true }}
          onConfirm={() => save.mutate(rows.filter((item) => item.id !== row.id))}
        >
          <Button danger type="text" icon={<DeleteOutlined />} aria-label="Remove plugin" />
        </Popconfirm>
      ),
    },
  ]

  return (
    <div>
      <PageHeader
        title="Plugins"
        description="Client plugins synced to the account."
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setOpen(true)}>
            Add plugin
          </Button>
        }
      />
      <AsyncBoundary
        loading={query.isLoading}
        error={query.error}
        empty={!rows.length}
        emptyText="No plugins yet. Add one above."
        onRetry={() => void query.refetch()}
        what="plugins"
      >
        <DataTable columns={columns} dataSource={rows} pagination={false} />
      </AsyncBoundary>

      <Modal
        title="Add plugin"
        open={open}
        onCancel={() => setOpen(false)}
        okText="Add"
        confirmLoading={save.isPending}
        onOk={() => {
          void form.validateFields().then((values) => {
            save.mutate(
              [
                ...rows,
                {
                  id: safeRandomUUID(),
                  url: values.url.trim(),
                  name: values.name?.trim() || null,
                  enabled: true,
                  sort_order: rows.length,
                  repo_type: values.repo_type?.trim() || null,
                  profile_id: profileId,
                },
              ],
              {
                onSuccess: () => {
                  setOpen(false)
                  form.resetFields()
                  message.success('Plugin added')
                },
              },
            )
          })
        }}
      >
        <Form form={form} layout="vertical">
          <Form.Item
            name="url"
            label="Plugin URL"
            rules={[
              { required: true, message: 'Enter the plugin URL' },
              { type: 'url', message: 'Enter a valid URL' },
            ]}
          >
            <Input placeholder="https://example.com/plugin.js" />
          </Form.Item>
          <Form.Item name="name" label="Name">
            <Input placeholder="Optional display name" />
          </Form.Item>
          <Form.Item name="repo_type" label="Repository type">
            <Input placeholder="Optional" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  )
}
