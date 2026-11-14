#!/bin/sh

# Upload the bundled avatar catalog images to a hosted Supabase storage bucket.
# The bucket itself is created by database/migrations/00000000000002_storage.sql.

set -eu

ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
cd "$ROOT"

[ -f .env ] || { echo "Error: .env does not exist" >&2; exit 1; }
. ./lib/env-load.sh
ut_load_env ./.env

: "${SUPABASE_PUBLIC_URL:?set SUPABASE_PUBLIC_URL in .env}"
: "${SERVICE_ROLE_KEY:?set SERVICE_ROLE_KEY in .env}"
command -v curl >/dev/null 2>&1 || { echo "Error: curl is required" >&2; exit 1; }

avatar_dir="$ROOT/assets/avatars"
[ -d "$avatar_dir" ] || { echo "Error: $avatar_dir is missing" >&2; exit 1; }

base="${SUPABASE_PUBLIC_URL%/}"
uploaded=0
failed=0

content_type() {
    case "$1" in
        *.png) printf 'image/png' ;;
        *.jpg|*.jpeg) printf 'image/jpeg' ;;
        *.webp) printf 'image/webp' ;;
        *) printf 'application/octet-stream' ;;
    esac
}

for file in "$avatar_dir"/*; do
    name=$(basename "$file")
    case "$name" in
        .*) continue ;;
    esac

    status=$(curl -sS -o /dev/null -w '%{http_code}' -X POST \
        "$base/storage/v1/object/avatars/$name" \
        -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
        -H "x-upsert: true" \
        -H "Content-Type: $(content_type "$name")" \
        --data-binary "@$file")

    case "$status" in
        200|201)
            uploaded=$((uploaded + 1))
            ;;
        *)
            failed=$((failed + 1))
            echo "failed  $name (HTTP $status)" >&2
            ;;
    esac
done

echo "Uploaded $uploaded avatar image(s); $failed failure(s)."
[ "$failed" -eq 0 ] || exit 1
