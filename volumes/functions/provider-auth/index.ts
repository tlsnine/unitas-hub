// supabase/functions/provider-auth/index.ts
//
// Real authentication for the portal's Services page. A pasted key is checked
// against the provider before it is stored, and TorBox/Premiumize can sign in
// with the same device-code flow the TV uses. The verified account label is
// kept so the portal can show what is actually connected.
//
// The function writes the credential with the service role (clients then pull it
// through sync_pull_provider_credentials), and never returns the secret.
import "jsr:@supabase/functions-js@2.108.2/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.108.2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const PREMIUMIZE_CLIENT_ID = (Deno.env.get("PREMIUMIZE_CLIENT_ID") ?? "").trim();

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const FETCH_TIMEOUT_MS = 8_000;
const MAX_RESPONSE_BYTES = 1_000_000;
const TORBOX_BASE = "https://api.torbox.app";
const PREMIUMIZE_BASE = "https://www.premiumize.me";
const REALDEBRID_BASE = "https://api.real-debrid.com";
const TMDB_BASE = "https://api.themoviedb.org";
const MDBLIST_BASE = "https://api.mdblist.com";

const CREDENTIAL_FIELDS: Record<string, "api_key" | "client_id"> = {
  "debrid:torbox": "api_key",
  "debrid:premiumize": "api_key",
  "debrid:realdebrid": "api_key",
  tmdb: "api_key",
  mdblist: "api_key",
  introdb: "api_key",
  animeskip: "client_id",
};

const DEVICE_PROVIDERS = new Set(["debrid:torbox", "debrid:premiumize"]);

