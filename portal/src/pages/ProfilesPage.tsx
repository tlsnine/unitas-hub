import {
  ArrowUpOutlined,
  CheckCircleOutlined,
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  EllipsisOutlined,
  LinkOutlined,
  LockOutlined,
  PlusOutlined,
  SafetyCertificateOutlined,
  SwapOutlined,
  UnlockOutlined,
} from '@ant-design/icons'
import {
  Alert,
  App,
  Avatar,
  Button,
  Card,
  Checkbox,
  Col,
  Dropdown,
  Empty,
  Form,
  Input,
  Modal,
  Popconfirm,
  Row,
  Segmented,
  Select,
  Space,
  Tag,
  Tooltip,
  Typography,
  type FormInstance,
  type MenuProps,
} from 'antd'
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { rpc } from '@/api/client'
import { queryKeys, useAvatarCatalog } from '@/api/hooks'
import type { AvatarCatalogRow, Profile, ProfilePinVerifyResult } from '@/api/types'
import { useAuth } from '@/auth/AuthProvider'
import { PageHeader } from '@/components/PageHeader'
import { runtimeConfig } from '@/config/runtime'
import {
  MAX_PROFILES,
  PRIMARY_PROFILE_INDEX,
  avatarStorageUrl,
  avatarUrlFor,
  existingProfilePushPayload,
  isCurrentPinRequiredError,
  isProfileLocked,
  isValidAvatarUrl,
  isValidPin,
  markProfileUnlocked,
  newProfilePushPayload,
  nextProfileIndex,
  swapProfileUnlocks,
  verifyResultFromRows,
  type ProfileAvatarMode,
} from '@/lib/profiles'
import { humanError } from '@/lib/queryClient'
import { useProfileContext } from '@/profiles/ProfileProvider'

const { Text } = Typography

interface ProfileForm {
  name: string
  avatar_color_hex: string
  avatar_mode: ProfileAvatarMode
  avatar_id?: string | null
  avatar_url?: string | null
  uses_primary_addons: boolean
  uses_primary_plugins: boolean
}

interface CreateForm extends ProfileForm {
  copy_source_profile_id?: number | null
  copy_provider_credentials: boolean
}

interface CopyForm {
  source_profile_id: number
  copy_tv: boolean
  copy_mobile: boolean
  copy_desktop: boolean
  copy_provider_credentials: boolean
  replace_provider_credentials: boolean
}

type PinAction = 'set' | 'change' | 'remove'

function avatarSelection(values: {
  avatar_mode: ProfileAvatarMode
  avatar_id?: string | null
  avatar_url?: string | null
}): { avatarId: string | null; avatarUrl: string | null } {
  if (values.avatar_mode === 'preset') {
    return { avatarId: values.avatar_id?.trim() || null, avatarUrl: null }
  }
  if (values.avatar_mode === 'custom') {
    return { avatarId: null, avatarUrl: values.avatar_url?.trim() || null }
  }
  return { avatarId: null, avatarUrl: null }
}

function profileInitialValues(profile: Profile): ProfileForm {
  return {
    name: profile.name,
    avatar_color_hex: profile.avatar_color_hex,
    avatar_mode: profile.avatar_url ? 'custom' : profile.avatar_id ? 'preset' : 'initials',
    avatar_id: profile.avatar_id,
    avatar_url: profile.avatar_url,
    uses_primary_addons: profile.uses_primary_addons,
    uses_primary_plugins: profile.uses_primary_plugins,
  }
}

function retryLabel(seconds: number): string {
  if (seconds >= 120) {
    const minutes = Math.ceil(seconds / 60)
    return `${minutes} minute${minutes === 1 ? '' : 's'}`
  }
  return `${seconds} second${seconds === 1 ? '' : 's'}`
}

interface AvatarEditorProps {
  form: FormInstance
  catalog: AvatarCatalogRow[]
  catalogLoading: boolean
}

