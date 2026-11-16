#!/bin/sh

# Apply database/migrations to a hosted Supabase project.
# Mirrors ./nuvio migrate, but talks to NUVIO_DATABASE_URL with psql instead of
# the local Docker Compose database container.

set -eu

ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
cd "$ROOT"

[ -f .env ] || { echo "Error: .env does not exist" >&2; exit 1; }
. ./lib/env-load.sh
ut_load_env ./.env

: "${NUVIO_DATABASE_URL:?set NUVIO_DATABASE_URL in .env}"

# The host does not need a PostgreSQL client. If psql is missing, run this same
# script inside a throwaway postgres client container; Docker is already a
# requirement for the portal and the build tool. The repo is mounted read-only,
# temp files stay in /tmp, and root in the container avoids uid-mapping problems
# reading a mode-600 .env.
if ! command -v psql >/dev/null 2>&1; then
    if command -v docker >/dev/null 2>&1; then
        echo "psql not found; running the migration in a temporary postgres:17-alpine container..." >&2
        exec docker run --rm -i \
            --user 0:0 \
            -e HOME=/tmp \
            -v "$ROOT:/work:ro" \
            -w /work \
            postgres:17-alpine \
            sh scripts/hosted-migrate.sh "$@"
    fi
    cat >&2 <<'EOF'
Error: psql (PostgreSQL client) is required, and Docker is not available.

Install the client, or install Docker and re-run this script:
  Debian/Ubuntu: sudo apt install postgresql-client
  Fedora/RHEL:   sudo dnf install postgresql
  Alpine:        sudo apk add postgresql-client
  macOS:         brew install libpq
                 export PATH="$(brew --prefix libpq)/bin:$PATH"
EOF
    exit 1
fi

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

migrations_table_exists() {
    psql "$NUVIO_DATABASE_URL" -Atc \
        "select to_regclass('nuvio_migrations.schema_migrations') is not null" 2>/dev/null |
        grep -qx t
}

migration_applied() {
    psql "$NUVIO_DATABASE_URL" -Atc \
        "select exists(select 1 from nuvio_migrations.schema_migrations where version = '$1')" |
        grep -qx t
}

patch_clean_account_restore() {
    awk '
        /^ALTER FUNCTION public\.sync_restore_account_backup\(jsonb, text\)$/ { skip = 1; next }
        skip { skip = 0; next }
        /^COMMIT;$/ && !inserted {
            inserted = 1
            print "-- Hosted Supabase has no superuser, so the function-level custom"
            print "-- setting is applied from inside the function body instead."
            print "DO $$"
            print "DECLARE"
            print "    def text;"
            print "BEGIN"
            print "    def := pg_get_functiondef(\047public.sync_restore_account_backup(jsonb,text)\047::regprocedure);"
            print "    def := regexp_replace(def, \047^BEGIN$\047,"
            print "        \047BEGIN\047 || chr(10) || \047    PERFORM set_config(\047\047nuvio.skip_profile_defaults\047\047, \047\047on\047\047, true);\047,"
            print "        \047m\047);"
            print "    EXECUTE def;"
            print "END"
            print "$$;"
        }
        { print }
    ' "$1"
}

for migration in database/migrations/*.sql; do
    name=$(basename "$migration")
    version=${name%%_*}

    if migrations_table_exists && migration_applied "$version"; then
        echo "skip    $name"
        continue
    fi

    file=$migration
    case "$name" in
        00000000000000_baseline.sql)
            # A hosted project only exposes the postgres role, which is not a
            # member of supabase_admin. Default privileges are declared for both
            # roles in the dump, so the supabase_admin copy can be retargeted.
            file="$tmp/$name"
            sed 's/FOR ROLE supabase_admin/FOR ROLE postgres/g' "$migration" > "$file"
            ;;
        00000000000007_clean_account_restore.sql)
            # ALTER FUNCTION ... SET on a custom GUC requires superuser, which a
            # hosted project does not expose. Apply the same setting from inside
            # the function body instead (transaction scoped, like the original).
            file="$tmp/$name"
            patch_clean_account_restore "$migration" > "$file"
            ;;
    esac

    echo "applying $name"
    psql "$NUVIO_DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$file"
done

catalog_url=${DEFAULT_CATALOG_URL:-https://catalog.nuvio.tv/manifest.json}

psql "$NUVIO_DATABASE_URL" -v ON_ERROR_STOP=1 -q \
    -v "catalog_url=$catalog_url" <<'SQL'
INSERT INTO nuvio_private.instance_settings (key, value, updated_at)
VALUES ('default_catalog_url', :'catalog_url', now())
ON CONFLICT (key) DO UPDATE
SET value = excluded.value,
    updated_at = excluded.updated_at;
SQL

echo ""
echo "Hosted database is up to date (catalog: $catalog_url)."
