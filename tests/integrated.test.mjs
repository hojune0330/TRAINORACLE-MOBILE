import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { validateDeviceReceipt } from '../scripts/generate-integrated.mjs'
import { onlineEnvironmentOverrides } from '../scripts/online-oauth-config.mjs'
import { ONLINE_SOURCE_SHA } from '../scripts/prepare-web.mjs'
import { installWorkoutViewer } from '../web-adapter/workout-viewer.js'
import { hasLegacyReference, legacyFiles, planMobileOmissions } from '../scripts/mobile-asset-budget.mjs'
import './mobile-asset-budget.cases.mjs'

test('keep runtime artwork and dynamic room sprites offline', () => {
  assert.equal(new Set(legacyFiles).size, 17)
  for (const file of legacyFiles) {
    assert.match(file, /^(oracle-v2\/[a-z0-9-]+\.png|games\/sleep-inn\/(tripo\/[a-z-]+\.glb|[a-z-]+\.png))$/)
    assert.ok(hasLegacyReference(file))
  }
  for (const file of ['room.png', 'pieces.png', 'tripo/hooded-lamp-east.png', 'tripo/long-warm-stone-south.png',
    'tripo/sealed-letter-south.png', 'illustrations/mari-profile-explain-v4.webp', 'run-bti/art/bg-01.webp']) {
    assert.ok(!legacyFiles.includes('games/sleep-inn/' + file) && !legacyFiles.includes(file))
    assert.equal(hasLegacyReference(file), false)
  }
  assert.ok(hasLegacyReference('url(/oracle-v2/' + '${pose}.png)'))
  assert.ok(hasLegacyReference('src="sealed-letter.png"'))
})

test('unknown sources or incomplete inventories never omit files', async () => {
  assert.deepEqual(await planMobileOmissions('.', {sourceSha:'a'.repeat(40), files:{}}), [])
  assert.deepEqual(await planMobileOmissions('.', {sourceSha:ONLINE_SOURCE_SHA, files:{}}), [])
})

const config={
  "VITE_SUPABASE_URL": "https://zzzzzzzzzzzzzzzzzzzz.supabase.co",
  "VITE_SUPABASE_ANON_KEY": "sb_publishable_trainoracle_candidate_fixture_only",
  "VITE_ACCOUNT_PUBLIC_ENABLED": "true",
  "VITE_KILL_ACCOUNT": "false",
  "VITE_ACCOUNT_STORAGE_PRIVACY_RELEASE_APPROVED": "true",
  "VITE_ACCOUNT_STORAGE_PRIVACY_MIGRATION": "0058_storage_withdrawal_erasure",
  "VITE_PASSWORD_AUTH_ENABLED": "true",
  "VITE_PASSWORD_AUTH_OPERATIONS_APPROVED": "true",
  "VITE_KILL_PASSWORD_AUTH": "false",
  "VITE_FEATURE_ACCOUNT_JOURNAL": "true",
  "VITE_KILL_ACCOUNT_JOURNAL": "false",
  "VITE_FEATURE_GARMIN_INTEGRATION": "true",
  "VITE_KILL_GARMIN_INTEGRATION": "false",
  "VITE_FEATURE_COROS_MCP": "true",
  "VITE_KILL_COROS_MCP": "false"
}
const bootstrap='WorkoutViewer trainoracle:oauth-resume'
test('integrated build requires explicit account, OAuth and local-only UI',()=>{
  const environment=onlineEnvironmentOverrides(config)
  const receipt={accountMode:'online-oauth',sourceSha:ONLINE_SOURCE_SHA,environment}
  validateDeviceReceipt(receipt,bootstrap)
  assert.throws(()=>onlineEnvironmentOverrides({...config,VITE_KILL_COROS_MCP:'true'}))
  assert.throws(()=>validateDeviceReceipt({...receipt,sourceSha:'none'},bootstrap))
  assert.throws(()=>validateDeviceReceipt({...receipt,environment:{...environment,VITE_FEATURE_COROS_MCP:'false'}},bootstrap))
  assert.throws(()=>validateDeviceReceipt(receipt,bootstrap+' readRunningWorkouts'))
  assert.throws(()=>validateDeviceReceipt(receipt,'WorkoutViewer'))
})
test('native sample readers stay outside the WebView',async()=>{
  for (const ext of ['swift','kt']) {
    const src=await readFile(new URL('../native-templates/integrated/WorkoutViewer.'+ext,import.meta.url),'utf8')
    assert.match(src,/call\.resolve\(\)/)
    if (ext==='swift') assert.match(src,/pluginMethods: \[CAPPluginMethod\] = /)
    assert.match(src,/allowSelection/)
    assert.deepEqual(src.match(/call\.resolve\([^)]+\)/g),['call.resolve(summary)'])
    assert.doesNotMatch(src,/URLSession|fetch\(|notifyListeners|evaluateJavaScript|insertRecords|requestWrite|sendBroadcast/)
  }
})
test('only a real tap on the visible local app opens the native sheet',async()=>{
  let button, region, mount=0, launches=0
  const parent={querySelector:s=>s==='.coros-panel'?{before:r=>{region=r; mount++}}:region,querySelectorAll:()=>[]}
  const document={visibilityState:'visible',body:{},createElement:tag=>{
    const el={dataset:{},setAttribute(){},append(){},addEventListener(type,handler){this[type]=handler}}
    if(tag==='button') button=el
    return el
  },querySelectorAll:()=>[parent]}
  const env={document,location:{protocol:'https:',hostname:'trainoracle.io'},addEventListener(){},MutationObserver:class {constructor(fn){this.observe=fn}}}
  env.top=env
  const viewer={async present(){launches++}}
  installWorkoutViewer(env,'android',viewer)
  assert.equal(mount,0)
  env.location.hostname='localhost'
  installWorkoutViewer(env,'ios',viewer)
  assert.equal(mount,0)
  installWorkoutViewer(env,'android',viewer)
  assert.equal(mount,1)
  await button.click({isTrusted:false})
  document.visibilityState='hidden'
  await button.click({isTrusted:true})
  assert.equal(launches,0)
  document.visibilityState='visible'
  await button.click({isTrusted:true})
  assert.equal(launches,1)
})

test('store upload waits for both release compilers and refuses PR credentials',async()=>{
  const text=await readFile(new URL('../.github/workflows/integrated.yml',import.meta.url),'utf8')
  const parts=text.split(/\r?\n  internal:\r?\n/)
  assert.equal(parts.length,2)
  assert.doesNotMatch(parts[0],/secrets\.|scripts\/health-testflight/)
  assert.match(parts[1],/needs: \[web, android, ios\]/)
  assert.match(parts[1],/workflow_dispatch.*hojune0330\/TRAINORACLE-MOBILE.*refs\/heads\/main.*inputs.testflight/)
  assert.doesNotMatch(parts[1],/candidate_fixture_only|assign_health_4/)
  assert.match(parts[1],/INTEGRATED_BUILD:/)
})
