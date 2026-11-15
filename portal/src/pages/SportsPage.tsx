import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  DeleteOutlined,
  PlusOutlined,
  ReloadOutlined,
  StarOutlined,
  TrophyOutlined,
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
  Select,
  Space,
  Tag,
  Typography,
} from 'antd'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import { rpc } from '@/api/client'
import {
  useRadar,
  useRadarCatalog,
  useRadarFixtures,
  useRadarLeagueSearch,
  useRadarPrefs,
  useRadarTeamSearch,
  useRadarTeams,
} from '@/api/hooks'
import type { RadarFollow, RadarPrefs, RadarTeamFollow } from '@/api/types'
import { PageHeader } from '@/components/PageHeader'
import { humanError } from '@/lib/queryClient'
import dayjs from 'dayjs'
import {
  buildRadarPush,
  catalogSelectGroups,
  leagueDisplay,
  moveItem,
  teamFollowFromSearch,
  upcomingFixtures,
} from '@/lib/radar'
import { useActiveProfile } from '@/profiles/ProfileProvider'

const { Paragraph, Text } = Typography

const DEFAULT_PREFS: RadarPrefs = {
  featured_event_id: '',
  opt_in_state: 'unset',
  promo_dismissed: false,
}

interface Draft {
  follows: RadarFollow[]
  teams: RadarTeamFollow[]
  prefs: RadarPrefs
}

