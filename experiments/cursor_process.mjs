// Node 24. Offline Linux Cursor 3.36.19 and 3.37.9. Never load the native scanner.
import { createHash, webcrypto } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const sha = value => createHash('sha256').update(value).digest('hex')
const noop = () => {}
const logService = {trace: noop, debug: noop, warn: noop, info: noop, error() { throw new Error() }}
const globals = {crypto: webcrypto, TextEncoder, ArrayBuffer}
const fields = class { constructor(values) { Object.assign(this, values) } }
const owner = '00000000-0000-4000-8000-000000000003'
const request = '00000000000040008000000000000004'

// The same method slices have different offsets and minified bindings in each release.
function slices(bytes, version) {
  return (v336, v337, length) => {
    const start = version === '3.36.19' ? v336 : v337
    return bytes.toString('utf8', start, start + length)
  }
}

function loadMain(part, disk) {
  const source = [
    part(329460, 336108, 282), part(2815327, 2917988, 107), part(2817222, 2919883, 50), part(2817419, 2920080, 54),
    'var ' + part(2818302, 2920963, 85),
    '(class Main {' + part(2822956, 2925617, 1065) + part(2824534, 2927195, 276) +
      part(2832301, 2934962, 3042) + part(2837165, 2939826, 1417) + '})',
  ].join(';')
  const path = (_, fsPath) => ({fsPath})
  const files = {readFile: key => disk.get(key), writeFile: (key, value) => disk.set(key, value)}
  const Main = runInNewContext(source, {
    ...globals, vVe: 288, xt: path, R4: files,
    eJe: 288, jt: path, ZP: files,
  })
  return Object.assign(new Main(), {
    nativeModule: {}, currentConfig: {localEnabled: true}, sessionId: 'fixture', processTrackers: new Map(),
    samplePeakTotalMemMb: -1, samplePeakTotalCpuUtilPct: -1, sampleSeq: 0, pendingUploadChain: Promise.resolve(),
    logService, ensureMonitorDir: noop, ensureLoggerForNow: noop, applyNetworkVolumes: noop,
    currentLogger: {info: text => disk.set('local', text)},
  })
}

function loadMonitor(part) {
  const source = [
    part(32480739, 32860189, 572), part(33340909, 33760211, 4586),
    '(class Monitor {' + part(33348750, 33768052, 1024) + part(33350042, 33769344, 89) +
      part(33350948, 33770250, 1245) + part(33352429, 33771731, 3916) + part(33357372, 33776674, 342) + '})',
  ].join(';')
  const platform = {Macintosh: 1, Windows: 2}
  const keys = {toKey: value => value}
  return runInNewContext(source, {
    ...globals, cvi: fields, JPn: fields, Ks: platform, Ia: 3, nK: 'x64', Wo: keys, Os: 'extensions',
    tbi: fields, T6n: fields, Bs: platform, Aa: 3, KK: 'x64', Xo: keys, Ws: 'extensions',
  })
}

