// Node 24, offline. Pass workbench.desktop.main.js and cursor-always-local/dist/main.js.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path/posix';
import { runInNewContext } from 'node:vm';

const noop = () => {};
const tick = () => new Promise((resolve) => setImmediate(resolve));
const patch =
  'diff --git a/test.js b/test.js\n--- a/test.js\n+++ b/test.js\n@@ -1 +1 @@\n-const before = 1\n+const after = 2\n';
const text = 'export const existingFile = 42';
const command = 'git diff';
const settings = {};

function load(workbench, extension) {
  const w = (a, b) => workbench.toString('utf8', a, b);
  const x = (a, b) => extension.toString('utf8', a, b);
  const message = class {
    constructor(fields) {
      Object.assign(this, fields);
    }
  };
  const code = [
    w(33254487, 33254569),
    w(33256681, 33257023),
    w(33293667, 33294214),
    x(991887, 992344),
    x(993615, 995331),
    '({provider:class {' + x(995748, 997774) + '},',
    'tracker:class {' +
      w(33257799, 33257973) +
      w(33259580, 33265065) +
      w(33265712, 33267516) +
      w(33270717, 33278918) +
      '},',
    'service:class {' +
      w(33283217, 33283504) +
      w(33284912, 33286795) +
      w(33292004, 33292229) +
      w(33292571, 33293067) +
      '}})',
  ];
  return runInNewContext(code.slice(0, -3).join(';') + ';' + code.slice(-3).join(''), {
    performance,
    AbortController,
    setTimeout,
    clearTimeout,
    po: { localMode: false },
    J: { None: { dispose: noop } },
    pe: class {
      add() {}
      deleteAndLeak() {}
      dispose() {}
    },
    we: { file: 'file' },
    Ia: basename,
    yFr: () => 0,
    ai: () => 'fixture',
    e: {
      cursor: {
        getPrivateInferenceEnablement: () => (settings.inference ? 'enabled' : 'disabled'),
        getPrivacyMode: () => settings.privacy,
      },
    },
    o2t: { PRIVACY_ENABLED: 1, EXPLICIT_NO_PRIVACY: 2 },
    Ov: message,
    Iv: message,
    Byi: class extends message {
      toBinary() {
        return this;
      }
    },
    Si: { wrap: (x) => x },
  });
}

async function check(lib, privacy, inference, on) {
  Object.assign(settings, { privacy, inference });
  const calls = [];
  let executed,
    finished,
    status = 0;
  const client = {
    cppEditHistoryStatus: () => {
      status++;
      return { on };
    },
    cppAppend: (req) => {
      calls.push(req.changes);
      return { success: true };
    },
  };
  const provider = Object.assign(new lib.provider(), {
    aiConnectTransport: { getAiServerClient: () => client, isDebug: () => false },
  });
  const auth = { privacyMode: () => privacy, reactivePrivacyMode: () => privacy };
  const tracker = Object.assign(new lib.tracker(), {
    shouldExit: false,
    canWeTrackTelem: false,
    sessionId: 'fixture',
    runningPayloadSizeInBytes: 0,
    changeHistoryByRelativePath: {},
    sessionEvents: [],
    productService: {},
    cursorAuthenticationService: auth,
    workspaceContextService: { asRelativePath: () => 'test.js' },
    metricsService: { distribution: noop },
    trackAppend: noop,
    debugLog: noop,
    checkAndNukeIfAppendTooSlow: noop,
    changeIndexCounter: 0,
    globalIndexCounter: 0,
    telemetryModelIdCounter: 0,
    eventIndexCounter: 0,
    monotonicallyIncreasingChangeCounter: 0,
    lastPerformanceNowTimestamp: performance.now(),
    telemProvider: provider,
  });
  const detection = {
    onCommandExecuted: (fn) => (executed = fn),
    onCommandFinished: (fn) => (finished = fn),
  };
  const terminal = { resource: 'fixture', onExit: noop, capabilities: { get: () => detection } };
  const service = Object.assign(new lib.service(), {
    _register: noop,
    _serverEnablement: { on: true },
    _updateTelemTurnedOnStateMachine: noop,
    _onDidChangeCppTelemEnabled: { fire: noop },
    environmentService: {},
    cursorAuthenticationService: auth,
    aiServerConfigService: {},
    tTracker: tracker,
    terminalService: { onDidCreateInstance: noop, instances: [terminal] },
    terminalTelemListeners: new Map(),
  });
  service.setTelemEnabled(service._turnOnTelem());
  service.startRecordingTerminalEvents();
  executed({ command, cwd: '/fixture' });
  finished({ getOutput: () => patch, exitCode: 0 });
  const model = {
    id: 'file',
    uri: { scheme: 'file', fsPath: '/fixture/test.js', toString: () => 'file:///fixture/test.js' },
    getValue: () => text,
    getValueLength: () => text.length,
    getVersionId: () => 1,
    isTooLargeForTokenization: () => false,
    isTooLargeForSyncing: () => false,
  };
  service.recordCppSessionEvent({ case: 'editorChanged', model, modelVersion: 1 });
  await tick();
  await tracker.flush(performance.now());
  const allowed = !privacy && !inference;
  assert.equal(status > 0, allowed);
  assert.equal(calls.length, allowed && on ? 3 : 0);
  if (allowed && on) {
    assert.deepEqual(calls.map((c) => c.startingModelValue).sort(), [command, patch, text].sort());
    assert(calls.some((c) => c.uri === model.uri.toString() && c.relativePath === 'test.js'));
    assert(calls.some((c) => c.sessionEvents.some((s) => s.event.value.event?.case === 'commandFinish')));
  }
}
let failure = 'EDH01 Cannot read the two files. Supply both pinned Linux JavaScript members in order.';
try {
  const workbench = readFileSync(process.argv[2]),
    extension = readFileSync(process.argv[3]);
  failure = 'EDH02 Unexpected digest. Check both files against Cursor Linux 3.37.9.';
  assert.equal(
    createHash('sha256').update(workbench).digest('hex'),
    'd87469e81bbd57d9bd53483c0a42f51eb390df6fa38469b9859e4616077c41b9',
  );
  assert.equal(
    createHash('sha256').update(extension).digest('hex'),
    'cd830c355e7c603123565a86d152d21454d6292556ea8a5bed83496a109926a5',
  );
  failure = 'EDH03 Could not load the tracker. Check Node 24 and method ranges.';
  const lib = load(workbench, extension);
  failure = 'EDH04 Comparison incomplete. Check the editor, terminal, flush and mock service fields.';
  for (const privacy of [false, true])
    for (const inference of [false, true])
      for (const on of [true, false]) await check(lib, privacy, inference, on);
  console.log(
    'Eight cases. With both privacy switches off and server on, three mock appends retained command, diff output and file text. Otherwise zero.',
  );
} catch (e) {
  console.error(failure);
  process.exitCode = 1;
}
