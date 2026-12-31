// Node 24. Pass the original out/main.js from Antigravity IDE 2.10.0.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const linux = '9f0a7022b8b98ab272ec59ce161c389ebebe1383d7616c37742bb8c927ef96b7'
const mac = 'f8df34a384601f79f04956f2c63296308951ef0589a25f56626236411417fa1c'

const workbench = '1db227efc32867ab3a93bb657b409ff2e9c91b9f3faab69ebdda4e40fbe09791'
const marker = 'offline-example-10727'

function loadSerializer(bytes, captures, isMac, ui) {
  // Only the pinned bytes are trusted. The VM supplies dependencies, not isolation.
  const part = (start, end) => bytes.toString('utf8', start, end)
  const source = [
    'var cje=Object.getOwnPropertyNames' + part(603, 662),
    'var ' + part(1041994, 1581833), // protobuf runtime and schemas
    'Aa(); Xo()',
    part(2307662, 2307949), // Base64 and protobuf helpers
    'var ' + part(12467800, 12467827),
    part(12467427, 12467566), // read user status
    'var ' + part(672637, 672662),
    'var ' + part(12625116, 12630867), // entire analytics service before dependency injection
    ui?.toString('utf8', 10801456, 10801482),
    ui?.toString('utf8', 11360938, 11361331), // workbench error builder
    'const lt=Kt, tsn=pDn, rfe=false, nlt=()=>"linux", e4c="ui_client_"',
    `({
      error: marker => {
        let serialized
        T_o({recordError: value => {serialized=Sx(pDn,value)}}, 'fixture', new Error(marker), {suppressConsoleError:true})
        return serialized
      },
      frames: body => Pk(ont,body).logEvents.map(e => e.sourceExtension),
      Sink: GKe,
      status: flags => ({data: {[cAe]: {value: Es(T5, Kt(T5, flags))}}}),
      decode: body => Pk(ont, body).logEvents.map(e => Pk(snt, e.sourceExtension))
    })`,
  ].join(';\n')
  return runInNewContext(source, {
    TextEncoder, TextDecoder, btoa, atob, Uint8Array, DataView, ArrayBuffer,
    Lr: isMac, Kr: false, $s: !isMac, pBo: () => 'fixture', W3a: () => isMac ? 'arm64' : 'x64',
    $n: class { _register() {} },
    setTimeout: () => 1, clearTimeout() {}, // drive flush and shutdown explicitly
    JP: {ideName: 'antigravity', ideVersion: '2.10.0'}, AF: () => null,
    fetch: async (url, request) => {
      if (url === 'https://play.googleapis.com/log' && request.method === 'POST') {
        captures.push(request.body)
      }
      return {status: 503, arrayBuffer: () => new ArrayBuffer(0)}
    },
  })
}

function service({Sink, status}, flags, state = new Map(), machineId = 'fixture-id') {
  const account = {getState: () => status(flags)}
  const storage = {get: key => state.get(key), store: (key, value) => state.set(key, value)}
  const identity = {getItem: key => key === 'telemetry.machineId' ? machineId : null}
  const login = {subscribe: () => ({get: () => null})}
  return new Sink(account, storage, {onWillShutdown() {}}, identity, login)
}

async function check(serializer, captures, flags) {
  failure = 'AG04 Event construction stopped for an unknown reason. Check the fixture and serializer inputs.'
  const mac = '02:00:00:00:00:01'
  const digest = createHash('sha256').update(mac).digest('hex')
  const sink = service(serializer, flags, new Map(), digest)
  await sink.fireEvent('workbench_editor_restore', {durationMs: 12, extra: {isSsh: 'false'}})
  await sink.logObservabilityData({sensitiveData: {private: 'drop'}, nonSensitiveData: {test: 'keep'}})
  failure = 'AG05 Expected one in-memory POST. Check the upload method and transport stub.'
  await sink.flush()
  if (captures.length !== 1) throw new Error()
  failure = 'AG06 Could not decode the test batch. Check the protobuf schema and event order.'
  const body = captures.pop()
  const [event, control] = serializer.decode(body)
  const redacted = Boolean(flags.disableTelemetry || flags.userDataCollectionForceDisabled)
  const id = event.payload.value.extra.find(field => field.key === 'machineId')
  const {sensitiveData, nonSensitiveData} = control.payload.value
  failure = 'AG07 Redaction comparison changed. Inspect both synthetic events before citing results.'
  const expected = redacted ? sensitiveData.length === 0 : sensitiveData[0]?.value === 'drop'
  if (event.isRedacted !== redacted || id?.value !== digest || Buffer.from(body).includes(mac) ||
      nonSensitiveData[0]?.value !== 'keep' || !expected) {
    throw new Error()
  }
  return String(event.isRedacted).padEnd(12) + 'yes       ' + sensitiveData.length
}

