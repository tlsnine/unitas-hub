import { PageHeader } from '@/components/PageHeader'
import { TitleBrowser } from '@/components/TitleBrowser'
import { useActiveProfile } from '@/profiles/ProfileProvider'

/**
 * Browse and search the catalog.
 *
 * Sources are the credential slots this profile has populated (TMDB, MDBList, and
 * any anime tracker it connected); with none configured the page explains how to
 * add one instead of quietly querying a public default.
 */
export function ExplorePage() {
  const profile = useActiveProfile()
  const profileId = profile?.profile_index ?? 1

  return (
    <div>
      <PageHeader
        title="Explore"
        description="Browse popular titles and search by name or IMDb id. Results come only from the metadata services you have connected in Services."
      />
      <div className="surface-panel">
        <TitleBrowser profileId={profileId} />
      </div>
    </div>
  )
}
