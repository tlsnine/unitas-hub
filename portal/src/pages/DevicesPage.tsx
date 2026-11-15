import { DisconnectOutlined, LogoutOutlined } from '@ant-design/icons'
import { App, Button, Card, Popconfirm, Space, Tag, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { rpc } from '@/api/client'
import { queryKeys, useLinkedDevices, useSessions } from '@/api/hooks'
import type { LinkedDeviceRow, SessionRow } from '@/api/types'
import { AsyncBoundary } from '@/components/AsyncBoundary'
import { DataTable } from '@/components/DataTable'
import { PageHeader } from '@/components/PageHeader'
import { humanError } from '@/lib/queryClient'

const { Text } = Typography

export function DevicesPage() {
  const query = useSessions()
  const linked = useLinkedDevices()
  const client = useQueryClient()
  const { message } = App.useApp()

  const revoke = useMutation({
    mutationFn: (sessionId: string) => rpc<boolean>('revoke_my_session', { p_session_id: sessionId }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: queryKeys.sessions })
      message.success('Session revoked')
    },
    onError: (error) => message.error(humanError(error)),
  })

  const unlink = useMutation({
    mutationFn: (deviceUserId: string) =>
      rpc<boolean>('unlink_device', { p_device_user_id: deviceUserId }),
    onSuccess: (removed) => {
      void client.invalidateQueries({ queryKey: queryKeys.linkedDevices })
      if (removed) message.success('Device unlinked')
      else message.warning('This device was already unlinked.')
    },
    onError: (error) => message.error(humanError(error)),
  })

  const columns: ColumnsType<SessionRow> = [
    {
      title: 'Device',
      dataIndex: 'device_name',
      key: 'device_name',
      render: (value: string | null, row) => (
        <div>
          <Text strong>{value || row.client_name || 'Unknown device'}</Text>
          {row.is_current ? (
            <div>
              <Tag color="green">This device</Tag>
            </div>
          ) : null}
        </div>
      ),
    },
    {
      title: 'Platform',
      dataIndex: 'platform',
      key: 'platform',
      width: 140,
      render: (value: string | null) => (value ? <Tag>{value}</Tag> : '—'),
    },
    {
      title: 'Last active',
      dataIndex: 'last_active_at',
      key: 'last_active_at',
      width: 190,
      render: (value: string) => (value ? new Date(value).toLocaleString() : '—'),
    },
    {
      title: <span className="visually-hidden">Actions</span>,
      key: 'actions',
      width: 110,
      render: (_, row) => (
        <Popconfirm
          title="Revoke this session?"
          okText="Revoke"
          okButtonProps={{ danger: true }}
          onConfirm={() => revoke.mutate(row.session_id)}
          disabled={row.is_current}
        >
          <Button
            danger
            type="text"
            icon={<LogoutOutlined />}
            disabled={row.is_current}
            loading={revoke.isPending}
            title={
              row.is_current ? 'You cannot revoke the session you are using' : 'Revoke this session'
            }
          >
            Revoke
          </Button>
        </Popconfirm>
      ),
    },
  ]

  const linkedColumns: ColumnsType<LinkedDeviceRow> = [
    {
      title: 'Device',
      dataIndex: 'device_name',
      key: 'device_name',
      render: (value: string | null) => <Text strong>{value || 'Unnamed device'}</Text>,
    },
    {
      title: 'Platform',
      dataIndex: 'platform',
      key: 'platform',
      width: 140,
      render: (value: string | null) => (value ? <Tag>{value}</Tag> : '—'),
    },
    {
      title: 'Linked',
      dataIndex: 'linked_at',
      key: 'linked_at',
      width: 190,
      render: (value: string) => (value ? new Date(value).toLocaleString() : '—'),
    },
    {
      title: <span className="visually-hidden">Actions</span>,
      key: 'actions',
      width: 120,
      render: (_, row) => (
        <Popconfirm
          title="Unlink this device?"
          description="It stops using this account's data immediately."
          okText="Unlink"
          okButtonProps={{ danger: true }}
          onConfirm={() => unlink.mutate(row.device_user_id)}
        >
          <Button danger type="text" icon={<DisconnectOutlined />} loading={unlink.isPending}>
            Unlink
          </Button>
        </Popconfirm>
      ),
    },
  ]

  return (
    <div>
      <PageHeader
        title="Devices"
        description="Signed-in sessions, and devices that use this account through a sync code."
      />

      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <Card title="Signed-in sessions">
          <AsyncBoundary
            loading={query.isLoading}
            error={query.error}
            empty={!query.data?.length}
            emptyText="No signed-in sessions"
            onRetry={() => void query.refetch()}
            what="devices"
          >
            <DataTable columns={columns} dataSource={query.data ?? []} pagination={false} />
          </AsyncBoundary>
        </Card>

        <Card
          title="Linked devices"
          extra={<Text type="secondary">Sync-code links</Text>}
        >
          <AsyncBoundary
            loading={linked.isLoading}
            error={linked.error}
            empty={!linked.data?.length}
            emptyText="No device uses this account through a sync code. Pair one from its TV sign-in screen."
            onRetry={() => void linked.refetch()}
            what="linked devices"
          >
            <DataTable columns={linkedColumns} dataSource={linked.data ?? []} pagination={false} />
          </AsyncBoundary>
        </Card>
      </Space>
    </div>
  )
}
