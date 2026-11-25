import {
  ApiOutlined,
  AppstoreOutlined,
  CloudDownloadOutlined,
  CommentOutlined,
  CompassOutlined,
  DesktopOutlined,
  GlobalOutlined,
  HomeOutlined,
  LaptopOutlined,
  LogoutOutlined,
  MobileOutlined,
  PlayCircleOutlined,
  QrcodeOutlined,
  SafetyOutlined,
  SettingOutlined,
  TeamOutlined,
  ToolOutlined,
  TrophyOutlined,
  UsergroupAddOutlined,
  VideoCameraOutlined,
} from '@ant-design/icons'
import { Alert, Avatar, Button, Layout, Menu, Select, Space, Tooltip, Typography } from 'antd'
import { useMemo, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '@/auth/AuthProvider'
import { AccentPicker } from '@/components/AccentPicker'
import { ProfilePinGate } from '@/profiles/ProfilePinGate'
import { useProfileContext } from '@/profiles/ProfileProvider'

const { Header, Sider, Content } = Layout
const { Text } = Typography

const menuItems = [
  { key: '/', icon: <HomeOutlined />, label: 'Overview' },
  {
    key: 'main',
    label: 'Main',
    type: 'group' as const,
    children: [
      { key: '/watch-progress', icon: <PlayCircleOutlined />, label: 'Watch progress' },
      { key: '/watched', icon: <SafetyOutlined />, label: 'Watched' },
      { key: '/library', icon: <AppstoreOutlined />, label: 'Library' },
      { key: '/explore', icon: <CompassOutlined />, label: 'Explore' },
      { key: '/collections', icon: <AppstoreOutlined />, label: 'Collections' },
      { key: '/party', icon: <CommentOutlined />, label: 'Watch party' },
    ],
  },
  {
    key: 'sources',
    label: 'Sources',
    type: 'group' as const,
    children: [
      { key: '/iptv', icon: <GlobalOutlined />, label: 'IPTV playlists' },
      { key: '/addons', icon: <CloudDownloadOutlined />, label: 'Addons' },
      { key: '/services', icon: <ApiOutlined />, label: 'Services' },
      { key: '/plugins', icon: <ToolOutlined />, label: 'Plugins' },
      { key: '/sports', icon: <TrophyOutlined />, label: 'Sports' },
    ],
  },
  {
    key: 'settings',
    label: 'App settings',
    type: 'group' as const,
    children: [
      { key: '/settings/tv', icon: <DesktopOutlined />, label: 'TV settings' },
      { key: '/settings/desktop', icon: <LaptopOutlined />, label: 'Desktop settings' },
      { key: '/settings/mobile', icon: <MobileOutlined />, label: 'Mobile settings' },
    ],
  },
  {
    key: 'account',
    label: 'Account',
    type: 'group' as const,
    children: [
      { key: '/profiles', icon: <UsergroupAddOutlined />, label: 'Profiles' },
      { key: '/devices', icon: <TeamOutlined />, label: 'Devices' },
      { key: '/tv-login', icon: <QrcodeOutlined />, label: 'TV sign-in' },
      { key: '/pair', icon: <QrcodeOutlined />, label: 'Pair a device' },
      { key: '/backup', icon: <CloudDownloadOutlined />, label: 'Backup' },
      { key: '/tools', icon: <SettingOutlined />, label: 'Migration & tools' },
      { key: '/account', icon: <VideoCameraOutlined />, label: 'Account' },
    ],
  },
]

export function AppShell() {
  const navigate = useNavigate()
  const location = useLocation()
  const { user, signOut } = useAuth()
  const { profiles, activeProfile, setActiveProfile, error } = useProfileContext()
  const [collapsed, setCollapsed] = useState(false)

  const selectedKey = useMemo(() => {
    if (location.pathname.startsWith('/settings/')) return location.pathname
    const match = menuItems
      .flatMap((item) => ('children' in item && item.children ? item.children : [item]))
      .find((item) => item.key === location.pathname)
    return match?.key ?? '/'
  }, [location.pathname])

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Sider
        collapsible
        collapsed={collapsed}
        onCollapse={setCollapsed}
        breakpoint="lg"
        width={232}
      >
        <div className="brand">
          <div className="brand-mark">U</div>
          {!collapsed ? (
            <div>
              <div className="brand-name">Unitas</div>
              <div className="brand-sub">Hub</div>
            </div>
          ) : null}
        </div>
        <Menu
          theme="dark"
          mode="inline"
          selectedKeys={[selectedKey]}
          items={menuItems}
          onClick={({ key }) => navigate(key)}
        />
      </Sider>
      <Layout>
        <Header className="app-header">
          <div className="header-left">
            <Text type="secondary">Self-hosted account</Text>
          </div>
          <Space size="middle" wrap>
            {activeProfile ? (
              <Select
                aria-label="Active profile"
                value={activeProfile.profile_index}
                style={{ minWidth: 180 }}
                options={profiles.map((profile) => ({
                  value: profile.profile_index,
                  label: profile.name || `Profile ${profile.profile_index}`,
                }))}
                onChange={(value) => {
                  const profile = profiles.find((item) => item.profile_index === value)
                  if (profile) setActiveProfile(profile)
                }}
              />
            ) : null}
            <AccentPicker />
            <Tooltip title={user?.email ?? ''} placement="bottomRight">
              <div className="account-chip">
                <Avatar
                  size={26}
                  style={{ background: activeProfile?.avatar_color_hex ?? 'var(--unitas-accent)' }}
                >
                  {(activeProfile?.name || user?.email || 'U').slice(0, 1).toUpperCase()}
                </Avatar>
                <span className="account-chip-label">{user?.email}</span>
              </div>
            </Tooltip>
            <Button icon={<LogoutOutlined />} onClick={() => void signOut()}>
              Sign out
            </Button>
          </Space>
        </Header>
        <Content className="app-content">
          {error ? (
            <Alert
              type="error"
              showIcon
              style={{ marginBottom: 16 }}
              message="Could not load profiles"
              description={error}
            />
          ) : null}
          <ProfilePinGate>
            <Outlet />
          </ProfilePinGate>
        </Content>
      </Layout>
    </Layout>
  )
}
