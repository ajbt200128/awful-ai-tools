// Node 24, offline. Feed only the two published cache entries on stdin, image first.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { crc32, gunzipSync } from 'node:zlib'

function stop(message) {
  console.error(message)
  process.exit(1)
}

const digest = bytes => createHash('sha256').update(bytes).digest('hex')

function entry(bytes, expected) {
  if (digest(bytes) !== expected)
    stop('SIFT02 Cache digest mismatch. Check the pinned revision and file order.')

  // Chromium Simple Cache stream 1 precedes stream 0. Each has a 24-byte footer.
  const keyEnd = 24 + bytes.readUInt32LE(12)
  const key = bytes.subarray(24, keyEnd)
  const hashStart = bytes.length - 24 - 32
  const metadataStart = hashStart - bytes.readUInt32LE(bytes.length - 8)
  const body = bytes.subarray(keyEnd, metadataStart - 24)
  const metadata = bytes.subarray(metadataStart, hashStart)
  if (digest(key) !== bytes.toString('hex', hashStart, hashStart + 32) ||
      crc32(body) !== bytes.readUInt32LE(metadataStart - 12) ||
      crc32(metadata) !== bytes.readUInt32LE(bytes.length - 12))
    stop('SIFT03 Cache checksum mismatch. Check footer offsets with Node 24.')
  return { url: new URL(key.toString('ascii', 4)), body, metadata }
}

function verifyCache() {
  let input
  try {
    input = readFileSync(0)
  } catch {
    stop('SIFT01 Cannot read input. Pipe both published files to stdin.')
  }
  const imageSize = 6437
  const image = entry(input.subarray(0, imageSize), 'ccc793dd6ed197c16f9cdf82435b9e3a77eacec06779a955d269728b92145d0c')
  const script = entry(input.subarray(imageSize), '6c5d32245caddeb4190a95ea18685689c6baebcce3290d45fe22eb02c75ebd5f')
  const fields = image.url.searchParams
  const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i
  if (image.url.origin !== 'https://s-cdn.anthropic.com' ||
      !image.metadata.includes('HTTP/1.1 200') || !image.metadata.includes('Sift Science, Inc.') ||
      !image.body.subarray(0, 10).equals(Buffer.from('GIF89a\x01\x00\x01\x00')) ||
      new Set(fields.keys()).size !== 79 || !fields.get('t')?.endsWith(' - Claude') ||
      !/^https:\/\/claude\.ai\/chat\/[a-f0-9-]{36}$/.test(fields.get('u')) ||
      !uuid.test(fields.get('ui')) || !uuid.test(fields.get('uu')) || fields.get('ui') === fields.get('uu') ||
      !/^[a-f0-9]{32}$/.test(fields.get('cf')))
    stop('SIFT04 Image fields differ from the report. Review the cache layout before citing it.')

  let source
  try {
    source = gunzipSync(script.body)
  } catch {
    stop('SIFT05 Cannot decompress the script. Check the cache body offsets and gzip support.')
  }
  if (digest(source) !== 'f3eca28af55db0ed9921bf3151e1a07b3b43684b50154ef507dcc9e4b57f0b7c')
    stop('SIFT06 Script digest mismatch. Compare the uncompressed bytes with the November pin.')
  console.log('Cache verified. HTTP 200, 1x1 GIF, 79 keys, title, chat URL, two distinct UUIDs, canvas field.')
  return source.toString()
}

async function pageview(source, doNotTrack) {
  const images = []
  const cookie = 'aaaaaaaa-1111-2222-3333-444444444444'
  const root = { appendChild() {}, removeChild() {}, style: {} }
  const document = {
    title: 'Example topic - Claude', characterSet: 'UTF-8', referrer: '', cookie: '__ssid=' + cookie,
    body: root, documentElement: root, createElement: () => ({ ...root }), querySelector: () => null,
  }
  const screen = { width: 900, height: 600, colorDepth: 24 }
  const navigator = {
    vendor: 'fixture', platform: 'fixture', appVersion: 'fixture', userAgent: 'fixture',
    plugins: [], mimeTypes: [], language: 'en-US', languages: ['en-US'], doNotTrack,
  }
  const location = new URL('https://example.invalid/chat/test')
  const window = {
    document, screen, navigator, location, encodeURIComponent, decodeURIComponent,
    _sift: [['_setAccount', 'test'], ['_setUserId', 'fixture-id'],
            ['_setTrackerUrl', 'metrics.invalid'], ['_trackPageview']],
  }
  runInNewContext(source, {
    window, document, screen, navigator, location, URL, URLSearchParams, setTimeout, clearTimeout,
    Image: class { set src(value) { images.push(new URL(value)) } },
    Notification: { permission: 'default' }, performance: { now: () => 0 },
  }, { timeout: 1500 })
  await new Promise(resolve => setTimeout(resolve, 750))
  const fields = images[0]?.searchParams
  if (images.length !== 1 || fields.get('t') !== document.title || fields.get('u') !== location.href ||
      fields.get('ui') !== 'fixture-id' || fields.get('uu') !== cookie || fields.get('dt') !== (doNotTrack ?? null))
    stop('SIFT07 Unexpected simulated image count or fields. Check the DOM fixture and Node version.')
  console.log('Synthetic DNT %s. One image with matching title, URL, user and cookie.', doNotTrack ?? 'unset')
}

function unexpected() {
  stop('SIFT08 Offline verification incomplete for an unknown reason. Report the Node version and last completed step.')
}

process.on('uncaughtException', unexpected)
process.on('unhandledRejection', unexpected)
const source = verifyCache()
await pageview(source)
await pageview(source, '1')
