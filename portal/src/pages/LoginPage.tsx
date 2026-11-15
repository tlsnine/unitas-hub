import { LockOutlined, MailOutlined } from '@ant-design/icons'
import { Alert, Button, Card, Form, Input, Tabs, Typography, App } from 'antd'
import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '@/auth/AuthProvider'
import { isConfigured } from '@/config/runtime'
import { humanError } from '@/lib/queryClient'
import { ConfigMissing } from '@/pages/ConfigMissing'

const { Paragraph } = Typography

interface LoginValues {
  email: string
  password: string
}

function RecoveryForm({ onDone }: { onDone: () => void }) {
  const { updatePassword } = useAuth()
  const { message } = App.useApp()
  const [form] = Form.useForm<{ password: string; confirm: string }>()
  const [busy, setBusy] = useState(false)

  const submit = async (values: { password: string }) => {
    setBusy(true)
    try {
      await updatePassword(values.password)
      message.success('Password changed. You are signed in.')
      onDone()
    } catch (nextError) {
      message.error(humanError(nextError))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="center-screen auth-screen">
      <Card className="auth-card">
        <div className="brand brand-auth">
          <div className="brand-mark">U</div>
          <div>
            <h1 className="page-title">Set a new password</h1>
            <Paragraph type="secondary" style={{ margin: 0 }}>
              Choose a password for your Unitas account.
            </Paragraph>
          </div>
        </div>

        <Form form={form} layout="vertical" onFinish={submit} requiredMark={false}>
          <Form.Item
            name="password"
            label="New password"
            rules={[
              { required: true, message: 'Enter a new password' },
              { min: 8, message: 'Use at least 8 characters' },
            ]}
          >
            <Input.Password prefix={<LockOutlined />} autoComplete="new-password" />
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
          <Button type="primary" htmlType="submit" block loading={busy}>
            Set new password
          </Button>
        </Form>
      </Card>
    </div>
  )
}

export function LoginPage() {
  const { user, signIn, signUp, resetPassword, passwordRecovery, clearPasswordRecovery } = useAuth()
  const { message } = App.useApp()
  const navigate = useNavigate()
  const location = useLocation()
  const [form] = Form.useForm<LoginValues>()
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [recovering, setRecovering] = useState(false)

  if (!isConfigured) return <ConfigMissing />
  if (passwordRecovery) {
    return (
      <RecoveryForm
        onDone={() => {
          clearPasswordRecovery()
          navigate('/', { replace: true })
        }}
      />
    )
  }
  if (user) {
    const from = (location.state as { from?: string } | null)?.from
    return <Navigate to={from && from !== '/login' ? from : '/'} replace />
  }

  const submit = async (values: LoginValues) => {
    setBusy(true)
    setError(null)
    try {
      if (mode === 'signin') {
        await signIn(values.email, values.password)
      } else {
        await signUp(values.email, values.password)
        message.success(
          'Account created. If your hub requires email confirmation, check your inbox before signing in.',
        )
      }
      navigate('/', { replace: true })
    } catch (nextError) {
      setError(humanError(nextError))
    } finally {
      setBusy(false)
    }
  }

  const recover = async () => {
    const email = form.getFieldValue('email') as string | undefined
    if (!email?.trim()) {
      message.warning('Enter your email first.')
      return
    }
    setRecovering(true)
    try {
      await resetPassword(email.trim())
      message.success('If that email exists, a reset link is on its way.')
    } catch (nextError) {
      message.error(humanError(nextError))
    } finally {
      setRecovering(false)
    }
  }

  return (
    <div className="center-screen auth-screen">
      <Card className="auth-card">
        <div className="brand brand-auth">
          <div className="brand-mark">U</div>
          <div>
            <h1 className="page-title">Unitas</h1>
            <Paragraph type="secondary" style={{ margin: 0 }}>
              Self-hosted account
            </Paragraph>
          </div>
        </div>

        <Tabs
          activeKey={mode}
          onChange={(key) => {
            setMode(key as 'signin' | 'signup')
            setError(null)
          }}
          items={[
            { key: 'signin', label: 'Sign in' },
            { key: 'signup', label: 'Create account' },
          ]}
        />

        {error ? <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} /> : null}

        <Form<LoginValues> form={form} layout="vertical" onFinish={submit} requiredMark={false}>
          <Form.Item
            name="email"
            label="Email"
            rules={[{ required: true, type: 'email', message: 'Enter a valid email' }]}
          >
            <Input prefix={<MailOutlined />} autoComplete="email" />
          </Form.Item>
          <Form.Item
            name="password"
            label="Password"
            rules={
              mode === 'signup'
                ? [
                    { required: true, message: 'Enter a password' },
                    { min: 6, message: 'Use at least 6 characters' },
                  ]
                : [{ required: true, message: 'Enter your password' }]
            }
          >
            <Input.Password
              prefix={<LockOutlined />}
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
            />
          </Form.Item>
          {mode === 'signin' ? (
            <Button
              type="link"
              size="small"
              loading={recovering}
              onClick={() => void recover()}
              style={{ padding: 0, marginBottom: 12 }}
            >
              Forgot password?
            </Button>
          ) : null}
          <Button type="primary" htmlType="submit" block loading={busy}>
            {mode === 'signin' ? 'Sign in' : 'Create account'}
          </Button>
        </Form>
      </Card>
    </div>
  )
}
