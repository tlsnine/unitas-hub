import { DeleteOutlined, KeyOutlined } from '@ant-design/icons'
import { Alert, App, Button, Card, Descriptions, Form, Input, Modal, Typography } from 'antd'
import { useState } from 'react'
import { useAuth } from '@/auth/AuthProvider'
import { PageHeader } from '@/components/PageHeader'
import { getSupabase } from '@/lib/supabase'
import { humanError } from '@/lib/queryClient'

const { Paragraph, Text } = Typography

export function AccountPage() {
  const { user, updatePassword, signOut } = useAuth()
  const { message } = App.useApp()
  const [passwordForm] = Form.useForm<{ password: string; confirm: string }>()
  const [changing, setChanging] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteText, setDeleteText] = useState('')
  const [deleting, setDeleting] = useState(false)

  const changePassword = async (values: { password: string }) => {
    setChanging(true)
    try {
      await updatePassword(values.password)
      passwordForm.resetFields()
      message.success('Password changed')
    } catch (error) {
      message.error(humanError(error))
    } finally {
      setChanging(false)
    }
  }

  const deleteAccount = async () => {
    setDeleting(true)
    try {
      const { data, error } = await getSupabase().functions.invoke('delete-account', {
        method: 'POST',
      })
      if (error) throw error
      if (data && typeof data === 'object' && 'error' in data && data.error) {
        throw new Error(String(data.error))
      }
      message.success('Account deleted')
      await signOut()
    } catch (error) {
      message.error(humanError(error))
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div>
      <PageHeader title="Account" description="Sign-in identity and account lifecycle." />

      <Card title="Identity" style={{ marginBottom: 16 }}>
        <Descriptions column={1} size="small" bordered>
          <Descriptions.Item label="Email">{user?.email ?? '—'}</Descriptions.Item>
          <Descriptions.Item label="User ID">
            <Text code>{user?.id ?? '—'}</Text>
          </Descriptions.Item>
          <Descriptions.Item label="Created">
            {user?.created_at ? new Date(user.created_at).toLocaleString() : '—'}
          </Descriptions.Item>
          <Descriptions.Item label="Last sign in">
            {user?.last_sign_in_at ? new Date(user.last_sign_in_at).toLocaleString() : '—'}
          </Descriptions.Item>
        </Descriptions>
      </Card>

      <Card title="Change password" style={{ marginBottom: 16 }}>
        <Form
          form={passwordForm}
          layout="vertical"
          style={{ maxWidth: 420 }}
          onFinish={(values) => void changePassword(values)}
        >
          <Form.Item
            name="password"
            label="New password"
            rules={[
              { required: true, message: 'Enter a new password' },
              { min: 8, message: 'Use at least 8 characters' },
            ]}
          >
            <Input.Password prefix={<KeyOutlined />} autoComplete="new-password" />
          </Form.Item>
          <Form.Item
            name="confirm"
            label="Confirm password"
            dependencies={['password']}
            rules={[
              { required: true, message: 'Confirm your password' },
              ({ getFieldValue }) => ({
                validator(_, value) {
                  if (!value || getFieldValue('password') === value) return Promise.resolve()
                  return Promise.reject(new Error('Passwords do not match'))
                },
              }),
            ]}
          >
            <Input.Password autoComplete="new-password" />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={changing}>
            Change password
          </Button>
        </Form>
      </Card>

      <Card title="Delete account" className="danger-card">
        <Alert
          type="error"
          showIcon
          message="This cannot be undone"
          description="Deleting the account removes the sign-in identity and all synced data. Export a backup first."
          style={{ marginBottom: 16 }}
        />
        <Button danger icon={<DeleteOutlined />} onClick={() => setDeleteOpen(true)}>
          Delete account
        </Button>
      </Card>

      <Modal
        title="Delete this account?"
        open={deleteOpen}
        onCancel={() => setDeleteOpen(false)}
        okText="Delete permanently"
        okButtonProps={{ danger: true, disabled: deleteText !== 'DELETE' }}
        confirmLoading={deleting}
        onOk={() => void deleteAccount()}
      >
        <Paragraph>
          Type <Text code>DELETE</Text> to confirm. All profiles, library, progress, and settings
          will be removed.
        </Paragraph>
        <Input
          aria-label="Type DELETE to confirm"
          value={deleteText}
          onChange={(event) => setDeleteText(event.target.value)}
        />
      </Modal>
    </div>
  )
}
