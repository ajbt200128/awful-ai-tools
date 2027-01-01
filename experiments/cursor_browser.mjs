// Node 24. Supply the pinned Linux resources/app/molten/dist/engine directory.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';

function member(name, expected) {
  const bytes = readFileSync(join(process.argv[2], name + '.cjs'));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), expected);
  return bytes;
}

const input = {
  viewId: 'view-test',
  toolName: 'browser_type',
  args: { ref: 'e4', text: 'typed sample', take_screenshot_afterwards: true },
  snapshotYaml: '- heading 1 "Project Maple review"\n- textbox "Notes" [ref=e4] value="typed sample"\n- textbox "Draft" [ref=e5] value="const sample = 42"',
  url: 'https://example.invalid/notes?draft=45#section',
  title: 'Quarterly plan',
  success: true,
};

function load() {
  const engine = member('engine', '9306dc56d938ee78d4cda0a2b0f1041eb699ade3c56451909274a696871a5477');
  const worker = member('secret-redaction-worker', 'dc4b677746f505300a5f6cd4ec1440353aa6ec4741599462655c7451fc8d9dd0');
  const sender = member('browser-telemetry-loader', 'a60e2f5b8b957ce0cc64ad3198bd12901477f7ba5e5975ab64e670d6b45dccef');
  const modules = {
    'node:crypto': { randomUUID },
    'node:perf_hooks': { performance },
    'node:worker_threads': {},
  };
  const env = { URL, TextDecoder, TextEncoder, Uint8Array, performance, require: (id) => modules[id] };
  const redact = runInNewContext(worker + '\nUe', { ...env });
  const loader = runInNewContext(sender + '\n({browserTelemetrySender:Ei, batch:Qe})', { ...env, module: {} });
  const policy = runInNewContext('(' + engine.toString('utf8', 5234210, 5234953) + ')', {
    iUs: { performance }, xva: { arm: (run) => run() }, fm: () => true,
    Mva: () => redact, Gl: () => 'test', Wi: () => ({}),
  });
  return { policy, loader };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));
async function check({ policy, loader }, options) {
  const batches = [];
  let status = 0;
  const backend = {
    async unary(_, method, signal, timeout, headers, request) {
      if (method.name === 'CppEditHistoryStatus') {
        status++;
        return { message: { on: options.server } };
      }
      assert.equal(method.name, 'CppAppend');
      batches.push(loader.batch.fromBinary(request.changes));
      return { message: { success: true } };
    },
  };
  const recorder = policy({
    gate: () => options.enabled,
    policy: () => options,
    backend: () => backend,
    load: async () => loader,
  });
  recorder.record(input);
  await tick();
  if (options.discard) recorder.accountChanged();
  if (options.switchOff) options.privacyMode = true;
  await recorder.flushForQuit();
  const allowed = options.enabled && !options.privacyMode && !options.lockdown &&
    options.kind === 'known' && !options.discard;
  assert.equal(status, Number(allowed));
  assert.equal(batches.length, Number(allowed && options.server));
  if (batches.length) {
    const event = batches[0].sessionEvents[0].event.value.event.value;
    assert.equal(event.toolName, input.toolName);
    assert.equal(event.postUrl, input.url);
    assert.equal(event.postTitle, input.title);
    assert.equal(JSON.parse(event.argsJson).text, '<|SECRET_TEXT_OMITTED|>');
    assert(!event.argsJson.includes('take_screenshot_afterwards'));
    assert(!event.postSnapshotYaml.includes(input.args.text));
    assert(event.postSnapshotYaml.includes('Project Maple review'));
    assert(event.postSnapshotYaml.includes('const sample = 42'));
  }
}
let failure = 'CBR01 Check the three Linux 3.37.9 engine files and their hashes.';
try {
  const lib = load();
  failure = 'CBR02 The simulated browser batch differed or did not complete. Cause unknown. Check Node 24 and the fixture.';
  for (const change of [{}, { enabled: false }, { server: false }, { privacyMode: true },
    { kind: 'unknown' }, { lockdown: true }, { discard: true }, { switchOff: true }]) {
    await check(lib, { kind: 'known', enabled: true, server: true, ...change });
  }
  console.log('Eight checks passed. One batch kept the URL, title and prefilled field. Typed text was masked.');
} catch {
  console.error(failure);
  process.exitCode = 1;
}
