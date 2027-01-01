// Node 24+, offline. Byte ranges refer to workbench.desktop.main.js in 3.37.9.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

function checkVisibility(code) {
  const layout = runInNewContext('s=>{' + code(32955086, 32955126) + '}');
  const visible = runInNewContext('(' + code(32944183, 32944393) + ')');
  assert.equal(layout(2), 'new');
  for (const signedIn of [false, true]) {
    assert.equal(visible('data-sharing', signedIn, 'off'), false);
    assert.equal(visible('data-sharing', signedIn, 'on'), true);
    assert.equal(visible('data-sharing', signedIn, 'on_logged_in'), signedIn);
  }
}

function checkCheckbox(code) {
  const events = [];
  const card = runInNewContext(
    code(32874973, 32875090) + ';({toggle:s,' + code(32878359, 32878405) + '})',
    {
      rt: value => [() => value, next => { value = next; }],
      i: { trackEvent: (name, fields) => events.push([name, fields.choice, fields.variant]) },
    },
  );
  assert.equal(card.disabled, true);
  card.toggle(true);
  assert.equal(card.disabled, false);
  assert.deepEqual(events, [['onboarding.data_sharing.choice_made', 'accept', 'new']]);
  card.toggle(false);
  assert.equal(card.disabled, true);
  assert.equal(events.length, 1);
}

async function checkSetting(code) {
  const modes = runInNewContext(code(3598722, 3599146), {
    g: { makeEnum: (_, entries) => Object.fromEntries(entries.map(e => [e.localName, e.no])) },
  });
  const option = runInNewContext('(' + code(30099374, 30099503) + ')');
  assert.equal(option.label, 'Privacy Mode');
  const selections = [];
  const menu = runInNewContext('({' + code(30102016, 30102295) + '})', {
    Ho: modes, L: mode => selections.push(mode),
  });
  menu.onValueChange(option.value);
  assert.deepEqual(selections, [2]);

  // Pass the selected enum to the account method without running dialogs or network code.
  const calls = [];
  const save = runInNewContext('(' + code(31110709, 31110980) + ')', {
    o1i: class { constructor(fields) { this.privacyMode = fields.privacyMode; } },
    Fc: () => ({}),
    dashboardClient: async () => ({ setUserPrivacyMode: req => calls.push(req.privacyMode) }),
    fetchUserPrivacyMode: () => calls.push('refresh'),
  });
  assert.equal(await save({ privacyMode: selections[0], requestId: 'test' }), true);
  assert.deepEqual(calls, [2, 'refresh']);
}

let failure = 'CP01 Cannot read the workbench. Supply the extracted workbench.desktop.main.js path.';
try {
  const bytes = readFileSync(process.argv[2]);
  failure = 'CP02 Workbench digest mismatch. Use the pinned 3.37.9 Mac or Linux package.';
  assert.equal(createHash('sha256').update(bytes).digest('hex'),
    'd87469e81bbd57d9bd53483c0a42f51eb390df6fa38469b9859e4616077c41b9');
  const code = (start, end) => bytes.toString('utf8', start, end);
  failure = 'CP03 Layout or visibility check incomplete. Verify the two onboarding selectors.';
  checkVisibility(code);
  failure = 'CP04 Checkbox check incomplete. Verify the state and analytics substitutes.';
  checkCheckbox(code);
  failure = 'CP05 Privacy setting check incomplete. Verify the enum mapping and mock account calls.';
  await checkSetting(code);
  console.log('Six visibility cases passed. Checking then clearing recorded only accept. Privacy Mode requested 2 then refreshed.');
} catch {
  console.error(failure);
  process.exitCode = 1;
}
