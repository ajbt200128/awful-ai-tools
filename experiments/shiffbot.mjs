// Run a copy next to jsdom 31.3.0 and the extracted extension in shiffbot/.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import { JSDOM, VirtualConsole } from 'jsdom'

let stage = 'scripts'
function fail() {
  console.error(
    `SHIFFBOT_CHECK at ${stage}. The offline check did not finish. Cause unknown. Check the pinned files, Node 24 and jsdom 31.3.0.`,
  )
  process.exit(1)
}
process.on('uncaughtException', fail)
process.on('unhandledRejection', fail)

function read(name, digest) {
  const bytes = readFileSync('shiffbot/' + name)
  assert.equal(createHash('sha256').update(bytes).digest('hex'), digest)
  return bytes
    .toString()
    .replace(/^import .*$/gm, '')
    .replace(/^export .*$/gm, '')
}
const env = read(
  'chunks/_rollup-plugin-inject-process-env-4d36d130.js',
  'af184539cf62e89f2e82e260a0ba2cb581e742e7512ce120ee736ff41aaa301f',
)
const proxy = read(
  'chunks/fetchProxy-480a6a79.js',
  '1801850e0264238d425e6514736675a20fa637e5bdcb71065f45834cc90134cc',
)
const content = read('content.js', '1984d93fefb7a351ff20d86081bd19411b9b9419e53eb38fc28ccbe3155b39ff')
const config = { enabled: true, gemini_model: 'models/gemini-3.8-flash', teaching_style: 'SHOW' }
const storage = {}

function chromeMock() {
  const listeners = []
  return {
    runtime: {
      getURL: (path) => 'chrome-extension://fixture/' + path,
      onMessage: { addListener: (fn) => listeners.push(fn) },
      sendMessage(msg, cb) {
        for (const fn of listeners) fn(msg, { tab: { id: 1 } }, cb)
      },
    },
    action: { onClicked: { addListener() {} }, setIcon() {} },
    storage: {
      local: {
        set(obj, cb) {
          Object.assign(storage, structuredClone(obj))
          cb()
        },
        get([key], cb) {
          cb(structuredClone({ [key]: storage[key] }))
        },
      },
    },
  }
}

