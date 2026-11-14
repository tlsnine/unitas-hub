// supabase/functions/content-meta/index.ts
//
// Portal metadata for the library listing: the episode list of a series (from
// the same catalog addon the library item came from) and the TMDB collection a
// movie belongs to, so the portal can group a franchise into one row.
//
// Nothing here is user data: both lookups are public metadata, cached in
// public.content_meta_cache by content identity. The caller must still be a
// signed-in account, and an addon is only fetched when it is one of that
// account's own configured addons (the addon URL comes from the request, so
// without this check the hub would be an SSRF proxy).
import "jsr:@supabase/functions-js@2.108.2/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.108.2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const TMDB_API_KEY = (Deno.env.get("TMDB_API_KEY") ?? "").trim();

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const MAX_ITEMS = 100;
const MAX_ADDON_BYTES = 2_000_000;
const MAX_VIDEOS = 2000;
const FETCH_TIMEOUT_MS = 8_000;
const CONCURRENCY = 4;
const TTL_MS: Record<string, number> = {
  series: 7 * 24 * 60 * 60 * 1000,
  movie: 30 * 24 * 60 * 60 * 1000,
};
const TMDB_BASE = "https://api.themoviedb.org/3";
const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p/w500";

interface ItemRequest {
  content_type: "movie" | "series";
  content_id: string;
  addon_base_url?: string | null;
}

interface Video {
  season: number;
  episode: number;
  title: string | null;
  overview: string | null;
  thumbnail: string | null;
  released: string | null;
  runtime: string | null;
  rating: string | null;
}

interface CollectionRef {
  id: number;
  name: string;
  poster: string | null;
}

interface ItemResult {
  videos?: Video[];
  collection?: CollectionRef | null;
}

interface CachedPayload {
  videos?: Video[];
  collection?: CollectionRef | null;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

function toText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, 500) : null;
}

function toInt(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(parsed) ? parsed : null;
}

function toHttpsUrl(value: unknown): string | null {
  const text = toText(value);
  if (!text) return null;
  try {
    const url = new URL(text);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString().slice(0, 2048) : null;
  } catch {
    return null;
  }
}

function isBlockedAddonHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost")) return true;
  if (host === "::1" || host === "0.0.0.0") return true;
  if (/^127\./.test(host)) return true;
  // Link-local is cloud metadata, never a media addon. LAN addons stay allowed:
  // the hub is self-hosted, so the operator's own network is the intended target.
  if (/^169\.254\./.test(host)) return true;
  return false;
}

function normalizeAddonBase(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (isBlockedAddonHost(url.hostname)) return null;
    const path = url.pathname.replace(/\/manifest\.json$/i, "").replace(/\/+$/, "");
    return `${url.origin}${path}`;
  } catch {
    return null;
  }
}

function validContentId(value: string): boolean {
  return /^[A-Za-z0-9:_-]{1,128}$/.test(value);
}

