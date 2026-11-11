// Target E2E for the watch party Realtime authorization (migrations 019/020).
//
// Creates three throwaway users, seats one of them in a party, and checks that:
//   * a member can subscribe to the private `watch-party:<id>` channel,
//   * presence and broadcast travel between members,
//   * a signed-in non-member is refused.
//
//   node tests/e2e-target-party-realtime.mjs
//
// It reads .env (SUPABASE_PUBLIC_URL, ANON_KEY, SERVICE_ROLE_KEY) and borrows
// supabase-js from portal/node_modules, so no extra install is needed.
import fs from 'node:fs'
import { createRequire } from 'node:module'

const requireFromPortal = createRequire(new URL('../portal/', import.meta.url))
const { createClient } = await import(requireFromPortal.resolve('@supabase/supabase-js'))

const env = Object.fromEntries(
  fs
    .readFileSync(new URL('../.env', import.meta.url), 'utf8')
    .split('\n')
    .filter((line) => line.includes('=') && !line.trim().startsWith('#'))
    .map((line) => {
      const i = line.indexOf('=')
      return [line.slice(0, i).trim(), line.slice(i + 1).trim()]
    }),
)

const url = env.SUPABASE_PUBLIC_URL
const anon = env.ANON_KEY
const service = env.SERVICE_ROLE_KEY
const stamp = Date.now()
const password = `PartyRt-${Math.random().toString(16).slice(2)}`
const emails = [
  `party-rt-host-${stamp}@example.invalid`,
  `party-rt-guest-${stamp}@example.invalid`,
  `party-rt-outsider-${stamp}@example.invalid`,
]

const adminHeaders = { apikey: service, Authorization: `Bearer ${service}`, 'Content-Type': 'application/json' }

async function admin(path, init) {
  const response = await fetch(`${url}${path}`, { ...init, headers: adminHeaders })
  const body = await response.text()
  if (!response.ok) throw new Error(`${path} ${response.status}: ${body}`)
  return body ? JSON.parse(body) : null
}

async function signIn(email) {
  const response = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: anon, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  const body = await response.json()
  if (!response.ok) throw new Error(`sign in ${email}: ${JSON.stringify(body)}`)
  return body
}

async function rpc(token, name, params) {
  const response = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: anon, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  })
  const body = await response.text()
  if (!response.ok) throw new Error(`${name} ${response.status}: ${body}`)
  return JSON.parse(body)
}

function waitForStatus(channel, timeoutMs) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(channel.state), timeoutMs)
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        clearTimeout(timer)
        resolve(status)
      }
    })
  })
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function main() {
  const results = []
  for (const email of emails) {
    await admin('/auth/v1/admin/users', {
      method: 'POST',
      body: JSON.stringify({ email, password, email_confirm: true }),
    })
  }
  const hostSession = await signIn(emails[0])
  const guestSession = await signIn(emails[1])
  const outsiderSession = await signIn(emails[2])

  const host = createClient(url, anon)
  const guest = createClient(url, anon)
  const outsider = createClient(url, anon)
  await host.auth.setSession(hostSession)
  await guest.auth.setSession(guestSession)
  await outsider.auth.setSession(outsiderSession)

  const created = await rpc(hostSession.access_token, 'watch_party_create', {
    p_device_id: 'realtime-host',
    p_display_name: 'Host',
    p_media: { type: 'movie', meta_id: 'rt-1', meta_type: 'movie', title: 'RT' },
  })
  const partyId = created.party.id
  const hostMember = created.member_id
  results.push(['party created', Boolean(partyId)])

  const joined = await rpc(guestSession.access_token, 'watch_party_join', {
    p_code: created.party.code,
    p_device_id: 'realtime-guest',
    p_display_name: 'Guest',
  })
  results.push(['guest seated', joined.error == null])

  const topic = `watch-party:${partyId}`
  const hostChannel = host.channel(topic, {
    config: { private: true, broadcast: { self: false }, presence: { key: hostMember } },
  })
  results.push(['host subscribes', (await waitForStatus(hostChannel, 8000)) === 'SUBSCRIBED'])

  let received = null
  const guestChannel = guest.channel(topic, {
    config: { private: true, broadcast: { self: false }, presence: { key: joined.member_id } },
  })
  guestChannel.on('broadcast', { event: 'state' }, (message) => {
    received = message.payload
  })
  results.push(['guest subscribes', (await waitForStatus(guestChannel, 8000)) === 'SUBSCRIBED'])

  const trackHost = await hostChannel.track({ member_id: hostMember, status: 'ready' })
  const trackGuest = await guestChannel.track({ member_id: joined.member_id, status: 'ready' })
  let hostKeys = 0
  let guestKeys = 0
  for (let i = 0; i < 24; i += 1) {
    hostKeys = Object.keys(hostChannel.presenceState() ?? {}).length
    guestKeys = Object.keys(guestChannel.presenceState() ?? {}).length
    if (hostKeys >= 2 && guestKeys >= 2) break
    await sleep(250)
  }
  console.log(`     track host=${trackHost} guest=${trackGuest} keys host=${hostKeys} guest=${guestKeys}`)
  results.push(['presence shared', hostKeys >= 2 && guestKeys >= 2])

  await hostChannel.send({ type: 'broadcast', event: 'state', payload: { seq: 7, paused: false } })
  for (let i = 0; i < 20 && received == null; i += 1) await sleep(250)
  results.push(['broadcast delivered', received?.seq === 7])

  const outsiderChannel = outsider.channel(topic, {
    config: { private: true, broadcast: { self: false }, presence: { key: 'outsider' } },
  })
  const outsiderStatus = await waitForStatus(outsiderChannel, 8000)
  results.push([`non-member refused (${outsiderStatus})`, outsiderStatus !== 'SUBSCRIBED'])

  await host.removeChannel(hostChannel)
  await guest.removeChannel(guestChannel)
  await outsider.removeChannel(outsiderChannel)
  await rpc(hostSession.access_token, 'watch_party_end', { p_party_id: partyId, p_device_id: 'realtime-host' })

  for (const [label, ok] of results) console.log(`${ok ? 'OK  ' : 'FAIL'} ${label}`)
  if (results.some(([, ok]) => !ok)) process.exitCode = 1
}

try {
  await main()
} finally {
  for (const email of emails) {
    const found = await admin(`/auth/v1/admin/users?email=${encodeURIComponent(email)}`).catch(() => null)
    for (const user of found?.users ?? []) {
      await admin(`/auth/v1/admin/users/${user.id}`, { method: 'DELETE' }).catch(() => {})
    }
  }
}
