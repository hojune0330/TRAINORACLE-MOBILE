import { readFile, writeFile, mkdir, copyFile, unlink, stat } from 'node:fs/promises';
import { checkPackageSize, checkReleaseBudget, isReleasePackaging, planMobileOmissions } from './mobile-asset-budget.mjs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { prepareWeb, prepareOutput, verifyOutput, outputInventory, RECEIPT_FILE, SOURCE_SHA, ONLINE_SOURCE_SHA } from './prepare-web.mjs';
import { ONLINE_OAUTH, onlineEnvironmentOverrides } from './online-oauth-config.mjs';
import { parseOfflineHealthBuildArgs, createOfflineHealthBuildConfig } from './offline-health-config.mjs';
const root=dirname(dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);
const onlineOAuth = args.at(-1) === '--online-oauth';
const buildOptions = parseOfflineHealthBuildArgs(onlineOAuth ? args.slice(0, -1) : args);
if (onlineOAuth && buildOptions.offlineHealthPreview) throw Error('Online OAuth and offline health preview are separate builds');
const sourceSha = onlineOAuth ? ONLINE_SOURCE_SHA : SOURCE_SHA;
const accountMode = onlineOAuth ? ONLINE_OAUTH : 'off';
const onlineEnvironment = onlineOAuth ? onlineEnvironmentOverrides(process.env) : undefined;
const config=JSON.parse(await readFile(join(root,'release-config.json'),'utf8'));
if(config.sourceSha!==SOURCE_SHA || config.storeUploadEnabled!==false || config.signingConfigured!==false) throw Error('Candidate-only release configuration required');
const www=join(root,'www');
await mkdir(www,{recursive:true});
const receipt=await prepareWeb({sourceRoot:resolve(buildOptions.source),outputDir:www,sourceSha,nativeHealthJournal:buildOptions.offlineHealthPreview,accountMode});
await mkdir(join(www,'native'),{recursive:true});
const viewer = onlineOAuth && process.env.TRAINORACLE_DEVICE_VIEWER === 'local-read-only';
await build({entryPoints:[join(root,'web-adapter/bootstrap.js')],outfile:join(www,'native/bootstrap.js'),bundle:true,format:'iife',platform:'browser',target:['safari16','chrome120'],minify:true,sourcemap:false,legalComments:'eof',define:{__TRAINORACLE_ONLINE_OAUTH__:JSON.stringify(onlineOAuth),__TRAINORACLE_WORKOUT_VIEWER__:JSON.stringify(viewer)}});
if (!onlineOAuth) {
 const healthPreviewConfig = createOfflineHealthBuildConfig({enabled:buildOptions.offlineHealthPreview,accountMode:config.accountMode,sourceSha:SOURCE_SHA});
 await writeFile(join(www,'native/health-preview-config.json'),JSON.stringify(healthPreviewConfig));
}
let html=await readFile(join(www,'index.html'),'utf8');
const entry=/<script\b[^>]*\btype\s*=\s*["']module["'][^>]*>/i;
if(!entry.test(html)||html.includes('native/bootstrap.js'))throw Error('Expected exactly one untouched app entry and no previous bootstrap');
html=html.replace(entry,tag=>'<script src="native/bootstrap.js"></script>\n'+tag);
await writeFile(join(www,'index.html'),html);
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const nativeNotices=[];
for(const pkg of ['core','android','ios','app']){
 const license=await readFile(join(root,'node_modules/@capacitor',pkg,'LICENSE'),'utf8');
 nativeNotices.push(`<h3>@capacitor/${pkg}</h3><pre>${escape(license)}</pre>`);
}
const noticePath=join(www,'legal/third-party-notices.html');
let notices=await readFile(noticePath,'utf8');
if(!/<\/body\s*>/i.test(notices))throw Error('Existing notices document must be preserved');
notices=notices.replace(/<\/body\s*>/i,`<section id="mobile-native-notices"><h2>모바일 앱 런타임 고지</h2>${nativeNotices.join('\n')}</section></body>`);
await writeFile(noticePath,notices);
await copyFile(join(root,'native-templates/THIRD_PARTY_NOTICES.md'),join(www,'legal/mobile-native-notices.md'));
// Only generated files in this run's initially empty www. Rebuild the hash
// inventory below after the adapter, notices and asset selection are final.
const releasePackaging = isReleasePackaging(viewer, process.env.GITHUB_EVENT_NAME, process.env.TRAINORACLE_RELEASE_PACKAGE);
let omit = [];
if (viewer) {
  const files = await outputInventory(www, receipt.publicKeySha256);
  omit = await planMobileOmissions(www, {sourceSha, files});
  if (releasePackaging) checkReleaseBudget(files, omit, receipt, RECEIPT_FILE);
  for (const file of omit) await unlink(join(www, file));
  console.log(JSON.stringify({omittedLegacyAssets:omit.length,bytesSaved:omit.reduce((n,file)=>n+files[file].size,0)}));
}
const finalReceipt=await prepareOutput(www,{sourceSha,sourceBefore:receipt.sourceTree.before,sourceAfter:receipt.sourceTree.after,accountMode,onlineEnvironment});
await verifyOutput(www,sourceSha,accountMode);
if (releasePackaging) {
  const count = omit.filter(file => !Object.hasOwn(finalReceipt.files, file)).length;
  const receiptBytes = (await stat(join(www, RECEIPT_FILE))).size;
  const bytes = checkPackageSize(finalReceipt.files, RECEIPT_FILE, receiptBytes, count);
  console.log(JSON.stringify({releasePackageBytes:bytes}));
}
console.log(JSON.stringify({sourceSha:finalReceipt.sourceSha,scope:finalReceipt.verificationScope,sourceUnchanged:finalReceipt.sourceUnchanged,accountMode:finalReceipt.accountMode,files:Object.keys(finalReceipt.files).length,storeUploadEnabled:false}));
