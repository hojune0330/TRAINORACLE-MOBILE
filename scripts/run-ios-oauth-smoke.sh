#!/usr/bin/env bash
set -euo pipefail

device=${1:?iOS simulator UDID required}
app=io.trainoracle.app.debug
wake='io.trainoracle.app://oauth/return'
derived="${RUNNER_TEMP:?CI temporary directory required}/trainoracle-oauth-ui"
destination="platform=iOS Simulator,id=$device"
selector=NativeJSONSaveUITests/NativeOAuthReturnUITests/testApproveTrainOracleSystemOpenPrompt
xcodebuild -project native-ui-tests/ios/NativeJSONSaveHarness.xcodeproj -scheme NativeJSONSaveHarness \
  -configuration Debug -sdk iphonesimulator -destination "$destination" -derivedDataPath "$derived" \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO ONLY_ACTIVE_ARCH=YES build-for-testing \
  > output/ios-oauth-harness-build.log 2>&1 || { tail -n 80 output/ios-oauth-harness-build.log; exit 1; }
shopt -s nullglob
runs=("$derived/Build/Products/"*.xctestrun)
test "${#runs[@]}" -eq 1

data=$(xcrun simctl get_app_container "$device" "$app" data)
probe="$data/Library/Caches/TrainOracleNativeCI"
mkdir -p "$probe"
xcrun simctl terminate "$device" "$app" 2>/dev/null || true
rm -f "$probe/native-oauth-probe.json"
printf '%s\n' '{"phase":"oauth"}' > "$probe/native-probe-request.json"
trap 'rm -f "$probe/native-probe-request.json"' EXIT

wait_for_receipt() {
  local phase=$1
  local running_pid=${2:-0}
  local timeout=${3:-90}
  node --input-type=module - "$probe/native-oauth-probe.json" "$phase" "$running_pid" "$timeout" <<'NODE'
import { writeSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { setTimeout } from 'node:timers/promises';
const [, , path, phase, expectedPid, timeout] = process.argv;
const warm = phase === 'warm';
const deadline = Date.now() + Number(timeout) * 1000;
while (Date.now() < deadline) {
  let receipt;
  try {
    receipt = JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (receipt?.schemaVersion === 1 &&
      receipt.coldLaunchURLObserved === true && receipt.coldResumeObserved === true &&
      receipt.warmAppURLOpenObserved === warm && receipt.warmResumeObserved === warm &&
      Number.isSafeInteger(receipt.processIdentifier) && receipt.processIdentifier > 0) {
    if (warm && receipt.processIdentifier !== Number(expectedPid)) {
      throw new Error('The warm OAuth URL was observed in another app process');
    }
    writeSync(1, JSON.stringify(receipt) + '\n');
    process.exit(0);
  }
  await setTimeout(500);
}
throw new Error('Timed out waiting for the ' + phase + ' Capacitor OAuth receipt');
NODE
}

confirm_system_open_if_needed() {
  local phase=$1
  local running_pid=${2:-0}
  if wait_for_receipt "$phase" "$running_pid" 4 >/dev/null 2>&1; then
    return
  fi
  xcodebuild test-without-building -xctestrun "${runs[0]}" -destination "$destination" \
    -parallel-testing-enabled NO -maximum-concurrent-test-simulator-destinations 1 \
    -resultBundlePath "output/ios-oauth-${phase}-confirmation.xcresult" -only-testing:"$selector" \
    CODE_SIGNING_ALLOWED=NO > "output/ios-oauth-${phase}-confirmation.log" 2>&1 ||
    { tail -n 80 "output/ios-oauth-${phase}-confirmation.log"; return 1; }
}

printf '%s\n' 'Opening OAuth return on the stopped simulator app.'
xcrun simctl openurl "$device" "$wake"
confirm_system_open_if_needed cold
wait_for_receipt cold | tee output/native-ios-oauth-cold.json
cold_pid=$(node -p "require('./output/native-ios-oauth-cold.json').processIdentifier")

printf '%s\n' 'Opening the same URL again after the WebView reported cold receipt readiness.'
xcrun simctl openurl "$device" "$wake"
confirm_system_open_if_needed warm "$cold_pid"
wait_for_receipt warm "$cold_pid" | tee output/native-ios-oauth-warm.json
cp www/trainoracle-mobile-receipt.json output/web-build-receipt.json
xcrun simctl io "$device" screenshot output/trainoracle-ios-actual.png
