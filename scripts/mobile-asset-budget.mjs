import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { basename, join } from 'node:path'

// Only this reviewed web revision uses the directional sprites and the
// illustration catalog instead of the legacy artwork. New pins keep everything.
const reviewed = '9f1843d165c9027b755a9006b8fd1bf34acb2087'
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

export function hasLegacyReference(text) {
  const normalized = text.replaceAll('\\/', '/').toLowerCase()
  return normalized.includes('oracle-v2/') || legacyFiles.some(file => normalized.includes(basename(file)))
}

// Pure planning against the validated output inventory. Never inspect or
// modify the source checkout. A new reference or a changed file keeps all 17.
export async function planMobileOmissions(dir, { sourceSha, files }) {
  if (sourceSha !== reviewed || ![...legacyFiles, ...required].every(file => files[file]?.size > 0)) return []
  const hashes = legacyFiles.map(file => [file, files[file].sha256])
  if (createHash('sha256').update(JSON.stringify(hashes)).digest('hex') !== fingerprint) return []
  for (const file of Object.keys(files)) {
    if (!/\.(?:[cm]?js|html?|css|json|webmanifest|svg|xml|txt|md)$/i.test(file)) continue
    if (hasLegacyReference(await readFile(join(dir, file), 'utf8'))) return []
  }
  return legacyFiles
}
