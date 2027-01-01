// Node 24 with networking disabled. Supply the extracted 1.0.127 assets directory.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'

const shared = {URL, crypto, TextEncoder, btoa, AbortSignal, Request}
const timers = {setTimeout: () => 1, clearTimeout() {}}
const identity = {accountUuid: 'a', orgUuid: 'b'}
const local = {}

function member(name, digest) {
  const bytes = readFileSync(join(process.argv[2], name + '.js'))
  assert.equal(createHash('sha256').update(bytes).digest('hex'), digest)
  return (start, end) => bytes.toString('utf8', start, end)
}

// Retain the shipped identity and consent decisions. Substitute fresh profile inputs.
function controls(last, {signed = true, content = true, vendor = true, binds = true, refused = false, gpc = false}) {
  const gates = {}
  runInNewContext(last(23626, 25121) + last(28998, 29244), gates)
  const profile = gates.be({
    policy: {orgs: null}, gpc, identity: signed ? identity : null, accountOnFile: signed,
    orgTelemetry: {orgUuid: 'b', at: Date.now(), vendors: vendor ? 'unrestricted' : 'restricted',
                   content: content ? 'unrestricted' : 'restricted'},
    personChoice: {...identity, at: Date.now(), refused}, choiceBinds: binds,
  }, 1)
  gates.Ot = () => profile
  return gates
}

async function events(last, panel, service, options) {
  const gates = controls(last, options)
  const signed = !!gates.Ot().identity
  const rows = []
  const cache = {accountUuid: 'a', fetchedAt: Date.now(), profile: {account: {uuid: 'a'}, organization: {uuid: 'b'}}}
  const sdk = {
    ...shared, ...timers, x: gates.At, u: gates.Ue, b: () => true, c: gates.Ot,
    a() {}, h() {}, q: () => ({apiBaseUrl: 'https://api.anthropic.com', environment: 'production'}),
    d: {ANONYMOUS_ID: 'anonymousId', ACCOUNT_UUID: 'accountUuid'},
    _: async key => key === 'accountUuid' && signed ? 'a' : local[key], f: (key, value) => { local[key] = value },
    _o() {}, oo: () => false, m() {}, i: gates.Ot, l: p => Promise.resolve(p),
    ae: () => signed ? 'fixture' : null, s: 'profile', w: () => false, r: () => options.binds !== false,
    ds: {isDesktopManaged: () => false}, chrome: {runtime: {getManifest: () => ({version: '1.0.127'})},
      storage: {session: {get: async () => ({profile: cache})}}},
    fetch: async (url, opts) => {
      rows.push(...JSON.parse(opts.body).events.map(e => ({url, ...e.event_data})))
      return {status: 200}
    },
  }
  runInNewContext(panel(89521, 117638), sdk)
  const storage = {get: async () => ({}), set() {}, remove() {}}
  const worker = {...timers, chrome: {storage: {local: storage, session: storage}},
                  m: gates.Ot, n: gates.Tt, Ro: sdk.bd, nn() {}, N: 0}
  runInNewContext(service(1291383, 1292478), worker)
  worker.RE(Promise.resolve())
  await new Promise(setImmediate)
  if (signed) sdk.pu(sdk.bd, {scope: {type: 'netloc', netloc: 'private.example:8443'},
                              duration: 'once', tool_type: 'navigate', surface: 'mcp_popup'})
  await new Promise(setImmediate)
  await sdk.il.flush()
  return rows
}

async function testEvents(last, panel, service) {
  let installation
  for (const options of [{}, {signed: false}, {content: false}, {refused: true}, {gpc: true}, {refused: true, binds: false}]) {
    const rows = await events(last, panel, service, options)
    if ((options.refused || options.gpc) && options.binds !== false) {
      assert.deepEqual(rows, [])
      continue
    }
    installation ??= local.anonymousId
    assert.ok(installation)
    const signed = options.signed !== false
    for (const event of rows) {
      assert.equal(event.url, 'https://api.anthropic.com/api/event_logging/v2/batch')
      assert.equal(event.account_uuid, signed ? 'a' : undefined)
      assert.equal(event.organization_uuid, signed ? 'b' : undefined)
      assert.equal(JSON.parse(event.properties).anonymous_id, installation)
    }
    assert.ok(rows.some(e => e.event_name === 'claude_chrome.managed_policy.read_at_start'))
    const grant = rows.find(e => e.event_name === 'claude_chrome.permission.grant_written')
    if (signed) assert.equal(JSON.parse(grant.properties).host, options.content === false ? 'hipaa_redacted' : 'private.example:8443')
  }
}

