// Cursor CLI 2026.12.23-045d656, dist-package/index.js. No network or account required.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { runInNewContext } from 'node:vm'

const digest = '25b6dba7de968ab0f514622c7f90a563771fa4a5c483f3b35c5006826bcdd2b6'

function replay(bytes, privacyMode, request = {}) {
  // Pinned functions share a scope here. The stubs stand in for surrounding services.
  const part = (start, end) => bytes.toString('utf8', start, end)
  const code = [
    part(2561601, 2561693), // account setting -> ghost mode
    part(2754857, 2755207), // terminal fields
    'const E={ne:()=>terminal,zP:et}',
    part(1854551, 1854985), // add terminal and client context
    part(1855522, 1855806), // dispatch to the event buffer
    part(2501173, 2501222), part(2501904, 2503041), // error reporter
    part(1988388, 1989930), // request headers
    'Do(42, {privacyMode, userId: 7, auth0Id: "fixture-id"})',
    'W("cli.launch", {stderr_is_tty:false})',
    'const configProvider=request.configProvider ?? {get:()=>({privacyCache:{ghostMode:f(privacyMode)}})}',
    'no(null, (call,next)=>next(call), {configProvider,apiUrl:request.apiUrl})(capture)({header:new Headers()})',
  ].join(';\n')
  const noop = () => {}
  const log = {cY: noop}
  const surface = {zP: () => ({surface: 'cli'})}
  const terminal = {shell: 'fixture', terminalProgram: 'fixture', isSsh: false}
  let event, scope
  return runInNewContext(code, {
    request, jt: request.privacy, privacyMode, terminal, Headers, crypto: {randomUUID: () => 'fixture'},
    S: log, u: log, Ga: surface, w: surface, Gt: {ne: () => terminal},
    d: class {}, O: {buffer: {track: (_, props) => { event = props }}},
    Cc: () => true, cn: noop, y: {KU: () => false}, rp: {Cu: false}, Ys: null,
    q: {enableOomReporting: noop}, zo: noop, Xw: options => { scope = options.initialScope },
    Nn: {Gq: noop}, b: {_5: noop, EL: noop}, ti: {S7: noop}, La: {Y1: noop},
    Da: {Ks: (_, call) => call.send()},
    capture: ({header}) => ({event, scope, header}),
  })
}

// Hold the dashboard reply until the first header has been assembled.
async function refresh(bytes, ageMs, bucket, fail = false) {
  const now = 7200000
  const reply = Promise.withResolvers()
  let config = {privacyCache: {ghostMode: false, privacyMode: 4, updatedAt: now - ageMs}}
  let lookups = 0
  const noop = () => {}
  const dashboard = {getUserPrivacyMode() { lookups++; return reply.promise }}
  const privacy = runInNewContext(bytes.toString('utf8', 2561465, 2563099) + ';({Hg:u})', {
    Date: {now: () => now}, Math: {random: () => (bucket + 0.5) / 10, floor: Math.floor},
    process: {env: {}}, S: {cY: noop}, h: {UU: () => dashboard},
    v: {wQ: noop}, i: {}, m: {}, y: {X: () => true},
  })
  const configProvider = {get: () => config, transform: update => { config = update(config) }}
  const first = await replay(bytes, 4, {configProvider, privacy, apiUrl: 'https://fixture.invalid'})
  if (fail) reply.reject(new Error())
  else reply.resolve({privacyMode: 1})
  await new Promise(resolve => setImmediate(resolve))
  const next = await replay(bytes, config.privacyCache.privacyMode, {configProvider})
  return [lookups, first.header.get('x-ghost-mode'), next.header.get('x-ghost-mode')].join('\t')
}