async function fixture(name, matching, enabled) {
  stage = name + '-open'
  const url = 'https://editor.p5js.org/fixture/sketches/' + name
  const lines = matching ? 'CodeMirror-lines' : 'cm-content'
  const line = matching ? 'CodeMirror-line' : 'cm-line'
  const play = matching ? 'toolbar__play-button' : 'toolbar__play-sketch-button'
  const markup = `<body><button class="${play}"></button><div class="${lines}"><div class="${line}">EDITOR_ONLY</div></div><div class="preview-console__messages"></div></body>`
  const { window: w } = new JSDOM(markup, {
    url,
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    virtualConsole: new VirtualConsole(),
  })
  const hits = []
  const events = []
  const d = w.document
  d.adoptedStyleSheets = []
  w.Element.prototype.scrollTo = w.Element.prototype.scrollIntoView = () => {}
  w.Math.random = () => 0.7 // Avoid the random video suggestion.
  Object.assign(w, {
    TextEncoder,
    TextDecoder,
    Headers,
    Request,
    Response,
    structuredClone,
    chrome: chromeMock(),
    ResizeObserver: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
    async fetch(endpoint, opts = {}) {
      const { hostname, pathname } = new URL(endpoint)
      const body = opts.body && JSON.parse(opts.body)
      const route = hostname + pathname
      hits.push({ route, body })
      let reply = {}
      if (route === 'www.google-analytics.com/mp/collect') {
        assert.equal(opts.method, 'POST')
        events.push(body)
      }
      if (pathname === '/api/config') reply = enabled ? config : {}
      if (pathname.includes('generateContent'))
        reply = { candidates: [{ content: { parts: [{ text: 'BOT_MARKER' }] } }] }
      if (pathname.endsWith(':signUp'))
        reply = { localId: 'fixture', idToken: 'fixture', refreshToken: 'fixture', expiresIn: '3600' }
      if (pathname.endsWith(':lookup')) reply = { users: [{ localId: 'fixture' }] }
      return { ok: true, json: async () => reply }
    },
  })
  // Wire the two bundled ES module imports and start the worker's fetch listener.
  w.eval(`${env}\nconst {o:o$1,a:a$1,r,t}=(()=>{${proxy};s();n();e();return {o,a,r,t}})();\n${content}`)
  const shadow = d.querySelector('.chat-to-code-container').shadowRoot
  const event = (name) => events.flatMap((b) => b.events).find((e) => e.name === name)?.params
  const click = (title) => shadow.querySelector(`[title="${title}"]`).click()
  async function send(text) {
    const input = shadow.querySelector('textarea')
    input.value = text
    input.dispatchEvent(new w.Event('input'))
    await wait(25)
    click('Submit')
    await wait(50)
  }
  try {
    await wait(60)
    assert.deepEqual(
      hits.map((h) => h.route),
      ['api-prod-dot-gweb-p5js-palm-ext.ue.r.appspot.com/api/config'],
    )
    const saved = storage.clientId
    assert.ok(saved)
    d.querySelector('button').classList.add(play + '--selected')
    await wait(25)
    assert.equal(Boolean(event('play_clicked')), matching)
    assert.ok(shadow.querySelector('.cookies-consent'))
    click('Chat with ShiffBot')
    await wait(50)
    assert.equal(event('dialog_toggle').expanded, true)
    assert.equal(Boolean(shadow.querySelector('textarea')), enabled)
    if (enabled) {
      stage = name + '-submit'
      const selection = matching ? 'CodeMirror-selectedtext' : 'cm-selectionBackground'
      d.querySelector('.' + line).innerHTML += `<span class="${selection}">SELECTED_MARKER</span>`
      d.querySelector('.preview-console__messages').innerHTML =
        '<div data-method="log">CONSOLE_MARKER</div>'
      await wait(25)
      assert.equal(event('selection_change'), undefined)
      await send('PROMPT_MARKER')
      const model = hits.filter((h) =>
        h.route.endsWith('/api/genai-proxy/models/gemini-3.8-flash:generateContent'),
      )
      const main = model.find((h) => JSON.stringify(h.body).includes('CONSOLE_MARKER')).body.contents
      assert.match(JSON.stringify(main), /PROMPT_MARKER/)
      assert.equal(JSON.stringify(main).includes('EDITOR_ONLY'), matching)
      assert.equal(event('selection_change').selection, matching ? 'SELECTED_MARKER' : undefined)
      assert.doesNotMatch(JSON.stringify(events), /EDITOR_ONLY|CONSOLE_MARKER|PROMPT_MARKER|BOT_MARKER/)
      stage = name + '-vote'
      for (let i = 0; i < 50 && !shadow.querySelector('.upvote'); i++) await wait(50)
      click('Upvote this response')
      assert.equal(event('upvote').message, 'BOT_MARKER')
      stage = name + '-duplicate'
      assert.equal(
        hits.some((h) => h.route.endsWith('/log/model-duplicates')),
        false,
      )
      await send('REPEAT_MARKER')
      const logs = hits.filter((h) => h.route.endsWith('/api/log/model-duplicates'))
      assert.equal(logs.length, 1)
      const repeated = hits.filter(
        (h) =>
          h.route.endsWith(':generateContent') &&
          JSON.stringify(h.body).includes('REPEAT_MARKER') &&
          JSON.stringify(h.body).includes('CONSOLE_MARKER'),
      )
      assert.equal(repeated.length, 2)
      assert.deepEqual(logs[0].body.request, repeated[0].body.contents)
      assert.deepEqual(logs[0].body.request, repeated[1].body.contents)
      assert.ok(
        hits
          .filter((h) => !h.route.endsWith('/mp/collect'))
          .every((h) => !JSON.stringify(h).includes(saved)),
      )
      assert.deepEqual(logs[0].body.response, {})
      for (const marker of ['CONSOLE_MARKER', 'PROMPT_MARKER', 'BOT_MARKER', 'REPEAT_MARKER'])
        assert.ok(JSON.stringify(logs[0].body.request).includes(marker))
    }
    assert.equal(storage[url + ':cookiesAccepted'], false)
    assert.ok(shadow.querySelector('.cookies-consent'))
    assert.ok(events.every((b) => b.client_id === saved))
    console.log(
      name,
      'banner unacknowledged',
      events.flatMap((b) => b.events.map((e) => e.name)).join(', '),
    )
    return saved
  } finally {
    w.close()
  }
}

const first = await fixture('current', false, true)
assert.equal(await fixture('matching', true, true), first)
assert.equal(await fixture('fallback', false, false), first)
console.log(
  'Same local ID across sketches. Both chat cases copied the rated reply to Analytics and the repeated turn to the duplicate log.',
)
