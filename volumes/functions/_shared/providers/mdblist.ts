// MDBList media search and id lookup.
//
// Shapes below were taken from live responses, not only the published schema,
// because the schema is wrong in two ways that matter:
//
//   * `/search/{media_type}` documents `media_type: any|movie|show`, but `any` is
//     rejected at runtime with 400 "Invalid media_type. Must be 'movie' or 'show'."
//   * the search response names its id fields `ids.imdbid` / `ids.tmdbid`, while
//     the media-info route names them `ids.imdb` / `ids.tmdb`.
//
//   GET https://api.mdblist.com/search/{movie|show}?query=&limit=&apikey=
//     -> { search: [ { title, year, score, type, ids: { imdbid, tmdbid, ... } } ] }
//   GET https://api.mdblist.com/{imdb|trakt|tmdb|tvdb|mal|mdblist}/{movie|show}/{id}?apikey=
//     -> { title, year, description, score, type, poster, backdrop,
//          ids: { imdb, trakt, tmdb, tvdb, mal, mdblist } }
import { fetchJson, toHttpUrl, toInt, toText } from "../http.ts";
import { isImdbId, type MediaType, type SearchHit, type SearchProvider } from "./types.ts";

const MDBLIST_BASE = "https://api.mdblist.com";

interface MdbIds {
  /** media-info spelling */
  imdb?: unknown;
  tmdb?: unknown;
  /** search spelling */
  imdbid?: unknown;
  tmdbid?: unknown;
}

interface MdbRow {
  id?: unknown;
  title?: unknown;
  imdb_id?: unknown;
  ids?: MdbIds | null;
  mediatype?: unknown;
  /** `type` on both routes; `mediatype` only in list payloads. */
  type?: unknown;
  release_year?: unknown;
  year?: unknown;
  poster?: unknown;
  poster_url?: unknown;
  image?: unknown;
  backdrop?: unknown;
  score?: unknown;
  rating?: unknown;
  description?: unknown;
  overview?: unknown;
}

function typeOf(row: MdbRow, fallback: MediaType): MediaType {
  const raw = (toText(row.mediatype, 16) ?? toText(row.type, 16))?.toLowerCase();
  if (raw === "movie") return "movie";
  if (raw === "show" || raw === "series") return "series";
  return fallback;
}

function imdbIdOf(row: MdbRow): string | null {
  const raw =
    toText(row.imdb_id, 32) ?? toText(row.ids?.imdbid, 32) ?? toText(row.ids?.imdb, 32);
  return raw && /^tt\d+$/.test(raw) ? raw : null;
}

function tmdbIdOf(row: MdbRow): number | null {
  return toInt(row.ids?.tmdbid ?? row.ids?.tmdb);
}

function toHit(row: MdbRow, fallback: MediaType): SearchHit | null {
  const title = toText(row.title);
  if (!title) return null;

  const imdb = imdbIdOf(row);
  const tmdbId = tmdbIdOf(row);
  const sourceId = imdb ?? (tmdbId ? String(tmdbId) : toText(row.id, 64));
  if (!sourceId) return null;

  const year = toInt(row.release_year ?? row.year);
  // `score` is 0-100 on both routes; the portal shows a 10-point scale.
  const score = toInt(row.score ?? row.rating);

  return {
    source: "mdblist",
    source_id: sourceId,
    content_type: typeOf(row, fallback),
    imdb_id: imdb,
    tmdb_id: tmdbId,
    title,
    year: year ? String(year) : null,
    poster: toHttpUrl(row.poster ?? row.poster_url ?? row.image, 2048),
    background: toHttpUrl(row.backdrop, 2048),
    overview: toText(row.description ?? row.overview, 2000),
    rating: score === null ? null : Math.round((score / 10) * 10) / 10,
  };
}

/** `HTTP 404 from api.mdblist.com` -> 404, so an unknown id can stay quiet. */
function statusOf(error: unknown): number | null {
  const match = /HTTP (\d{3})/.exec(String((error as Error)?.message ?? error));
  return match ? Number.parseInt(match[1], 10) : null;
}

/**
 * Resolve an id through MDBList's media-info route.
 *
 * That route needs a concrete media type, so the requested one is tried first and
 * the other second: a pasted id is a stronger statement of intent than the toggle
 * above the search box. A 400/404 from both attempts means the id is simply not in
 * MDBList, which is an empty result rather than an error; anything else is real
 * breakage and is surfaced.
 */
async function lookupById(
  provider: "imdb" | "tmdb",
  id: string,
  type: MediaType,
  secret: string,
  signal: AbortSignal,
): Promise<SearchHit[]> {
  const primary = type === "movie" ? "movie" : "show";
  const secondary = type === "movie" ? "show" : "movie";

  let failure: unknown = null;
  for (const mediaType of [primary, secondary]) {
    const url = new URL(`${MDBLIST_BASE}/${provider}/${mediaType}/${encodeURIComponent(id)}`);
    url.searchParams.set("apikey", secret);
    try {
      const info = await fetchJson(url.toString(), { signal });
      if (!info || typeof info !== "object") return [];
      const hit = toHit(info as MdbRow, type);
      return hit ? [hit] : [];
    } catch (error) {
      failure = error;
    }
  }

  const status = statusOf(failure);
  if (status !== null && [400, 404, 422].includes(status)) return [];
  if (failure) throw failure;
  return [];
}

export const mdblistProvider: SearchProvider = {
  id: "mdblist",
  supports: ["movie", "series"],
  async search(query, type, { secret, signal }) {
    if (!secret) return [];

    const trimmed = query.trim();
    if (isImdbId(trimmed)) return lookupById("imdb", trimmed, type, secret, signal);

    // `tmdb:603` names a title too, and MDBList accepts a tmdb id as the provider.
    const tmdbId = /^tmdb:(\d+)$/.exec(trimmed);
    if (tmdbId) return lookupById("tmdb", tmdbId[1], type, secret, signal);

    const url = new URL(`${MDBLIST_BASE}/search/${type === "movie" ? "movie" : "show"}`);
    url.searchParams.set("query", query);
    url.searchParams.set("limit", "20");
    url.searchParams.set("apikey", secret);

    const data = await fetchJson(url.toString(), { signal });
    const rows = Array.isArray(data?.search) ? (data.search as MdbRow[]) : [];
    return rows
      .map((row) => toHit(row, type))
      .filter((hit): hit is SearchHit => hit !== null);
  },
};
