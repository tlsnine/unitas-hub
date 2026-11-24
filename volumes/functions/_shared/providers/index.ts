// Provider registry.
//
// A provider id maps to the credential slot that unlocks it. Nothing else
// decides availability: if the slot is not populated for the profile, the
// provider is not built and its service is never called.
import { anilistProvider } from "./anilist.ts";
import { kitsuProvider } from "./kitsu.ts";
import { mdblistProvider } from "./mdblist.ts";
import { tmdbProvider } from "./tmdb.ts";
import type { ProviderId, SearchProvider } from "./types.ts";

export type { MediaType, ProviderId, SearchHit, SearchProvider } from "./types.ts";

// Re-export the instances via their local bindings; a `from "./tmdb.ts"` form
// here would claim every provider lives in tmdb.ts.
export { anilistProvider, kitsuProvider, mdblistProvider, tmdbProvider };
export { discoverTmdb, tmdbGenres, type GenreOption } from "./tmdb.ts";

export interface ProviderSlot {
  provider: ProviderId;
  /** `credential` rows hold api_key in provider_credentials; `tracker` rows are tokens. */
  kind: "credential" | "tracker";
  slot: string;
}

/**
 * The four slots that can answer a catalog search. Debrid, AnimeSkip and
 * IntroDB are credentials the hub stores but they are not search sources, so
 * they never appear here even when populated.
 */
export const SEARCH_SLOTS: ProviderSlot[] = [
  { provider: "tmdb", kind: "credential", slot: "tmdb" },
  { provider: "mdblist", kind: "credential", slot: "mdblist" },
  { provider: "anilist", kind: "tracker", slot: "anilist" },
  { provider: "kitsu", kind: "tracker", slot: "kitsu" },
];

const REGISTRY: Record<ProviderId, SearchProvider> = {
  tmdb: tmdbProvider,
  mdblist: mdblistProvider,
  anilist: anilistProvider,
  kitsu: kitsuProvider,
};

export function providerFor(id: ProviderId): SearchProvider | undefined {
  return REGISTRY[id];
}
