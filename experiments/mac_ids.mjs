// Node 24. Supply the pinned Linux bundles and VS Code source, with networking disabled.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { runInNewContext } from 'node:vm'

const mac = '02:00:00:00:00:01'
const interfaces = () => ({lo: [{mac: '00:00:00:00:00:00'}], test: [{mac}]})
const sha256 = input => createHash('sha256').update(input).digest('hex')
const expected = sha256(mac)

function member(path, digest) {
  const bytes = readFileSync(path)
  if (sha256(bytes) !== digest) throw new Error()
  return (start, end) => bytes.toString('utf8', start, end)
}

function derive(source, context) {
  // Substitute the built-in crypto import. No OS interface lookup runs.
  return runInNewContext(source.replace(/await import\(['"]crypto['"]\)/, 'builtinCrypto'), {
    builtinCrypto: {createHash}, log: {error() {}}, ...context,
  })
}

async function cursor(main, workbench) {
  const id = await derive([
    main(642055, 642309), 'var ' + main(642359, 642433), main(642669, 642817),
    main(2453196, 2453300), 'RJt({getItem: () => undefined}, log)',
  ].join(';'), {LPt: interfaces, fp: 'telemetry.macMachineId'})
  if (id !== expected) throw new Error()
  const build = runInNewContext(workbench(30666813, 30668690) + ';Iqv', {
    aSs: 'version', oSs: 'learning', sSs: 'privacy', Cqv() {}, czd: {}, fqv: {}, Tqv() {},
  })
  for (const privacyMode of [false, true]) {
    const header = new Headers()
    build({req: {header}, machineId: 'os-id', macMachineId: id, base64Fn: () => 'prefix',
           clientType: 'ide', cursorVersion: 'fixture', privacyMode})
    if (header.get('x-cursor-checksum') !== 'prefixos-id/' + expected ||
        [...header.values()].some(value => value.includes(mac))) throw new Error()
  }
}

async function antigravity(main) {
  const id = await derive([
    main(845417, 845671), 'var ' + main(845740, 845814), main(845859, 846083),
    main(12385765, 12385947), 'CFo({getItem: () => undefined}, log)',
  ].join(';'), {pns: interfaces, Ave: 'telemetry.machineId', Aqe: undefined, Lr: false})
  if (id !== expected) throw new Error()
}

async function vscode(ids, addresses) {
  const selection = addresses().split('\n').slice(7, 33)
  const machine = ids().split('\n').slice(80, 103)
  const source = stripTypeScriptTypes([...selection, ...machine].join('\n').replaceAll('export ', ''))
  const id = await derive(source + ';getMachineId(log.error)', {networkInterfaces: interfaces})
  if (id !== expected) throw new Error()
}

let failure = 'MAC01 Expected Cursor main and workbench, Antigravity main and VS Code id.ts and macAddress.ts. Check the five pinned files in order.'
try {
  const main = member(process.argv[2], '83ad23886b9ec447c442409d5eb3b342fae07a6fff24d573e7699c82d4c0a050')
  const workbench = member(process.argv[3], '93e91411242489ea1326ebe75851259d421dff8b0d40b7653c301e97b16a6045')
  const google = member(process.argv[4], '9f0a7022b8b98ab272ec59ce161c389ebebe1383d7616c37742bb8c927ef96b7')
  const ids = member(process.argv[5], '2298dee7b1e38d6cce9c8ed615b669acd04289fb04fc2a7f242c2f6426e9bc12')
  const addresses = member(process.argv[6], '6da5e0f3a11a4aefa03da3423c9c31952856d8a97aa947f44a768095433430a2')
  failure = 'MAC02 Cursor digest or header comparison incomplete. Check the cache and header stubs.'
  await cursor(main, workbench)
  failure = 'MAC03 Antigravity digest comparison incomplete. Check the Linux profile and interface stubs.'
  await antigravity(google)
  failure = 'MAC04 VS Code digest comparison incomplete. Check Node 24 and the source line ranges.'
  await vscode(ids, addresses)
  console.log('All three generators matched SHA-256 of the synthetic MAC. Cursor kept the hash in both modes.')
} catch {
  console.error(failure)
  process.exitCode = 1
}
