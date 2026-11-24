import { QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '@/auth/AuthProvider'
import { RequireAuth } from '@/auth/RequireAuth'
import { AppShell } from '@/components/AppShell'
import { queryClient } from '@/lib/queryClient'
import { AccountPage } from '@/pages/AccountPage'
import { AddonsPage } from '@/pages/AddonsPage'
import { BackupPage } from '@/pages/BackupPage'
import { CollectionsPage } from '@/pages/CollectionsPage'
import { DevicesPage } from '@/pages/DevicesPage'
import { ExplorePage } from '@/pages/ExplorePage'
import { IPTVPage } from '@/pages/IPTVPage'
import { LibraryPage } from '@/pages/LibraryPage'
import { LoginPage } from '@/pages/LoginPage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { OverviewPage } from '@/pages/OverviewPage'
import { PairPage } from '@/pages/PairPage'
import { PartyPage } from '@/pages/PartyPage'
import { PluginsPage } from '@/pages/PluginsPage'
import { ProfilesPage } from '@/pages/ProfilesPage'
import { ServicesPage } from '@/pages/ServicesPage'
import { SettingsPage } from '@/pages/SettingsPage'
import { SportsPage } from '@/pages/SportsPage'
import { ToolsPage } from '@/pages/ToolsPage'
import { TvLoginPage } from '@/pages/TvLoginPage'
import { WatchedPage } from '@/pages/WatchedPage'
import { WatchProgressPage } from '@/pages/WatchProgressPage'
import { ProfileProvider } from '@/profiles/ProfileProvider'
import { ThemeProvider } from '@/theme/ThemeProvider'

export function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <ProfileProvider>
            <BrowserRouter>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route
                  element={
                    <RequireAuth>
                      <AppShell />
                    </RequireAuth>
                  }
                >
                  <Route path="/" element={<OverviewPage />} />
                  <Route path="/watch-progress" element={<WatchProgressPage />} />
                  <Route path="/watched" element={<WatchedPage />} />
                  <Route path="/library" element={<LibraryPage />} />
                  <Route path="/explore" element={<ExplorePage />} />
                  <Route path="/collections" element={<CollectionsPage />} />
                  <Route path="/iptv" element={<IPTVPage />} />
                  <Route path="/addons" element={<AddonsPage />} />
                  <Route path="/services" element={<ServicesPage />} />
                  <Route path="/plugins" element={<PluginsPage />} />
                  <Route path="/sports" element={<SportsPage />} />
                  <Route path="/settings/tv" element={<SettingsPage platform="tv" />} />
                  <Route path="/settings/desktop" element={<SettingsPage platform="desktop" />} />
                  <Route path="/settings/mobile" element={<SettingsPage platform="mobile" />} />
                  <Route path="/profiles" element={<ProfilesPage />} />
                  <Route path="/devices" element={<DevicesPage />} />
                  <Route path="/tv-login" element={<TvLoginPage />} />
                  {/* The Nuvio/Arc/PlusIPTV line draws its QR from
                      start_device_login_session, whose redirect base must
                      contain '/link'. Same approval page, second entry point:
                      without it the corrected QR would land on NotFound. */}
                  <Route path="/link" element={<TvLoginPage />} />
                  <Route path="/pair" element={<PairPage />} />
                  <Route path="/party" element={<PartyPage />} />
                  <Route path="/backup" element={<BackupPage />} />
                  <Route path="/tools" element={<ToolsPage />} />
                  <Route path="/account" element={<AccountPage />} />
                </Route>
                <Route path="*" element={<NotFoundPage />} />
              </Routes>
            </BrowserRouter>
          </ProfileProvider>
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  )
}
