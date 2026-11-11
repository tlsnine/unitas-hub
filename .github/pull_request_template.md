## What changed

<!-- One paragraph. What a reader sees after this lands. -->

## Why

<!-- The problem, the bug, or the requirement. Link an issue if there is one. -->

## How it was verified

<!-- Commands you ran, and the interesting output. Delete what does not apply. -->

- [ ] `node scripts/check-contracts.mjs --strict`
- [ ] `./tests/assert-schema.sh` (schema, policy, grant or function change)
- [ ] `./tests/smoke-*.sh` (feature change on the local stack)
- [ ] `./tests/e2e-target-*.sh` (behaviour that needs real Auth/Realtime)
- [ ] `cd portal && npm run lint && npm run build && npm run test` (portal change)
- [ ] `sh -n` clean for every touched script

## Notes for the reviewer

<!-- Trade-offs, follow-ups, anything deliberately out of scope. -->
