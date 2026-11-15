#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const manifestPath = path.join(root, 'contracts/client-rpcs.json')
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))

const jsonOutput = process.argv.includes('--json')
const strict = process.argv.includes('--strict')

// --db-functions <file>: one RPC name per line, taken from the live catalog by
// tests/assert-schema.sh. The manifest is otherwise only checked in one
// direction (declared -> exists in migrations), so a function could be callable
// by every signed-in account and undeclared forever. That is how fifteen RPCs
// sat outside the contract until a 2026-11 measurement found them.
const dbFunctionsArg = (() => {
  const i = process.argv.indexOf('--db-functions')
  return i > -1 ? process.argv[i + 1] ?? null : null
})()

function walk(dir, extension, files = []) {
  if (!fs.existsSync(dir)) return files
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'build' || entry.name === 'node_modules' || entry.name === '.gradle') continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (/^(test|androidTest|desktopTest|commonTest|iosTest|androidHostTest|androidFullHostTest)$/.test(entry.name)) {
        continue
      }
      walk(full, extension, files)
    } else if (entry.name.endsWith(extension) && !/Tests?\.kt$/.test(entry.name)) {
      files.push(full)
    }
  }
  return files
}

function collect(regex, files) {
  const found = new Set()
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8')
    for (const match of text.matchAll(regex)) {
      if (match[1]) found.add(match[1])
    }
  }
  return found
}

const clientRoot = path.join(root, '..')
const clientFiles = [
  ...walk(path.join(clientRoot, 'TuvoraDesktop', 'composeApp', 'src'), '.kt'),
  ...walk(path.join(clientRoot, 'TuvoraTV', 'app', 'src'), '.kt'),
]
// CI checks out the hub alone; the client trees live beside it in the workspace.
// Without them the client-derived reports are meaningless, so they are skipped
// and only the hub side (what the manifest claims exists in migrations) is
// enforced. Locally, with the clients present, everything is checked.
const hasClientSources = clientFiles.length > 0

const isPlaceholder = (name) =>
  name.endsWith('_') || ['sync_get_', 'sync_pull_', 'sync_push_'].includes(name)

