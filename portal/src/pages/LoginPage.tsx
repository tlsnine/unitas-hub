import { LockOutlined, MailOutlined } from '@ant-design/icons'
import { Alert, Button, Card, Form, Input, Tabs, Typography, App } from 'antd'
import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '@/auth/AuthProvider'
import { isConfigured } from '@/config/runtime'
import { errorText } from '@/lib/queryClient'
import { ConfigMissing } from '@/pages/ConfigMissing'

const { Title, Paragraph } = Typography

interface LoginValues {
  email: string
  password: string
}

export function LoginPage() {
  const { user, signIn, signUp } = useAuth()
  const { message } = App.useApp()
  const navigate = useNavigate()
  const location = useLocation()
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (!isConfigured) return <ConfigMissing />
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
        message.success('Account created. Check your email if confirmation is enabled.')
      }
      navigate('/', { replace: true })
    } catch (nextError) {
      setError(errorText(nextError))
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
            <Title level={3} style={{ margin: 0 }}>
              Unitas
            </Title>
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

        <Form<LoginValues> layout="vertical" onFinish={submit} requiredMark={false}>
          <Form.Item
            name="email"
            label="Email"
            rules={[{ required: true, type: 'email', message: 'Enter a valid email' }]}
          >
            <Input prefix={<MailOutlined />} autoComplete="email" placeholder="you@example.com" />
          </Form.Item>
          <Form.Item
            name="password"
            label="Password"
            rules={[{ required: true, min: 6, message: 'At least 6 characters' }]}
          >
            <Input.Password
              prefix={<LockOutlined />}
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              placeholder="Password"
            />
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={busy}>
            {mode === 'signin' ? 'Sign in' : 'Create account'}
          </Button>
        </Form>
      </Card>
    </div>
  )
}
