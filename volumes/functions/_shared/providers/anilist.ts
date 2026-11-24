// AniList anime search.
//
// Only constructed when the profile has an AniList tracker token stored, per the
// rule that a provider exists exactly when its slot is populated. AniList's
// search itself is public; the token is what decides whether anime shows up in
// this account's source list.
import { postJson, toHttpUrl, toInt, toText } from "../http.ts";
import type { MediaType, SearchHit, SearchProvider } from "./types.ts";

const ANILIST_GRAPHQL = "https://graphql.anilist.co";

const QUERY = `query MediaSearch($search: String) {
  Page(page: 1, perPage: 20) {
    media(search: $search, type: ANIME) {
      id
      format
      title { romaji english }
      coverImage { extraLarge large }
      bannerImage
      description(asHtml: false)
      averageScore
      startDate { year }
    }
  }
}`;

interface AniMedia {
  id?: unknown;
  format?: unknown;
  title?: { romaji?: unknown; english?: unknown } | null;
  coverImage?: { extraLarge?: unknown; large?: unknown } | null;
  bannerImage?: unknown;
  description?: unknown;
  averageScore?: unknown;
  startDate?: { year?: unknown } | null;
}

function toHit(media: AniMedia): SearchHit | null {
  const id = toInt(media.id);
  const title = toText(media.title?.english) ?? toText(media.title?.romaji);
  if (!id || !title) return null;

  const format = toText(media.format, 24)?.toUpperCase();
  const content_type: MediaType = format === "MOVIE" ? "movie" : "series";
  const score = toInt(media.averageScore);

  return {
    source: "anilist",
    source_id: String(id),
    content_type,
    imdb_id: null,
    tmdb_id: null,
    title,
    year: toInt(media.startDate?.year)?.toString() ?? null,
    poster: toHttpUrl(media.coverImage?.extraLarge ?? media.coverImage?.large, 2048),
    background: toHttpUrl(media.bannerImage, 2048),
    overview: toText(media.description, 2000),
    rating: score === null ? null : Math.round((score / 10) * 10) / 10,
  };
}

export const anilistProvider: SearchProvider = {
  id: "anilist",
  // Anime only: every result is presented as a series or an anime film.
  supports: ["series", "movie"],
  async search(query, _type, { signal }) {
    const data = await postJson(ANILIST_GRAPHQL, { query: QUERY, variables: { search: query } }, { signal });
    const media = data?.data?.Page?.media;
    if (!Array.isArray(media)) return [];
    return media
      .map((row: AniMedia) => toHit(row))
      .filter((hit: SearchHit | null): hit is SearchHit => hit !== null);
  },
};