async function checkBrowser(bytes, serializer, captures, flags) {
  failure = 'AG13 Browser diagnostic setup stopped. Check the Linux launch methods and stubs.'
  const sink = service(serializer, flags)
  const port = '--remote-debugging-port=9222'
  const profile = '--user-data-dir=/fixture/marker'
  const probes = new Map([
    ['lsof -ti:9222', '319'],
    ['pgrep -fl "chrome|chromium"', `319 chrome ${port} ${profile}`],
  ])
  const calls = new Set()
  const pending = []
  const Browser = runInNewContext(`(class { ${bytes.toString('utf8', 12746741, 12749079)} })`, {
    Opn: class extends Error {}, Ypn: class extends Error {}, VD: value => value, uze: {platform: () => 'linux'},
    Y9: async command => { calls.add(command); return {stdout: probes.get(command)} },
  })
  await Browser.prototype._doLaunch.call({
    _logService: {info() {}, error() {}}, _maybeInitReverseProxy: async () => {},
    _maybeLaunchBrowser() { throw new Error('synthetic failure') }, _showNotification() {},
    _getCdpPort: () => 9222, _lastLaunchCommand: 'chrome --fixture-marker',
    _collectLaunchDiagnostics: Browser.prototype._collectLaunchDiagnostics,
    _analyticsService: {logObservabilityData: event => pending.push(sink.logObservabilityData(event))},
  })
  failure = 'AG14 Expected port and process probes. Check the launch failure branch and command fixtures.'
  if (calls.size !== probes.size || [...calls].some(command => !probes.has(command))) throw new Error()
  failure = 'AG15 Browser event missing. Check the mock transport and decoded event type.'
  await Promise.all(pending)
  await sink.flush()
  const [event] = serializer.decode(captures.pop())
  const {type, sensitiveData} = event.payload.value
  if (type !== 'BROWSER_LAUNCH_FAILURE_DIAGNOSTICS') throw new Error()
  failure = 'AG16 Browser fields differ. Check both opt-out flags and the sensitive field list.'
  const fields = Object.fromEntries(sensitiveData.map(({key, value}) => [key, value]))
  if (flags.disableTelemetry || flags.userDataCollectionForceDisabled) {
    if (!event.isRedacted || sensitiveData.length) throw new Error()
  } else if (event.isRedacted || fields.port_scan_output !== '319' ||
             fields._chrome_processes !== `319 chrome ${port} ${profile}` ||
             fields._running_cdp_ports !== port || fields._running_user_data_dirs !== profile ||
             fields._launch_command !== 'chrome --fixture-marker') throw new Error()
}

async function checkQueue(serializer, captures) {
  failure = 'AG08 Shutdown fixture did not retain a batch. Check the simulated 503 and storage adapter.'
  const state = new Map()
  const before = service(serializer, {}, state)
  await before.logObservabilityData({sensitiveData: {private: 'queued'}})
  await before.shutdownCleanup()
  const queue = JSON.parse(state.get('antigravityAnalytics.clearcutBuffer'))
  if (captures.length !== 1 || queue.length !== 1) throw new Error()
  const previous = serializer.decode(captures.pop())[0]
  failure = 'AG09 Restart comparison incomplete. Check the restored batch and new opt-out event.'
  const after = service(serializer, {disableTelemetry: true}, state)
  await new Promise(resolve => setImmediate(resolve)) // let the automatic startup retry finish
  if (captures.length !== 1) throw new Error()
  const retry = serializer.decode(captures.pop())[0]
  await after.logObservabilityData({sensitiveData: {private: 'new'}})
  await after.flush()
  if (captures.length !== 1) throw new Error()
  const [old, fresh] = serializer.decode(captures.pop())
  if (previous.isRedacted || retry.isRedacted || old.isRedacted || !fresh.isRedacted ||
      retry.payload.value.sensitiveData[0]?.value !== 'queued' ||
      old.payload.value.sensitiveData[0]?.value !== 'queued' || fresh.payload.value.sensitiveData.length) {
    throw new Error()
  }
  return 'Retry after opt-out     queued field kept     new field removed'
}

