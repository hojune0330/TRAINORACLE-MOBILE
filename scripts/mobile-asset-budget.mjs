import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'

// Only this reviewed web revision uses the directional sprites and the
// illustration catalog instead of the legacy artwork. New pins keep everything.
const reviewed = 'dbeb233e3d47f25dcc48eafea6f17f9a6d438bdb'
const fingerprint = 'a12c8e97a86d999e01ff9aa4894c1af1c97d602926ebf50d77c76bbc41ce2df7'
const props = ['hooded-lamp', 'sealed-letter', 'long-warm-stone']
export const legacyFiles = Object.freeze([
  ...['challenge','explore','intensity','neutral','refresh','social','structure']
    .map(name => 'oracle-v2/character-' + name + '-v1.png'),
  ...['analysis','complete','friendly','wave'].map(name => 'oracle-v2/mari-' + name + '.png'),
  ...props.flatMap(name => ['games/sleep-inn/' + name + '.png', 'games/sleep-inn/tripo/' + name + '.glb']),
].sort())
const required = [
  'illustrations/mari-profile-explain-v4.webp',
  ...['room','pieces','tripo/long-warm-stone-south','tripo/sealed-letter-south',
      ...['north','east','south','west'].map(d => 'tripo/hooded-lamp-' + d)]
    .map(name => 'games/sleep-inn/' + name + '.png'),
]

const stems = [...new Set(legacyFiles.map(file => basename(file, extname(file))))]
const legacyStem = new RegExp('(?:^|[^a-z0-9_-])(?:' + stems.join('|') + ')(?![a-z0-9_-])')

export function hasLegacyReference(text) {
  const normalized = text.replaceAll('\\/', '/').toLowerCase()
  const joined = normalized.replace(/["'`]\s*\+\s*["'`]/g, '')
  return normalized.includes('oracle-v2/') || joined.includes('oracle-v2/') ||
    legacyStem.test(normalized) || legacyStem.test(joined) ||
    legacyFiles.some(file => normalized.includes(basename(file)))
}

export function isReleasePackaging(viewer, event, localRelease) {
  return viewer && (event === 'workflow_dispatch' || event === 'pull_request' || (!event && localRelease === '1'))
}

const maxBytes = 80_000_000

// Check the projected package before unlinking anything. Include the receipt,
// which is excluded from its own inventory.
export function checkReleaseBudget(files, omit, receipt, receiptPath) {
  const excluded = new Set(omit)
  const retained = Object.entries(files).filter(([path]) => !excluded.has(path))
  const projected = { ...receipt, files: Object.fromEntries(retained) }
  const count = legacyFiles.filter(path => excluded.has(path) && Object.hasOwn(files, path)).length
  const receiptBytes = Buffer.byteLength(JSON.stringify(projected, null, 2) + '\n')
  return checkPackageSize(projected.files, receiptPath, receiptBytes, count === omit.length ? count : 0)
}

export function checkPackageSize(files, receiptPath, receiptBytes, count) {
  const sizes = Object.entries(files).map(([path, file]) => [path, file.size])
  sizes.push([receiptPath, receiptBytes])
  const bytes = sizes.reduce((sum, [, size]) => sum + size, 0)
  if (count !== 17 || !Number.isSafeInteger(bytes) || bytes > maxBytes) {
    const largest = sizes.sort((a, b) => b[1] - a[1]).slice(0, 10)
      .map(([path, size]) => size + ' ' + path).join('\n')
    throw Error('Mobile release blocked: omitted=' + count + '/17 bytes=' + bytes + '/' + maxBytes + '\n' + largest)
  }
  return bytes
}

// Pure planning against the validated output inventory. Never inspect or
// modify the source checkout. A new reference or a changed file keeps all 17.
export async function planMobileOmissions(dir, { sourceSha, files }) {
  if (sourceSha !== reviewed || ![...legacyFiles, ...required].every(file => files[file]?.size > 0)) return []
  const hashes = legacyFiles.map(file => [file, files[file].sha256])
  if (createHash('sha256').update(JSON.stringify(hashes)).digest('hex') !== fingerprint) return []
  for (const file of Object.keys(files)) {
    if (extname(file) && !/\.(?:[cm]?js|html?|css|json|webmanifest|svg|xml|txt|md)$/i.test(file)) continue
    if (hasLegacyReference(await readFile(join(dir, file), 'utf8'))) return []
  }
  return legacyFiles
}
