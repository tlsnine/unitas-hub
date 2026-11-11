# Client contract

`client-rpcs.json` is the list of PostgREST RPCs and tables the native clients use, grouped by
domain and marked with the hub's implementation status.

- `implemented`: the hub defines it today.
- `required`: a client calls it and the hub does not define it yet. The checker fails on these.
- `client-only`: local device behavior; the hub must not implement it.
- `retired`: intentionally not ported (for example, paid membership catalogs).

## Check

From `unitas-hub/`:

```sh
node scripts/check-contracts.mjs
```

The checker reads both client trees and every SQL migration, then reports:

- required RPCs/tables missing from the hub;
- client RPCs/tables absent from the manifest;
- manifest entries the clients no longer use.

Exit code 1 means a required surface is missing. Warnings are informational.

## When adding a feature

1. Add the RPC/table here with `status: "required"`.
2. Add the migration.
3. Change the status to `implemented` in the same pull request.
4. Add a smoke script or contract fixture.

Do not mark something `implemented` because a portal page exists; mark it when the database
function or table exists and the security gates pass.
