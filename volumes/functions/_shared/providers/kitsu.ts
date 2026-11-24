// Kitsu anime search.
//
// Like AniList: constructed only for profiles that stored a Kitsu tracker token.
// Kitsu's JSON:API payload nests everything under attributes.
import { fetchJson, toHttpUrl, toInt, toText } from "../http.ts";
import type { MediaType, SearchHit, SearchProvider } from "./types.ts";

const KITSU_BASE = "https://kitsu.io/api/edge";

const FILTERS: Record<MediaType, string> = {
  movie: "movie",
  series: "TV",
};

interface KitsuAttributes {
  canonicalTitle?: unknown;
  titles?: Record<string, unknown> | null;
  synopsis?: unknown;
  averageRating?: unknown;
  startDate?: unknown;
  subtype?: unknown;
  posterImage?: { large?: unknown; medium?: unknown; original?: unknown } | null;
  coverImage?: { large?: unknown; original?: unknown } | null;
}

function toHit(row: { id?: unknown; attributes?: KitsuAttributes }, type: MediaType): SearchHit | null {
  const attributes = row.attributes ?? {};
  const title =
    toText(attributes.canonicalTitle) ??
    toText(attributes.titles?.en) ??
    toText(attributes.titles?.en_jp);
  const id = toText(row.id, 64);
  if (!title || !id) return null;

  const subtype = toText(attributes.subtype, 16)?.toUpperCase();
  const content_type: MediaType = subtype === "MOVIE" ? "movie" : type === "movie" ? "series" : type;

  const raw = toText(attributes.averageRating, 16);
  const score = raw === null ? null : Number.parseFloat(raw);

  return {
    source: "kitsu",
    source_id: id,
    content_type,
    imdb_id: null,
    tmdb_id: null,
    title,
    year: toText(attributes.startDate, 32)?.slice(0, 4) ?? null,
    poster: toHttpUrl(
      attributes.posterImage?.large ?? attributes.posterImage?.original ?? attributes.posterImage?.medium,
      2048,
    ),
    background: toHttpUrl(attributes.coverImage?.large ?? attributes.coverImage?.original, 2048),
    overview: toText(attributes.synopsis, 2000),
    rating: Number.isFinite(score as number) ? Math.round(((score as number) / 10) * 10) / 10 : null,
  };
}

export const kitsuProvider: SearchProvider = {
  id: "kitsu",
  supports: ["series", "movie"],
  async search(query, type, { signal }) {
    const url = new URL(`${KITSU_BASE}/anime`);
    url.searchParams.set("filter[text]", query);
    url.searchParams.set("filter[subtype]", FILTERS[type] ?? FILTERS.series);
    url.searchParams.set("page[limit]", "20");
    url.searchParams.set("page[offset]", "0");

    const data = await fetchJson(url.toString(), {
      // Kitsu speaks JSON:API and answers 406 to a plain application/json accept.
      headers: { accept: "application/vnd.api+json" },
      signal,
    });
    const rows = Array.isArray(data?.data) ? data.data : [];
    return rows
      .map((row: { id?: unknown; attributes?: KitsuAttributes }) => toHit(row, type))
      .filter((hit: SearchHit | null): hit is SearchHit => hit !== null);
  },
};

/** Kept for symmetry with the other providers; Kitsu answers no genre list. */
export function kitsuIdOf(hit: SearchHit): number | null {
  return toInt(hit.source_id);
}
