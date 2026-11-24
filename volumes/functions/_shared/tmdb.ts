// TMDB plumbing shared by content-meta (library enrichment) and content-search
// (catalog search). Extracted from content-meta so the two functions cannot
// drift on key handling: an operator secret and a key saved on the portal's
// Services page both have to keep working, and a v4 bearer token has to be sent
// as a header rather than an api_key parameter.
import { fetchJson, toInt, toText } from "./http.ts";

export const TMDB_BASE = "https://api.themoviedb.org/3";
export const TMDB_POSTER_BASE = "https://image.tmdb.org/t/p/w500";
export const TMDB_BACKDROP_BASE = "https://image.tmdb.org/t/p/w1280";

export interface CollectionRef {
  id: number;
  name: string;
  poster: string | null;
}

export function tmdbUrl(apiKey: string, path: string, params: Record<string, string>): string {
  const url = new URL(`${TMDB_BASE}${path}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  // v4 read access tokens are JWTs and are rejected as a query parameter.
  if (!apiKey.startsWith("eyJ")) url.searchParams.set("api_key", apiKey);
  return url.toString();
}

/** TMDB answers null instead of throwing: a missing title is normal, not an error. */
export async function tmdbFetch(
  apiKey: string,
  path: string,
  params: Record<string, string> = {},
  signal?: AbortSignal,
): Promise<any> {
  if (!apiKey) return null;
  const headers: Record<string, string> = apiKey.startsWith("eyJ")
    ? { Authorization: `Bearer ${apiKey}` }
    : {};
  try {
    return await fetchJson(tmdbUrl(apiKey, path, params), { headers, signal });
  } catch {
    return null;
  }
}

export function tmdbImage(path: unknown, base = TMDB_POSTER_BASE): string | null {
  const value = typeof path === "string" ? path.trim() : "";
  return value.startsWith("/") ? `${base}${value}` : null;
}

export function tmdbPoster(path: unknown): string | null {
  return tmdbImage(path, TMDB_POSTER_BASE);
}

/** The IMDb id TMDB holds for one of its titles, when it has one. */
export async function imdbIdFor(
  apiKey: string,
  type: "movie" | "series",
  tmdbId: number,
  signal?: AbortSignal,
): Promise<string | null> {
  const path = type === "movie" ? `/movie/${tmdbId}/external_ids` : `/tv/${tmdbId}/external_ids`;
  const found = await tmdbFetch(apiKey, path, {}, signal);
  const imdb = toText(found?.imdb_id, 32);
  return imdb && /^tt\d+$/.test(imdb) ? imdb : null;
}

/** Resolve a TMDB id from anything a client may have stored as content_id. */
export async function tmdbIdFor(
  apiKey: string,
  type: "movie" | "series",
  contentId: string,
  signal?: AbortSignal,
): Promise<number | null> {
  const direct = /^(?:tmdb:)?(\d+)$/.exec(contentId);
  if (direct) return Number.parseInt(direct[1], 10);
  if (!/^tt\d+$/.test(contentId)) return null;

  const found = await tmdbFetch(apiKey, `/find/${contentId}`, { external_source: "imdb_id" }, signal);
  const key = type === "movie" ? "movie_results" : "tv_results";
  return toInt(found?.[key]?.[0]?.id);
}

/**
 * The collection a movie belongs to, so the portal can group a franchise into
 * one library row. Only movies have collections.
 */
export async function resolveMovieCollection(
  contentId: string,
  tmdbKey: string,
): Promise<CollectionRef | null> {
  if (!tmdbKey) return null;

  const tmdbId = await tmdbIdFor(tmdbKey, "movie", contentId);
  if (!tmdbId) return null;

  const details = await tmdbFetch(tmdbKey, `/movie/${tmdbId}`);
  const collection = details?.belongs_to_collection;
  const collectionId = toInt(collection?.id);
  if (!collectionId) return null;

  return {
    id: collectionId,
    name: toText(collection?.name) ?? `Collection ${collectionId}`,
    poster: tmdbPoster(collection?.poster_path),
  };
}
