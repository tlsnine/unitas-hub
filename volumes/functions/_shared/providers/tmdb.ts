// TMDB search and discovery.
//
// TMDB is the primary catalog source: it holds posters, backdrops, overviews and
// ratings, and its /external_ids endpoint is what turns a portal-add into the
// IMDb id the native clients already write into the library.
import { toHttpUrl, toInt, toText } from "../http.ts";
import { TMDB_BACKDROP_BASE, TMDB_POSTER_BASE, tmdbFetch, tmdbImage } from "../tmdb.ts";
import type { MediaType, SearchHit, SearchProvider } from "./types.ts";

interface TmdbRow {
  id?: unknown;
  title?: unknown;
  name?: unknown;
  release_date?: unknown;
  first_air_date?: unknown;
  poster_path?: unknown;
  backdrop_path?: unknown;
  overview?: unknown;
  vote_average?: unknown;
}

function yearOf(value: unknown): string | null {
  const text = toText(value, 32);
  return text && /^\d{4}/.test(text) ? text.slice(0, 4) : null;
}

function toHit(row: TmdbRow, type: MediaType): SearchHit | null {
  const tmdbId = toInt(row.id);
  const title = toText(row.title) ?? toText(row.name);
  if (!tmdbId || !title) return null;

  const rating = toInt(row.vote_average);
  return {
    source: "tmdb",
    source_id: String(tmdbId),
    content_type: type,
    // Search results do not carry external ids; the resolve action fills this in
    // only for the title the user actually adds.
    imdb_id: null,
    tmdb_id: tmdbId,
    title,
    year: yearOf(row.release_date ?? row.first_air_date),
    poster: tmdbImage(row.poster_path, TMDB_POSTER_BASE),
    background: tmdbImage(row.backdrop_path, TMDB_BACKDROP_BASE),
    overview: toText(row.overview, 2000),
    rating: rating === null ? null : Math.round((rating / 10) * 10) / 10,
  };
}

function rowsOf(data: any): TmdbRow[] {
  return Array.isArray(data?.results) ? (data.results as TmdbRow[]) : [];
}

const IMDB_ID = /^tt\d{5,}$/;
const TMDB_ID = /^tmdb:(\d+)$/;

/**
 * An IMDb id is not a search term: TMDB's /search endpoints do not match ids, they
 * match titles. Pasting `tt1877830` therefore has to go through /find, which is also
 * the only lookup that returns the id the native clients key their library on.
 *
 * The requested type wins, but a pasted id is a stronger statement of intent than the
 * toggle above it, so an id that belongs to the other bucket is returned rather than
 * discarded — pasting a series id while "Movies" is selected should not produce nothing.
 */
function imdbIdHits(data: any, type: MediaType, imdb: string): SearchHit[] {
  const buckets: Array<[string, MediaType]> =
    type === "movie"
      ? [["movie_results", "movie"], ["tv_results", "series"]]
      : [["tv_results", "series"], ["movie_results", "movie"]];

  for (const [key, rowType] of buckets) {
    const rows = Array.isArray(data?.[key]) ? (data[key] as TmdbRow[]) : [];
    const hits = rows
      .map((row) => {
        const hit = toHit(row, rowType);
        if (hit) hit.imdb_id = imdb;
        return hit;
      })
      .filter((hit): hit is SearchHit => hit !== null);
    if (hits.length > 0) return hits;
  }

  return [];
}

/** `tmdb:603` short-circuits search entirely: the id already names the title. */
async function tmdbIdHits(
  secret: string,
  type: MediaType,
  tmdbId: number,
  signal: AbortSignal,
): Promise<SearchHit[]> {
  const order: Array<[string, MediaType]> =
    type === "movie"
      ? [["movie", "movie"], ["tv", "series"]]
      : [["tv", "series"], ["movie", "movie"]];

  for (const [path, rowType] of order) {
    const detail = await tmdbFetch(secret, `/${path}/${tmdbId}`, { language: "en-US" }, signal);
    const hit = detail ? toHit(detail as TmdbRow, rowType) : null;
    if (hit) return [hit];
  }

  return [];
}

export const tmdbProvider: SearchProvider = {
  id: "tmdb",
  supports: ["movie", "series"],
  async search(query, type, { secret, signal }) {
    const trimmed = query.trim();

    if (IMDB_ID.test(trimmed)) {
      const found = await tmdbFetch(
        secret,
        `/find/${trimmed}`,
        { external_source: "imdb_id", language: "en-US" },
        signal,
      );
      return imdbIdHits(found, type, trimmed);
    }

    const explicitId = TMDB_ID.exec(trimmed);
    if (explicitId) return tmdbIdHits(secret, type, Number.parseInt(explicitId[1], 10), signal);

    const path = type === "movie" ? "/search/movie" : "/search/tv";
    const data = await tmdbFetch(
      secret,
      path,
      { query, include_adult: "false", language: "en-US", page: "1" },
      signal,
    );
    return rowsOf(data)
      .map((row) => toHit(row, type))
      .filter((hit): hit is SearchHit => hit !== null);
  },
};

/** Popular titles of one type, optionally narrowed to a TMDB genre id. */
export async function discoverTmdb(
  secret: string,
  type: MediaType,
  options: { genre?: number | null; page?: number },
  signal: AbortSignal,
): Promise<SearchHit[]> {
  const params: Record<string, string> = {
    sort_by: "popularity.desc",
    include_adult: "false",
    language: "en-US",
    page: String(options.page && options.page > 0 ? options.page : 1),
  };
  if (options.genre) params.with_genres = String(options.genre);

  const path = type === "movie" ? "/discover/movie" : "/discover/tv";
  const data = await tmdbFetch(secret, path, params, signal);
  return rowsOf(data)
    .map((row) => toHit(row, type))
    .filter((hit): hit is SearchHit => hit !== null);
}

export interface GenreOption {
  id: number;
  name: string;
}

/** The genre list the filter is built from, so the portal never hardcodes names. */
export async function tmdbGenres(
  secret: string,
  type: MediaType,
  signal: AbortSignal,
): Promise<GenreOption[]> {
  const path = type === "movie" ? "/genre/movie/list" : "/genre/tv/list";
  const data = await tmdbFetch(secret, path, { language: "en-US" }, signal);
  const rows = Array.isArray(data?.genres) ? data.genres : [];
  const genres: GenreOption[] = [];
  for (const row of rows) {
    const id = toInt(row?.id);
    const name = toText(row?.name, 64);
    if (id && name) genres.push({ id, name });
  }
  return genres;
}

export function posterOf(hit: SearchHit): string | null {
  return toHttpUrl(hit.poster, 2048);
}
