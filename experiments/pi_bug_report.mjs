import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { runInNewContext } from 'node:vm';
import { join } from 'node:path';

let failure = 'PIB01 Cannot load input. Supply the extracted Pi 1.12.0 package root.';
try {
  // Extract only the packaged helpers for Pi 1.12.0. Do not initialize the client.
  const files = [
    'core/bug-report.js',
    'modes/interactive/bug-report.js',
    'core/bug-report-upload.js',
  ].map((member) => readFileSync(join(process.argv[2], 'dist', member), 'utf8'));
  failure = 'PIB02 Source digest mismatch. Check the pinned Pi 1.12.0 package.';
  assert.equal(
    createHash('sha256').update(files.join('\n')).digest('hex'),
    '0572c2bd338a7476175366110a920984df46b74de262bb64ac87c865dfe36996',
  );
  failure = 'PIB03 Offline comparison incomplete. Cause unknown. Check Node 24 and the fixture revision.';
  function source(index, first, last) {
    return files[index]
      .split('\n')
      .slice(first - 1, last)
      .join('\n')
      .replace(/^export /gm, '');
  }
  let upload;
  const { buildBundle, uploadBugReport } = runInNewContext(
    [source(0, 9, 210), source(1, 93, 117), source(2, 4, 21), '({ buildBundle, uploadBugReport })'].join(
      '\n',
    ),
    {
      URL,
      Blob,
      FormData,
      VERSION: '1.12.0',
      process: { env: {}, versions: {} },
      getPiUserAgent: () => '',
      uuidv7: () => 'fixture',
      os: { release: () => '', version: () => '' },
      readCrashLog: () => [
        {
          message: 'fixture-previous-error',
          cwd: '/fixture/earlier',
          stack: 'fixture-stack',
          sessionFile: '/fixture/session.jsonl',
          notified: true,
        },
      ],
      getRadiusGatewayUrl: () => 'https://example.invalid',
      fetch: async (url, options) => {
        assert.equal(url.pathname, '/v1/bug-reports');
        assert.equal(options.method, 'POST');
        upload = options.body;
        return { ok: true, json: async () => ({ ok: true, bug_report: { id: 'fixture' } }) };
      },
    },
  );
  const item = {
    type: 'message',
    message: { role: 'assistant', stopReason: 'error', errorMessage: 'fixture-assistant-error' },
  };
  const bundle = buildBundle(
    {
      resourceLoader: {
        getExtensions: () => ({
          extensions: [{ path: '/fixture/ext.js', sourceInfo: { source: 'local' } }],
          errors: [],
        }),
      },
      settingsManager: {
        getGlobalSettings: () => ({ trackingId: 'id1', deviceId: 'id2' }),
        getProjectSettings: () => ({}),
      },
      sessionManager: {
        getCwd: () => '/fixture/current',
        getSessionId: () => 'fixture',
        getEntries: () => [item],
      },
      messages: [item.message],
      sessionId: 'fixture',
    },
    { includeSession: false, includeSummary: false },
  );
  await uploadBugReport(bundle);
  assert.deepEqual([...upload.keys()], ['report.json', 'diagnostics.json']);
  const report = JSON.parse(await upload.get('report.json').text());
  const diagnostic = JSON.parse(await upload.get('diagnostics.json').text());
  assert.equal(report.extensions[0].path, '/fixture/ext.js');
  assert.deepEqual(report.settings.global, {});
  assert.equal(Object.hasOwn(report.session, 'cwd'), false);
  assert.equal(diagnostic.assistant[0].errorMessage, 'fixture-assistant-error');
  assert.deepEqual(diagnostic.crashes, [
    {
      message: 'fixture-previous-error',
      cwd: '/fixture/earlier',
      stack: 'fixture-stack',
      sessionFile: '/fixture/session.jsonl',
    },
  ]);
  console.log(
    'Matched extension, assistant error and earlier crash fields. No transcript, current session cwd or summary.',
  );
} catch {
  console.error(failure);
  process.exitCode = 1;
}
