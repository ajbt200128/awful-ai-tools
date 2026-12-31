const assert = require('node:assert/strict')
const {spawnSync} = require('node:child_process')

const observer = require.resolve('./cursor-fields.cjs')
function observe(events) {
  const run = spawnSync(process.execPath, ['--require', observer, '-e', events], {encoding: 'utf8'})
  assert.equal(run.status, 0)
  assert.equal(run.stdout, '')
  assert(!run.stderr.includes('private'))
  return run.stderr
}

const fixture = `
  const {channel} = require('node:diagnostics_channel')
  const stream = {sentHeaders: {':path':'/private/Run', 'x-ghost-mode':'private',
    'authorization':'private', 'x-cursor-timezone':'private'}}
  channel('http2.client.stream.created').publish({stream})
  const request = {path:'/private/TrackEvents'}
  const chunk = Buffer.from('{"shell":"private","user_id":"private"}')
  channel('undici:request:bodyChunkSent').publish({request, chunk})
  channel('undici:request:headers').publish({request, response:{statusCode:200}})
`
assert.equal(observe(fixture), '1 Run unspecified x-cursor-timezone\n1 TrackEvents chunk shell\n1 TrackEvents HTTP 200\n')
assert.match(observe(''), /^CUR06 /)
assert.match(observe(fixture + 'channel("undici:request:headers").publish(null)'), /^CUR05 /)