async function siteCheck(model) {
  const requests = []
  let signedIn = true, blocked = false
  const context = {...shared, t: () => null, l() {}, s: {}, j: () => signedIn ? 'fixture' : null, Nn: () => 1,
    O: {isUrlBlockedByManagedPolicy: () => blocked, isClosedOnSelfHosted: () => false, signedAnswerOrgs: () => null},
    fetch: async (url, options) => {
      requests.push([url, options.method, JSON.parse(options.body).url])
      return {ok: false}
    }}
  runInNewContext(model(34336, 40381), context)
  const check = () => context.Hn.getCategory('https://notes.example./folder/item?q=sample#fragment', 'read')
  await check()
  assert.deepEqual(requests, [['https://api.anthropic.com/api/web/url_hash_check/browser_extension',
                               'POST', 'https://notes.example/folder/item?q=sample']])
  signedIn = false
  await check()
  signedIn = true
  blocked = true
  await check()
  assert.equal(requests.length, 1)
}

async function metrics(last, handover, options) {
  const storage = {accountUuid: 'a'}, requests = []
  const flags = {browser_top_site_load_counts: {value: options.enabled !== false}}
  class Timing {responseStatus = 200}
  const context = {...shared, e: runInNewContext(last(10468, 10535) + ';E'),
    a() {}, c: p => p, r: controls(last, options).Ot, w: () => true,
    g: key => storage[key], d: (key, value) => { storage[key] = value }, v: key => { delete storage[key] },
    sn: 'features', l: 'watch:', m: 'acted:',
    u: {TOP_SITE_LOAD_COUNTS: 'counts', TOP_SITE_LOADS_QUIET_UNTIL: 'quiet', ACCOUNT_UUID: 'accountUuid'},
    chrome: {storage: {local: {get: () => ({features: {payload: {features: flags}}})},
      session: {get: () => storage, set: pair => Object.assign(storage, pair), remove: key => { delete storage[key] }},
      onChanged: {addListener() {}}}, alarms: {get: () => false, create() {}}},
    performance: {getEntriesByType: () => [new Timing()]}, PerformanceNavigationTiming: Timing,
    document: {title: 'Sign in | Fixture'}, se: async ({func}) => [{result: func()}],
    an: {fetch: async (path, opts, guard) => {
      if (await guard('fixture')) requests.push([path, JSON.parse(opts.body)])
    }}, Qe: {tokenOrgUuidFor: () => 'b'}, un: Error,
  }
  runInNewContext(handover(433657, 581463), context)
  await context.kv()
  const url = options.url ?? 'https://work.chatgpt.com/path?q=sample#fragment'
  if (options.ask !== false) await context.Ev({id: 1, incognito: options.incognito}, url, {source: 'bridge'}, () => {})
  const event = {url, tabId: 1, timeStamp: Date.now(), documentId: 'a', transitionType: 'link'}
  const key = context.vv()
  if (key) {
    await context.qv(event, key)
    await context.Lv(event, key)
    await context.Uv(event, key)
    context.document.title = 'Welcome | Fixture'
    await context.Uv({...event, documentId: 'b', url: new URL('/next', url).href}, key)
  }
  await context.Jv()
  return requests
}

async function testMetrics(last, handover) {
  const sample = await metrics(last, handover, {})
  assert.deepEqual(sample, [['/claudeai-rpc/anthropic.claudeai_edge.v1.ClientMetricsService/ReportMetrics',
    {top_site_loads: [{site: 'chatgpt.com', status: 200, failed: false, maybe_captcha: false,
                       maybe_login: true, got_in_later: 'yes', got_in_by: 'person_or_itself', count: 1}]}]])
  for (const option of [{enabled: false}, {incognito: true}, {refused: true}, {ask: false}, {vendor: false},
                        {url: 'https://unlisted.example/'}]) {
    assert.deepEqual(await metrics(last, handover, option), [])
  }
  assert.deepEqual(await metrics(last, handover, {refused: true, binds: false}), sample)
}

let failure = 'CCX01 Expected five matching 1.0.127 scripts. Check the extracted assets directory against the ledger.'
try {
  const last = member('lastWindow-CxuyELtC', 'adb9d55f4e2f7d864c20cdb24a007f170d1a156df505ab6c4bd8fd5079211596')
  const model = member('modelAccess-Bm5PaGJ1', '5828426bbb0feb12b15a2f55d31a56271cf1c3d4805fd8ddea6c12229f8357e7')
  const handover = member('chatWindowHandover-DAx9SLgy', '613f5a0d543c7ab167d5c986b45a2e860f609155b05e661c2329863fdfaf4adf')
  const panel = member('sidePanelContexts-2_BAZOJC', '88fc96f24f09825234322bbbea9434ed927c9594042589b2c173e597875fe2b9')
  const service = member('service-worker.ts-DgGgCgv9', '8c4b56b336a50898e23b1947ef4e36de9f1eb84bc78134ea8fea179707eb734c')
  failure = 'CCX02 Startup and grant comparison incomplete. Check the mock profile and consent inputs in Node 24.'
  await testEvents(last, panel, service)
  failure = 'CCX03 Site check comparison incomplete. Check the mock token and local policy inputs in Node 24.'
  await siteCheck(model)
  failure = 'CCX04 Site counter comparison incomplete. Check the mock navigation sequence in Node 24.'
  await testMetrics(last, handover)
  console.log('Claude in Chrome 1.0.127 matched the offline event, safety check and site counter fixtures.')
} catch {
  console.error(failure)
  process.exitCode = 1
}
