import {
  CloudDownloadOutlined,
  CopyOutlined,
  SwapOutlined,
} from '@ant-design/icons'
import { Alert, App, Button, Card, Checkbox, Col, Form, Modal, Row, Select, Typography } from 'antd'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { rpc } from '@/api/client'
import { PageHeader } from '@/components/PageHeader'
import { humanError } from '@/lib/queryClient'
import { useProfileContext } from '@/profiles/ProfileProvider'

const { Paragraph, Text } = Typography

interface CloneValues {
  source: number
  target: number
  library: boolean
  progress: boolean
  watched: boolean
  collections: boolean
  addons: boolean
  plugins: boolean
  settings: boolean
}

export function ToolsPage() {
  const { profiles } = useProfileContext()
  const { message } = App.useApp()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [form] = Form.useForm<CloneValues>()

  const openClone = () => {
    const source = profiles[0]?.profile_index ?? 1
    const target = profiles[1]?.profile_index ?? 2
    form.setFieldsValue({
      source,
      target,
      library: true,
      progress: true,
      watched: true,
      collections: true,
      addons: true,
      plugins: true,
      settings: false,
    })
    setOpen(true)
  }

  const clone = async () => {
    let values: CloneValues
    try {
      values = await form.validateFields()
    } catch {
      return
    }
    if (values.source === values.target) {
      message.error('Choose two different profiles')
      return
    }
    setBusy(true)
    try {
      const counts = await rpc<Record<string, number>>('sync_clone_profile', {
        p_source_profile_id: values.source,
        p_target_profile_id: values.target,
        p_copy_library: values.library,
        p_copy_progress: values.progress,
        p_copy_watched: values.watched,
        p_copy_collections: values.collections,
        p_copy_addons: values.addons,
        p_copy_plugins: values.plugins,
        p_origin_client_id: 'unitas-portal',
      })
      if (values.settings) {
        await rpc('sync_copy_profile_setup', {
          p_source_profile_id: values.source,
          p_target_profile_id: values.target,
          p_copy_tv: true,
          p_copy_mobile: true,
          p_copy_desktop: true,
          p_copy_provider_credentials: true,
          p_replace_provider_credentials: false,
          p_origin_client_id: 'unitas-portal',
        })
      }
      const countLabel = (count: number, singular: string) =>
        `${count} ${singular}${count === 1 ? '' : 's'}`
      message.success(
        `Copied ${[
          countLabel(counts.library ?? 0, 'library item'),
          countLabel(counts.watch_progress ?? 0, 'resume point'),
          countLabel(counts.watched_items ?? 0, 'watched item'),
          countLabel(counts.addons ?? 0, 'addon'),
        ].join(', ')}${values.settings ? ', plus settings and credentials' : ''}.`,
      )
      setOpen(false)
    } catch (error) {
      message.error(humanError(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <PageHeader
        title="Migration & tools"
        description="Move an account into Unitas, or take it with you."
      />

      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message="Changes here use the same sync as the apps"
        description="Running a copy twice adds nothing. To import an official Nuvio account, use the server-side import on the hub host; an exported backup can be restored from the Backup page."
      />

      <Row gutter={[16, 16]}>
        <Col xs={24} md={12}>
          <Card
            title={
              <span>
                <CloudDownloadOutlined /> Backup and restore
              </span>
            }
            extra={<Text type="success">Ready</Text>}
            actions={[
              <Link key="open" to="/backup">
                <Button type="link">Open backup and restore</Button>
              </Link>,
            ]}
          >
            <Paragraph style={{ marginBottom: 0 }}>
              Export the account as JSON, or replace it from a backup. Credentials and sessions are
              never included.
            </Paragraph>
          </Card>
        </Col>
        <Col xs={24} md={12}>
          <Card
            title={
              <span>
                <CopyOutlined /> Copy a profile
              </span>
            }
            extra={<Text type="success">Ready</Text>}
            actions={[
              <Button key="clone" type="link" icon={<SwapOutlined />} onClick={openClone}>
                Copy profile
              </Button>,
            ]}
          >
            <Paragraph style={{ marginBottom: 0 }}>
              Copy one profile's library, resume points, watched history, collections, addons, and
              plugins into another profile. Settings and provider credentials are optional.
            </Paragraph>
          </Card>
        </Col>
      </Row>

      <Modal
        open={open}
        title="Copy a profile"
        okText="Copy profile"
        confirmLoading={busy}
        onCancel={() => setOpen(false)}
        onOk={() => void clone()}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" requiredMark={false}>
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item name="source" label="Copy from" rules={[{ required: true }]}>
                <Select options={profiles.map((profile) => ({ value: profile.profile_index, label: profile.name }))} />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="target" label="Copy into" rules={[{ required: true }]}>
                <Select options={profiles.map((profile) => ({ value: profile.profile_index, label: profile.name }))} />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="library" valuePropName="checked">
            <Checkbox>Library</Checkbox>
          </Form.Item>
          <Form.Item name="progress" valuePropName="checked">
            <Checkbox>Watch progress</Checkbox>
          </Form.Item>
          <Form.Item name="watched" valuePropName="checked">
            <Checkbox>Watched history</Checkbox>
          </Form.Item>
          <Form.Item name="collections" valuePropName="checked">
            <Checkbox>Collections</Checkbox>
          </Form.Item>
          <Form.Item name="addons" valuePropName="checked">
            <Checkbox>Addons</Checkbox>
          </Form.Item>
          <Form.Item name="plugins" valuePropName="checked">
            <Checkbox>Plugins</Checkbox>
          </Form.Item>
          <Form.Item name="settings" valuePropName="checked">
            <Checkbox>Settings and provider credentials</Checkbox>
          </Form.Item>
          <Text type="secondary">
            Existing rows in the target are kept; only missing entries are added.
          </Text>
        </Form>
      </Modal>
    </div>
  )
}
