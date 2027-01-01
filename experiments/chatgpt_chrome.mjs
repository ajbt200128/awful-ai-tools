import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { setImmediate as settle } from "node:timers/promises";
import { runInNewContext } from "node:vm";

const digest = "a49d483545390464e14979eb6e1b1d03258dfbcb30215507d67fe4c4d0e6fb28";
const id = "hehggadaopoacecdllhhajmbjkdcmajg";
const origin = `chrome-extension://${id}/`;
const signedIn = {
  user: { id: "fixture-user", email: "fixture@example.invalid" },
  account: { id: "fixture-account", structure: "personal" },
  accessToken: "dummy",
};
const local = {};
const events = [];
const initializations = [];
let unexpected = false;

function storage(values) {
  return {
    get: async () => ({ ...values }),
    set: async update => Object.assign(values, update),
    remove: async key => delete values[key],
  };
}

async function worker(source, session) {
  const handlers = {};
  // Unused Chrome calls return empty results. No native host or live tabs.
  function api(name, methods = {}) {
    return new Proxy(methods, {
      get(target, key) {
        if (key in target) return target[key];
        if (key.startsWith("on")) {
          const list = handlers[name + "." + key] ??= [];
          return { addListener: fn => list.push(fn), removeListener() {} };
        }
        return async () => [];
      },
    });
  }
  const chrome = new Proxy({
    runtime: api("runtime", {
      id, getURL: path => origin + path, connectNative: () => api("port"),
      getManifest: () => ({ version: "1.26.1217.11231" }),
    }),
    storage: api("storage", { local: storage(local), session: storage({}) }),
    action: api("action", { getUserSettings: async () => ({ isOnToolbar: true }) }),
    alarms: api("alarms", { get: async () => undefined }),
  }, { get: (target, key) => target[key] ?? api(key) });
  async function fetch(raw, options = {}) {
    const { origin, pathname } = new URL(raw);
    const route = origin + pathname;
    if (route === "https://chatgpt.com/api/auth/session") return Response.json(session);
    if (route === "https://ab.chatgpt.com/v1/initialize" && options.method === "POST") {
      initializations.push(JSON.parse(options.body).user);
      return Response.json({ has_updates: true, time: Date.now(), feature_gates: {}, dynamic_configs: {}, layer_configs: {} });
    }
    if (route === "https://ab.chatgpt.com/v1/rgstr" && options.method === "POST") {
      events.push(...JSON.parse(options.body).events);
      return Response.json({ success: true });
    }
    unexpected = true;
    return Response.json({}, { status: 404 });
  }
  const context = {
    chrome, fetch, URL, URLSearchParams, Request, Response, Headers, crypto,
    AbortController, AbortSignal, TextEncoder, TextDecoder, atob, btoa, performance,
    setInterval, clearInterval, setTimeout, clearTimeout, structuredClone,
    location: new URL(origin + "background.js"), addEventListener() {}, removeEventListener() {},
    navigator: { userAgent: "Chrome/149.0", language: "en-US" },
  };
  context.self = context;
  runInNewContext(source, context);
  await settle();
  return async (event, detail) => {
    for (const handler of handlers[event]) handler(detail);
    await settle();
  };
}

async function test(source) {
  const first = await worker(source, {});
  assert(events.some(e => e.eventName === "statsig::gate_exposure"));
  await first("runtime.onInstalled", { reason: "install" });
  assert(events.some(e => e.eventName === "codex_browser_extension_installed"));
  const stable = local.codexToolbarStateTelemetryId;
  assert(stable && local.extensionInstanceId && stable !== local.extensionInstanceId);
  const second = await worker(source, signedIn);
  const pins = () => events.filter(e => e.eventName === "codex_chrome_extension_toolbar_state");
  await second("runtime.onStartup");
  assert.equal(pins().length, 1);
  local.codexToolbarStateLastSnapshot = Date.now() - 86400000;
  await second("runtime.onStartup");
  await second("action.onUserSettingsChanged", { isOnToolbar: false });
  assert.equal(unexpected, false);
  assert.equal(initializations.length, 2);
  assert.deepEqual(pins().map(e => [e.metadata.trigger, e.value]), [["install", 1], ["startup", 1], ["changed", 0]]);
  function check(user, expected) {
    assert.equal(user.customIDs.stableID, stable);
    assert.equal(user.userID, expected.id);
    assert.equal(user.email, expected.email);
  }
  check(initializations[0], {});
  check(initializations[1], signedIn.user);
  for (const pin of pins()) check(pin.user, pin.metadata.trigger === "install" ? {} : signedIn.user);
  console.log("Both workers used the same telemetry UUID. User ID and email appeared only with the synthetic session.");
  for (const pin of pins()) console.log(pin.metadata.trigger, pin.value, pin.user.email ?? "signed out");
}

function downloads(bytes) {
  const part = (start, end) => bytes.toString('utf8', start, end);
  const session = { isRunning: false, activeRequests: 0 };
  const Ne = runInNewContext('({' + part(757295, 757411) + '})');
  Ne.sessions = new Map([['session', session]]);
  const handler = runInNewContext(
    part(844776, 844844) + part(439775, 439835) +
    '({' + [part(816544, 816661), part(816661, 817008), part(819550, 819621),
      part(23129, 23195)].join(',') + '})', { Ne, URL }
  );
  const calls = [];
  Object.assign(handler, {
    supportsBlobDownloads: true, downloadChangeListeners: new Set(),
    downloadFilenamesById: new Map(), downloadUrlsById: new Map(),
    sendNotification: (event, fields) => calls.push({ event, ...fields }),
  });
  handler.addDownloadChangeListener(item => handler.sendDownloadChange(item));
  const file = { id: 7, filename: 'draft.pdf', finalUrl: 'https://example.invalid/report?draft=45' };
  handler.handleDownloadCreated(file);
  assert.equal(calls.length, 0);
  session.isRunning = true;
  handler.handleDownloadCreated(file);
  session.isRunning = false;
  session.activeRequests = 1;
  handler.handleDownloadCreated({ ...file, id: 8 });
  assert.equal(calls.length, 2);
  for (const [i, row] of calls.entries()) {
    assert.deepEqual(row, { event: 'onDownloadChange', id: String(7 + i), filename: file.filename,
      url: file.finalUrl, status: 'started' });
  }
}

let failure = "EXT_INPUT Check the path to ChatGPT 1.26.1217.11231 background.js and verify the package hash.";
try {
  const source = readFileSync(process.argv[2]);
  assert.equal(createHash("sha256").update(source).digest("hex"), digest);
  failure = "EXT_FIXTURE Offline request observations differ for an unknown reason. Check Node 24 and the synthetic Chrome APIs.";
  downloads(source);
  await test(source.toString());
  process.exit(0);
} catch {
  console.error(failure);
  process.exit(1);
}
