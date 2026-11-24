// The search-provider contract.
//
// A provider is only ever constructed for a credential slot the profile has
// already populated (get_service_credentials), so every implementation may
// assume it has a secret and none of them may reach the network for a profile
// that never configured it.

export type MediaType = "movie" | "series";

/** `tt1877830` — the id space the native clients key their library on. */
export const IMDB_ID = /^tt\d{5,}$/i;

export function isImdbId(value: string): boolean {
  return IMDB_ID.test(value.trim());
}

export type ProviderId = "tmdb" | "mdblist" | "anilist" | "kitsu";

export interface SearchHit {
  source: ProviderId;
  source_id: string;
  content_type: MediaType;
  /** The id the native clients store as content_id, when the provider knows it. */
  imdb_id: string | null;
  tmdb_id: number | null;
  title: string;
  year: string | null;
  poster: string | null;
  background: string | null;
  overview: string | null;
  rating: number | null;
}

export interface ProviderContext {
  /** api_key for a service credential, access token for a tracker slot. */
  secret: string;
  signal: AbortSignal;
}

export interface SearchProvider {
  id: ProviderId;
  supports: MediaType[];
  search(query: string, type: MediaType, ctx: ProviderContext): Promise<SearchHit[]>;
}
