// Load only in the pinned Cursor CLI process. This observer makes no requests.
const {subscribe} = require('node:diagnostics_channel')
const {writeSync} = require('node:fs')

const keys = {
  TrackEvents: ['cli_version', 'release_date', 'terminal_program', 'shell', 'is_ssh',
    'os_platform', 'os_arch', 'color_support', 'is_ci', 'stdout_is_tty', 'stdin_is_tty',
    'surface', 'stderr_is_tty', 'cli.launch', 'cli.session.end'],
  SubmitLogs: ['client.type', 'client.env'],
}
const methods = ['Run', ...Object.keys(keys)]
const checkedHeaders = ['x-cursor-timezone', 'x-cursor-checksum']
const counts = new Map()
let incomplete = false

function count(label) {
  counts.set(label, (counts.get(label) || 0) + 1)
}

function observe(channel, visit) {
  subscribe(channel, message => {
    try {
      visit(message)
    } catch {
      incomplete = true
    }
  })
}

observe('http2.client.stream.created', ({stream}) => {
  const headers = stream.sentHeaders
  const method = methods.find(name => headers[':path']?.endsWith('/' + name))
  if (!method) return
  const mode = headers['x-ghost-mode']
  const privacy = mode === 'true' ? 'true' : mode === 'false' ? 'false' : 'unspecified'
  count([method, privacy, ...checkedHeaders.filter(name => Object.hasOwn(headers, name))].join(' '))
})

observe('undici:request:bodyChunkSent', ({request, chunk}) => {
  const method = Object.keys(keys).find(name => request.path.endsWith('/' + name))
  if (!method) return
  const bytes = Buffer.from(chunk)
  for (const key of keys[method]) {
    if (bytes.includes('"' + key + '"')) count(method + ' chunk ' + key)
  }
})

observe('undici:request:headers', ({request, response}) => {
  const method = Object.keys(keys).find(name => request.path.endsWith('/' + name))
  if (method) count(method + (response.statusCode === 200 ? ' HTTP 200' : ' other response'))
})

process.on('exit', () => {
  const result = [...counts].map(([label, n]) => n + ' ' + label).join('\n')
  const report = incomplete ? 'CUR05 Incomplete observation. Discard counts and check the bundled Node event format.'
    : result || 'CUR06 No matching observations. Check the pinned CLI and transport before drawing conclusions.'
  try {
    writeSync(2, report + '\n')
  } catch {
    // A closed stderr must not change the CLI exit status.
  }
})
