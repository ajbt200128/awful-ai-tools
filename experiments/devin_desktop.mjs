// Node 24, offline. Pass the Linux 3.18.13 resources/app directory.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { runInNewContext } from 'node:vm';

const noop = () => {};
const tick = () => new Promise((resolve) => setImmediate(resolve));
const user = 'fixture-user';
const uuid = '00000000-0000-4000-8000-000000000001';
const mac = '02:00:00:00:00:01';
const serial = 'fixture-serial';
const paths = {
  '.claude': 'CLAUDE_CODE_CLI_DETECTED',
  '.codex': 'CODEX_CLI_DETECTED',
  '.cursor': 'CURSOR_DETECTED',
  '.vscode': 'VSCODE_DETECTED',
  '.config/Claude': 'CLAUDE_APP_DETECTED',
  '.config/Codex': 'CODEX_APP_DETECTED',
  '.config/JetBrains': 'JETBRAINS_DETECTED',
};

let failure;
function member(path, digest) {
  failure = 'DD01 Cannot read a bundle. Supply the extracted Linux resources/app directory.';
  const bytes = readFileSync(posix.join(process.argv[2], path));
  failure = 'DD02 Bundle digest mismatch. Verify the 3.18.13 Linux archive.';
  assert.equal(createHash('sha256').update(bytes).digest('hex'), digest);
  return (start, end) => bytes.toString('utf8', start, end);
}

function consent(workbench, level, status) {
  const code = [
    workbench(380485, 380602),
    workbench(4445268, 4445487),
    'const ' + workbench(7096881, 7096907),
    'const account = { _userStatus: status, ' + workbench(7102390, 7102542) + ' }',
    workbench(11144998, 11145357),
    'Hyo({ideName:"windsurf", isTelemetryEnabled:NA(config)===3,' +
      'isTelemetryDisabledByAccount:account.disableTelemetryByAccount}, false)',
  ];
  const config = { getValue: (key) => key === 'telemetry.telemetryLevel' ? level : undefined };
  return runInNewContext(code.join(';'), { status, config });
}

async function setup(workbench, fire, present) {
  const checked = [];
  const code = [
    workbench(26628980, 26630918),
    workbench(26636244, 26636564),
    workbench(26636784, 26636930),
    'class Setup {' + workbench(26635374, 26635597) + workbench(26635851, 26636007) + '}',
    'const s = Object.assign(new Setup(), services)',
    'const ' + workbench(26860949, 26861175),
    workbench(26862430, 26863402),
  ];
  runInNewContext(code.join(';'), {
    dn: 3, N: { file: (s) => s }, Eu: posix.join, n: { isDisposed: false },
    services: {
      _commandService: { executeCommand: (id, ...args) => {
        assert.equal(id, 'devin.fireProductAnalyticsEvent');
        fire(...args);
      } },
      _pathService: { userHome: () => ({ fsPath: '/fixture' }) },
      _fileService: { exists: (path) => {
        checked.push(path);
        return present && Object.hasOwn(paths, posix.relative('/fixture', path));
      } },
    },
    e: () => ({ migrationPreference: 'fresh' }),
    x: () => ({ style: {} }), E: noop, Z: {}, u: noop, yn: noop, zo: noop,
  });
  await tick();
  const expected = [...Object.keys(paths), '.devin', '.windsurf'];
  assert.deepEqual(checked.sort(), expected.map((path) => '/fixture/' + path).sort());
}