interface ValidationResult {
  ok: boolean;
  verified: boolean;
  account: string | null;
  message?: string;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

function toText(value: unknown, max = 200): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

async function fetchJson(
  url: string,
  init: RequestInit = {},
): Promise<{ status: number; ok: boolean; body: any }> {
  const response = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  const text = await response.text();
  if (text.length > MAX_RESPONSE_BYTES) throw new Error("Provider response was too large");
  let body: any = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  return { status: response.status, ok: response.ok, body };
}

async function validateTorbox(key: string): Promise<ValidationResult> {
  const result = await fetchJson(`${TORBOX_BASE}/v1/api/user/me`, {
    headers: { Authorization: `Bearer ${key}` },
  });
  if (!result.ok) {
    return {
      ok: false,
      verified: false,
      account: null,
      message: toText(result.body?.detail) ?? "TorBox rejected this key",
    };
  }
  const data = result.body?.data ?? {};
  return {
    ok: true,
    verified: true,
    account: toText(data.email) ?? toText(data.user_email) ?? toText(data.plan),
  };
}

async function validatePremiumize(key: string): Promise<ValidationResult> {
  const result = await fetchJson(`${PREMIUMIZE_BASE}/api/account/info`, {
    headers: { Authorization: `Bearer ${key}` },
  });
  if (!result.ok || result.body?.status === "error") {
    return {
      ok: false,
      verified: false,
      account: null,
      message: toText(result.body?.message) ?? "Premiumize rejected this key",
    };
  }
  return {
    ok: true,
    verified: true,
    account:
      toText(result.body?.email) ??
      (result.body?.customer_id ? `Customer ${result.body.customer_id}` : null),
  };
}

async function validateRealDebrid(key: string): Promise<ValidationResult> {
  const result = await fetchJson(`${REALDEBRID_BASE}/rest/1.0/user`, {
    headers: { Authorization: `Bearer ${key}` },
  });
  if (!result.ok) {
    return {
      ok: false,
      verified: false,
      account: null,
      message: toText(result.body?.error) ?? "Real-Debrid rejected this token",
    };
  }
  return {
    ok: true,
    verified: true,
    account: toText(result.body?.username) ?? toText(result.body?.email),
  };
}

async function validateTmdb(key: string): Promise<ValidationResult> {
  const url = new URL(`${TMDB_BASE}/3/configuration`);
  const headers: Record<string, string> = {};
  if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`;
  else url.searchParams.set("api_key", key);
  const result = await fetchJson(url.toString(), { headers });
  if (!result.ok) {
    return {
      ok: false,
      verified: false,
      account: null,
      message: toText(result.body?.status_message) ?? "TMDB rejected this key",
    };
  }
  return { ok: true, verified: true, account: null };
}

async function validateMdblist(key: string): Promise<ValidationResult> {
  const url = new URL(`${MDBLIST_BASE}/user/`);
  url.searchParams.set("apikey", key);
  const result = await fetchJson(url.toString());
  if (!result.ok) {
    return {
      ok: false,
      verified: false,
      account: null,
      message: toText(result.body?.error) ?? "MDBList rejected this key",
    };
  }
  return {
    ok: true,
    verified: true,
    account: toText(result.body?.username) ?? toText(result.body?.user?.username),
  };
}

async function validateCredential(provider: string, value: string): Promise<ValidationResult> {
  switch (provider) {
    case "debrid:torbox":
      return validateTorbox(value);
    case "debrid:premiumize":
      return validatePremiumize(value);
    case "debrid:realdebrid":
      return validateRealDebrid(value);
    case "tmdb":
      return validateTmdb(value);
    case "mdblist":
      return validateMdblist(value);
    default:
      // AnimeSkip client ids and IntroDB keys have no public "who am I"
      // endpoint; store them but do not claim they were verified.
      return { ok: true, verified: false, account: null };
  }
}

async function storeCredential(
  admin: ReturnType<typeof createClient>,
  userId: string,
  profileId: number,
  provider: string,
  value: string,
  validation: ValidationResult,
): Promise<{ error: string | null }> {
  const field = CREDENTIAL_FIELDS[provider];
  const { error } = await admin.from("provider_credentials").upsert(
    {
      user_id: userId,
      profile_id: profileId,
      provider,
      credential_json: { [field]: value },
      account_label: validation.account,
      verified_at: validation.verified ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,profile_id,provider" },
  );
  return { error: error?.message ?? null };
}

async function startTorboxDevice(): Promise<Response> {
  const url = new URL(`${TORBOX_BASE}/v1/api/user/auth/device/start`);
  url.searchParams.set("app", "Unitas");
  const result = await fetchJson(url.toString());
  const data = result.body?.data;
  if (!result.ok || !data?.device_code || !data?.code) {
    return json(
      {
        ok: false,
        message: toText(result.body?.detail) ?? "TorBox could not start a device sign-in",
      },
      400,
    );
  }
  return json({
    ok: true,
    provider: "debrid:torbox",
    device_code: data.device_code,
    user_code: data.code,
    verification_url: data.friendly_verification_url ?? data.verification_url,
    complete_url: data.verification_url_complete ?? data.verification_url,
    interval: Math.max(2, Number(data.interval) || 5),
    expires_in: Number(data.expires_in) || 600,
  });
}

async function startPremiumizeDevice(): Promise<Response> {
  if (!PREMIUMIZE_CLIENT_ID) {
    return json(
      {
        ok: false,
        unsupported: true,
        message:
          "Premiumize device sign-in needs PREMIUMIZE_CLIENT_ID on the hub. Use an API key instead.",
      },
      400,
    );
  }
  const body = new URLSearchParams({
    response_type: "device_code",
    client_id: PREMIUMIZE_CLIENT_ID,
  });
  const result = await fetchJson(`${PREMIUMIZE_BASE}/token`, { method: "POST", body });
  if (!result.ok || !result.body?.device_code || !result.body?.user_code) {
    return json(
      {
        ok: false,
        message: toText(result.body?.message) ?? "Premiumize could not start a device sign-in",
      },
      400,
    );
  }
  return json({
    ok: true,
    provider: "debrid:premiumize",
    device_code: result.body.device_code,
    user_code: result.body.user_code,
    verification_url: result.body.verification_uri_complete ?? result.body.verification_uri,
    complete_url: result.body.verification_uri_complete ?? result.body.verification_uri,
    interval: Math.max(2, Number(result.body.interval) || 5),
    expires_in: Number(result.body.expires_in) || 600,
  });
}

async function pollTorboxDevice(deviceCode: string): Promise<{
  status: "authorized" | "pending" | "expired" | "error";
  accessToken?: string;
  message?: string;
}> {
  const result = await fetchJson(`${TORBOX_BASE}/v1/api/user/auth/device/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ device_code: deviceCode }),
  });
  const token = toText(result.body?.data?.access_token, 8192);
  if (result.ok && token) return { status: "authorized", accessToken: token };
  const message = [result.body?.error, result.body?.detail]
    .filter((part) => typeof part === "string")
    .join(" ")
    .toLowerCase();
  if (message.includes("expire")) return { status: "expired", message };
  if (
    message.includes("pending") ||
    message.includes("not authorized") ||
    message.includes("not been used") ||
    message.includes("not used")
  ) {
    return { status: "pending", message };
  }
  return {
    status: "error",
    message: toText(result.body?.detail) ?? toText(result.body?.error) ?? "TorBox sign-in failed",
  };
}