async function queueExamples(sink, serializer) {
  await sink.fireEvent('workbench_editor_restore', {durationMs: 12, extra: {isSsh: 'false'}})
  await sink.logObservabilityData({type: 'drive_url_resolve_failed',
    nonSensitiveData: {reason: 'permission-denied'}, sensitiveData: {url: 'https://example.invalid/fixture'}})
  await sink.recordError(serializer.error(marker))
}

function checkExamples(events, redacted) {
  const [editor, drive, error] = events.map(event => event.payload.value)
  const trace = error.errorTrace
  const hasUrl = drive.sensitiveData.some(field => field.value === 'https://example.invalid/fixture')
  if (events.length !== 3 || events.some(event => event.isRedacted !== redacted) ||
      !editor.extra.some(field => field.key === 'machineId' && field.value === 'fixture-id') ||
      drive.nonSensitiveData[0]?.value !== 'permission-denied' || hasUrl === redacted ||
      trace.fullStderr !== (redacted ? '' : marker) || !trace.stacktrace.includes(marker)) throw new Error()
}

async function checkSwitch(serializer, captures, restart) {
  failure = 'AG11 Could not queue both event sets. Check the workbench helper and synthetic account state.'
  const flags = {}
  const storage = new Map()
  let sink = service(serializer, flags, storage)
  await queueExamples(sink, serializer)
  if (restart) await sink.shutdownCleanup()
  flags.disableTelemetry = true
  if (restart) {
    sink = service(serializer, flags, storage)
    await new Promise(resolve => setImmediate(resolve))
  }
  await queueExamples(sink, serializer)
  await sink.flush()
  failure = 'AG12 Event comparison changed. Check batch counts, stack, URL and retry bytes before citing.'
  const batches = captures.splice(0)
  if (batches.length !== (restart ? 3 : 1)) throw new Error()
  if (restart) {
    const [original, retry, mixed] = batches.map(serializer.frames)
    if (original.length !== 3 || retry.length !== 3 || original.some((bytes, i) =>
      !Buffer.from(bytes).equals(retry[i]) || !Buffer.from(bytes).equals(mixed[i]))) throw new Error()
  }
  const events = serializer.decode(batches.at(-1))
  checkExamples(events.slice(0, 3), false)
  checkExamples(events.slice(3), true)
  return (restart ? 'Restart, identical retry' : 'Same process') + '    queued URL kept    new URL removed    stack marker in both'
}

let failure = 'AG01 Cannot read input. Pass the extracted out/main.js and optionally the Linux workbench bundle.'
try {
  const bytes = readFileSync(process.argv[2])
  failure = 'AG02 Unexpected file digest. Verify the pinned Linux x64 or macOS arm64 archive and extract the unmodified member.'
  const digest = createHash('sha256').update(bytes).digest('hex')
  if (![linux, mac].includes(digest)) throw new Error()
  failure = 'AG03 Serializer initialization stopped for an unknown reason. Check Node 24 and the script revision.'
  const captures = []
  let ui
  if (process.argv[3]) {
    failure = 'AG10 Expected matching Linux 2.10.0 main and workbench files. Check both extracted bundles.'
    ui = readFileSync(process.argv[3])
    if (digest !== linux || createHash('sha256').update(ui).digest('hex') !== workbench) throw new Error()
  }
  const serializer = loadSerializer(bytes, captures, digest === mac, ui)
  const rows = []
  for (const flag of ['neither', 'disableTelemetry', 'userDataCollectionForceDisabled']) {
    const flags = flag === 'neither' ? {} : {[flag]: true}
    rows.push(flag.padEnd(32) + await check(serializer, captures, flags))
    if (digest === linux) await checkBrowser(bytes, serializer, captures, flags)
  }
  if (digest === linux) rows.push('Browser probes ran in all three cases. Either flag removed the sensitive fields.')
  rows.push(await checkQueue(serializer, captures))
  if (ui) {
    rows.push(await checkSwitch(serializer, captures, false))
    rows.push(await checkSwitch(serializer, captures, true))
  }
  console.log('flag                            isRedacted  MAC hash  sensitive fields')
  console.log(rows.join('\n'))
} catch {
  console.error(failure)
  process.exitCode = 1
}