// Load analytics and its actual protobuf classes without starting the CLI.
function analyticsModules(bytes) {
  const context = {
    TextEncoder, TextDecoder, AbortController, setTimeout, clearTimeout, URL, Buffer,
    __filename: 'index.js', require(name) {
      if (name === 'node:url') return {pathToFileURL}
      throw new Error()
    },
  }
  runInNewContext(bytes.toString('utf8', 0, 11290732) + 'load=G0})();', context)
  const {load} = context
  const terminalFields = runInNewContext('(' + bytes.toString('utf8', 2754857, 2755207) + ')')
  const stubs = {
    './src/utils/terminal-environment.ts': {ne: () => ({shell: 'fixture', isSsh: false}), zP: terminalFields},
    './src/telemetry-context.ts': {zP: () => ({surface: 'cli'})},
    './src/debug.ts': {cY() {}},
    '../utils/dist/test-resets.js': {J5() {}},
  }
  for (const [key, value] of Object.entries(stubs)) load.m[key] = mod => { mod.exports = value }
  return {service: load('./src/analytics.ts'), proto: load('../proto/dist/generated/aiserver/v1/analytics_pb.js')}
}

async function checkBuffer(bytes) {
  failure = 'CUR07 Analytics module unavailable. Check the pinned entry point, module names and Node 24.'
  const {service, proto} = analyticsModules(bytes)
  const requests = []
  let token = null
  service.sx('cli.launch', {stderr_is_tty: false})
  service.Bu({trackEvents: request => requests.push(request.toBinary())}, {getAccessToken: async () => token})
  failure = 'CUR08 Unexpected dispatch before sign-in. Check the token gate and launch event.'
  await service.PO()
  if (requests.length) throw new Error()
  token = 'fixture'
  failure = 'CUR09 Buffered launch comparison incomplete. Check the event count and protobuf fields.'
  await service.PO()
  if (requests.length !== 1) throw new Error()
  const {events} = proto.cg.fromBinary(requests[0])
  const [launch] = events
  if (events.length !== 1 || launch.eventName !== 'cli.launch' ||
      launch.eventData.shell.data.value !== 'fixture' || launch.eventData.is_ssh.data.value !== false) throw new Error()
}

let failure = 'CUR01 Cannot read input. Pass the original macOS dist-package/index.js.'
try {
  const bytes = readFileSync(process.argv[2])
  failure = 'CUR02 Bundle mismatch. Check the macOS arm64 release and extract the original member.'
  if (createHash('sha256').update(bytes).digest('hex') !== digest) throw new Error()
  const rows = []
  for (const mode of [1, 2, 3, 4]) {
    failure = 'CUR03 Replay stopped for an unknown reason. Check Node 24 and fixture dependencies.'
    const {event, scope, header} = await replay(bytes, mode)
    failure = 'CUR04 Fixture mismatch. Check the privacy enum, header builder and error reporter before citing.'
    const ghost = header.get('x-ghost-mode')
    const user = scope?.user?.id === 'fixture-id'
    if (ghost !== String(mode <= 2) || user !== (mode > 1) || event?.shell !== 'fixture' ||
        event?.is_ssh !== false || !header.has('x-cursor-timezone')) throw new Error()
    rows.push([mode, ghost, 'yes', user ? 'yes' : 'no'].join('\t'))
  }
  failure = 'CUR05 Cache replay stopped for an unknown reason. Check Node 24 and the dashboard stub.'
  const fresh = await Promise.all(Array.from({length: 10}, (_, bucket) => refresh(bytes, 60000, bucket)))
  const stale = await refresh(bytes, 3600001, 9)
  const failed = await refresh(bytes, 3600001, 9, true)
  failure = 'CUR06 Cache result differs. Check the refresh interval, sampling and header timing before citing.'
  if (fresh[0] !== '1\tfalse\ttrue' || fresh.slice(1).some(row => row !== '0\tfalse\tfalse') ||
      stale !== fresh[0] || failed !== '1\tfalse\tfalse') throw new Error()
  await checkBuffer(bytes)
  console.log('Buffer: no token, no dispatch. Token supplied, queued launch retained shell and SSH fields.')
  console.log('mode\tghost\tshell\terror scope ID')
  console.log(rows.join('\n'))
  console.log('cache\tlookups\tfirst\tnext')
  console.log(`fresh (9/10)\t${fresh[1]}\nfresh (1/10)\t${fresh[0]}\nstale\t${stale}\nlookup failed\t${failed}`)
} catch {
  console.error(failure)
  process.exitCode = 1
}
