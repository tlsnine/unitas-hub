import { LockOutlined } from '@ant-design/icons'
import { Alert, App, Button, Input, Modal, Select, Space, Typography } from 'antd'
import { useEffect, useState, type PropsWithChildren } from 'react'
import { rpc } from '@/api/client'
import type { ProfilePinVerifyResult } from '@/api/types'
import { useAuth } from '@/auth/AuthProvider'
import {
  isProfileLocked,
  isProfileUnlocked,
  isValidPin,
  markProfileUnlocked,
  verifyResultFromRows,
} from '@/lib/profiles'
import { humanError } from '@/lib/queryClient'
import { useProfileContext } from '@/profiles/ProfileProvider'

const { Text } = Typography

function retryLabel(seconds: number): string {
  if (seconds >= 120) {
    const minutes = Math.ceil(seconds / 60)
    return `${minutes} minute${minutes === 1 ? '' : 's'}`
  }
  return `${seconds} second${seconds === 1 ? '' : 's'}`
}

/**
 * The portal's counterpart to the APK's profile PIN overlay. A locked profile
 * cannot render account pages until its PIN is verified for this browser
 * session. The header selector stays available, so switching to an unlocked
 * profile is always possible.
 */
export function ProfilePinGate({ children }: PropsWithChildren) {
  const { user } = useAuth()
  const { profiles, activeProfile, setActiveProfile, refresh } = useProfileContext()
  const { message } = App.useApp()
  const [pin, setPin] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // sessionStorage is not reactive: bump this after a successful unlock so the
  // gate renders its children without waiting for a profiles refetch.
  const [, bumpUnlock] = useState(0)
  const [passwordOpen, setPasswordOpen] = useState(false)
  const [accountPassword, setAccountPassword] = useState('')
  const [passwordBusy, setPasswordBusy] = useState(false)
  const [passwordError, setPasswordError] = useState<string | null>(null)

  const activeIndex = activeProfile?.profile_index ?? null

  useEffect(() => {
    setPin('')
    setError(null)
  }, [activeIndex])

  if (!activeProfile || !activeProfile.pin_enabled) return <>{children}</>
  if (user && isProfileUnlocked(user.id, activeProfile.profile_index)) {
    return <>{children}</>
  }

  const verify = async () => {
    if (!user) {
      setError('Sign in again to unlock this profile.')
      return
    }
    if (!isValidPin(pin)) {
      setError('Enter the 4-digit profile PIN.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const rows = await rpc<ProfilePinVerifyResult[]>('verify_profile_pin', {
        p_profile_id: activeProfile.profile_index,
        p_pin: pin,
      })
      const result = verifyResultFromRows(rows)
      if (!result.unlocked) {
        setError(
          result.retry_after_seconds
            ? `Too many attempts. Try again in ${retryLabel(result.retry_after_seconds)}.`
            : 'Incorrect PIN.',
        )
        setPin('')
        return
      }
      markProfileUnlocked(user.id, activeProfile.profile_index)
      setPin('')
      bumpUnlock((value) => value + 1)
      void refresh()
    } catch (verifyError) {
      setError(humanError(verifyError))
    } finally {
      setBusy(false)
    }
  }

  const resetWithPassword = async () => {
    if (!user) return
    if (!accountPassword.trim()) {
      setPasswordError('Enter your account password.')
      return
    }
    setPasswordBusy(true)
    setPasswordError(null)
    try {
      await rpc('clear_profile_pin_with_account_password', {
        p_account_password: accountPassword,
        p_profile_id: activeProfile.profile_index,
      })
      markProfileUnlocked(user.id, activeProfile.profile_index)
      bumpUnlock((value) => value + 1)
      setPasswordOpen(false)
      setAccountPassword('')
      message.success('Profile PIN removed')
      void refresh()
    } catch (resetError) {
      setPasswordError(humanError(resetError))
    } finally {
      setPasswordBusy(false)
    }
  }

  const locked = isProfileLocked(activeProfile)

  return (
    <div className="surface-panel" style={{ maxWidth: 440, margin: '48px auto' }}>
      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <LockOutlined style={{ fontSize: 28 }} />
        <div>
          <Text strong style={{ fontSize: 20 }}>
            {activeProfile.name || `Profile ${activeProfile.profile_index}`} is locked
          </Text>
          <div>
            <Text type="secondary">Enter the 4-digit profile PIN to continue.</Text>
          </div>
        </div>

        <Input.Password
          value={pin}
          onChange={(event) => {
            setPin(event.target.value.replace(/\D/g, '').slice(0, 4))
            setError(null)
          }}
          onPressEnter={() => void verify()}
          maxLength={4}
          autoFocus
          placeholder="4-digit PIN"
          aria-label="Profile PIN"
          disabled={busy}
        />

        {locked && activeProfile.pin_locked_until ? (
          <Text type="warning">
            Too many attempts. Locked until{' '}
            {new Date(activeProfile.pin_locked_until).toLocaleTimeString()}.
          </Text>
        ) : null}

        {error ? <Alert type="error" showIcon message={error} /> : null}

        <Button type="primary" block loading={busy} onClick={() => void verify()}>
          Unlock profile
        </Button>

        {profiles.length > 1 ? (
          <Select
            aria-label="Switch to another profile"
            placeholder="Switch to another profile"
            style={{ width: '100%' }}
            value={undefined}
            options={profiles
              .filter((profile) => profile.profile_index !== activeProfile.profile_index)
              .map((profile) => ({
                value: profile.profile_index,
                label: profile.name || `Profile ${profile.profile_index}`,
              }))}
            onChange={(value) => {
              const next = profiles.find((profile) => profile.profile_index === value)
              if (next) setActiveProfile(next)
            }}
          />
        ) : null}

        <Button type="link" onClick={() => setPasswordOpen(true)}>
          Forgot PIN? Use your account password
        </Button>
      </Space>

      <Modal
        title="Remove this profile PIN?"
        open={passwordOpen}
        onCancel={() => {
          setPasswordOpen(false)
          setAccountPassword('')
          setPasswordError(null)
        }}
        okText="Remove PIN"
        okButtonProps={{ danger: true }}
        confirmLoading={passwordBusy}
        onOk={() => void resetWithPassword()}
      >
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Text type="secondary">
            Enter your account password to remove the PIN on{' '}
            {activeProfile.name || `profile ${activeProfile.profile_index}`}.
          </Text>
          <Input.Password
            value={accountPassword}
            onChange={(event) => {
              setAccountPassword(event.target.value)
              setPasswordError(null)
            }}
            autoComplete="current-password"
            placeholder="Account password"
            aria-label="Account password"
          />
          {passwordError ? <Alert type="error" showIcon message={passwordError} /> : null}
        </Space>
      </Modal>
    </div>
  )
}