async function pollPremiumizeDevice(deviceCode: string): Promise<{
  status: "authorized" | "pending" | "expired" | "error";
  accessToken?: string;
  message?: string;
}> {
  if (!PREMIUMIZE_CLIENT_ID) {
    return {
      status: "error",
      message: "Premiumize device sign-in is not configured on the hub.",
    };
  }
  const body = new URLSearchParams({
    grant_type: "device_code",
    code: deviceCode,
    client_id: PREMIUMIZE_CLIENT_ID,
  });
  const result = await fetchJson(`${PREMIUMIZE_BASE}/token`, { method: "POST", body });
  const token = toText(result.body?.access_token, 8192);
  if (result.ok && token) return { status: "authorized", accessToken: token };
  const message = String(result.body?.message ?? result.body?.error ?? "").toLowerCase();
  if (message.includes("expire")) return { status: "expired", message };
  if (message.includes("pending") || message.includes("authorization")) {
    return { status: "pending", message };
  }
  return {
    status: "error",
    message: toText(result.body?.message) ?? "Premiumize sign-in failed",
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const action = toText(body?.action, 32);
  const provider = toText(body?.provider, 64);
  const profileId = Number.parseInt(String(body?.profile_id ?? ""), 10);
  if (!action || !provider) return json({ error: "action and provider are required" }, 400);
  if (!CREDENTIAL_FIELDS[provider]) return json({ error: "Unsupported provider" }, 400);
  if (!Number.isFinite(profileId) || profileId < 1 || profileId > 6) {
    return json({ error: "profile_id must be between 1 and 6" }, 400);
  }

  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) return json({ error: "Missing bearer token" }, 401);
  const { data: userData, error: userError } = await admin.auth.getUser(token);
  if (userError || !userData?.user) return json({ error: "Invalid or expired session" }, 401);

  // A linked device acts as the account it is linked to, exactly as every sync_*
  // RPC does through get_sync_owner() -> sync_effective_owner(). Without this, a
  // credential saved from a linked TV was stored under the device's own user id
  // and never appeared on the account.
  const { data: ownerId, error: ownerError } = await admin.rpc("sync_effective_owner", {
    p_user_id: userData.user.id,
  });
  if (ownerError) return json({ ok: false, message: "Could not resolve the account" }, 500);
  const userId = typeof ownerId === "string" && ownerId ? ownerId : userData.user.id;

  if (action === "save") {
    const value = toText(body?.value, 8192);
    if (!value) return json({ ok: false, message: "Enter a value first" }, 400);
    const validation = await validateCredential(provider, value);
    if (!validation.ok) {
      return json({ ok: false, message: validation.message ?? "The provider rejected this value" }, 400);
    }
    const { error } = await storeCredential(admin, userId, profileId, provider, value, validation);
    if (error) return json({ ok: false, message: "Could not save the credential" }, 500);
    return json({ ok: true, account: validation.account, verified: validation.verified });
  }

  if (action === "device-start") {
    if (!DEVICE_PROVIDERS.has(provider)) {
      return json({ ok: false, unsupported: true, message: "This service has no device sign-in" }, 400);
    }
    try {
      return provider === "debrid:torbox" ? await startTorboxDevice() : await startPremiumizeDevice();
    } catch (error) {
      return json({ ok: false, message: (error as Error).message }, 502);
    }
  }

  if (action === "device-poll") {
    if (!DEVICE_PROVIDERS.has(provider)) {
      return json({ ok: false, message: "This service has no device sign-in" }, 400);
    }
    const deviceCode = toText(body?.device_code, 4096);
    if (!deviceCode) return json({ error: "device_code is required" }, 400);
    try {
      const polled =
        provider === "debrid:torbox"
          ? await pollTorboxDevice(deviceCode)
          : await pollPremiumizeDevice(deviceCode);
      if (polled.status !== "authorized" || !polled.accessToken) {
        return json({ ok: true, status: polled.status, message: polled.message ?? null });
      }
      const validation = await validateCredential(provider, polled.accessToken);
      if (!validation.ok) {
        return json({
          ok: false,
          status: "error",
          message: validation.message ?? "The provider rejected the new token",
        });
      }
      const { error } = await storeCredential(
        admin,
        userId,
        profileId,
        provider,
        polled.accessToken,
        validation,
      );
      if (error) return json({ ok: false, status: "error", message: "Could not save the token" }, 500);
      return json({ ok: true, status: "authorized", account: validation.account });
    } catch (error) {
      return json({ ok: false, status: "error", message: (error as Error).message }, 502);
    }
  }

  return json({ error: "Unknown action" }, 400);
});