async function fetchJson(url: string, headers: Record<string, string> = {}): Promise<any> {
  const response = await fetch(url, {
    headers: { accept: "application/json", ...headers },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${new URL(url).host}`);
  const text = await response.text();
  if (text.length > MAX_ADDON_BYTES) throw new Error(`Response too large from ${new URL(url).host}`);
  return JSON.parse(text);
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await fn(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

function tmdbUrl(path: string, params: Record<string, string>): string {
  const url = new URL(`${TMDB_BASE}${path}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  if (!TMDB_API_KEY.startsWith("eyJ")) url.searchParams.set("api_key", TMDB_API_KEY);
  return url.toString();
}

async function tmdbFetch(path: string, params: Record<string, string> = {}): Promise<any> {
  if (!TMDB_API_KEY) return null;
  const headers = TMDB_API_KEY.startsWith("eyJ") ? { Authorization: `Bearer ${TMDB_API_KEY}` } : {};
  try {
    return await fetchJson(tmdbUrl(path, params), headers);
  } catch {
    return null;
  }
}

function tmdbPoster(path: unknown): string | null {
  const value = typeof path === "string" ? path.trim() : "";
  return value.startsWith("/") ? `${TMDB_IMAGE_BASE}${value}` : null;
}

async function resolveMovieCollection(contentId: string): Promise<CollectionRef | null> {
  if (!TMDB_API_KEY) return null;

  let tmdbId: number | null = null;
  const direct = /^(?:tmdb:)?(\d+)$/.exec(contentId);
  if (direct) {
    tmdbId = Number.parseInt(direct[1], 10);
  } else if (/^tt\d+$/.test(contentId)) {
    const found = await tmdbFetch(`/find/${contentId}`, { external_source: "imdb_id" });
    tmdbId = toInt(found?.movie_results?.[0]?.id);
  }
  if (!tmdbId) return null;

  const details = await tmdbFetch(`/movie/${tmdbId}`);
  const collection = details?.belongs_to_collection;
  const collectionId = toInt(collection?.id);
  if (!collectionId) return null;

  return {
    id: collectionId,
    name: toText(collection?.name) ?? `Collection ${collectionId}`,
    poster: tmdbPoster(collection?.poster_path),
  };
}

function normalizeVideos(meta: any): Video[] {
  const raw = Array.isArray(meta?.videos) ? meta.videos : [];
  const videos: Video[] = [];
  for (const entry of raw.slice(0, MAX_VIDEOS)) {
    const season = toInt(entry?.season);
    const episode = toInt(entry?.episode ?? entry?.number);
    if (season == null || episode == null) continue;
    videos.push({
      season,
      episode,
      title: toText(entry?.title ?? entry?.name),
      overview: toText(entry?.overview ?? entry?.description),
      thumbnail: toHttpsUrl(entry?.thumbnail),
      released: toText(entry?.released ?? entry?.firstAired),
      runtime: toText(entry?.runtime),
      rating: toText(entry?.rating),
    });
  }
  videos.sort((a, b) => a.season - b.season || a.episode - b.episode);
  return videos;
}

async function seriesVideos(addonBase: string, contentId: string): Promise<Video[]> {
  const meta = await fetchJson(`${addonBase}/meta/series/${contentId}.json`);
  return normalizeVideos(meta?.meta);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  let body: { profile_id?: unknown; items?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const profileId = toInt(body?.profile_id);
  if (profileId == null || profileId < 1 || profileId > 6) {
    return json({ error: "profile_id must be between 1 and 6" }, 400);
  }

  const rawItems = Array.isArray(body?.items) ? body.items : null;
  if (!rawItems) return json({ error: "items must be an array" }, 400);
  if (rawItems.length > MAX_ITEMS) {
    return json({ error: `at most ${MAX_ITEMS} items per request` }, 400);
  }

  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) return json({ error: "Missing bearer token" }, 401);

  const { data: userData, error: userError } = await admin.auth.getUser(token);
  if (userError || !userData?.user) return json({ error: "Invalid or expired session" }, 401);
  const userId = userData.user.id;

  // Only addons this account configured for this profile may be fetched.
  const { data: addonRows, error: addonError } = await admin
    .from("addons")
    .select("url")
    .eq("user_id", userId)
    .eq("profile_id", profileId);
  if (addonError) return json({ error: "Could not read addons" }, 500);

  const allowedAddons = new Set<string>();
  for (const row of addonRows ?? []) {
    const base = normalizeAddonBase(row?.url as string);
    if (base) allowedAddons.add(base);
  }

  const items: { type: "movie" | "series"; id: string; addonBase: string | null }[] = [];
  for (const raw of rawItems) {
    const type = raw?.content_type;
    const id = typeof raw?.content_id === "string" ? raw.content_id.trim() : "";
    if ((type !== "movie" && type !== "series") || !validContentId(id)) continue;
    const addonBase = normalizeAddonBase(raw?.addon_base_url);
    items.push({
      type,
      id,
      addonBase: addonBase && allowedAddons.has(addonBase) ? addonBase : null,
    });
  }

  const errors: string[] = [];

  const results = await mapLimit(items, CONCURRENCY, async (item): Promise<[string, ItemResult]> => {
    const responseKey = `${item.type}:${item.id}`;
    const cacheKey = item.type === "series" && item.addonBase
      ? `${item.id}|${new URL(item.addonBase).host}`
      : item.id;

    const { data: cached } = await admin
      .from("content_meta_cache")
      .select("payload, fetched_at")
      .eq("content_type", item.type)
      .eq("content_key", cacheKey)
      .maybeSingle();

    const age = cached?.fetched_at ? Date.now() - new Date(cached.fetched_at).getTime() : Infinity;
    if (cached?.payload && age < (TTL_MS[item.type] ?? 0)) {
      return [responseKey, cached.payload as CachedPayload];
    }

    let payload: CachedPayload | null = null;
    if (item.type === "series") {
      if (!item.addonBase) {
        // No catalog addon on this item: nothing to ask, and no point caching it.
        return [responseKey, { videos: [] }];
      }
      try {
        payload = { videos: await seriesVideos(item.addonBase, item.id) };
      } catch (error) {
        errors.push(`${item.id}: ${(error as Error).message}`);
        // Serve a stale episode list rather than an empty dropdown.
        if (cached?.payload) return [responseKey, cached.payload as CachedPayload];
        return [responseKey, { videos: [] }];
      }
    } else {
      const collection = await resolveMovieCollection(item.id);
      payload = { collection };
    }

    if (payload) {
      const { error: writeError } = await admin
        .from("content_meta_cache")
        .upsert(
          {
            content_type: item.type,
            content_key: cacheKey,
            payload,
            fetched_at: new Date().toISOString(),
          },
          { onConflict: "content_type,content_key" },
        );
      if (writeError) errors.push(`${item.id}: cache write failed`);
    }

    return [responseKey, payload ?? {}];
  });

  const itemResults: Record<string, ItemResult> = {};
  for (const [key, value] of results) itemResults[key] = value;

  return json({
    ok: true,
    tmdb: Boolean(TMDB_API_KEY),
    items: itemResults,
    errors,
  });
});