function AvatarEditor({ form, catalog, catalogLoading }: AvatarEditorProps) {
  const mode = (Form.useWatch('avatar_mode', form) ?? 'initials') as ProfileAvatarMode
  const avatarId = Form.useWatch('avatar_id', form) as string | null | undefined
  const avatarUrl = Form.useWatch('avatar_url', form) as string | null | undefined
  const color = Form.useWatch('avatar_color_hex', form) ?? '#f5b301'
  const name = Form.useWatch('name', form) ?? ''
  const preview = avatarUrlFor(
    {
      avatarId: mode === 'preset' ? avatarId : null,
      avatarUrl: mode === 'custom' ? avatarUrl : null,
    },
    catalog,
    runtimeConfig.supabaseUrl,
  )

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Row gutter={16} align="middle">
        <Col flex="none">
          <Avatar
            size={64}
            src={preview ?? undefined}
            style={{ background: color }}
            aria-label="Avatar preview"
          >
            {(name || 'P').slice(0, 1).toUpperCase()}
          </Avatar>
        </Col>
        <Col flex="auto">
          <Form.Item name="avatar_mode" label="Avatar" style={{ marginBottom: 4 }}>
            <Segmented
              options={[
                { label: 'Initials', value: 'initials' },
                { label: 'Preset', value: 'preset' },
                { label: 'Custom URL', value: 'custom' },
              ]}
              onChange={(value) => {
                if (value === 'initials') form.setFieldsValue({ avatar_id: null, avatar_url: '' })
                if (value === 'preset') form.setFieldsValue({ avatar_url: '' })
                if (value === 'custom') form.setFieldsValue({ avatar_id: null })
              }}
            />
          </Form.Item>
          <Text type="secondary">
            {mode === 'custom'
              ? 'Apps load this image directly from the URL.'
              : mode === 'preset'
                ? 'Presets ship with the server and work on every device.'
                : 'The first letter of the profile name, on the accent colour.'}
          </Text>
        </Col>
      </Row>

      <Form.Item name="avatar_color_hex" label="Accent colour" rules={[{ required: true }]}>
        <Input type="color" style={{ width: 80, padding: 2 }} />
      </Form.Item>

      <Form.Item name="avatar_id" hidden rules={[
        ({ getFieldValue }) => ({
          validator(_, value) {
            if (getFieldValue('avatar_mode') !== 'preset' || value) return Promise.resolve()
            return Promise.reject(new Error('Choose a preset avatar'))
          },
        }),
      ]}>
        <Input />
      </Form.Item>

      {mode === 'preset' ? (
        <div>
          <Text strong>Preset avatar</Text>
          <div className="avatar-grid" role="listbox" aria-label="Preset avatars">
            {catalogLoading ? <Text type="secondary">Loading avatars…</Text> : null}
            {!catalogLoading && !catalog.length ? (
              <Text type="secondary">No preset avatars are installed on this server.</Text>
            ) : null}
            {catalog.map((item) => {
              const selected = item.id === avatarId
              return (
                <Tooltip key={item.id} title={item.display_name}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={selected}
                    aria-label={item.display_name}
                    className={`avatar-choice${selected ? ' is-selected' : ''}`}
                    onClick={() =>
                      form.setFieldsValue({
                        avatar_id: item.id,
                        avatar_url: '',
                        avatar_mode: 'preset',
                        avatar_color_hex:
                          item.bg_color || (form.getFieldValue('avatar_color_hex') as string),
                      })
                    }
                  >
                    <Avatar
                      size={44}
                      src={avatarStorageUrl(runtimeConfig.supabaseUrl, item.storage_path)}
                    />
                  </button>
                </Tooltip>
              )
            })}
          </div>
        </div>
      ) : null}

      {mode === 'custom' ? (
        <Form.Item
          name="avatar_url"
          label="Image URL"
          rules={[
            ({ getFieldValue }) => ({
              validator(_, value) {
                if (getFieldValue('avatar_mode') !== 'custom' || !value) {
                  return value || getFieldValue('avatar_mode') !== 'custom'
                    ? Promise.resolve()
                    : Promise.reject(new Error('Enter an image URL'))
                }
                if (!isValidAvatarUrl(String(value))) {
                  return Promise.reject(new Error('Enter a valid http:// or https:// image URL'))
                }
                return Promise.resolve()
              },
            }),
          ]}
        >
          <Input placeholder="https://example.com/avatar.png" />
        </Form.Item>
      ) : null}
    </Space>
  )
}

