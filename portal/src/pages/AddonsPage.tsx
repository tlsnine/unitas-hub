import { DeleteOutlined, PlusOutlined } from '@ant-design/icons'
import { App, Button, Form, Input, Modal, Popconfirm, Space, Switch, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { rpc } from '@/api/client'
import { queryKeys, useAddons } from '@/api/hooks'
import type { AddonRow } from '@/api/types'
import { AsyncBoundary } from '@/components/AsyncBoundary'
import { DataTable } from '@/components/DataTable'
import { PageHeader } from '@/components/PageHeader'
import { humanError } from '@/lib/queryClient'
import { safeRandomUUID } from '@/lib/uuid'
import { useActiveProfile } from '@/profiles/ProfileProvider'

const { Text } = Typography

interface AddonForm {
  url: string
  name?: string
}

async function pushAddons(profileId: number, rows: AddonRow[]) {
  await rpc('sync_push_addons', {
    p_profile_id: profileId,
    p_addons: rows.map((row, index) => ({
      url: row.url,
      name: row.name,
      enabled: row.enabled,
      sort_order: index,
    })),
  })
}

export function AddonsPage() {
  const profile = useActiveProfile()
  const profileId = profile?.profile_index ?? 1
  const query = useAddons(profileId)
  const client = useQueryClient()
  const { message } = App.useApp()
  const [open, setOpen] = useState(false)
  const [form] = Form.useForm<AddonForm>()

  const save = useMutation({
    mutationFn: async (rows: AddonRow[]) => pushAddons(profileId, rows),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: queryKeys.addons(profileId) })
      void client.invalidateQueries({ queryKey: queryKeys.overview(profileId) })
    },
    onError: (error) => message.error(humanError(error)),
  })

  const rows = query.data ?? []

  const columns: ColumnsType<AddonRow> = [
    {
      title: 'Name',
      dataIndex: 'name',
      key: 'name',
      render: (value: string | null, row) => (
        <div>
          <Text strong>{value || 'Unnamed addon'}</Text>
          <div>
            <Text type="secondary" ellipsis style={{ maxWidth: 420, display: 'inline-block' }}>
              {row.url}
            </Text>
          </div>
        </div>
      ),
    },
    {
      title: 'Enabled',
      dataIndex: 'enabled',
      key: 'enabled',
      width: 110,
      render: (enabled: boolean, row) => (
        <Switch
          aria-label={`Enable ${row.name || 'addon'}`}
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
          title="Remove this addon?"
          description="Clients receive the removal on their next sync."
          okText="Remove"
          okButtonProps={{ danger: true }}
          onConfirm={() => save.mutate(rows.filter((item) => item.id !== row.id))}
        >
          <Button danger type="text" icon={<DeleteOutlined />} aria-label="Remove addon" />
        </Popconfirm>
      ),
    },
  ]

  return (
    <div>
      <PageHeader
        title="Addons"
        description="Stremio-compatible addon sources synced to every device."
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setOpen(true)}>
            Add addon
          </Button>
        }
      />
      <AsyncBoundary
        loading={query.isLoading}
        error={query.error}
        empty={!rows.length}
        emptyText="No addons yet. Add one above."
        onRetry={() => void query.refetch()}
        what="addons"
      >
        <DataTable columns={columns} dataSource={rows} pagination={false} />
      </AsyncBoundary>

      <Modal
        title="Add addon"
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
                  profile_id: profileId,
                },
              ],
              {
                onSuccess: () => {
                  setOpen(false)
                  form.resetFields()
                  message.success('Addon added')
                },
              },
            )
          })
        }}
      >
        <Form form={form} layout="vertical">
          <Form.Item
            name="url"
            label="Manifest URL"
            rules={[
              { required: true, message: 'Enter the addon manifest URL' },
              { type: 'url', message: 'Enter a valid URL' },
            ]}
          >
            <Input placeholder="https://example.com/manifest.json" />
          </Form.Item>
          <Form.Item name="name" label="Name">
            <Input placeholder="Optional display name" />
          </Form.Item>
        </Form>
        <Space>
          <Text type="secondary">The hub stores the URL; clients fetch the manifest themselves.</Text>
        </Space>
      </Modal>
    </div>
  )
}
