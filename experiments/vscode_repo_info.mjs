import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import { gzipSync, gunzipSync } from 'node:zlib';

let failure = 'VSR01 Cannot load input. Supply the extracted VS Code 1.151.1 source root.';
try {
  // Pinned VS Code 1.151.1 source. Use real diff, event, chunking, token and host
  // logging logic with synthetic in-memory Git, filesystem and telemetry services.
  const hash = createHash('sha256');
  function source(member, first = 1, last) {
    const file = readFileSync(path.join(process.argv[2], member + '.ts'), 'utf8');
    hash.update(file);
    return file
      .split('\n')
      .slice(first - 1, last)
      .join('\n');
  }
  const copilot = (member, ...lines) => source('extensions/copilot/src/' + member, ...lines);
  const ts = [
    copilot('extension/prompt/node/repoInfoTelemetry'),
    copilot('extension/prompt/vscode-node/gitDiffService'),
    copilot('platform/telemetry/common/telemetry', 199, 300),
    copilot('platform/telemetry/common/telemetryData', 12, 215),
    copilot('platform/telemetry/common/ghTelemetrySender'),
    'class Token {',
    copilot('platform/authentication/common/copilotToken', 173, 175),
    '}',
    source('src/vs/base/common/objects', 46, 84),
    source('src/vs/platform/telemetry/common/telemetryUtils', 479, 513),
    source('src/vs/workbench/api/common/extHostTelemetry', 189, 287),
    '}',
  ]
    .join('\n')
    .replace(/^import .*;$/gm, '')
    .replace(/^export /gm, '')
    .replace(/@I\w+ /g, '');
  failure = 'VSR02 Source digest mismatch. Check the pinned VS Code 1.151.1 source.';
  assert.equal(hash.digest('hex'), '5206c932153f7d4892f9b9eab6cf80150faea4af901ab6b9defc01007cccb299');
  failure = 'VSR03 Offline comparison incomplete. Cause unknown. Check Node 24 and the fixture revision.';
  const noop = () => {};
  const uri = (fsPath) => ({ fsPath, toString: () => 'file://' + fsPath });
  const rootUri = uri('/fixture');
  function change(name, status) {
    const file = uri('/fixture/' + name);
    return { uri: file, originalUri: file, status };
  }
  const untracked = 'fixture-added-content';
  let reads = 0;
  const classes = runInNewContext(
    stripTypeScriptTypes(ts, { mode: 'transform' }) +
      '\n({RepoInfoTelemetry,GitDiffService,BaseGHTelemetrySender,Token,ExtHostTelemetryLogger,setTelemetryPropertyCompressor})',
    {
      Buffer,
      path,
      ConfigKey: { TeamInternal: {} },
      RelativePattern: class {},
      Emitter: class {},
      DisposableStore: class {
        add() {}
      },
      generateUuid: () => 'fixture',
      isUri: () => true,
      isUndefinedOrNull: (x) => x == null,
      isObject: (x) => typeof x === 'object' && x !== null,
      _hasOwnProperty: Object.prototype.hasOwnProperty,
      getOrderedRepoInfosFromContext: () => [
        { repoId: { type: 'github' }, fetchUrl: 'https://example.invalid/team/project' },
      ],
      normalizeFetchUrl: (x) => x,
      extUriBiasedIgnorePathCase: {
        isEqual: (a, b) => a === b,
        isEqualOrParent: () => true,
        relativePath: (a, b) => path.relative(a.fsPath, b.fsPath),
      },
      workspace: {
        fs: {
          stat: async () => ({ size: untracked.length }),
          readFile: async () => {
            reads++;
            return Buffer.from(untracked);
          },
        },
      },
    },
  );
  classes.setTelemetryPropertyCompressor(async (value) => gzipSync(value).toString('base64'));
  async function test(restricted, usage) {
    reads = 0;
    const events = [];
    const token = Object.assign(new classes.Token(), {
      _info: { restricted_telemetry: restricted },
      isInternal: false,
    });
    const store = { copilotToken: token, onDidChangeTokenData: noop };
    const config = { getConfig: () => false, dumpConfig: () => ({}) };
    const info = () => ({ format: () => 'fixture', name: 'fixture', version: 'fixture' });
    const env = {
      getBuild: noop,
      getBuildType: noop,
      getEditorInfo: info,
      getEditorPluginInfo: info,
      getVersion: noop,
      machineId: 'fixture-machine',
      sessionId: 'fixture-session',
    };
    const makeLogger = (enhanced) =>
      new classes.ExtHostTelemetryLogger(
        {
          sendEventData: (name, event) => events.push({ name, enhanced, ...event.properties }),
        },
        { ignoreBuiltInCommonProperties: true },
        { identifier: { value: 'fixture' } },
        { trace: noop },
        false,
        {},
        { isUsageEnabled: usage },
        noop,
      );
    const sender = new classes.BaseGHTelemetrySender(store, makeLogger, config, {}, env, {
      onDidChangeDomains: noop,
    });
    const telemetry = { sendEnhancedGHTelemetryEvent: sender.sendEnhancedTelemetryEvent.bind(sender) };
    const repository = {
      rootUri,
      getMergeBase: async () => 'fixture-base',
      getCommit: async () => ({ commitDate: new Date() }),
      log: async () => [],
      getConfig: async () => '',
      diffWith: async () => '+fixture-existing-change',
      state: {
        HEAD: { name: 'fixture-branch' },
        workingTreeChanges: [],
        untrackedChanges: [change('new.ts', 7), change('excluded.ts', 7)],
      },
    };
    const git = { repositories: [{ rootUri }], diffWith: async () => [change('edited.ts', 5)] };
    const extension = { getExtensionApi: () => ({ getRepository: () => repository }) };
    const log = { debug: noop, warn: () => assert.fail('Unexpected collector warning') };
    const diffs = new classes.GitDiffService(
      extension,
      { isCopilotIgnored: (u) => u.fsPath.endsWith('excluded.ts') },
      log,
    );
    const listen = () => ({ dispose: noop });
    const fs = {
      createFileSystemWatcher: () => ({
        onDidCreate: listen,
        onDidChange: listen,
        onDidDelete: listen,
        dispose: noop,
      }),
    };
    const collector = new classes.RepoInfoTelemetry(
      'fixture',
      telemetry,
      git,
      diffs,
      extension,
      log,
      fs,
      { initialize: noop, fileCount: 3 },
      config,
      store,
    );
    await collector.sendBeginTelemetryIfNeeded();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(reads, 1);
    assert.equal(events.length, restricted && usage ? 1 : 0);
    for (const e of events) {
      assert.equal(e.name, 'fixture/request.repoInfo');
      assert.equal(e.enhanced, true);
      assert.equal(e.location, 'begin');
      assert.equal(e.client_machineid, 'fixture-machine');
      assert.equal(gunzipSync(Buffer.from(e.diffsJSONChunk, 'base64')).toString(), e.diffsJSON);
      assert(e.diffsJSON.includes('+fixture-existing-change') && e.diffsJSON.includes('+' + untracked));
      assert(!e.diffsJSON.includes('excluded.ts'));
      assert(JSON.parse(e.fileRelativePaths).includes('excluded.ts'));
    }
    console.log({ restricted, usage, reads, events: events.length });
  }
  for (const restricted of [false, true])
    for (const usage of [false, true]) await test(restricted, usage);
} catch {
  console.error(failure);
  process.exitCode = 1;
}