export function ProfilesPage() {
  const { profiles, activeProfile, setActiveProfile, refresh, loading } = useProfileContext()
  const { user } = useAuth()
  const avatars = useAvatarCatalog()
  const client = useQueryClient()
  const navigate = useNavigate()
  const { message } = App.useApp()
  const [editing, setEditing] = useState<Profile | null>(null)
  const [creating, setCreating] = useState(false)
  const [copyTarget, setCopyTarget] = useState<Profile | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Profile | null>(null)
  const [deletePin, setDeletePin] = useState('')
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [pinTarget, setPinTarget] = useState<Profile | null>(null)
  const [pinAction, setPinAction] = useState<PinAction>('set')
  const [currentPin, setCurrentPin] = useState('')
  const [newPin, setNewPin] = useState('')
  const [confirmPin, setConfirmPin] = useState('')
  const [pinError, setPinError] = useState<string | null>(null)
  const [form] = Form.useForm<ProfileForm>()
  const [createForm] = Form.useForm<CreateForm>()
  const [copyForm] = Form.useForm<CopyForm>()

  const catalog = avatars.data ?? []
  const catalogLoading = avatars.isLoading
  const hasPrimary = profiles.some((profile) => profile.profile_index === PRIMARY_PROFILE_INDEX)

  const save = useMutation({
    mutationFn: async (values: ProfileForm) => {
      if (!editing) return
      const avatar = avatarSelection(values)
      const args: Record<string, unknown> = {
        p_profile_id: editing.profile_index,
        p_name: values.name.trim(),
        p_avatar_color_hex: values.avatar_color_hex,
        p_avatar_id: avatar.avatarId,
        p_avatar_id_provided: true,
        p_avatar_url: avatar.avatarUrl,
        p_avatar_url_provided: true,
      }
      if (editing.profile_index !== PRIMARY_PROFILE_INDEX) {
        args.p_uses_primary_addons = Boolean(values.uses_primary_addons)
        args.p_uses_primary_plugins = Boolean(values.uses_primary_plugins)
      }
      await rpc('sync_patch_profile', args)
    },
    onSuccess: () => {
      setEditing(null)
      refresh()
      void client.invalidateQueries({ queryKey: queryKeys.profiles })
      message.success('Profile updated')
    },
    onError: (error) => message.error(humanError(error)),
  })

  const create = useMutation({
    mutationFn: async (values: CreateForm) => {
      const live = await rpc<Profile[]>('sync_pull_profiles')
      const nextIndex = nextProfileIndex(live)
      if (nextIndex == null) throw new Error('All six profile slots are in use')
      const avatar = avatarSelection(values)
      const payload = [
        ...live.map(existingProfilePushPayload),
        newProfilePushPayload({
          profileIndex: nextIndex,
          name: values.name.trim(),
          avatarColorHex: values.avatar_color_hex,
          usesPrimaryAddons: Boolean(values.uses_primary_addons),
          usesPrimaryPlugins: Boolean(values.uses_primary_plugins),
          avatarId: avatar.avatarId,
          avatarUrl: avatar.avatarUrl,
        }),
      ]
      await rpc('sync_push_profiles', {
        p_profiles: payload,
        p_client_max_profiles: MAX_PROFILES,
        p_origin_client_id: 'unitas-portal',
      })

      let copyError: string | null = null
      if (values.copy_source_profile_id) {
        try {
          await rpc('sync_copy_profile_setup', {
            p_source_profile_id: values.copy_source_profile_id,
            p_target_profile_id: nextIndex,
            p_copy_tv: true,
            p_copy_mobile: true,
            p_copy_desktop: true,
            p_copy_provider_credentials: Boolean(values.copy_provider_credentials),
            p_replace_provider_credentials: false,
            p_origin_client_id: 'unitas-portal',
          })
        } catch (error) {
          copyError = humanError(error)
        }
      }
      return { copyError }
    },
    onSuccess: (result) => {
      setCreating(false)
      createForm.resetFields()
      refresh()
      void client.invalidateQueries({ queryKey: queryKeys.profiles })
      void client.invalidateQueries({ queryKey: ['settings'] })
      if (result.copyError) {
        message.warning(`Profile created, but its setup was not copied: ${result.copyError}`)
      } else {
        message.success('Profile created')
      }
    },
    onError: (error) => message.error(humanError(error)),
  })

  const copy = useMutation({
    mutationFn: async (values: CopyForm) => {
      if (!copyTarget) throw new Error('No target profile')
      const rows = await rpc<
        Array<{
          source_profile_id: number
          target_profile_id: number
          tv_status: string
          provider_credentials_status: string
        }>
      >('sync_copy_profile_setup', {
        p_source_profile_id: values.source_profile_id,
        p_target_profile_id: copyTarget.profile_index,
        p_copy_tv: values.copy_tv ?? false,
        p_copy_mobile: values.copy_mobile ?? false,
        p_copy_desktop: values.copy_desktop ?? false,
        p_copy_provider_credentials: values.copy_provider_credentials ?? false,
        p_replace_provider_credentials: values.replace_provider_credentials ?? false,
        p_origin_client_id: 'unitas-portal',
      })
      return rows[0]
    },
    onSuccess: (result) => {
      if (!result) {
        message.warning('Nothing was copied. Try again.')
        return
      }
      message.success(`Setup copied into ${copyTarget?.name ?? 'the profile'}.`)
      setCopyTarget(null)
      copyForm.resetFields()
      void client.invalidateQueries({ queryKey: ['settings'] })
    },
    onError: (error) => message.error(humanError(error)),
  })

  const promote = useMutation({
    mutationFn: async (target: Profile) => {
      await rpc('sync_swap_profile_index', {
        p_a: 1,
        p_b: target.profile_index,
        p_origin_client_id: 'unitas-portal',
      })
      return target.profile_index
    },
    onSuccess: (targetIndex) => {
      if (user) swapProfileUnlocks(user.id, PRIMARY_PROFILE_INDEX, targetIndex)
      if (activeProfile) {
        if (activeProfile.profile_index === 1) {
          setActiveProfile({ ...activeProfile, profile_index: targetIndex })
        } else if (activeProfile.profile_index === targetIndex) {
          setActiveProfile({ ...activeProfile, profile_index: 1 })
        }
      }
      refresh()
      void client.invalidateQueries()
      message.success('Profile is now the primary')
    },
    onError: (error) => message.error(humanError(error)),
  })

  const remove = useMutation({
    mutationFn: async ({ profile, pin }: { profile: Profile; pin: string }) => {
      if (profile.profile_index === PRIMARY_PROFILE_INDEX) {
        throw new Error('The primary profile cannot be deleted')
      }
      if (profile.pin_enabled) {
        if (!isValidPin(pin)) throw new Error('Enter the 4-digit profile PIN to delete it')
        const rows = await rpc<ProfilePinVerifyResult[]>('verify_profile_pin', {
          p_profile_id: profile.profile_index,
          p_pin: pin,
        })
        const result = verifyResultFromRows(rows)
        if (!result.unlocked) {
          throw new Error(
            result.retry_after_seconds
              ? `Too many attempts. Try again in ${retryLabel(result.retry_after_seconds)}.`
              : 'Incorrect profile PIN.',
          )
        }
      }
      await rpc('sync_delete_profile_data', {
        p_profile_id: profile.profile_index,
        p_origin_client_id: 'unitas-portal',
      })
      return profile
    },
    onSuccess: (profile) => {
      setDeleteTarget(null)
      setDeletePin('')
      setDeleteError(null)
      if (activeProfile?.profile_index === profile.profile_index) {
        const remaining = profiles.filter((item) => item.profile_index !== profile.profile_index)
        const next =
          remaining.find((item) => item.profile_index === PRIMARY_PROFILE_INDEX) ?? remaining[0]
        if (next) setActiveProfile(next)
      }
      refresh()
      void client.invalidateQueries()
      message.success('Profile deleted')
    },
    onError: (error) => setDeleteError(humanError(error)),
  })

  const pin = useMutation({
    mutationFn: async () => {
      if (!pinTarget) throw new Error('No profile selected')
      const needsCurrent = pinAction !== 'set' || pinTarget.pin_enabled
      if (pinAction === 'remove') {
        if (!isValidPin(currentPin)) throw new Error('Enter the current 4-digit PIN')
        await rpc('clear_profile_pin', {
          p_profile_id: pinTarget.profile_index,
          p_current_pin: currentPin,
        })
        return
      }
      if (!isValidPin(newPin)) throw new Error('PIN must be exactly 4 digits')
      if (newPin !== confirmPin) throw new Error('PINs do not match')
      if (needsCurrent && !isValidPin(currentPin)) {
        throw new Error('Enter the current 4-digit PIN')
      }
      const args: Record<string, unknown> = {
        p_profile_id: pinTarget.profile_index,
        p_pin: newPin,
      }
      if (needsCurrent) args.p_current_pin = currentPin
      await rpc('set_profile_pin', args)
      if (user) markProfileUnlocked(user.id, pinTarget.profile_index)
    },
    onSuccess: () => {
      const done = pinAction === 'remove' ? 'Profile PIN removed' : 'Profile PIN saved'
      setPinTarget(null)
      setCurrentPin('')
      setNewPin('')
      setConfirmPin('')
      setPinError(null)
      refresh()
      void client.invalidateQueries({ queryKey: queryKeys.profiles })
      message.success(done)
    },
    onError: (error) => {
      if (isCurrentPinRequiredError(error)) {
        setPinError(
          pinAction === 'remove'
            ? 'Incorrect current PIN.'
            : 'This profile already has a PIN. Enter the current PIN to change it.',
        )
        return
      }
      setPinError(humanError(error))
    },
  })

  const openCopy = (target: Profile) => {
    const source = profiles.find((item) => item.id !== target.id)
    setCopyTarget(target)
    copyForm.setFieldsValue({
      source_profile_id: source?.profile_index ?? 1,
      copy_tv: true,
      copy_mobile: false,
      copy_desktop: false,
      copy_provider_credentials: true,
      replace_provider_credentials: false,
    })
  }

  const openPin = (target: Profile, action: PinAction) => {
    setPinTarget(target)
    setPinAction(action)
    setCurrentPin('')
    setNewPin('')
    setConfirmPin('')
    setPinError(null)
  }

  const onProfileMenu = (profile: Profile, key: string) => {
    if (key === 'copy') openCopy(profile)
    if (key === 'clone') navigate('/tools')
    if (key === 'set-pin') openPin(profile, 'set')
    if (key === 'change-pin') openPin(profile, 'change')
    if (key === 'remove-pin') openPin(profile, 'remove')
    if (key === 'delete') {
      setDeleteTarget(profile)
      setDeletePin('')
      setDeleteError(null)
    }
  }

  const menuFor = (profile: Profile): MenuProps['items'] => {
    const items: MenuProps['items'] = [
      {
        key: 'copy',
        icon: <CopyOutlined />,
        label: 'Copy setup into this profile',
        disabled: profiles.length < 2,
      },
      { key: 'clone', icon: <LinkOutlined />, label: 'Clone content' },
      { type: 'divider' },
      profile.pin_enabled
        ? { key: 'change-pin', icon: <SafetyCertificateOutlined />, label: 'Change PIN' }
        : { key: 'set-pin', icon: <LockOutlined />, label: 'Set PIN' },
    ]
    if (profile.pin_enabled) {
      items.push({ key: 'remove-pin', icon: <UnlockOutlined />, label: 'Remove PIN' })
    }
    items.push(
      { type: 'divider' },
      {
        key: 'delete',
        icon: <DeleteOutlined />,
        label: 'Delete profile',
        danger: true,
        disabled: profile.profile_index === PRIMARY_PROFILE_INDEX,
      },
    )
    return items
  }

  return (
    <div>
      <PageHeader
        title="Profiles"
        description="Profiles share one account and keep their own library, settings, and IPTV sources."
        extra={
          <Button
            type="primary"
            icon={<PlusOutlined />}
            disabled={profiles.length >= MAX_PROFILES}
            title={
              profiles.length >= MAX_PROFILES ? `Up to ${MAX_PROFILES} profiles per account` : 'Create a profile'
            }
            onClick={() => {
              createForm.setFieldsValue({
                name: '',
                avatar_color_hex: '#f5b301',
                avatar_mode: 'initials',
                avatar_id: null,
                avatar_url: '',
                uses_primary_addons: false,
                uses_primary_plugins: false,
                copy_source_profile_id: null,
                copy_provider_credentials: false,
              })
              setCreating(true)
            }}
          >
            {profiles.length ? 'New profile' : 'Create primary profile'}
          </Button>
        }
      />

      {!profiles.length && !loading ? (
        <div className="surface-panel">
          <Empty description="No profiles yet. Create the primary profile to start syncing.">
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => {
                createForm.setFieldsValue({
                  name: 'Primary',
                  avatar_color_hex: '#f5b301',
                  avatar_mode: 'initials',
                  avatar_id: null,
                  avatar_url: '',
                  uses_primary_addons: false,
                  uses_primary_plugins: false,
                  copy_source_profile_id: null,
                  copy_provider_credentials: false,
                })
                setCreating(true)
              }}
            >
              Create primary profile
            </Button>
          </Empty>
        </div>
      ) : (
        <Row gutter={[16, 16]}>
          {profiles.map((profile) => {
            const avatarUrl = avatarUrlFor(
              { avatarId: profile.avatar_id, avatarUrl: profile.avatar_url },
              catalog,
              runtimeConfig.supabaseUrl,
            )
            const isActive = profile.id === activeProfile?.id
            return (
              <Col xs={24} sm={12} lg={8} key={profile.id}>
                <Card
                  className={isActive ? 'profile-card active' : 'profile-card'}
                  actions={[
                    <Button
                      key="edit"
                      type="text"
                      icon={<EditOutlined />}
                      aria-label="Edit profile"
                      title="Edit profile"
                      onClick={() => {
                        setEditing(profile)
                        form.setFieldsValue(profileInitialValues(profile))
                      }}
                    />,
                    <Button
                      key="activate"
                      type="text"
                      icon={isActive ? <CheckCircleOutlined /> : <SwapOutlined />}
                      aria-label={isActive ? 'Active profile' : 'Use this profile'}
                      title={isActive ? 'Active profile' : 'Use this profile'}
                      disabled={isActive}
                      onClick={() => setActiveProfile(profile)}
                    />,
                    ...(profile.profile_index !== PRIMARY_PROFILE_INDEX
                      ? [
                          <Popconfirm
                            key="promote"
                            title={`Make ${
                              profile.name || `Profile ${profile.profile_index}`
                            } the primary profile?`}
                            description="This swaps it with the current primary profile."
                            okText="Make primary"
                            onConfirm={() => promote.mutate(profile)}
                          >
                            <Button
                              type="text"
                              icon={<ArrowUpOutlined />}
                              aria-label="Make primary"
                              title="Make primary"
                              loading={promote.isPending}
                            />
                          </Popconfirm>,
                        ]
                      : []),
                    <Dropdown
                      key="more"
                      trigger={['click']}
                      menu={{
                        items: menuFor(profile),
                        onClick: ({ key }) => onProfileMenu(profile, key),
                      }}
                    >
                      <Button
                        type="text"
                        icon={<EllipsisOutlined />}
                        aria-label="More profile actions"
                        title="More profile actions"
                      />
                    </Dropdown>,
                  ]}
                >
                  <div className="profile-card-body">
                    <Avatar
                      size={56}
                      className="profile-card-avatar"
                      src={avatarUrl ?? undefined}
                      style={{ background: profile.avatar_color_hex }}
                    >
                      {(profile.name || 'P').slice(0, 1).toUpperCase()}
                    </Avatar>
                    <div className="profile-card-info">
                      <Text
                        strong
                        className="profile-card-name"
                        title={profile.name || `Profile ${profile.profile_index}`}
                      >
                        {profile.name || `Profile ${profile.profile_index}`}
                      </Text>
                      <div className="profile-card-tags">
                        <Tag>#{profile.profile_index}</Tag>
                        {profile.profile_index === PRIMARY_PROFILE_INDEX ? (
                          <Tag color="gold">Primary</Tag>
                        ) : null}
                        {profile.pin_enabled ? <Tag color="green">PIN</Tag> : null}
                        {isProfileLocked(profile) ? (
                          <Tooltip
                            title={
                              profile.pin_locked_until
                                ? `Locked until ${new Date(profile.pin_locked_until).toLocaleTimeString()}`
                                : 'Locked'
                            }
                          >
                            <Tag color="red">Locked</Tag>
                          </Tooltip>
                        ) : null}
                        {profile.profile_index !== PRIMARY_PROFILE_INDEX &&
                        profile.uses_primary_addons ? (
                          <Tag color="blue">Primary addons</Tag>
                        ) : null}
                        {profile.profile_index !== PRIMARY_PROFILE_INDEX &&
                        profile.uses_primary_plugins ? (
                          <Tag color="purple">Primary plugins</Tag>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </Card>
              </Col>
            )
          })}
        </Row>
      )}

      <Modal
        title="Edit profile"
        open={Boolean(editing)}
        onCancel={() => setEditing(null)}
        okText="Save"
        confirmLoading={save.isPending}
        onOk={() => void form.validateFields().then((values) => save.mutate(values))}
      >
        <Form form={form} layout="vertical">
          <Form.Item name="name" label="Name" rules={[{ required: true, max: 40 }]}>
            <Input />
          </Form.Item>
          <AvatarEditor form={form} catalog={catalog} catalogLoading={catalogLoading} />
          {editing?.profile_index !== PRIMARY_PROFILE_INDEX ? (
            <Space direction="vertical">
              <Form.Item name="uses_primary_addons" valuePropName="checked" style={{ marginBottom: 0 }}>
                <Checkbox>Use the primary profile&apos;s addons</Checkbox>
              </Form.Item>
              <Form.Item name="uses_primary_plugins" valuePropName="checked" style={{ marginBottom: 0 }}>
                <Checkbox>Use the primary profile&apos;s plugins</Checkbox>
              </Form.Item>
            </Space>
          ) : null}
        </Form>
      </Modal>

      <Modal
        title={profiles.length ? 'New profile' : 'Create primary profile'}
        open={creating}
        onCancel={() => setCreating(false)}
        okText="Create"
        confirmLoading={create.isPending}
        onOk={() => void createForm.validateFields().then((values) => create.mutate(values))}
      >
        <Form form={createForm} layout="vertical">
          <Form.Item name="name" label="Name" rules={[{ required: true, max: 40 }]}>
            <Input placeholder="Family, Kids, Living room..." />
          </Form.Item>
          <AvatarEditor form={createForm} catalog={catalog} catalogLoading={catalogLoading} />
          {hasPrimary ? (
            <Space direction="vertical">
              <Form.Item name="uses_primary_addons" valuePropName="checked" style={{ marginBottom: 0 }}>
                <Checkbox>Use the primary profile&apos;s addons</Checkbox>
              </Form.Item>
              <Form.Item name="uses_primary_plugins" valuePropName="checked" style={{ marginBottom: 0 }}>
                <Checkbox>Use the primary profile&apos;s plugins</Checkbox>
              </Form.Item>
            </Space>
          ) : null}
          {profiles.length ? (
            <>
              <Form.Item
                name="copy_source_profile_id"
                label="Copy setup from"
                style={{ marginTop: 16 }}
              >
                <Select
                  allowClear
                  placeholder="Start fresh"
                  options={profiles.map((profile) => ({
                    value: profile.profile_index,
                    label: profile.name || `Profile ${profile.profile_index}`,
                  }))}
                />
              </Form.Item>
              <Form.Item
                name="copy_provider_credentials"
                valuePropName="checked"
                dependencies={['copy_source_profile_id']}
              >
                <Checkbox>Include provider API keys</Checkbox>
              </Form.Item>
            </>
          ) : null}
        </Form>
      </Modal>

      <Modal
        title={`Copy setup into ${copyTarget?.name ?? 'profile'}`}
        open={Boolean(copyTarget)}
        onCancel={() => {
          setCopyTarget(null)
          copyForm.resetFields()
        }}
        okText="Copy"
        confirmLoading={copy.isPending}
        onOk={() =>
          void copyForm.validateFields().then((values) => {
            if (
              !values.copy_tv &&
              !values.copy_mobile &&
              !values.copy_desktop &&
              !values.copy_provider_credentials
            ) {
              message.warning('Select at least one thing to copy')
              return
            }
            copy.mutate(values)
          })
        }
      >
        <Form form={copyForm} layout="vertical">
          <Form.Item
            name="source_profile_id"
            label="Copy from"
            rules={[{ required: true, message: 'Choose a source profile' }]}
          >
            <Select
              options={profiles
                .filter((profile) => profile.id !== copyTarget?.id)
                .map((profile) => ({
                  value: profile.profile_index,
                  label: profile.name || `Profile ${profile.profile_index}`,
                }))}
            />
          </Form.Item>
          <Form.Item name="copy_tv" valuePropName="checked">
            <Checkbox>TV settings</Checkbox>
          </Form.Item>
          <Form.Item name="copy_mobile" valuePropName="checked">
            <Checkbox>Mobile settings</Checkbox>
          </Form.Item>
          <Form.Item name="copy_desktop" valuePropName="checked">
            <Checkbox>Desktop settings</Checkbox>
          </Form.Item>
          <Form.Item name="copy_provider_credentials" valuePropName="checked">
            <Checkbox>Provider credentials</Checkbox>
          </Form.Item>
          <Form.Item
            name="replace_provider_credentials"
            valuePropName="checked"
            dependencies={['copy_provider_credentials']}
          >
            <Checkbox>Replace existing credentials instead of keeping them</Checkbox>
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={`Delete ${deleteTarget?.name || 'this profile'}?`}
        open={Boolean(deleteTarget)}
        onCancel={() => {
          setDeleteTarget(null)
          setDeletePin('')
          setDeleteError(null)
        }}
        okText="Delete profile"
        okButtonProps={{ danger: true }}
        confirmLoading={remove.isPending}
        onOk={() => {
          if (!deleteTarget) return
          setDeleteError(null)
          remove.mutate({ profile: deleteTarget, pin: deletePin })
        }}
      >
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Alert
            type="error"
            showIcon
            message="This deletes every synced row for the profile"
            description="Library, watch progress, watched history, addons, plugins, IPTV sources, credentials, and settings are removed. Other profiles are not affected."
          />
          {deleteTarget?.pin_enabled ? (
            <div>
              <Text strong>This profile is PIN-protected</Text>
              <div>
                <Text type="secondary">Enter its 4-digit PIN to confirm the delete.</Text>
              </div>
              <Input.Password
                value={deletePin}
                onChange={(event) => {
                  setDeletePin(event.target.value.replace(/\D/g, '').slice(0, 4))
                  setDeleteError(null)
                }}
                maxLength={4}
                autoFocus
                placeholder="4-digit PIN"
                aria-label="Profile PIN"
                style={{ marginTop: 8 }}
              />
            </div>
          ) : null}
          {deleteError ? <Alert type="error" showIcon message={deleteError} /> : null}
        </Space>
      </Modal>

      <Modal
        title={
          pinAction === 'remove'
            ? `Remove PIN from ${pinTarget?.name || 'profile'}`
            : pinAction === 'change'
              ? `Change PIN for ${pinTarget?.name || 'profile'}`
              : `Set PIN for ${pinTarget?.name || 'profile'}`
        }
        open={Boolean(pinTarget)}
        onCancel={() => {
          setPinTarget(null)
          setPinError(null)
        }}
        okText={pinAction === 'remove' ? 'Remove PIN' : 'Save PIN'}
        okButtonProps={{ danger: pinAction === 'remove' }}
        confirmLoading={pin.isPending}
        onOk={() => {
          setPinError(null)
          pin.mutate()
        }}
      >
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          {pinAction === 'remove' ? (
            <Text type="secondary">Enter the current PIN to remove the lock.</Text>
          ) : null}
          {pinAction === 'change' ? (
            <Text type="secondary">Enter the current PIN, then choose a new one.</Text>
          ) : null}
          {pinAction !== 'set' || pinTarget?.pin_enabled ? (
            <Input.Password
              value={currentPin}
              onChange={(event) => {
                setCurrentPin(event.target.value.replace(/\D/g, '').slice(0, 4))
                setPinError(null)
              }}
              maxLength={4}
              autoFocus
              placeholder="Current 4-digit PIN"
              aria-label="Current profile PIN"
            />
          ) : null}
          {pinAction !== 'remove' ? (
            <>
              <Input.Password
                value={newPin}
                onChange={(event) => {
                  setNewPin(event.target.value.replace(/\D/g, '').slice(0, 4))
                  setPinError(null)
                }}
                maxLength={4}
                autoFocus={pinAction === 'set' && !pinTarget?.pin_enabled}
                placeholder="New 4-digit PIN"
                aria-label="New profile PIN"
              />
              <Input.Password
                value={confirmPin}
                onChange={(event) => {
                  setConfirmPin(event.target.value.replace(/\D/g, '').slice(0, 4))
                  setPinError(null)
                }}
                maxLength={4}
                placeholder="Confirm new PIN"
                aria-label="Confirm new profile PIN"
              />
            </>
          ) : null}
          {pinError ? <Alert type="error" showIcon message={pinError} /> : null}
        </Space>
      </Modal>
    </div>
  )
}