async function run(ext, workbench, storage, level, disabled, shortSerial, present) {
  failure = 'DD03 Cannot evaluate the editor or account setting. Check the pinned workbench offsets.';
  const signedIn = disabled !== undefined;
  const status = signedIn ? {
    disableTelemetry: disabled,
    planStatus: { planInfo: { disableCodeSnippetTelemetry: disabled } },
  } : undefined;
  const gate = consent(workbench, level, status);
  assert.equal(gate.enabled, !disabled && !level);

  failure = 'DD04 Extension setup stopped for an unknown reason. Check Node 24 and the module mocks.';
  // Stop before the entry point. Use the shipped Connect client with an in-memory unary transport.
  const load = runInNewContext(ext(0, 7231307) + 'return o})()', {
    Headers, AbortController, TextEncoder, TextDecoder, process: { platform: 'linux', arch: 'x64' },
  });
  const received = [];
  const mocks = {
    77598: { createHash },
    70857: { userInfo: () => ({ username: user }) },
    54794: { system: async () => ({ serial: shortSerial ? '-' : serial }), uuid: async () => ({ macs: [mac] }) },
    91398: {
      env: { language: 'en', isTelemetryEnabled: !level },
      EventEmitter: class {},
      getWindsurfExtensionMetadata: () => ({ extensionVersion: 'fixture' }),
      getWindsurfIdeVersion: () => '3.18.13',
      windsurfAuth: { setSessionId: noop, setDeviceFingerprint: noop },
    },
    52107: { v4: () => storage.size ? 'fixture-session' : uuid },
    80987: {
      Config: { API_SERVER_URL: 'apiServerUrl' },
      getConfig: (key) => key === 'apiServerUrl' ? load(79964).DEFAULT_API_SERVER_URL : undefined,
    },
    26832: { isWindsurfInsiders: () => false, isWindsurfNext: () => false },
    77501: { isDevelopment: () => false },
    58690: {
      createConnectTransport: ({baseUrl, useBinaryFormat}) => {
        assert.equal(baseUrl, 'https://server.codeium.com');
        assert.equal(useBinaryFormat, true);
        return {
          unary: async (service, method, signal, timeout, headers, request) => {
            assert.equal(service.typeName, 'exa.product_analytics_pb.ProductAnalyticsService');
            assert.equal(method.name, 'RecordAnalyticsEvent');
            // Devin CLI uses the batch method on this same service.
            const batch = service.methods.batchRecordAnalyticsEvents.I;
            assert.equal(batch.fields.find(1).T, method.I);
            assert.equal(method.I.fields.find(3).name, 'installation_id');
            assert.equal(method.I.fields.find(12).name, 'device_fingerprint');
            received.push(method.I.fromBinary(request.toBinary()));
            return { message: new method.O() };
          },
        };
      },
    },
    86750: {}, 21795: {}, 52644: {}, 51089: {},
  };
  for (const [id, value] of Object.entries(mocks)) load.m[id] = (module) => module.exports = value;
  const context = { globalState: { get: (key) => storage.get(key), update: (key, value) => storage.set(key, value) } };
  load(65561).ExtensionStorage.initialize(context);
  const { MetadataProvider } = load(84117);
  await MetadataProvider.initialize(context);
  const provider = MetadataProvider.getInstance();
  provider.userStatus = status;
  if (signedIn) provider.apiKey = 'fixture-key';
  const bindings = { oe: load(86164), J: load(76877), ye: 10 };
  bindings.oe.ProductAnalyticsLogger.initialize(context);
  const fire = runInNewContext(ext(2025173, 2025382), bindings);
  await tick();

  failure = 'DD05 Setup comparison incomplete. Verify the fixture paths and expected command names.';
  assert.equal(provider.getMetadata().allowCodeSnippetTelemetry, signedIn ? !disabled : undefined);
  runInNewContext(ext(2032334, 2032454), bindings);
  await setup(workbench, fire, present);
  const events = ['WINDSURF_EXTENSION_ACTIVATED', ...(present ? Object.values(paths) : [])];
  assert.deepEqual(received.map((r) => r.eventName).sort(), events.sort());
  failure = 'DD06 RPC field comparison incomplete. Check the synthetic identity and protobuf schema.';
  const fingerprint = createHash('sha512').update((shortSerial ? mac + '-' : serial) + user).digest('hex');
  for (const r of received) {
    assert.equal(r.installationId, storage.get('codeium.installationId'));
    assert.equal(r.deviceFingerprint, fingerprint);
    assert.equal(r.apiKey, signedIn ? 'fixture-key' : '');
    assert.equal(r.os, 'linux');
    assert.deepEqual(Object.keys(r.extra), []);
    assert(![mac, user, serial, '/fixture'].some((text) => r.toBinary().includes(Buffer.from(text))));
  }
  return received[0];
}

function checkSelection(ext) {
  failure = 'DD07 Orphan selection differed. Check the synthetic process tree and selector offsets.';
  const select = runInNewContext(ext(1474248, 1475177) + ';m', { c: posix });
  const listing = ['10 1 claude marker', '11 1 codex marker', '12 1 /fixture/devin acp', '13 12 devin acp'];
  assert.deepEqual(Array.from(select(listing.join('\n'), '/fixture/devin'), (x) => x.pid), [12]);
}

try {
  const ext = member('extensions/windsurf/dist/extension.js', '81a8950830a6c96f1422c2a00978dfee6548107105ffa3451c06837ef021ccc8');
  const workbench = member('out/vs/workbench/workbench.desktop.main.js', '8a866090f4b3d6748d6c9c3b8cac9cbc5007064eb9d27460deba0f38252696ed');
  checkSelection(ext);
  for (const shortSerial of [false, true]) {
    const storage = new Map();
    for (const [level, disabled, present] of [
      [undefined, undefined, true],
      ['off', undefined, true],
      [undefined, false, true],
      ['off', false, true],
      [undefined, true, true],
      ['off', true, true],
      ['off', true, false],
    ]) {
      const record = await run(ext, workbench, storage, level, disabled, shortSerial, present);
      assert.equal(record.installationId, uuid);
    }
  }
  console.log('14 cases. Activation retained both IDs. Seven setup detections with matching paths, zero without.');
  console.log('The chat gate closed with either control. Orphan selection matched only the detached Devin ACP fixture.');
} catch {
  console.error(failure);
  process.exitCode = 1;
}
