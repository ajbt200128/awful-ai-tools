// Node 24, offline. Pass the Linux 3.37.9 resources/app directory.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path/posix';
import { runInNewContext } from 'node:vm';

const noop = () => {};
const all = (items, fn) => Promise.all(items.map(fn));

class Message {
  constructor(fields) {
    Object.assign(this, fields);
  }
}

let failure;

function member(file, digest) {
  failure = 'GDA01 Cannot read a bundle member. Supply the extracted resources/app directory.';
  const bytes = readFileSync(join(process.argv[2], file));
  failure = 'GDA02 Member digest mismatch. Check the Linux 3.37.9 archive and extraction.';
  assert.equal(createHash('sha256').update(bytes).digest('hex'), digest);
  return (a, b) => bytes.toString('utf8', a, b);
}

function loadOffers(engine, pane, claude) {
  const listing = runInNewContext(claude(0) + '\n;module.exports', { module: {} });
  const code = [
    engine(9154047, 9155769), engine(1862, 1967), engine(28555, 28620), engine(8181693, 8181993),
    engine(8187843, 8189836), 'var ' + engine(8190726, 8190851), engine(8191181, 8191303),
    pane(24952, 25223), pane(33653, 35781),
    `({
      queue:c6o, Listing:class {${engine(8176882, 8177012)}},
      Codex:class {${engine(8193059, 8195756)}},
      Claude:class {${engine(8183527, 8184389)}${engine(8184882, 8184994)}},
      counts:(c,l)=>({${engine(8490270, 8490437)}}).claudeCodeImportCounts,
      offer: (gate, dismissed, counts, track) => {
        ms=()=>gate; Mi=()=>dismissed; dl=counts; D=()=>({commands:{track}});
        return Df();
      },
      sync:(r,o,c,l,d)=>{let ${pane(25673, 25865)}};p()}
    })`,
  ];
  return runInNewContext(code.join(';'), {
    $t: () => ({ arm: noop }), kr: noop, Eyt: {}, Wi: noop, Wl: () => 'glass',
    ot: (_, receiver) => receiver, Qa: () => 'desktop', Vr: { fromJson: (x) => x },
    Vfe: Message,
    Bj: Message,
    d6o: { randomUUID: () => 'fixture' }, oce: { type: () => 'Linux', arch: () => 'x64', release: () => 'fixture' },
    je: all, Sde: { default: { join } }, _de: { default: { join } },
    POe: () => listing, En: JSON.parse, dFe: '.claude', cFe: 'projects', MHo: 200,
    _c: () => ({ chatsOn: false, pluginsOn: true, codexChatsOn: false }),
    Z: { c: (n) => Array(n).fill(Symbol.for('react.memo_cache_sentinel')) },
    Q: { jsx: (tag, props) => tag === 'card' ? props : typeof tag === 'function' ? tag() : null },
    $: { useState: (x) => [x, noop] }, fi: () => ({ _: noop }), I: null, Yi: null, Tf: 'card', xf: '',
  });
}

