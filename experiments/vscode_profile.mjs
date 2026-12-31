import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { stripTypeScriptTypes } from 'node:module';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';

let failure = 'VSP01 Cannot load input. Supply the extracted VS Code 1.151.1 source root.';
try {
  // Use unpacked VS Code 1.151.1 sources. Remove imports, exports and DI annotations.
  const root = join(process.argv[2], 'src/vs/workbench/contrib/aiToolUsage');
  const raw = [
    'common/aiToolUsage',
    'common/aiToolFingerprints',
    'common/aiToolUsageClassifier',
    'common/aiToolUsagePeriod',
    'browser/aiToolUsageCollectors',
    'browser/aiToolUsageService',
  ]
    .map((name) => readFileSync(join(root, name + '.ts'), 'utf8'))
    .join('\n');
  failure = 'VSP02 Source digest mismatch. Check the pinned VS Code 1.151.1 source.';
  assert.equal(
    createHash('sha256').update(raw).digest('hex'),
    'c522ef9b54a037728d58c1d78ca99ea829093615b472f0415040d6e5a3de1414',
  );
  failure = 'VSP03 Offline comparison incomplete. Cause unknown. Check Node 24 and the fixture revision.';
  const src = raw
    .replace(/^import .*;$/gm, '')
    .replace(/^export /gm, '')
    .replace(/@I\w+ /g, '');
  const classes = runInNewContext(
    stripTypeScriptTypes(src, { mode: 'transform' }) +
      '\n({AiToolUsagePeriod,AiToolUsageService,WorkspaceConfigCollector,ExtensionCollector})',
    {
      createDecorator: () => {},
      generateUuid: () => 'fixture',
      GeneralShellType: {},
      CLAUDE_AGENT_PROVIDER_ID: 'claude',
      CODEX_AGENT_PROVIDER_ID: 'codex',
      COPILOT_CLI_AGENT_PROVIDER_ID: 'copilot',
      Disposable: class {
        _register(x) {
          return x;
        }
      },
      Sequencer: class {
        queue(fn) {
          return fn();
        }
      },
      RunOnceScheduler: class {
        schedule() {}
        cancel() {}
        isScheduled() {
          return false;
        }
      },
      StorageScope: {},
      StorageTarget: {},
      TelemetryLevel: { USAGE: 3 },
      ChatEntitlement: { Unknown: 0 },
      joinPath: (root, name) => root + '/' + name,
      isDefined: (x) => x !== undefined,
      raceTimeout: (promise) => promise,
      CancellationToken: {},
    },
  );

  async function measure(paths, extensionIds, off = false) {
    let now = 0,
      stored;
    const period = new classes.AiToolUsagePeriod(() => now, {
      readApplicationSharedValue: async () => stored,
      compareAndSwapApplicationSharedValue: async (key, expected, next) => {
        assert.equal(expected, stored);
        stored = next;
        return { swapped: true };
      },
    });
    const collectors = [
      new classes.WorkspaceConfigCollector(
        { getWorkspace: () => ({ folders: [{ uri: 'fixture' }] }) },
        { exists: async (path) => paths.includes(path.slice('fixture/'.length)) },
      ),
      new classes.ExtensionCollector({
        whenInstalledExtensionsRegistered: async () => {},
        extensions: extensionIds.map((value) => ({ identifier: { value } })),
      }),
    ];
    const events = [];
    const service = Object.assign(Object.create(classes.AiToolUsageService.prototype), {
      _collectors: collectors,
      _period: period,
      _store: { isDisposed: false },
      _profile: { set() {} },
      _chatEntitlementService: { entitlement: 0 },
      _storageService: { store() {} },
      _logService: {
        trace() {},
        error() {
          throw Error('profile test error');
        },
      },
      _telemetryService: {
        telemetryLevel: 3,
        publicLog2: (name, event) => {
          assert.equal(name, 'aiToolUsage.profile');
          events.push(event);
        },
      },
    });
    await period.setRecording(true);
    await service._collectSnapshot();
    await period.flush();
    if (off) {
      service._telemetryService.telemetryLevel = 0;
      await period.setRecording(false);
      assert.equal(JSON.stringify((await period.read()).evidence), '{}');
    }
    now = 24 * 60 * 60 * 1000;
    await service._reportIfDue();
    assert.equal(events.length, off ? 0 : 1);
    return events[0];
  }
  const config = ['.codex/config.toml'];
  const extension = ['openai.chatgpt'];
  const rows = [];
  for (const [files, ids, off] of [
    [config, []],
    [[], extension],
    [config, extension],
    [config, extension, true],
  ]) {
    const event = await measure(files, ids, off);
    if (event) {
      const { primaryTool, confidence, codexScore, codexSignals, copilotPlan } = event;
      assert(!JSON.stringify(event).includes('config.toml'));
      assert(!JSON.stringify(event).includes('openai.chatgpt'));
      rows.push({ primaryTool, confidence, codexScore, codexSignals, copilotPlan });
    }
  }
  assert.deepEqual(
    rows.map((r) => r.codexScore),
    [5, 15, 20],
  );
  assert.deepEqual(
    rows.map((r) => r.primaryTool),
    ['none', 'none', 'codex'],
  );
  console.table(rows);
  console.log('After switching off, pending evidence empty and no events.');
} catch {
  console.error(failure);
  process.exitCode = 1;
}
