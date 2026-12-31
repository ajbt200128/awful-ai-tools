// Linux IDE 2.10.0. Run in a disposable directory with networking disabled.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { posix } from 'node:path';
import { runInNewContext } from 'node:vm';

function stop(message) {
  console.error(message);
  process.exit(1);
}

function member(path, hash) {
  let bytes;
  try {
    bytes = readFileSync(posix.join(process.argv[2], path));
  } catch {
    stop('AGW09 Cannot read a required file. Supply the extracted Linux resources/app directory.');
  }
  if (createHash('sha256').update(bytes).digest('hex') !== hash)
    stop('AGW01 Member digest mismatch. Check the pinned Linux release.');
  return bytes;
}

function loadSdk(component, hash) {
  const source = member(
    `node_modules/@microsoft/1ds-${component}-js/bundle/ms.${component}.min.js`,
    hash,
  );
  const exports = {};
  runInNewContext(source.toString(), {
    exports,
    module: { exports },
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
  });
  return exports;
}

async function main() {
  const bytes = member(
    'out/vs/code/electron-utility/sharedProcess/sharedProcessMain.js',
    'aea5fa9cf20e5af11450d1fbd42c7110c553d05f2309f4553540dcd2debecc4e',
  );
  const product = JSON.parse(
    member('product.json', '07a2a9928c87240ab92d17dde822fa6d3df391de9b1d18042c319f452a4d5ee0'),
  );
  const sdk = {
    '@microsoft/1ds-core-js': loadSdk(
      'core',
      '5b8e2f44ff158f8b022e0f7e10db8b6cc5be3412bd73ae05db9f1d92dfe6444f',
    ),
    '@microsoft/1ds-post-js': loadSdk(
      'post',
      '9a6c3ed48b58b35a124e5a03e1a9bed2a59ae8e9ff1a6258f9f9e44f921142dc',
    ),
  };
  const folders = {
    '/fixture': [
      'CLAUDE.md',
      '.cursorrules',
      '.env.fixture_private',
      '.clinerules',
      '.github',
      '.cursor',
      '.git',
    ],
    '/fixture/.github': ['copilot-instructions.md'],
    '/fixture/.cursor': ['rules'],
    '/fixture/.cursor/rules': ['fixture-hidden-1.mdc', 'fixture-hidden-2.mdc'],
    '/fixture/.git': ['fixture.excluded'],
  };
  const read = async (path) =>
    folders[path].map((name) => ({ name, isDirectory: () => !!folders[posix.join(path, name)] }));
  const part = (a, b) => bytes.subarray(a, b).toString();
  const code = [
    part(8781, 8897),
    part(274081, 274596),
    part(315887, 326180),
    part(332722, 333463),
    part(334105, 335207),
    part(335415, 337237),
    'var ' + part(964127, 966202),
    part(1220929, 1223721),
    '({tE, Ol, cH, _7, _p, dp})',
  ].join(';');
  const { tE, Ol, cH, _7, _p, dp } = runInNewContext(code, {
    Wg: Object.prototype.hasOwnProperty,
    fi: (value) => value == null,
    kc: class {},
    sp: new Map(),
    yt: { withAsyncBody: (f) => new Promise((resolve, reject) => f(resolve).catch(reject)) },
    Te: { readdir: read },
    js: class {
      elapsed() {
        return 1;
      }
    },
    he: posix.join,
    Y6: {
      promises: {
        readFile: async () => {
          throw new Error();
        },
      },
    },
    Ce: { file: 'file' },
    B: { revive: (uri) => uri },
    Ut: () => 'fixture',
    pd: () => 'linux',
    bo: 0,
    Fd: 'linux',
    B4: false,
    f7: () => '',
    Fc: 'telemetry.telemetryLevel',
    Qh: 'telemetry.enableTelemetry',
    Zg: 'telemetry.enableCrashReporter',
    Qe: class {
      add() {}
    },
    $t: true,
    lP: (name) => sdk[name],
    Buffer,
    TextDecoder,
    Ae: { None: {} },
    Xr: async () => '',
    Ft: () => stop('AGW02 SDK initialization stopped. Check the pinned modules.'),
  });
  const env = { isBuilt: true };
  if (!_p(product, env) || dp(product, env) || product.aiConfig?.ariaKey !== product.applicationName)
    stop('AGW03 Appender gate closed. Check the product configuration.');
  for (const level of [undefined, 'off']) {
    const requests = [];
    const transport = {
      request: async (req) => {
        requests.push(req);
        return { res: { statusCode: 200 } };
      },
    };
    const appender = new cH(transport, false, 'monacoworkbench', null, product.aiConfig.ariaKey);
    const config = {
      getValue: (name) => (name === 'telemetry.telemetryLevel' ? level : undefined),
      onDidChangeConfiguration() {},
    };
    const commonProperties = _7('1', 'fixture', 'x64', 'build', '2.10.0', 'fixture-id');
    const service = new Ol({ appenders: [appender], commonProperties }, config, product);
    await new tE(service, product).reportWorkspaceStats({
      rendererSessionId: 'fixture-session',
      telemetryId: 'fixture-project',
      folders: [{ uri: { scheme: 'file', fsPath: '/fixture' } }],
    });
    await appender.flush();
    if (level === 'off' && requests.length === 0) {
      console.log('off 0 requests');
      continue;
    }
    if (level || requests.length !== 1)
      stop('AGW04 Unexpected request count. Verify the editor level and pinned SDK.');
    checkRequest(requests[0]);
  }
}

function checkRequest(req) {
  const url = new URL(req.url);
  if (
    req.type !== 'POST' ||
    url.origin + url.pathname !== 'https://browser.events.data.microsoft.com/OneCollector/1.0/'
  )
    stop('AGW05 Unexpected destination. Check the 1DS SDK version and appender configuration.');
  const rows = req.data
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  if (
    rows.some((row) => row.data.baseData.properties['common.machineId'] !== 'fixture-id') ||
    /fixture-hidden|excluded|\/fixture|\.env\./.test(req.data)
  )
    stop('AGW06 Unexpected identifier or filename. Inspect the synthetic field comparison.');
  console.log('default 1 request', rows.length, 'events with fixture ID');
  for (const [event, type, count] of [
    ['file', 'fixture_private', 1],
    ['configFiles', 'cursorrules-dir', 2],
    ['configFiles', 'claude.md', 1],
    ['configFiles', 'cursorrules', 1],
    ['configFiles', 'clinerules', 1],
    ['configFiles', 'copilot-instructions.md', 1],
  ]) {
    const found = rows.some(
      (row) =>
        row.name === 'monacoworkbench/workspace.stats.' + event &&
        row.data.baseData.properties.type === type &&
        row.data.baseData.measurements.count === count,
    );
    if (!found) stop('AGW07 Expected field absent. Check the synthetic directory and event schema.');
    console.log(event, type, count);
  }
}

main().catch(() =>
  stop(
    'AGW08 Offline test stopped for an unknown reason. Check Node 24 and the extracted app directory.',
  ),
);