const clientRpcs = new Set(
  [...collect(/\.rpc\(\s*"([a-z0-9_]+)"/g, clientFiles)].filter((name) => !isPlaceholder(name)),
)
const clientCallRpcs = new Set(
  [...collect(/\bcall(?:WithProfile)?(?:<(?:[^<>]|<[^<>]*>)*>)?\(\s*"([a-z0-9_]+)"/g, clientFiles)].filter(
    (name) => !isPlaceholder(name),
  ),
)
for (const name of clientCallRpcs) clientRpcs.add(name)

const clientTables = new Set(collect(/\.from\(\s*"([a-z0-9_]+)"/g, clientFiles))

const sqlFiles = walk(path.join(root, 'database', 'migrations'), '.sql')
const hubRpcs = collect(
  /create\s+(?:or\s+replace\s+)?function\s+public\.([a-z0-9_]+)/gi,
  sqlFiles,
)
const hubTables = collect(
  /create\s+table\s+(?:if\s+not\s+exists\s+)?public\.([a-z0-9_]+)/gi,
  sqlFiles,
)

const requiredRpcs = new Set()
const requiredTables = new Set()
const declaredRpcs = new Set()
const declaredTables = new Set()

for (const domain of manifest.domains) {
  for (const rpc of domain.rpcs ?? []) {
    declaredRpcs.add(rpc)
    if (domain.status === 'required') requiredRpcs.add(rpc)
  }
  for (const table of domain.tables ?? []) {
    declaredTables.add(table)
    if (domain.status === 'required') requiredTables.add(table)
  }
}

const dbCallableRpcs =
  dbFunctionsArg && fs.existsSync(dbFunctionsArg)
    ? new Set(
        fs
          .readFileSync(dbFunctionsArg, 'utf8')
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean),
      )
    : null
const undeclaredCallable = dbCallableRpcs
  ? [...dbCallableRpcs].filter((name) => !declaredRpcs.has(name)).sort()
  : []

const missingRequiredRpcs = [...requiredRpcs].filter((name) => !hubRpcs.has(name)).sort()
const missingRequiredTables = [...requiredTables].filter((name) => !hubTables.has(name)).sort()
const implementedButMissing = [...declaredRpcs]
  .filter((name) => {
    const domain = manifest.domains.find((item) => (item.rpcs ?? []).includes(name))
    return domain?.status === 'implemented' && !hubRpcs.has(name)
  })
  .sort()
const unlistedClientRpcs = [...clientRpcs].filter((name) => !declaredRpcs.has(name)).sort()
const unlistedClientTables = [...clientTables].filter((name) => !declaredTables.has(name)).sort()
const staleManifest = hasClientSources
  ? [...declaredRpcs]
      .filter((name) => !clientRpcs.has(name))
      .filter((name) => {
        const domain = manifest.domains.find((item) => (item.rpcs ?? []).includes(name))
        return domain?.status !== 'client-only' && domain?.status !== 'retired' && domain?.portal !== true
      })
      .sort()
  : []

const report = {
  clientFiles: clientFiles.length,
  sqlFiles: sqlFiles.length,
  requiredMissing: { rpcs: missingRequiredRpcs, tables: missingRequiredTables },
  implementedButMissing,
  unlistedClient: { rpcs: unlistedClientRpcs, tables: unlistedClientTables },
  staleManifest,
}

if (jsonOutput) {
  console.log(JSON.stringify(report, null, 2))
} else {
  console.log(`contract check: ${clientFiles.length} client files, ${sqlFiles.length} migrations`)
  console.log(`hub: ${hubRpcs.size} RPCs, ${hubTables.size} tables`)
  if (!hasClientSources) {
    console.log('note: client sources are not in this checkout; drift and staleness checks skipped')
  }
  console.log('')

  if (missingRequiredRpcs.length || missingRequiredTables.length) {
    console.log('REQUIRED BUT MISSING FROM HUB')
    for (const name of missingRequiredRpcs) console.log(`  rpc    ${name}`)
    for (const name of missingRequiredTables) console.log(`  table  ${name}`)
    console.log('')
  } else {
    console.log('Required client surface is fully implemented.')
  }

  if (implementedButMissing.length) {
    console.log('')
    console.log('MARKED IMPLEMENTED BUT NOT FOUND IN MIGRATIONS')
    for (const name of implementedButMissing) console.log(`  ${name}`)
  }

  if (undeclaredCallable.length) {
    console.log('')
    console.log('CALLABLE BY SIGNED-IN CLIENTS BUT ABSENT FROM THE MANIFEST')
    for (const name of undeclaredCallable) console.log(`  rpc    ${name}`)
    console.log('  (granted EXECUTE to authenticated: declare it here, or revoke the grant)')
  }

  if (unlistedClientRpcs.length || unlistedClientTables.length) {
    console.log('')
    console.log('CLIENT REFERENCES ABSENT FROM THE MANIFEST (add them or mark client-only)')
    for (const name of unlistedClientRpcs) console.log(`  rpc    ${name}`)
    for (const name of unlistedClientTables) console.log(`  table  ${name}`)
  }

  if (staleManifest.length) {
    console.log('')
    console.log('MANIFEST ENTRIES NO LONGER REFERENCED BY CLIENTS')
    for (const name of staleManifest) console.log(`  ${name}`)
  }
}

const failed =
  missingRequiredRpcs.length > 0 ||
  missingRequiredTables.length > 0 ||
  undeclaredCallable.length > 0
if (failed) {
  if (!jsonOutput) console.log('\nFAIL: apply the pending migrations or update the manifest.')
  process.exit(1)
}
if (!hasClientSources) {
  if (!jsonOutput) console.log('\nHub side of the contract is consistent.')
  if (implementedButMissing.length) process.exit(1)
  process.exit(0)
}
if (strict && (unlistedClientRpcs.length || unlistedClientTables.length || staleManifest.length)) {
  if (!jsonOutput) console.log('\nFAIL (strict): contract drift detected.')
  process.exit(1)
}
