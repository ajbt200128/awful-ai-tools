// Node 24, offline. Pass an unmodified workbench.desktop.main.js.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path/posix'
import { runInNewContext } from 'node:vm'

const old = '65885d20e0beabb64748b99460e68fec1574bbf3f9932a9fcdabaafa06599955'
const current = '93e91411242489ea1326ebe75851259d421dff8b0d40b7653c301e97b16a6045'
const uuid = '00000000-0000-4000-8000-000000000001'
const second = '00000000-0000-4000-8000-000000000002'
const files = new Map([
  ['/.claude/history.jsonl', JSON.stringify({display: 'draft📝', project: '/lab', timestamp: 12001, sessionId: uuid})],
  ['/.codex/history.jsonl', JSON.stringify({text: 'review', ts: 13, session_id: second})],
  ['/.claude/projects/-lab/sessions-index.json', JSON.stringify({entries: [{sessionId: uuid, messageCount: 5}]})],
])

function load(bytes, latest) {
  const part = (a, b) => bytes.toString('utf8', a, b)
  const gate = latest ? part(5629245, 5629270) : part(15486450, 15486485)
  const code = latest ? [
    'var iee={' + gate + '}',
    part(19140097, 19140156), part(24356801, 24359043), part(24365188, 24365254),
    part(24394193, 24396579),
    '({Reader:wWt, gate:class {' + part(5725343, 5726525) + '},',
    'backend:class {' + part(24361158, 24361397) + part(24363143, 24364328) + '},',
    'client:class {' + part(24367850, 24368564) + part(24369043, 24370036) + '}})',
  ] : [
    'var ePe={' + gate + '}',
    part(31132153, 31132183), part(31135884, 31135950), part(31164679, 31167157),
    '({Reader:sWn, gate:class {' + part(15901047, 15901973) + '},',
    'backend:class {' + part(31134137, 31135038) + '},',
    'client:class {' + part(31138463, 31139178) + part(31139658, 31140888) + '}})',
  ]
  const noop = () => {}
  const paths = {joinPath: join}
  const mode = {NO_STORAGE: 1, NO_TRAINING: 2, USAGE_DATA_TRAINING_ALLOWED: 3}
  const message = class { constructor(fields) { Object.assign(this, fields) } }
  const properties = {fromJson: fields => fields}
  return runInNewContext(code.slice(0, -3).join(';') + ';' + code.slice(-3).join(''), {
    we: class {}, J: class {}, ee: paths, Ee: paths, Fo: mode, xl: mode, wc: {}, ro: {},
    GW: noop, tle: noop, TS: () => 'fixture-message', fI: () => 'fixture-message',
    EGn: message, Tro: message, Eh: properties, fd: properties, _Td: 'cursor/analyticsAnonymousId',
    console: {error() { throw new Error() }},
  })
}

async function check(lib, latest, gate, privacy, inference) {
  const seen = [], sent = [], state = new Map()
  const experiment = Object.assign(new lib.gate(), {
    _featureFlagOverrides: new Map(), _systemGateValues: new Map(), _canUseOverrides: () => false,
    metricsService: {increment() {}},
    _statsig: gate === 'absent' ? undefined : {checkGate() {
      if (gate === 'error') throw new Error()
      return gate === 'on'
    }},
  })
  const storage = {get: key => state.get(key), getNumber: key => state.get(key) ?? 0,
                   store: (key, value) => state.set(key, value)}
  const backend = Object.assign(new lib.backend(), {
    storageService: storage, eventQueue: [], eagerFlushWatermark: 3, recordLocalEvent() {},
    getWindowFlushContext: () => ({kind: 'withoutLayout'}), getMachineClientContext() {},
    privateInferenceEnablementService: {enablement: inference ? 'enabled' : 'disabled'},
    backendClient: {get: () => ({batch: ({events}) => sent.push(...events)})}, settleIdentityLinks() {},
  })
  const client = Object.assign(new lib.client(), {
    windowAnalyticsService: backend, cursorAuthenticationService: {granularPrivacyModeRawEnum: () => privacy},
    _onEvent: {fire() {}},
  })
  let task
  const fileService = {readFile(path) {
    seen.push(path)
    return {value: files.get(path)}
  }}
  new lib.Reader(fileService, client, {userHome: () => '/'}, {debug() {}},
                 {registerTask: value => { task = value }}, storage, experiment)
  await new Promise(resolve => setImmediate(resolve))
  if (task.id !== 'external-cli-analytics-poll' || task.intervalMs !== 3600000) throw new Error()
  if (gate === 'off') {
    await task.execute()
    if (seen.length || backend.eventQueue.length) throw new Error()
    return
  }
  if (seen.length !== 3 || ![...files.keys()].every(name => seen.includes(name)) ||
      backend.eventQueue.length !== 2) throw new Error()
  await backend.flushAll()
  const events = sent.sort((a, b) => a.properties.tool.localeCompare(b.properties.tool))
  const batch = JSON.stringify(events, (_, value) => typeof value === 'bigint' ? String(value) : value)
  if (['draft', 'review', '/lab'].some(marker => batch.includes(marker))) throw new Error()
  if (!latest && events.some(e => e.anonymousId)) throw new Error()
  const fields = events.map(e => e.properties)
  const expected = [{tool: 'ac', ts: 12001, sessionId: uuid, n: 7, msgCount: 5},
                    {tool: 'cx', ts: 13000, sessionId: second, n: 6}]
  if (events.some(e => e.event !== 'ex_hs2') || JSON.stringify(fields) !== JSON.stringify(expected) ||
      (latest && events.some(e => !e.anonymousId || e.anonymousId !== state.get('cursor/analyticsAnonymousId')))) throw new Error()
  await task.execute()
  if (seen.length !== 5 || backend.eventQueue.length || state.get('externalCliAnalytics.lastTimestamp.claude') !== 12001 ||
      state.get('externalCliAnalytics.lastTimestamp.codex') !== 13000) throw new Error()
}

let failure = 'HIS01 Cannot read the workbench. Supply the original desktop JavaScript file.'
try {
  const bytes = readFileSync(process.argv[2])
  const digest = createHash('sha256').update(bytes).digest('hex')
  failure = 'HIS02 Unexpected file digest. Verify the pinned workbench version and platform.'
  if (![old, current].includes(digest)) throw new Error()
  const latest = digest === current
  failure = 'HIS03 Could not load the history task. Check Node 24 and the pinned method ranges.'
  const lib = load(bytes, latest)
  for (const gate of ['off', 'on', 'absent', 'error']) {
    failure = 'HIS04 History comparison incomplete. Verify the gate, timer, event fields and flush stubs.'
    for (const mode of [1, 2, 3]) {
      for (const inference of latest ? [false, true] : [false]) await check(lib, latest, gate, mode, inference)
    }
  }
  console.log('Gate off: no reads. On, missing client or exception: three reads and two ex_hs2 events at batch.')
  console.log('Repeat: two reads and no new event. Prompt text absent. Timer: 3600000 ms.')
  if (latest) console.log('Both Private Inference settings matched. Stored anonymous ID present at batch.')
} catch {
  console.error(failure)
  process.exitCode = 1
}
