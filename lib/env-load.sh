#!/bin/sh
# Load a dotenv file without executing it.
#
# `set -a; . ./.env` runs the file as shell, so a value containing a space
# (`STUDIO_DEFAULT_ORGANIZATION=Nuvio Self-Hosted`) is parsed as KEY=Nuvio
# followed by the command `Self-Hosted`, which aborts the caller under `set -e`
# before it does any work. This loader exports KEY=VALUE literally: no
# expansion, no command substitution, no quoting rules beyond stripping one
# layer of matching quotes.
#
# Callers must source this file (it defines a function, it does not run on its
# own) from the repository root and then call ut_load_env ./.env.

# ut_load_env <file>
ut_load_env() {
    ue_file=$1
    if [ ! -f "$ue_file" ]; then
        echo "Error: $ue_file does not exist" >&2
        return 1
    fi

    while IFS= read -r ue_line || [ -n "$ue_line" ]; do
        # Tolerate CRLF checkouts.
        ue_line=$(printf '%s' "$ue_line" | tr -d '\r')

        case "$ue_line" in
            ''|'#'*) continue ;;
        esac

        # `export KEY=VALUE` is common in hand-edited files.
        case "$ue_line" in
            'export '*) ue_line=${ue_line#export } ;;
        esac

        # Only real assignments; a stray line is skipped, never executed.
        case "$ue_line" in
            *=*) ;;
            *) continue ;;
        esac

        ue_key=${ue_line%%=*}
        case "$ue_key" in
            [A-Za-z_]*) ;;
            *) continue ;;
        esac
        case "$ue_key" in
            *[!A-Za-z0-9_]*) continue ;;
        esac

        ue_val=${ue_line#*=}
        # Strip one layer of matching quotes (compose-style files use them).
        case "$ue_val" in
            \"*\") ue_val=${ue_val#\"}; ue_val=${ue_val%\"} ;;
            \'*\') ue_val=${ue_val#\'}; ue_val=${ue_val%\'} ;;
        esac

        export "$ue_key=$ue_val"
    done < "$ue_file"

    return 0
}
