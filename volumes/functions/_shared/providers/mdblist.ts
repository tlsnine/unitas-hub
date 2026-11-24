// MDBList media search.
//
// The useful property here is the ids block: MDBList answers with IMDb, TMDB and
// TVDB ids alongside the title, so a merged result carries the IMDb id the
// native clients need without a second round trip. Ratings from IMDb, Trakt,
// Letterboxd, RT and Metacritic come from the same source.
//
// Endpoint verified against MDBList's published schema:
//   GET https://api.mdblist.com/search/{movie|show|any}?query=&limit=&apikey=
//   -> { search: [ { id, title, imdb_id, ids: { imdb, tmdb, tvdb }, mediatype, release_year } ], total }
import { fetchJson, toHttpUrl, toInt, toText } from "../http.ts";
import type { MediaType, SearchHit, SearchProvider } from "./types.ts";

const MDBLIST_BASE = "https://api.mdblist.com";

interface MdbRow {
  id?: unknown;
  title?: unknown;
  imdb_id?: unknown;
  ids?: { imdb?: unknown; tmdb?: unknown } | null;
  mediatype?: unknown;
  release_year?: unknown;
  year?: unknown;
  poster?: unknown;
  poster_url?: unknown;
  image?: unknown;
  score?: unknown;
  rating?: unknown;
  description?: unknown;
  overview?: unknown;
}

function typeOf(row: MdbRow, fallback: MediaType): MediaType {
  const raw = toText(row.mediatype, 16)?.toLowerCase();
  if (raw === "movie") return "movie";
  if (raw === "show" || raw === "series") return "series";
  return fallback;
}

function toHit(row: MdbRow, fallback: MediaType, type: MediaType): SearchHit | null {
  const title = toText(row.title);
  if (!title) return null;

  const imdbRaw = toText(row.imdb_id, 32) ?? toText(row.ids?.imdb, 32);
  const imdb = imdbRaw && /^tt\d+$/.test(imdbRaw) ? imdbRaw : null;
  const tmdbId = toInt(row.ids?.tmdb);
  const sourceId = imdb ?? (tmdbId ? String(tmdbId) : toText(row.id, 64));
  if (!sourceId) return null;

  const year = toInt(row.release_year ?? row.year);
  const rating = toInt(row.score ?? row.rating);

  return {
    source: "mdblist",
    source_id: sourceId,
    content_type: typeOf(row, type),
    imdb_id: imdb,
    tmdb_id: tmdbId,
    title,
    year: year ? String(year) : null,
    poster: toHttpUrl(row.poster ?? row.poster_url ?? row.image, 2048),
    background: null,
    overview: toText(row.description ?? row.overview, 2000),
    rating: rating === null ? null : Math.round((rating / 10) * 10) / 10,
  };
}

export const mdblistProvider: SearchProvider = {
  id: "mdblist",
  supports: ["movie", "series"],
  async search(query, type, { secret, signal }) {
    if (!secret) return [];

    const url = new URL(`${MDBLIST_BASE}/search/${type === "movie" ? "movie" : "show"}`);
    url.searchParams.set("query", query);
    url.searchParams.set("limit", "20");
    url.searchParams.set("apikey", secret);

    const data = await fetchJson(url.toString(), { signal });
    const rows = Array.isArray(data?.search) ? (data.search as MdbRow[]) : [];
    return rows
      .map((row) => toHit(row, type, type))
      .filter((hit): hit is SearchHit => hit !== null);
  },
};