export function SportsPage() {
  const profile = useActiveProfile()
  const profileId = profile?.profile_index ?? 1
  const followsQuery = useRadar(profileId)
  const teamsQuery = useRadarTeams(profileId)
  const prefsQuery = useRadarPrefs(profileId)
  const catalogQuery = useRadarCatalog()
  const { message } = App.useApp()
  const queryClient = useQueryClient()

  const [baseline, setBaseline] = useState<Draft | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [saving, setSaving] = useState(false)
  const [leagueQuery, setLeagueQuery] = useState('')
  const [teamQuery, setTeamQuery] = useState('')
  const initialised = useRef(false)

  useEffect(() => {
    initialised.current = false
    setBaseline(null)
    setDraft(null)
  }, [profileId])

  useEffect(() => {
    if (initialised.current) return
    if (!followsQuery.isSuccess || !teamsQuery.isSuccess || !prefsQuery.isSuccess) return
    const next: Draft = {
      follows: followsQuery.data ?? [],
      teams: teamsQuery.data ?? [],
      prefs: prefsQuery.data ?? DEFAULT_PREFS,
    }
    setBaseline(next)
    setDraft(next)
    initialised.current = true
  }, [followsQuery.data, followsQuery.isSuccess, teamsQuery.data, teamsQuery.isSuccess, prefsQuery.data, prefsQuery.isSuccess])

  const leagueSearch = useRadarLeagueSearch(leagueQuery)
  const teamSearch = useRadarTeamSearch(teamQuery)

  const upcomingLeagueIds = (draft?.follows ?? []).map((follow) => follow.league_id)
  const upcomingTeamIds = (draft?.teams ?? []).map((team) => team.team_id)
  const fixturesQuery = useRadarFixtures(upcomingLeagueIds, upcomingTeamIds)
  const upcoming = fixturesQuery.data
    ? upcomingFixtures(fixturesQuery.data.fixtures, fixturesQuery.data.teamFixtures)
    : []

  const catalog = catalogQuery.data
  const followedIds = useMemo(
    () => new Set((draft?.follows ?? []).map((follow) => follow.league_id)),
    [draft?.follows],
  )
  const followedTeamIds = useMemo(
    () => new Set((draft?.teams ?? []).map((team) => team.team_id)),
    [draft?.teams],
  )
  const leagueResults = (leagueSearch.data ?? []).filter(
    (league) => !followedIds.has(league.id),
  )
  const teamResults = (teamSearch.data ?? []).filter((team) => !followedTeamIds.has(team.id))
  const dirty = Boolean(
    baseline && draft && JSON.stringify(baseline) !== JSON.stringify(draft),
  )
  const loading = !draft && (followsQuery.isLoading || teamsQuery.isLoading || prefsQuery.isLoading)

  const update = (change: (current: Draft) => Draft) => {
    setDraft((current) => (current ? change(current) : current))
  }

  const addCatalogLeague = (leagueId: string) => {
    const league = catalog?.categories
      .flatMap((category) => category.leagues)
      .find((entry) => entry.id === leagueId)
    if (!league) return
    update((current) => ({
      ...current,
      follows: [
        ...current.follows,
        {
          league_id: league.id,
          sport: league.sport ?? '',
          name: null,
          badge: null,
          banner: null,
          keywords: null,
          custom: false,
          sort_order: current.follows.length,
        },
      ],
    }))
  }

  const addSearchedLeague = (leagueId: string) => {
    const league = leagueSearch.data?.find((entry) => entry.id === leagueId)
    if (!league || followedIds.has(league.id)) return
    update((current) => ({
      ...current,
      follows: [
        ...current.follows,
        {
          league_id: league.id,
          sport: league.sport ?? '',
          name: league.name,
          badge: league.badge,
          banner: league.banner,
          keywords: league.keywords ?? [],
          custom: true,
          sort_order: current.follows.length,
        },
      ],
    }))
  }

  const addTeam = (teamId: string) => {
    const team = teamSearch.data?.find((entry) => entry.id === teamId)
    if (!team || followedTeamIds.has(team.id)) return
    update((current) => ({
      ...current,
      teams: [...current.teams, teamFollowFromSearch(team, current.teams.length)],
    }))
  }

  const refresh = () => {
    initialised.current = false
    setBaseline(null)
    setDraft(null)
    void followsQuery.refetch()
    void teamsQuery.refetch()
    void prefsQuery.refetch()
    void catalogQuery.refetch()
  }

  const save = async () => {
    if (!draft) return
    setSaving(true)
    try {
      const payload = buildRadarPush(draft.follows, draft.teams, draft.prefs)
      await rpc('sync_push_radar', {
        p_profile_id: profileId,
        p_follows: payload.p_follows,
        p_teams: payload.p_teams,
        p_prefs: payload.p_prefs,
      })
      setBaseline(draft)
      queryClient.setQueryData(['radar', profileId], draft.follows)
      message.success('Sports saved. Apps pull the new follows on the next sync.')
    } catch (error) {
      message.error(humanError(error))
    } finally {
      setSaving(false)
    }
  }

  const followedLeagues = draft?.follows ?? []
  const followedTeams = draft?.teams ?? []
  const catalogGroups = catalogSelectGroups(catalog, followedIds)

  return (
    <div>
      <PageHeader
        title="Sports"
        description="Leagues and teams followed in Sports Centre, synced to every device."
        extra={
          <Space wrap>
            {dirty ? <Tag color="gold">Unsaved</Tag> : null}
            <Button icon={<ReloadOutlined />} onClick={refresh}>
              Refresh
            </Button>
            <Button onClick={() => setDraft(baseline)} disabled={!dirty || saving}>
              Discard
            </Button>
            <Button type="primary" onClick={() => void save()} loading={saving} disabled={!dirty}>
              Save changes
            </Button>
          </Space>
        }
      />

      <Alert
        type="info"
        showIcon
        icon={<TrophyOutlined />}
        style={{ marginBottom: 16 }}
        message="This is the same follow list the apps use"
        description="Changes sync to your apps within seconds, and the apps use this list to show games for the leagues and teams you follow."
      />

      {loading ? <Card loading /> : null}

      <Card
        title="Followed leagues"
        style={{ marginBottom: 16 }}
        extra={<Tag>{followedLeagues.length}</Tag>}
      >
        {followedLeagues.length ? (
          <List
            dataSource={followedLeagues}
            renderItem={(follow, index) => {
              const display = leagueDisplay(catalog, follow)
              return (
                <List.Item
                  actions={[
                    <Button
                      key="up"
                      type="text"
                      size="small"
                      aria-label="Move up"
                      icon={<ArrowUpOutlined />}
                      disabled={index === 0}
                      onClick={() =>
                        update((current) => ({
                          ...current,
                          follows: moveItem(current.follows, index, -1),
                        }))
                      }
                    />,
                    <Button
                      key="down"
                      type="text"
                      size="small"
                      aria-label="Move down"
                      icon={<ArrowDownOutlined />}
                      disabled={index === followedLeagues.length - 1}
                      onClick={() =>
                        update((current) => ({
                          ...current,
                          follows: moveItem(current.follows, index, 1),
                        }))
                      }
                    />,
                    <Button
                      key="remove"
                      type="text"
                      danger
                      size="small"
                      aria-label="Remove league"
                      icon={<DeleteOutlined />}
                      onClick={() =>
                        update((current) => ({
                          ...current,
                          follows: current.follows.filter(
                            (entry) => entry.league_id !== follow.league_id,
                          ),
                        }))
                      }
                    />,
                  ]}
                >
                  <List.Item.Meta
                    avatar={
                      <Avatar
                        shape="square"
                        src={display.badge ?? undefined}
                        style={{ background: '#1f1c15' }}
                      >
                        {(display.name || '?').slice(0, 1).toUpperCase()}
                      </Avatar>
                    }
                    title={
                      <Space wrap>
                        <Text strong>{display.name}</Text>
                        {follow.custom ? <Tag color="gold">Custom</Tag> : null}
                      </Space>
                    }
                    description={display.sport || '—'}
                  />
                </List.Item>
              )
            }}
          />
        ) : (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="No leagues followed yet. Search for a league below."
          />
        )}

        <div style={{ marginTop: 16, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <Select
            aria-label="Add a league from the catalog"
            showSearch
            optionFilterProp="label"
            placeholder="Add a league from the catalog"
            options={catalogGroups}
            value={null}
            loading={catalogQuery.isLoading}
            onChange={(value: string) => addCatalogLeague(value)}
            style={{ minWidth: 320, flex: 1 }}
            notFoundContent={
              catalogQuery.error ? 'Catalog unavailable' : 'Every catalog league is followed'
            }
          />
        </div>
        <div style={{ marginTop: 12 }}>
          <Input.Search
            aria-label="Search leagues"
            placeholder="Search all leagues (e.g. Eredivisie)"
            allowClear
            enterButton="Search"
            loading={leagueSearch.isFetching}
            onSearch={(value) => setLeagueQuery(value)}
          />
          {leagueSearch.error ? (
            <Paragraph type="danger" style={{ margin: '8px 0 0' }}>
              {humanError(leagueSearch.error)}
            </Paragraph>
          ) : null}
          {leagueResults.length ? (
            <List
              size="small"
              dataSource={leagueResults}
              renderItem={(league) => (
                <List.Item
                  actions={[
                    <Button
                      key="add"
                      type="link"
                      size="small"
                      icon={<PlusOutlined />}
                      onClick={() => addSearchedLeague(league.id)}
                    >
                      Follow
                    </Button>,
                  ]}
                >
                  <List.Item.Meta
                    avatar={
                      <Avatar shape="square" src={league.badge ?? undefined} style={{ background: '#1f1c15' }}>
                        {(league.name || '?').slice(0, 1).toUpperCase()}
                      </Avatar>
                    }
                    title={league.name}
                    description={league.sport ?? 'League'}
                  />
                </List.Item>
              )}
            />
          ) : null}
        </div>
      </Card>

      <Card
        title="Followed teams"
        style={{ marginBottom: 16 }}
        extra={<Tag>{followedTeams.length}</Tag>}
      >
        {followedTeams.length ? (
          <List
            dataSource={followedTeams}
            renderItem={(team) => (
              <List.Item
                actions={[
                  <Button
                    key="remove"
                    type="text"
                    danger
                    size="small"
                    aria-label="Remove team"
                    icon={<DeleteOutlined />}
                    onClick={() =>
                      update((current) => ({
                        ...current,
                        teams: current.teams.filter((entry) => entry.team_id !== team.team_id),
                      }))
                    }
                  />,
                ]}
              >
                <List.Item.Meta
                  avatar={
                    <Avatar shape="square" src={team.badge ?? undefined} style={{ background: '#1f1c15' }}>
                      {(team.name || '?').slice(0, 1).toUpperCase()}
                    </Avatar>
                  }
                  title={team.name}
                  description={[team.league, team.sport].filter(Boolean).join(' · ')}
                />
              </List.Item>
            )}
          />
        ) : (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="No teams followed yet. Search for a team below."
          />
        )}

        <div style={{ marginTop: 16 }}>
          <Input.Search
            aria-label="Search teams"
            placeholder="Search a team (e.g. Arsenal)"
            allowClear
            enterButton="Search"
            loading={teamSearch.isFetching}
            onSearch={(value) => setTeamQuery(value)}
          />
          {teamSearch.error ? (
            <Paragraph type="danger" style={{ margin: '8px 0 0' }}>
              {humanError(teamSearch.error)}
            </Paragraph>
          ) : null}
          {teamResults.length ? (
            <List
              size="small"
              dataSource={teamResults}
              renderItem={(team) => (
                <List.Item
                  actions={[
                    <Button
                      key="add"
                      type="link"
                      size="small"
                      icon={<PlusOutlined />}
                      onClick={() => addTeam(team.id)}
                    >
                      Follow
                    </Button>,
                  ]}
                >
                  <List.Item.Meta
                    avatar={
                      <Avatar shape="square" src={team.badge ?? undefined} style={{ background: '#1f1c15' }}>
                        {(team.name || '?').slice(0, 1).toUpperCase()}
                      </Avatar>
                    }
                    title={team.name}
                    description={[team.league, team.country, team.sport].filter(Boolean).join(' · ')}
                  />
                </List.Item>
              )}
            />
          ) : null}
        </div>
      </Card>

      <Card
        title="Upcoming games"
        style={{ marginBottom: 16 }}
        extra={<Tag>{upcoming.length}</Tag>}
      >
        {fixturesQuery.isLoading ? (
          <Text type="secondary">Loading fixtures…</Text>
        ) : fixturesQuery.error ? (
          <Paragraph type="danger" style={{ margin: 0 }}>
            {humanError(fixturesQuery.error)}
          </Paragraph>
        ) : upcoming.length ? (
          <List
            dataSource={upcoming}
            renderItem={(fixture) => {
              const score =
                fixture.homeScore != null && fixture.awayScore != null
                  ? `${fixture.homeScore} – ${fixture.awayScore}`
                  : null
              const status =
                fixture.status && !['Scheduled', 'NS', 'Not Started'].includes(fixture.status)
                  ? fixture.status
                  : null
              return (
                <List.Item
                  extra={
                    <Space direction="vertical" align="end" size={2}>
                      <Text strong>{dayjs(fixture.ts).format('ddd D MMM, HH:mm')}</Text>
                      {score ? <Tag color="green">{score}</Tag> : null}
                      {status ? <Tag>{status}</Tag> : null}
                    </Space>
                  }
                >
                  <List.Item.Meta
                    avatar={
                      <Space size={4}>
                        <Avatar
                          shape="square"
                          size={36}
                          src={fixture.homeBadge ?? undefined}
                          style={{ background: '#1f1c15' }}
                        >
                          {(fixture.home ?? '?').slice(0, 1).toUpperCase()}
                        </Avatar>
                        <Avatar
                          shape="square"
                          size={36}
                          src={fixture.awayBadge ?? undefined}
                          style={{ background: '#1f1c15' }}
                        >
                          {(fixture.away ?? '?').slice(0, 1).toUpperCase()}
                        </Avatar>
                      </Space>
                    }
                    title={`${fixture.home ?? 'TBD'} v ${fixture.away ?? 'TBD'}`}
                    description={[fixture.league, fixture.sport].filter(Boolean).join(' · ')}
                  />
                </List.Item>
              )
            }}
          />
        ) : (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="No upcoming games for these follows. Check back closer to match day."
          />
        )}
      </Card>

      <Paragraph type="secondary">
        <StarOutlined /> Fixtures and playback stay on the clients; the hub stores this follow list
        and serves the catalog, search, and fixture feed they read.
      </Paragraph>
    </div>
  )
}
