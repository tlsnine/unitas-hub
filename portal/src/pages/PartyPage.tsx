import {
  CopyOutlined,
  LoginOutlined,
  PlusOutlined,
  SendOutlined,
  UsergroupAddOutlined,
} from '@ant-design/icons'
import {
  Alert,
  App,
  Avatar,
  Button,
  Card,
  Empty,
  Input,
  List,
  Popconfirm,
  Select,
  Space,
  Switch,
  Tag,
  Typography,
} from 'antd'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { rpc } from '@/api/client'
import {
  queryKeys,
  useLibrary,
  usePartyMessages,
  usePartySnapshot,
  useSendPartyMessage,
} from '@/api/hooks'
import type { LibraryItem, PartyPreview, PartySnapshot } from '@/api/types'
import { PageHeader } from '@/components/PageHeader'
import {
  formatPartyCode,
  formatSentAt,
  isCompletePartyCode,
  normalizePartyCode,
  partyErrorText,
  partyMediaFromLibrary,
  partyMediaTitle,
  portalDeviceId,
} from '@/lib/party'
import { humanError } from '@/lib/queryClient'
import { useProfileContext } from '@/profiles/ProfileProvider'

const { Text, Paragraph } = Typography

export function PartyPage() {
  const [params, setParams] = useSearchParams()
  const deviceId = useMemo(() => portalDeviceId(), [])
  const { activeProfile } = useProfileContext()
  const profileId = activeProfile?.profile_index ?? 1
  const displayName = activeProfile?.name?.trim() || 'Guest'
  const { message } = App.useApp()
  const client = useQueryClient()

  const [partyId, setPartyId] = useState<string | null>(null)
  const [codeInput, setCodeInput] = useState(() => normalizePartyCode(params.get('code') ?? ''))
  const [selectedTitle, setSelectedTitle] = useState<string | undefined>(undefined)
  const [draft, setDraft] = useState('')

  const library = useLibrary(profileId)
  const snapshot = usePartySnapshot(partyId, deviceId)
  const messages = usePartyMessages(partyId, deviceId)
  const sendMessage = useSendPartyMessage(partyId ?? '', deviceId)

  const party = snapshot.data?.party ?? null
  const members = snapshot.data?.members ?? []
  const selfId = snapshot.data?.member_id ?? null
  const isHost = Boolean(party && selfId && party.host_member_id === selfId)

  const identity = {
    p_device_id: deviceId,
    p_display_name: displayName,
    p_avatar_url: activeProfile?.avatar_url ?? null,
    p_avatar_color: activeProfile?.avatar_color_hex ?? null,
    p_profile_index: profileId,
  }

  // A seat that is gone (left elsewhere, removed, party ended) drops the panel.
  const seatError = snapshot.data?.error ?? null
  useEffect(() => {
    if (!partyId || !seatError) return
    if (seatError === 'not_member' || seatError === 'party_ended' || seatError === 'party_not_found') {
      setPartyId(null)
      message.info(partyErrorText(seatError))
    }
  }, [partyId, seatError, message])

  const preview = useQuery({
    queryKey: ['party-preview', codeInput],
    queryFn: () => rpc<PartyPreview>('watch_party_preview', { p_code: codeInput }),
    enabled: !partyId && isCompletePartyCode(codeInput),
    retry: false,
    staleTime: 10_000,
  })

  const created = useMutation({
    mutationFn: (item: LibraryItem) =>
      rpc<PartySnapshot>('watch_party_create', {
        ...identity,
        p_media: partyMediaFromLibrary(item),
        p_playback: null,
      }),
    onSuccess: (result) => {
      if (result.error) {
        message.error(partyErrorText(result.error))
        return
      }
      if (result.party) {
        setPartyId(result.party.id)
        message.success('Party started')
      }
    },
    onError: (error) => message.error(humanError(error)),
  })

  const joined = useMutation({
    mutationFn: (code: string) =>
      rpc<PartySnapshot>('watch_party_join', { ...identity, p_code: code }),
    onSuccess: (result) => {
      if (result.error) {
        message.error(partyErrorText(result.error))
        return
      }
      if (result.party) {
        setPartyId(result.party.id)
        if (params.has('code')) setParams({}, { replace: true })
      }
    },
    onError: (error) => message.error(humanError(error)),
  })

  const follow = (name: string, args: Record<string, unknown>) =>
    rpc<PartySnapshot>(name, { p_party_id: partyId, p_device_id: deviceId, ...args })

  const invalidateParty = () => {
    if (partyId) void client.invalidateQueries({ queryKey: queryKeys.party(partyId, deviceId) })
  }

  const hostOnly = useMutation({
    mutationFn: (value: boolean) => follow('watch_party_set_host_only', { p_host_only: value }),
    onSuccess: (result) => {
      if (result.error) message.error(partyErrorText(result.error))
      invalidateParty()
    },
    onError: (error) => message.error(humanError(error)),
  })

  const removeMember = useMutation({
    mutationFn: (memberId: string) => follow('watch_party_remove_member', { p_member_id: memberId }),
    onSuccess: (result) => {
      if (result.error) message.error(partyErrorText(result.error))
      invalidateParty()
    },
    onError: (error) => message.error(humanError(error)),
  })

  const leave = useMutation({
    mutationFn: () => follow('watch_party_leave', {}),
    onSuccess: () => {
      setPartyId(null)
      message.success('Left the party')
    },
    onError: (error) => message.error(humanError(error)),
  })

  const end = useMutation({
    mutationFn: () => follow('watch_party_end', {}),
    onSuccess: (result) => {
      if (result.error) {
        message.error(partyErrorText(result.error))
        return
      }
      setPartyId(null)
      message.success('Party ended')
    },
    onError: (error) => message.error(humanError(error)),
  })

  const copy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value)
      message.success(`${label} copied`)
    } catch {
      message.warning('Copy failed — select the text instead')
    }
  }

  const submitMessage = () => {
    const body = draft.trim()
    if (!body) return
    sendMessage.mutate(body, {
      onSuccess: (result) => {
        if (result.error) {
          message.error(partyErrorText(result.error))
          return
        }
        setDraft('')
      },
      onError: (error) => message.error(humanError(error)),
    })
  }

  if (partyId) {
    const inviteLink = `${window.location.origin}/party?code=${party?.code ?? ''}`
    return (
      <div>
        <PageHeader
          title={party?.media ? partyMediaTitle(party.media) : 'Watch party'}
          description={party ? `Watch party · ${party.code}` : 'Watch party'}
        />

        {seatError && seatError !== 'not_member' ? (
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 16 }}
            message={partyErrorText(seatError)}
          />
        ) : null}

        <Space direction="vertical" size="middle" style={{ width: '100%', maxWidth: 860 }}>
          <Card
            title={
              <Space wrap>
                <Text strong code style={{ fontSize: 18, letterSpacing: '0.12em' }}>
                  {formatPartyCode(party?.code ?? '')}
                </Text>
                <Button
                  size="small"
                  icon={<CopyOutlined />}
                  onClick={() => void copy(party?.code ?? '', 'Code')}
                >
                  Copy code
                </Button>
                <Button
                  size="small"
                  icon={<CopyOutlined />}
                  onClick={() => void copy(inviteLink, 'Invite link')}
                >
                  Copy invite link
                </Button>
              </Space>
            }
            extra={
              <Tag icon={<UsergroupAddOutlined />}>
                {members.length} of {party?.max_members ?? '—'} seats
              </Tag>
            }
          >
            {party?.media?.poster ? (
              <img
                src={party.media.poster}
                alt=""
                style={{ width: 96, borderRadius: 8, float: 'left', marginRight: 16 }}
              />
            ) : null}
            <Paragraph type="secondary" style={{ marginBottom: 8 }}>
              {party?.media?.description || 'Everyone joins with the code and watches together.'}
            </Paragraph>
            <div style={{ clear: 'both' }} />
          </Card>

          <Card title="Members">
            <List
              dataSource={members}
              locale={{ emptyText: <Empty description="No members yet" /> }}
              renderItem={(member) => (
                <List.Item
                  actions={
                    isHost && member.id !== selfId
                      ? [
                          <Popconfirm
                            key="remove"
                            title="Remove this member?"
                            okText="Remove"
                            okButtonProps={{ danger: true }}
                            onConfirm={() => removeMember.mutate(member.id)}
                          >
                            <Button size="small" danger type="text" loading={removeMember.isPending}>
                              Remove
                            </Button>
                          </Popconfirm>,
                        ]
                      : undefined
                  }
                >
                  <List.Item.Meta
                    avatar={
                      <Avatar
                        src={member.avatar_url ?? undefined}
                        style={{ background: member.avatar_color ?? undefined }}
                      >
                        {member.display_name.slice(0, 1).toUpperCase()}
                      </Avatar>
                    }
                    title={
                      <Space wrap>
                        <Text strong>{member.display_name}</Text>
                        {member.id === party?.host_member_id ? <Tag color="gold">Host</Tag> : null}
                        {member.id === selfId ? <Tag color="blue">You</Tag> : null}
                      </Space>
                    }
                  />
                </List.Item>
              )}
            />
          </Card>

          {isHost ? (
            <Card title="Host controls">
              <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                <Space>
                  <Switch
                    aria-label="Only the host can control playback"
                    checked={Boolean(party?.host_only)}
                    loading={hostOnly.isPending}
                    onChange={(value) => hostOnly.mutate(value)}
                  />
                  <Text>Only the host can control playback</Text>
                </Space>
                <Space wrap>
                  <Popconfirm
                    title="End the party for everyone?"
                    okText="End party"
                    okButtonProps={{ danger: true }}
                    onConfirm={() => end.mutate()}
                  >
                    <Button danger loading={end.isPending}>
                      End party
                    </Button>
                  </Popconfirm>
                  <Button onClick={() => leave.mutate()} loading={leave.isPending}>
                    Leave party
                  </Button>
                </Space>
              </Space>
            </Card>
          ) : (
            <Card title="Controls">
              <Button onClick={() => leave.mutate()} loading={leave.isPending}>
                Leave party
              </Button>
            </Card>
          )}

          <Card title="Chat">
            <List
              dataSource={messages.data?.messages ?? []}
              locale={{ emptyText: <Empty description="No messages yet" /> }}
              style={{ maxHeight: 320, overflowY: 'auto' }}
              renderItem={(entry) => (
                <List.Item>
                  <List.Item.Meta
                    title={
                      <Space wrap>
                        <Text strong>{entry.name || 'Guest'}</Text>
                        <Text type="secondary" style={{ fontSize: 12 }}>
                          {formatSentAt(entry.sent_at)}
                        </Text>
                      </Space>
                    }
                    description={<Text>{entry.body}</Text>}
                  />
                </List.Item>
              )}
            />
            <Space.Compact style={{ width: '100%', marginTop: 12 }}>
              <Input
                aria-label="Message"
                value={draft}
                maxLength={500}
                placeholder="Say something"
                onChange={(event) => setDraft(event.target.value)}
                onPressEnter={submitMessage}
              />
              <Button
                type="primary"
                icon={<SendOutlined />}
                loading={sendMessage.isPending}
                onClick={submitMessage}
              >
                Send
              </Button>
            </Space.Compact>
          </Card>
        </Space>
      </div>
    )
  }

  const previewBody = preview.data
  const previewError = previewBody?.error ?? null
  const titles = library.data ?? []

  return (
    <div>
      <PageHeader
        title="Watch party"
        description="Watch the same title together: one code, one shared seat per device."
      />

      <Space direction="vertical" size="middle" style={{ width: '100%', maxWidth: 860 }}>
        <Card title="Join a party">
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <Input
              aria-label="Party code"
              value={formatPartyCode(codeInput)}
              placeholder="ABC 234"
              maxLength={7}
              style={{ letterSpacing: '0.28em', textTransform: 'uppercase', maxWidth: 260 }}
              onChange={(event) => setCodeInput(normalizePartyCode(event.target.value))}
            />
            {previewError ? (
              <Alert type="warning" showIcon message={partyErrorText(previewError)} />
            ) : previewBody?.media ? (
              <Space>
                {previewBody.media.poster ? (
                  <img
                    src={previewBody.media.poster}
                    alt=""
                    style={{ width: 48, borderRadius: 6 }}
                  />
                ) : null}
                <div>
                  <Text strong>{partyMediaTitle(previewBody.media)}</Text>
                  <div>
                    <Text type="secondary">
                      {previewBody.host?.display_name
                        ? `Hosted by ${previewBody.host.display_name} · `
                        : ''}
                      {previewBody.members} of {previewBody.max_members} seats taken
                    </Text>
                  </div>
                </div>
              </Space>
            ) : null}
            <Button
              type="primary"
              icon={<LoginOutlined />}
              disabled={!isCompletePartyCode(codeInput)}
              loading={joined.isPending}
              onClick={() => joined.mutate(normalizePartyCode(codeInput))}
            >
              Join party
            </Button>
          </Space>
        </Card>

        <Card title="Start a party">
          {titles.length ? (
            <Space wrap>
              <Select
                aria-label="Title to start the party"
                showSearch
                value={selectedTitle}
                placeholder="Pick a title from your library"
                style={{ minWidth: 320 }}
                optionFilterProp="label"
                options={titles.map((item) => ({
                  value: item.id,
                  label: item.name || item.content_id,
                }))}
                onChange={setSelectedTitle}
              />
              <Button
                type="primary"
                icon={<PlusOutlined />}
                disabled={!selectedTitle}
                loading={created.isPending}
                onClick={() => {
                  const item = titles.find((entry) => entry.id === selectedTitle)
                  if (item) created.mutate(item)
                }}
              >
                Start party
              </Button>
            </Space>
          ) : (
            <Alert
              type="info"
              showIcon
              message="Your library is empty"
              description="Add a title to your library in one of the apps, then come back to start a party from it."
            />
          )}
        </Card>
      </Space>
    </div>
  )
}
