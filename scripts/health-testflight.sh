#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ "$BUNDLE_ID" == "io.trainoracle.app" && "$TEAM_ID" == "UYF9SW46K7" ]]
[[ "$ASC_KEY_ID" =~ ^[A-Za-z0-9]+$ && -n "$ASC_ISSUER_ID" && -n "$ASC_KEY_P8_BASE64" ]]
work="$(mktemp -d "$RUNNER_TEMP/health-store.XXXXXX")"
export KEY_FILE="$work/asc.p8"
trap 'rm -f "$KEY_FILE"' EXIT
node --input-type=module <<'NODE'
import { writeFileSync, readFileSync } from 'node:fs'
import { createPrivateKey } from 'node:crypto'
import assert from 'node:assert/strict'
const json = path => JSON.parse(readFileSync(path, 'utf8'))
const r = json('release-config.json')
const m = json('output/native-health-candidate-ios.json')
assert.equal(r.appId,process.env.BUNDLE_ID)
assert.equal(r.versionCode,4)
assert.equal(r.versionName,'1.0.0')
assert.equal(m.sourceSha,r.sourceSha)
assert.equal(m.platform,'ios')
assert.equal(m.healthInvocationEnabled,true)
assert.equal(m.healthInvocationScope,'OFFLINE_READONLY_PREVIEW_ONLY')
assert.equal(m.accountMode,'off')
const raw = process.env.ASC_KEY_P8_BASE64.trim()
const key = createPrivateKey(raw.startsWith('-----BEGIN') ? raw : Buffer.from(raw,'base64'))
writeFileSync(process.env.KEY_FILE,key.export({type:'pkcs8',format:'pem'}),{flag:'wx',mode:0o600})
NODE
unset ASC_KEY_P8_BASE64
node scripts/health-store-status.mjs before
plist=ios/App/App/Info.plist
/usr/libexec/PlistBuddy -c 'Set :CFBundleVersion 4' "$plist"
/usr/libexec/PlistBuddy -c 'Set :ITSAppUsesNonExemptEncryption false' "$plist" 2>/dev/null || /usr/libexec/PlistBuddy -c 'Add :ITSAppUsesNonExemptEncryption bool false' "$plist"
auth=(-allowProvisioningUpdates -authenticationKeyPath "$KEY_FILE" -authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "$ASC_ISSUER_ID")
archive="$work/App.xcarchive"
xcodebuild -version
# Archive locally without registering test devices. Only the App Store Connect
# export can request Apple provisioning and apply the distribution signature.
xcodebuild archive -quiet -project ios/App/App.xcodeproj -scheme App -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$archive" DEVELOPMENT_TEAM="$TEAM_ID" \
  CODE_SIGN_IDENTITY=- AD_HOC_CODE_SIGNING_ALLOWED=YES CODE_SIGN_STYLE=Automatic
app="$archive/Products/Applications/App.app"
codesign --verify --strict "$app"
codesign -d --entitlements - "$app" > "$work/entitlements.plist"
python3 - "$app/Info.plist" "$work/entitlements.plist" <<'PY'
import os,sys,plistlib
info,ent = [plistlib.load(open(path,'rb')) for path in sys.argv[1:]]
assert info['CFBundleIdentifier']==os.environ['BUNDLE_ID']
assert info['CFBundleShortVersionString']=='1.0.0' and str(info['CFBundleVersion'])=='4'
assert info['NSHealthShareUsageDescription'] and info['NSHealthUpdateUsageDescription']
assert ent['com.apple.developer.healthkit'] is True
if 'com.apple.developer.team-identifier' in ent:
    assert ent['com.apple.developer.team-identifier']==os.environ['TEAM_ID']
assert info['ITSAppUsesNonExemptEncryption'] is False
print('Verified local HealthKit archive 1.0.0 (4), distribution signing pending')
PY
cat > "$work/options.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>method</key><string>app-store-connect</string>
<key>destination</key><string>upload</string>
<key>signingStyle</key><string>automatic</string>
<key>teamID</key><string>$TEAM_ID</string>
<key>manageAppVersionAndBuildNumber</key><false/>
<key>uploadSymbols</key><true/>
</dict></plist>
PLIST
xcodebuild -exportArchive -archivePath "$archive" -exportPath "$work/export" \
  -exportOptionsPlist "$work/options.plist" "${auth[@]}"
node scripts/health-store-status.mjs after
