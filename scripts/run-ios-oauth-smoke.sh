#!/usr/bin/env bash
set -euo pipefail

device=${1:?iOS simulator UDID required}
app=io.trainoracle.app.debug
wake='io.trainoracle.app://oauth/return'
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
  node --input-type=module - "$probe/native-oauth-probe.json" "$phase" "$running_pid" <<'NODE'
import { writeSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { setTimeout } from 'node:timers/promises';
const [, , path, phase, expectedPid] = process.argv;
const warm = phase === 'warm';
const deadline = Date.now() + 90000;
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

printf '%s\n' 'Opening OAuth return on the stopped simulator app.'
xcrun simctl openurl "$device" "$wake"
wait_for_receipt cold | tee output/native-ios-oauth-cold.json
cold_pid=$(node -p "require('./output/native-ios-oauth-cold.json').processIdentifier")

printf '%s\n' 'Opening the same URL again after the WebView reported cold receipt readiness.'
xcrun simctl openurl "$device" "$wake"
wait_for_receipt warm "$cold_pid" | tee output/native-ios-oauth-warm.json
cp www/trainoracle-mobile-receipt.json output/web-build-receipt.json
xcrun simctl io "$device" screenshot output/trainoracle-ios-actual.png
