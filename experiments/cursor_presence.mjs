// Node 24, offline. Pass the 3.37.9 Linux workbench.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path/posix';
import { runInNewContext } from 'node:vm';

const digest = 'd87469e81bbd57d9bd53483c0a42f51eb390df6fa38469b9859e4616077c41b9';
const noop = () => {};
const tick = () => new Promise((resolve) => setImmediate(resolve));

function load(bytes) {
  const part = (a, b) => bytes.toString('utf8', a, b);
  const message = class {
    constructor(fields) {
      Object.assign(this, fields);
    }
  };
  const code = [
    part(24741198, 24743440),
    part(24749585, 24749651),
    part(33890690, 33892610),
    part(33105665, 33105826),
    part(29316978, 29317445),
    part(29317449, 29317554),
    part(29317591, 29321794),
    part(29322680, 29329210),
    part(29329589, 29329627),
    part(29338294, 29338461),
    '({Inspection:x1e,Watcher:kbs,',
    'queue:class {' + part(24745555, 24745794) + part(24747540, 24748725) + '},',
    'client:class extends J {' +
      part(24749675, 24750802) +
      part(24751461, 24751958) +
      part(24752247, 24754002) +
      '},',
    'config:class {' + part(33103336, 33104531) + part(33105428, 33105560) + '},',
    'notice:class {' + part(23011055, 23011367) + part(23016398, 23017192) + '},',
    'terminal:class {' +
      part(29331471, 29333770) +
      part(29336795, 29336868) +
      part(29337534, 29337719) +
      '}})',
  ];
  return runInNewContext(code.slice(0, -6).join(';') + ';' + code.slice(-6).join(''), {
    J: class {
      _register(x) {
        return x;
      }
    },
    j: class {
      event = (fn) => (this.fn = fn);
      fire(x) {
        this.fn?.(x);
      }
    },
    we: { file: 'file' },
    Br: false,
    ee: { joinPath: join },
    mEm: () => '-lab',
    kv: (s) => s.length,
    pe: class {
      clear() {}
      add() {}
    },
    Is: class {
      schedule() {}
    },
    st: noop,
    zZe: {},
    NS: () => '00000000-0000-4000-8000-000000000001',
    UV: noop,
    po: { localMode: false },
    Ho: { NO_STORAGE: 1 },
    iNd: 'cursor/analyticsAnonymousId',
    Oh: { fromJson: (x) => x },
    HKn: message,
    cbi: message,
    g2t: message,
    Co: (p) => p,
    TY: { EDITOR: 1 },
    Fc: noop,
    ai: noop,
    cTe: { fromJson: (x) => x },
    setTimeout,
    clearTimeout,
    AbortController,
    queueMicrotask,
    Jcm: 300000,
    dae: { MOUNT: 1 },
    XGe: {},
    console: {
      error() {
        throw Error();
      },
      warn() {
        throw Error();
      },
    },
  });
}

