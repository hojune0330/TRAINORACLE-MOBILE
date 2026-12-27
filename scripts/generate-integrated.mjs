// Build on the verified, fresh OAuth project. Device results remain in native UI.
import { readFile, writeFile, realpath, lstat } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import plist from 'plist'
import xcode from 'xcode'
import { generateNative, configureXcode } from './generate-native.mjs'
import { readOnlyHealthResources } from './configure-android-health.mjs'
import { configureHealthXcode, HEALTH_ENTITLEMENTS_PATH, HEALTH_SOURCE } from './configure-health.mjs'
import { parseAgpVersion } from './generate-health-candidate.mjs'
import { ONLINE_SOURCE_SHA, verifyOutput, WRAPPER_ROOT } from './prepare-web.mjs'
import { storeBuildNumber } from './store-config.mjs'

const read = name => readFile(resolve(WRAPPER_ROOT,name),'utf8')
const json = async name => JSON.parse(await read(name))
function addAfter(text, marker, extra) {
  assert.equal(text.split(marker).length,2, 'Missing or duplicate native registration point')
  return text.replace(marker,marker+'\n        '+extra)
}

export function validateDeviceReceipt(receipt, bootstrap) {
  assert.equal(receipt.accountMode,'online-oauth')
  assert.equal(receipt.sourceSha,ONLINE_SOURCE_SHA)
  assert.equal(receipt.environment.VITE_PASSWORD_AUTH_ENABLED,'true')
  assert.equal(receipt.environment.VITE_FEATURE_GARMIN_INTEGRATION,'true')
  assert.equal(receipt.environment.VITE_FEATURE_COROS_MCP,'true')
  assert.equal(receipt.environment.VITE_KILL_COROS_MCP,'false')
  assert.ok(bootstrap.includes('WorkoutViewer') && bootstrap.includes('trainoracle:oauth-resume'))
  assert.doesNotMatch(bootstrap,/NativeHealthPlugin|readRunningWorkouts|readRecentRunningSessions/)
}

export async function generateIntegrated(platform, build) {
  assert.ok(['ios','android'].includes(platform))
  const release = await json('release-config.json')
  const version = storeBuildNumber(build,release.versionCode)
  const www = resolve(WRAPPER_ROOT,'www')
  const receipt=await verifyOutput(www,ONLINE_SOURCE_SHA,'online-oauth')
  validateDeviceReceipt(receipt,await read('www/native/bootstrap.js'))
  const meta = await generateNative({platform,onlineOAuth:true,storeBuild:build})
  assert.equal(meta.versionCode,version)
  assert.equal(meta.sourceSha,ONLINE_SOURCE_SHA)
  assert.equal(meta.packageId,'io.trainoracle.app')
  release.versionCode=version
  const root=resolve(WRAPPER_ROOT,platform)
  assert.equal(await realpath(root),root)
  const get = rel => read(platform+'/'+rel)
  const put = async (rel,content,create=false) => {
    const path=resolve(root,rel)
    assert.ok(path.startsWith(root+'/'))
    if (!create) {
      assert.equal(await realpath(path),path)
      assert.ok((await lstat(path)).isFile())
    }
    await writeFile(path,content,{flag:create?'wx':'w'})
  }
  if(platform==='ios'){
    const app='App/App/'
    const info=plist.parse(await get(app+'Info.plist'))
    assert.equal(info.CFBundleURLTypes[0].CFBundleURLSchemes[0],release.appId)
    assert.equal(info.CFBundleVersion,build)
    assert.ok(!info.NSHealthShareUsageDescription && !info.TrainOracleHealthOfflineConsumerIntegrated)
    info.NSHealthShareUsageDescription='최근 30일 달리기를 보여 주고, 직접 선택하고 동의한 운동의 날짜, 종류, 시간과 거리를 계정 일지에 저장합니다.'
    info.NSHealthUpdateUsageDescription='운동을 읽기만 하며 Apple 건강에 기록을 쓰지 않습니다.'
    const bridge=app+'NativeBridgeViewController.swift'
    const registered=addAfter(await get(bridge),'bridge?.registerPluginInstance(NativeDocumentsPlugin())','bridge?.registerPluginInstance(WorkoutViewerPlugin())')
    const pbx='App/App.xcodeproj/project.pbxproj'
    const project=xcode.project(resolve(root,pbx))
    project.parseSync()
    configureXcode(project,release,[HEALTH_SOURCE],[])
    configureHealthXcode(project,{enabled:true})
    await put(app+HEALTH_SOURCE,await read('native-templates/integrated/WorkoutViewer.swift'),true)
    await put('App/'+HEALTH_ENTITLEMENTS_PATH,plist.build({'com.apple.developer.healthkit':true}),true)
    await put(bridge,registered)
    await put(app+'Info.plist',plist.build(info))
    await put(pbx,project.writeSync())
  } else {
    const java='app/src/main/java/io/trainoracle/app/'
    const main=java+'MainActivity.java'
    const xml='app/src/main/AndroidManifest.xml'
    const manifest=await get(xml)
    assert.match(manifest,/android:scheme="io.trainoracle.app" android:host="oauth" android:path="\/return"/)
    assert.match(manifest,/android:allowBackup="false"/)
    assert.doesNotMatch(manifest,/android.permission.health\.|<queries\b|usesCleartextTraffic="true"/)
    const rootGradle=await get('build.gradle')
    const agpVersion=parseAgpVersion(rootGradle)
    const plan=readOnlyHealthResources({rootGradle,agpVersion,appGradle:await get('app/build.gradle'),manifest})
    assert.equal(plan.xml.split('</application>').length,2)
    const target=plan.xml.replace('</application>', '<activity android:name=".WorkoutListActivity" android:exported="false" />\n  </application>')
    const registered=addAfter(await get(main),'registerPlugin(NativeDocumentsPlugin.class);','registerPlugin(WorkoutViewerPlugin.class);')
    await put(java+'WorkoutViewer.kt',await read('native-templates/integrated/WorkoutViewer.kt'),true)
    await put('build.gradle',plan.root)
    await put('app/build.gradle',plan.app)
    await put(xml,target)
    await put(main,registered)
  }
  await verifyOutput(www,ONLINE_SOURCE_SHA,'online-oauth')
  await writeFile(resolve(WRAPPER_ROOT,'output','integrated-'+platform+'.json'),JSON.stringify({
    ...meta,accountMode:'online-oauth',deviceUI:'local-read-only',coros:'manual',garmin:'online'
  })+'\n',{flag:'wx'})
}

if (process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href)
  await generateIntegrated(process.argv[2],process.argv[3])
