import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { basename, extname } from 'node:path'
import {
  checkPackageSize, checkReleaseBudget, hasLegacyReference, isReleasePackaging, legacyFiles, planMobileOmissions,
} from '../scripts/mobile-asset-budget.mjs'

const receipt = { schemaVersion: 1, files: {}, sourceTree: { marker: 'not-for-display' } }
const receiptPath = 'trainoracle-mobile-receipt.json'
const inventory = () => Object.fromEntries(legacyFiles.map(path => [path, { size: 500 }]))
const check = (files, omit) => checkReleaseBudget(files, omit, receipt, receiptPath)

test('bare and composed legacy names retain artwork without matching directional sprites', () => {
  for (const path of legacyFiles) {
    const stem = basename(path, extname(path))
    assert.ok(hasLegacyReference(stem))
    assert.ok(hasLegacyReference('"/assets/' + stem + '" + "' + extname(path) + '"'))
    assert.ok(hasLegacyReference('`/' + stem + '${extension}`'))
  }
  assert.ok(hasLegacyReference('"sealed-" + "letter" + ext'))
  for (const name of ['hooded-lamp-east', 'sealed-letter-south', 'long-warm-stone-south']) {
    assert.equal(hasLegacyReference('tripo/' + name + '.png'), false)
  }
})

test('the integrated PR, release job and explicit local check enforce the budget', () => {
  assert.equal(isReleasePackaging(true, 'workflow_dispatch'), true)
  assert.equal(isReleasePackaging(true, undefined, '1'), true)
  assert.equal(isReleasePackaging(true, 'pull_request'), true)
  assert.equal(isReleasePackaging(false, 'pull_request'), false)
  assert.equal(isReleasePackaging(true, undefined), false)
  assert.equal(isReleasePackaging(false, 'workflow_dispatch'), false)
})

test('unknown pin and partial omissions block before any removal', async () => {
  const files = inventory()
  const omit = await planMobileOmissions('.', { sourceSha: '0'.repeat(40), files })
  assert.deepEqual(omit, [])
  assert.throws(() => check(files, omit), /omitted=0\/17/)
  assert.throws(() => check(files, legacyFiles.slice(1)), /omitted=16\/17/)
  assert.throws(() => check(files, [...legacyFiles.slice(1), legacyFiles[1]]), /Mobile release blocked/)
  assert.deepEqual(files, inventory())
  const script = await readFile(new URL('../scripts/prepare-release.mjs', import.meta.url), 'utf8')
  assert.match(script, /checkReleaseBudget\(files, omit, receipt, RECEIPT_FILE\)[\s\S]+await unlink\(/)
})

test('exact byte limit includes projected receipt and excludes only reviewed files', () => {
  const asset = { size: 79_000_000 }
  const files = { ...inventory(), 'app.js': asset }
  const projected = { ...receipt, files: { 'app.js': asset } }
  asset.size = 80_000_000 - Buffer.byteLength(JSON.stringify(projected, null, 2) + '\n')
  assert.equal(check(files, legacyFiles), 80_000_000)
  assert.throws(() => checkPackageSize(projected.files, receiptPath, 80_000_001 - asset.size, 17), /bytes=80000001/)
  asset.size++
  assert.throws(() => check(files, legacyFiles), /bytes=80000001\/80000000/)
})

test('diagnostics only list ten largest retained relative paths and sizes', () => {
  const files = inventory()
  for (let n = 1; n <= 12; n++) files['assets/' + n] = { size: n * 2_000_000, sha256: 'not-for-display' }
  assert.throws(() => check(files, legacyFiles), error => {
    const [summary, ...lines] = error.message.split('\n')
    assert.match(summary, /^Mobile release blocked: omitted=17\/17 bytes=\d+\/80000000$/)
    assert.deepEqual(lines, Array.from({ length: 10 }, (_, i) => (12-i)*2_000_000 + ' assets/' + (12-i)))
    return true
  })
})