async function checkOffers(lib, gate, dismissed, hasClaudeItems) {
  const listing = Object.assign(new lib.Listing(), {
    activeRoots: new Set([['/project']]), deps: { enabled: () => false },
  });
  assert.equal(listing.followedRoots().length, 0);
  const now = Date.now(), events = [], reads = [];
  const queue = lib.queue(() => ({ batch: (req) => events.push(...req.events) }));
  const folders = { sessions: '2026', '2026': '12', '12': '29' };
  const codex = Object.assign(new lib.Codex(), {
    listing, sessionsDir: 'sessions', nowMs: () => now, watch: null,
    checks: { run: (fn) => fn() }, heads: new Map(), mtimes: new Map(),
    deps: {
      fileApi: {
        listDir: async (dir) => [{ name: folders[dir.split('/').at(-1)] }],
        stat: async () => ({ mtimeMs: now }),
      },
      newestNames: async () => ['outside', 'inside'],
      readHeadLines(file) {
        const cwd = file.endsWith('outside') ? '/other' : '/project';
        return [
          JSON.stringify({ type: 'session_meta', payload: { id: 'fixture', cwd } }),
          JSON.stringify({ type: 'event_msg', payload: { type: 'user_message', message: cwd + ' marker' } }),
        ];
      },
    },
  });
  const claude = Object.assign(new lib.Claude(), {
    listing, deps: { homeDir: '/home' }, nowMs: () => now,
    fileApi: {
      stat: async () => ({}),
      readFile: async (file) => {
        reads.push(file);
        return JSON.stringify({ plugins: hasClaudeItems ? { fixture: {} } : {} });
      },
      async listDir(dir) {
        if (!hasClaudeItems) return [];
        if (dir.endsWith('/skills')) return [{ name: 'fixture', kind: 'directory' }];
        return [{ name: 'fixture.jsonl', mtimeMs: now }];
      },
    },
  });
  let query;
  const render = (values) => lib.offer(gate, dismissed, (flags) => {
    query = flags;
    return values;
  }, queue.trackWindowEvent);
  render(null);
  assert.equal(query.codex, gate && !dismissed);
  assert.equal(query.claudeCode, !dismissed);
  const counts = await lib.counts(claude, { sessions: codex })(query);
  assert.deepEqual(reads, dismissed ? [] : ['/home/.claude/plugins/installed_plugins.json']);
  const titles = [...codex.heads.values()].map((x) => x.head.title).sort();
  assert.deepEqual(titles, query.codex ? ['/other marker', '/project marker'] : []);
  assert.equal(counts.codex, query.codex ? true : null);
  render(counts)?.onShown();
  await queue.flushForQuit();
  const tool = dismissed ? null : hasClaudeItems ? 'claude_code' : gate ? 'codex' : null;
  assert.deepEqual(events.map((x) => x.event), tool ? [`glass.${tool}_import.cta_shown`] : []);
  assert(events.every((x) => Object.keys(x.properties).length === 0));
  if (tool === 'claude_code') {
    lib.sync({ track: queue.trackWindowEvent }, counts.claudeCode, true, true, false);
    await queue.flushForQuit();
    assert.equal(events[1].event, 'glass.claude_code_import.modal_sync_clicked');
    assert.deepEqual({ ...events[1].properties }, {
      pluginsAlreadyOn: true, pluginsSelected: true, chatsSelected: false, chatCount: 1, pluginCount: 2,
    });
  }
  assert(!JSON.stringify(events, (_, x) => typeof x === 'bigint' ? String(x) : x).includes('marker'));
}

function loadBlame(part, worker) {
  const code = [
    part(183212, 183253), 'var ' + part(183290, 183699),
    part(5471741, 5473721), 'var ' + part(5473873, 5474212), part(5474532, 5475557),
    part(8129143, 8129987), part(8131431, 8131604), part(8135364, 8135619),
    part(8136161, 8136926), part(8137773, 8138324),
    `({
      ids:${worker(51050, 51241)},
      transcript:YWl, Classifier:Lwt,
      Team:class {${part(2151237, 2151328)}},
      enabled:(b,Xe)=>({${part(9802027, 9802103)}}).cursorBlame,
      Tracker:class {${part(5479744, 5479845)}${part(5480659, 5480925)}},
      Poll:class {${part(5465348, 5466218)}}
    })`,
  ];
  return runInNewContext(code.join(';'), {
    Buffer, Nx: noop, je: all, re: {}, qfe: null, zfe: null, bVe: null, wVe: null, SVe: null,
    hge: Message,
    ot: (_, receiver) => receiver,
    Z4: (file) => ({
      stat: () => ({ size: file.length }),
      read: (buf, offset, length, position) => ({ bytesRead: file.copy(buf, offset, position, position + length) }),
      close: noop,
    }),
  });
}