async function check(main, Monitor, version, privacy, inference, switchPrivacy = false) {
  const disk = new Map()
  const scanner = loadMain(main, disk)
  let live = false, report
  const monitor = Object.assign(new Monitor(), {
    logService, cursorProclistService: scanner, productService: {version},
    pollGeneration: 1, backendQueue: [], backendConsecutiveFailures: 0, backendCircuitOpenUntilMs: 0,
    experimentService: {getDynamicConfig: noop}, cursorAuthService: {privacyMode: () => privacy},
    privateInferenceEnablementService: {enablement: inference ? 'enabled' : 'disabled'},
    instantiationService: {invokeFunction: () => ({extensions: []})},
    stampRendererRoles: noop, fetchRemoteSample: noop, aiConnectRequestService: {isTransportLive: () => live},
    backendClient: {get: () => ({reportProcessMetricsV2: sample => { report = sample }})},
  })
  failure = 'PRO04 Unexpected fallback. Check the three process monitor configuration gates.'
  const fallback = await monitor.loadStatsigConfig()
  if (fallback.localEnabled || fallback.backendReportingEnabled || fallback.networkDiagnosticsReportingEnabled) throw new Error()
  monitor.config = {...fallback, localEnabled: true, backendReportingEnabled: true}
  for (const cpu of [100, 125]) scanner.recordSubsample([
    [41, 1, 'fixture-task', 'third.party', cpu, 32, ['fixture-task', 'private'], owner, request],
    [42, 41, 'git', '', cpu, 16, ['git', 'status', '/private/fixture'], 'invalid-owner', 'invalid-request'],
  ])
  failure = 'PRO05 Sample missing from local storage. Check the tuple format, logger and pending writer.'
  await monitor.poll(1)
  await scanner.pendingUploadChain
  const local = JSON.parse(disk.get('local'))
  const [queued] = JSON.parse(disk.get('pending-uploads.json'))
  const args = privacy ? '' : 'status <...>'
  if (report || local.rows[0].processNameHash !== sha('fixture-task') || local.rows[0].extensionId !== 'third.party' ||
      local.rows[0].ownerAgentId !== owner || local.rows[0].requestId !== request ||
      queued.rows[0].argv || (queued.rows[1].argv ?? []).join(' ') !== args) throw new Error()

  failure = 'PRO06 Replay comparison incomplete. Check queue consumption, filters and the mock report client.'
  if (switchPrivacy) privacy = true
  live = true
  monitor.config.backendReportingEnabled = false
  await monitor.flushPendingUploads()
  if (report || !(await scanner.readPendingUploadSamples()).length) throw new Error()
  monitor.config.backendReportingEnabled = true
  // Capture the promise because the production trigger starts the drain without awaiting it.
  let drained
  monitor.drainBackendQueue = () => { drained = Monitor.prototype.drainBackendQueue.call(monitor) }
  await monitor.flushPendingUploads()
  await drained
  const [custom, git] = report.rows
  if (disk.get('pending-uploads.json') !== '[]' || report.sessionId !== 'fixture' || report.os !== 'linux' ||
      report.arch !== 'x64' || report.clientVersion !== version || report.numSubsamples !== 2 ||
      custom.pid !== 41 || custom.ppid !== 1 || custom.sampleCpuTimeMs !== 25n || custom.sampleAvgMemMb !== 32 ||
      custom.processName !== (inference ? '' : 'fixture-task') || custom.argv.length ||
      custom.processNameHash !== (inference ? '' : sha('fixture-task')) ||
      custom.extensionId !== (inference ? '' : 'third.party') || git.processName !== 'git' ||
      git.argv.join(' ') !== (inference ? '' : args)) throw new Error()
  failure = 'PRO07 Process identifiers changed. Check native tuple positions, ID formats and report fields.'
  if (custom.ownerAgentId !== owner || custom.requestId !== request ||
      git.ownerAgentId !== (inference ? '' : 'invalid-owner') ||
      git.requestId !== (inference ? '' : 'invalid-request')) throw new Error()
}

let failure = 'PRO01 Supply the Linux main.js and desktop workbench from Cursor 3.36.19 or 3.37.9.'
try {
  const main = readFileSync(process.argv[2])
  const workbench = readFileSync(process.argv[3])
  failure = 'PRO02 Bundle mismatch. Check both member digests and file order.'
  const releases = [
    ['3.36.19', '83ad23886b9ec447c442409d5eb3b342fae07a6fff24d573e7699c82d4c0a050',
                '93e91411242489ea1326ebe75851259d421dff8b0d40b7653c301e97b16a6045'],
    ['3.37.9', 'd4bcdbb3682cd6d5ffa5d917a718c7b431a5999ad84a634092e17f564db0bec4',
               'd87469e81bbd57d9bd53483c0a42f51eb390df6fa38469b9859e4616077c41b9'],
  ]
  const mainHash = sha(main), workbenchHash = sha(workbench)
  const version = releases.find(([, m, w]) => m === mainHash && w === workbenchHash)?.[0]
  if (!version) throw new Error()
  failure = 'PRO03 Could not load the monitor. Check Node 24 and the method ranges.'
  const Monitor = loadMonitor(slices(workbench, version))
  const part = slices(main, version)
  for (const privacy of [false, true]) {
    for (const inference of [false, true]) await check(part, Monitor, version, privacy, inference)
  }
  await check(part, Monitor, version, false, false, true)
  console.log(version, 'Four filter combinations verified. Reporting off held the queue. Recovery replayed it.')
  console.log('UUID and 32-digit hex identifiers survived. Private Inference dropped malformed controls.')
  console.log('Switching Privacy Mode on after collection retained the queued filtered Git arguments.')
} catch {
  console.error(failure)
  process.exitCode = 1
}