async function check(lib, inference, installed, enabled) {
  const events = [],
    saved = new Map(),
    calls = [],
    reads = [],
    apps = [];
  const storage = {
    applicationUserPersistentStorage: {},
    setApplicationUserPersistentStorage(k, v) {
      this.applicationUserPersistentStorage[k] = v;
    },
  };
  const backend = Object.assign(new lib.queue(), {
    eventQueue: [],
    recordLocalEvent: noop,
    settleIdentityLinks: noop,
    getMachineClientContext: noop,
    storageService: { get: (k) => saved.get(k), store: (k, v) => saved.set(k, v) },
    getWindowFlushContext: () => ({ kind: 'withoutLayout' }),
    privateInferenceEnablementService: { enablement: inference ? 'enabled' : 'disabled' },
    backendClient: { get: () => ({ batch: ({ events: batch }) => events.push(...batch) }) },
  });
  const git = {
    gitBranch: 'markerBranch',
    gitCommit: 'markerCommit',
    repoName: 'markerRepo',
    repoOwner: 'markerOwner',
    primaryBranch: 'markerPrimary',
  };
  const client = new lib.client(
    backend,
    { granularPrivacyModeRawEnum: () => 1 },
    {},
    { isGlass: true },
    {
      waitForGitContextProvider: async () => {},
      hasGitContextProvider: () => true,
      getGitTelemetryAttributes: () => git,
    },
  );
  const inspection = {
    checkExecutableInPath: (name) => {
      apps.push(name);
      return installed.has(name);
    },
    checkApplicationExists: (name) => {
      apps.push(name);
      return installed.has(name);
    },
  };
  new lib.Inspection(
    client,
    inspection,
    { getWorkspace: () => ({ folders: [] }) },
    storage,
    { getExperimentParam: () => false },
    { userHome: { fsPath: '/fixture' } },
  );
  await tick();
  await backend.flushAll();
  const names = {
    claude: 'env_ac',
    codex: 'env_cx',
    gemini: 'env_gl',
    amp: 'env_az',
    agent: 'env_agent',
    Antigravity: 'env_ag',
  };
  assert.deepEqual(apps.sort(), Object.keys(names).sort());
  const detections = events.filter((x) => x.event.startsWith('env_'));
  assert.deepEqual(detections.map((e) => e.event).sort(), [...installed].map((n) => names[n]).sort());
  assert(detections.every((e) => Object.keys(e.properties).length === 0));
  const props = events.find((e) => e.event === 'client.git_telemetry_started').properties;
  assert.deepEqual(Object.values(props), inference ? [] : Object.values(git));

  const auth = { isAuthenticated: () => true };
  const config = Object.assign(new lib.config(), {
    reactiveStorageService: storage,
    cursorAuthenticationService: auth,
    canWeTrackTelem: false,
    nativeHostService: { getOSStatistics: () => ({}), getOSProperties: () => ({ cpus: [] }) },
    getRemoteAuthorityInfo: noop,
    workbenchEnvironmentService: {},
    withoutRefusedEndpoints: noop,
    setCachedServerConfig: noop,
    serverConfigClient: {
      get: () => ({
        getServerConfig: (req) => {
          calls.push(req);
          return { toJson: noop };
        },
      }),
    },
  });
  await config.forceRefreshServerConfig();
  assert.equal(calls[0].telemEnabled, false);
  const notice = Object.assign(new lib.notice(), {
    _windowSurface: 'ide',
    _pollGen: { bump: () => ({ throwIfStale: noop }) },
    _protoSurface: () => 1,
    authService: auth,
    _lastUnifiedAdPollAtMs: 0,
    productService: { version: '3.37.9' },
    _inAppAdContextProvider: { getDevEnvironment: () => config.getDevEnvironmentForRequest() },
    _inAppAdClient: {
      get: () => ({
        getNotices: async (req) => {
          calls.push(req);
          return {};
        },
      }),
    },
    _applyNoticesResponse: noop,
    _setUnifiedAd: noop,
  });
  await notice._pollNotices();
  notice._lastUnifiedAdPollAtMs = Date.now();
  await notice._pollNotices();
  assert.equal(calls[1].includeAds, true);
  assert.equal(calls[2].devEnvironment, undefined);
  for (const call of calls.slice(0, 2)) {
    assert.deepEqual(
      { ...call.devEnvironment },
      {
        hasAlternativeCli: installed.has('claude') || installed.has('codex'),
        hasCursorAgentCli: installed.has('agent'),
      },
    );
  }

  for (const tool of ['codex', 'claude']) {
    let executed, watcher;
    const line = JSON.stringify(
      tool === 'codex'
        ? { type: 'event_msg', payload: { type: 'task_complete', text: 'markerPrompt' } }
        : { type: 'assistant', message: { role: 'assistant', content: 'markerPrompt' } },
    );
    const file = {
      createWatcher: () => ({ onDidChange: noop }),
      resolve: () => ({
        children: [
          {
            isFile: true,
            name: 'test.jsonl',
            resource: 'markerPath',
            mtime: Date.now(),
            ctime: Date.now(),
            size: line.length,
          },
        ],
      }),
      readFile: (path) => {
        reads.push(path);
        return { value: line };
      },
    };
    const terminal = Object.assign(new lib.terminal(), {
      _analyticsService: client,
      _ctx: { instance: { shellLaunchConfig: {}, cwd: '/lab' } },
      _externalAgentRunId: 0,
      _commandDetectionListeners: { clear: noop, add: noop },
      _setActiveTool: noop,
      _clearUnread: noop,
      _setUnread: noop,
      _turnWatcherStateListener: { clear: noop },
      _turnWatcher: { clear: noop },
      _experimentService: { getExperimentParam: () => enabled },
      _pathService: { userHome: () => '/fixture' },
      _instantiationService: {
        createInstance: (C) =>
          (watcher = new C(file, {
            debug() {
              throw Error();
            },
          })),
      },
    });
    terminal._attachCommandDetection({
      onCommandExecuted: (fn) => (executed = fn),
      onCommandFinished: noop,
    });
    executed({ command: tool + ' markerArg' });
    await tick();
    assert.equal(!!watcher, enabled);
    if (watcher) {
      await watcher._scanAndUpdate();
      watcher._releaseBoundTranscript();
    }
    await backend.flushAll();
    for (const name of ['terminal.cli_tool_executed', 'terminal.external_agent_detected']) {
      const event = events.find((e) => e.event === name && e.properties.tool === tool);
      assert.deepEqual({ ...event.properties }, { tool, isAgentTerminal: false });
    }
    const states = events.filter(
      (e) => e.event === 'terminal.external_agent_status_changed' && e.properties.tool === tool,
    );
    assert.deepEqual(
      states.map((e) => ({ ...e.properties })),
      enabled
        ? [
            { tool, state: 'responding', hasTranscript: false },
            { tool, state: 'waiting_for_user', hasTranscript: true },
          ]
        : [],
    );
  }
  assert.equal(reads.length, enabled ? 2 : 0);
  assert(saved.has('cursor/analyticsAnonymousId'));
  assert(events.every((e) => e.anonymousId === saved.get('cursor/analyticsAnonymousId')));
  assert(
    !/marker(Arg|Prompt|Path)/.test(
      JSON.stringify(events, (_, x) => (typeof x === 'bigint' ? String(x) : x)),
    ),
  );
}

let failure = 'PRE01 Cannot read the bundle. Supply the pinned Linux workbench.';
try {
  const bytes = readFileSync(process.argv[2]);
  failure = 'PRE02 Workbench mismatch. Verify the Linux 3.37.9 package.';
  assert.equal(createHash('sha256').update(bytes).digest('hex'), digest);
  failure = 'PRE03 Could not isolate the methods. Check Node 24 and the member offsets.';
  const lib = load(bytes);
  failure = 'PRE04 Comparison incomplete. Check the mock services and expected event fields.';
  for (const installed of [
    [],
    ['codex'],
    ['claude'],
    ['amp', 'gemini'],
    ['codex', 'claude', 'amp', 'gemini', 'agent', 'Antigravity'],
  ])
    for (const inference of [false, true])
      for (const enabled of [false, true]) await check(lib, inference, new Set(installed), enabled);
  console.log(
    'No Storage, 20 cases. Detection, config and ad fields matched. Two terminal events per tool, status events only when enabled.',
  );
  console.log('No argument or transcript markers at batch. Private Inference removed five Git fields.');
} catch (e) {
  console.error(failure);
  process.exitCode = 1;
}
