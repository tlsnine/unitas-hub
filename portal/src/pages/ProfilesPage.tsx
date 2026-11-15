import { ArrowUpOutlined, CopyOutlined, EditOutlined, PlusOutlined } from '@ant-design/icons'
import {
  App,
  Avatar,
  Button,
  Card,
  Checkbox,
  Col,
  Empty,
  Form,
  Input,
  Modal,
  Popconfirm,
  Row,
  Select,
  Space,
  Tag,
  Typography,
} from 'antd'
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { rpc } from '@/api/client'
import { queryKeys } from '@/api/hooks'
import type { Profile } from '@/api/types'
import { PageHeader } from '@/components/PageHeader'
import { humanError } from '@/lib/queryClient'
import { useProfileContext } from '@/profiles/ProfileProvider'

const { Text } = Typography

interface ProfileForm {
  name: string
  avatar_color_hex: string
}

interface CopyForm {
  source_profile_id: number
  copy_tv: boolean
  copy_mobile: boolean
  copy_desktop: boolean
  copy_provider_credentials: boolean
  replace_provider_credentials: boolean
}

export function ProfilesPage() {
  const { profiles, activeProfile, setActiveProfile, refresh, loading } = useProfileContext()
  const client = useQueryClient()
  const { message } = App.useApp()
  const [editing, setEditing] = useState<Profile | null>(null)
  const [creating, setCreating] = useState(false)
  const [copyTarget, setCopyTarget] = useState<Profile | null>(null)
  const [form] = Form.useForm<ProfileForm>()
  const [createForm] = Form.useForm<ProfileForm>()
  const [copyForm] = Form.useForm<CopyForm>()

  const save = useMutation({
    mutationFn: async (values: ProfileForm) => {
      if (!editing) return
      await rpc('sync_patch_profile', {
        p_profile_id: editing.profile_index,
        p_name: values.name.trim(),
        p_avatar_color_hex: values.avatar_color_hex,
      })
    },
    onSuccess: () => {
      setEditing(null)
      refresh()
      void client.invalidateQueries({ queryKey: queryKeys.profiles })
      message.success('Profile updated')
    },
    onError: (error) => message.error(humanError(error)),
  })

  const nextIndex = profiles.length
    ? Math.max(...profiles.map((profile) => profile.profile_index)) + 1
    : 1

  const create = useMutation({
    mutationFn: async (values: ProfileForm) => {
      const payload = [
        ...profiles.map((profile) => ({
          profile_index: profile.profile_index,
          name: profile.name,
          avatar_color_hex: profile.avatar_color_hex,
          uses_primary_addons: profile.uses_primary_addons,
          uses_primary_plugins: profile.uses_primary_plugins,
          avatar_id: profile.avatar_id,
          avatar_url: profile.avatar_url,
        })),
        {
          profile_index: nextIndex,
          name: values.name.trim(),
          avatar_color_hex: values.avatar_color_hex,
          uses_primary_addons: false,
          uses_primary_plugins: false,
        },
      ]
      await rpc('sync_push_profiles', {
        p_profiles: payload,
        p_client_max_profiles: 6,
        p_origin_client_id: 'unitas-portal',
      })
    },
    onSuccess: () => {
      setCreating(false)
      createForm.resetFields()
      refresh()
      void client.invalidateQueries({ queryKey: queryKeys.profiles })
      message.success('Profile created')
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

  return (
    <div>
      <PageHeader
        title="Profiles"
        description="Profiles share one account and keep their own library, settings, and IPTV sources."
        extra={
          <Button
            type="primary"
            icon={<PlusOutlined />}
            disabled={profiles.length >= 6}
            title={profiles.length >= 6 ? 'Up to 6 profiles per account' : 'Create a profile'}
            onClick={() => {
              createForm.setFieldsValue({ name: '', avatar_color_hex: '#f5b301' })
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
                createForm.setFieldsValue({ name: 'Primary', avatar_color_hex: '#f5b301' })
                setCreating(true)
              }}
            >
              Create primary profile
            </Button>
          </Empty>
        </div>
      ) : (
        <Row gutter={[16, 16]}>
          {profiles.map((profile) => (
            <Col xs={24} sm={12} lg={8} key={profile.id}>
              <Card
                className={profile.id === activeProfile?.id ? 'profile-card active' : 'profile-card'}
                actions={[
                  <Button
                    key="edit"
                    type="text"
                    icon={<EditOutlined />}
                    onClick={() => {
                      setEditing(profile)
                      form.setFieldsValue({
                        name: profile.name,
                        avatar_color_hex: profile.avatar_color_hex,
                      })
                    }}
                  >
                    Edit
                  </Button>,
                  <Button
                    key="activate"
                    type="text"
                    disabled={profile.id === activeProfile?.id}
                    onClick={() => setActiveProfile(profile)}
                  >
                    {profile.id === activeProfile?.id ? 'Active' : 'Use profile'}
                  </Button>,
                  ...(profile.profile_index !== 1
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
                            loading={promote.isPending}
                          >
                            Make primary
                          </Button>
                        </Popconfirm>,
                      ]
                    : []),
                  <Button
                    key="copy"
                    type="text"
                    icon={<CopyOutlined />}
                    disabled={profiles.length < 2}
                    onClick={() => {
                      const source = profiles.find((item) => item.id !== profile.id)
                      setCopyTarget(profile)
                      copyForm.setFieldsValue({
                        source_profile_id: source?.profile_index ?? 1,
                        copy_tv: true,
                        copy_mobile: false,
                        copy_desktop: false,
                        copy_provider_credentials: true,
                        replace_provider_credentials: false,
                      })
                    }}
                  >
                    Copy setup
                  </Button>,
                ]}
              >
                <Space align="start">
                  <Avatar size={48} style={{ background: profile.avatar_color_hex }}>
                    {(profile.name || 'P').slice(0, 1).toUpperCase()}
                  </Avatar>
                  <div>
                    <Text strong>{profile.name || `Profile ${profile.profile_index}`}</Text>
                    <div>
                      <Tag>#{profile.profile_index}</Tag>
                      {profile.profile_index === 1 ? <Tag color="gold">Primary</Tag> : null}
                      {profile.pin_enabled ? <Tag color="green">PIN</Tag> : null}
                    </div>
                  </div>
                </Space>
              </Card>
            </Col>
          ))}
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
          <Form.Item name="avatar_color_hex" label="Avatar color" rules={[{ required: true }]}>
            <Input type="color" style={{ width: 80, padding: 2 }} />
          </Form.Item>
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
          <Form.Item name="avatar_color_hex" label="Avatar color" rules={[{ required: true }]}>
            <Input type="color" style={{ width: 80, padding: 2 }} />
          </Form.Item>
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
    </div>
  )
}