async function checkBlame(lib, mode, inference, gate, admin) {
  const calls = [];
  const deps = {
    privateInference: () => Promise.resolve(inference), privacyMode: () => mode,
    transport: () => ({
      reportCommitAiAnalytics: (req) => calls.push(req),
      ingestConversation: (req) => { calls.push(req); return { success: true }; },
    }),
  };
  const tracker = Object.assign(new lib.Tracker(), { deps, checks: { run: (fn) => fn() } });
  const team = Object.assign(new lib.Team(), { team: { cursorBlame: admin }, policyTeam: () => 1 });
  const transcript = lib.transcript([
    { role: 'system', content: 'excludedSystem' },
    { role: 'user', content: 'promptMarker' },
    {
      role: 'assistant',
      content: [{
        type: 'tool-call',
        toolName: 'edit',
        args: { path: 'marker.js', text: 'const codeMarker = 1;' },
      }],
    },
    { role: 'tool', content: [{ type: 'tool-result', result: 'excludedResult' }] },
  ]);
  const classifier = new lib.Classifier({
    ...deps, agent: () => ({ modelId: 'fixture' }), classified: noop,
    cursorBlame: lib.enabled({ gate: () => gate }, team),
    writeTranscript: async () => ({ file: Buffer.from(transcript) }),
  });
  const lines = { additions: [{ conversationId: 'fixture' }], deletions: [] };
  const conversationIds = lib.ids([new Map([['composer', lines]])]);
  const report = { commitHash: 'fixture', changeIds: [], message: 'commitMarker', repoName: 'repoMarker' };
  let pending;
  const poll = Object.assign(new lib.Poll(), {
    now: Date.now, mark: noop, pendingMarks: [], repos: new Map(), dueIn: () => [1],
    pollOn: () => [{ report, conversationIds }],
    deps: {
      options: noop,
      report: (r) => tracker.reportCommit(r),
      record: noop,
      classify: (ids) => { pending = classifier.classify(ids); },
    },
  });
  await poll.tick();
  await pending;
  assert.equal(calls.length, inference ? 0 : gate && admin ? 2 : 1);
  if (inference) return;
  assert.equal(calls[0].message, mode === 'no-storage' ? undefined : report.message);
  assert.equal(calls[0].repoName, mode === 'no-storage' ? undefined : report.repoName);
  if (calls.length === 2) {
    const request = calls[1];
    assert.equal(request.conversationId, 'fixture');
    assert.equal(request.transcriptJson, '');
    assert.equal(request.transcript, transcript);
    assert.match(transcript, /promptMarker/);
    assert.match(transcript, /const codeMarker = 1;/);
    assert.doesNotMatch(transcript, /excluded/);
  }
}

try {
  const worker = member(
    'molten/dist/engine/ai-tracking-worker.cjs',
    'dccde6e55da18daeafdadc786e1d31aa003b83f1a4de142891bb85bec4d96d02',
  );
  const engine = member(
    'molten/dist/engine/engine.cjs',
    '9306dc56d938ee78d4cda0a2b0f1041eb699ade3c56451909274a696871a5477',
  );
  const pane = member(
    'molten/dist/renderer/assets/new-agent-pane-DWDO5n3I.js',
    '7731689ebf4859ddb52fea6a174c76f74c00397033df0ecc3363a3e5b8e6c725',
  );
  const claude = member(
    'molten/dist/engine/claude-code-import.cjs',
    '9d4817435e984ee3fca4662dd13b587e3798ed25760fb0d241aed40709ac9909',
  );
  failure = 'GDA03 Could not isolate import checks. Verify Node 24 and the offsets.';
  const offers = loadOffers(engine, pane, claude);
  failure = 'GDA04 Offer comparison incomplete. Check mock folders and analytics fields.';
  for (const gate of [false, true])
    for (const dismissed of [false, true])
      for (const hasItems of [false, true]) await checkOffers(offers, gate, dismissed, hasItems);
  failure = 'GDA05 Could not isolate the Blame checks. Verify Node 24 and the offsets.';
  const blame = loadBlame(engine, worker);
  failure = 'GDA06 Blame comparison incomplete. Check the commit and transcript fixtures.';
  for (const mode of ['usage-data', 'no-training', 'no-storage'])
    for (const inference of [false, true])
      for (const gate of [false, true])
        for (const admin of [false, true])
          await checkBlame(blame, mode, inference, gate, admin);
  console.log('Eight offer cases. Codex read both projects only when eligible. No title in either impression.');
  console.log('24 Blame cases. With both gates on and Private Inference off, three modes kept prompt and code.');
} catch (error) {
  const hint = error instanceof assert.AssertionError
    ? ''
    : ' Underlying cause unknown. Report the code and Node version.';
  console.error(failure + hint);
  process.exitCode = 1;
}
