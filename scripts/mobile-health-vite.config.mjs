// This optional wrapper extends the pinned app's Vite config. It modifies the
// in-memory entry only, so React and the native UI share precisely one journal
// implementation, event bus and account boundary. No second bundle/store/global.
import { resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const normalized = path => path.replaceAll('\\', '/');
export function nativeHealthJournalPlugin(appRoot, installerPath) {
  const main = normalized(resolve(appRoot, 'src/main.tsx'));
  let injected = false;
  return {
    name: 'trainoracle-offline-native-journal',
    apply: 'build',
    enforce: 'pre',
    transform(code, id) {
      if (normalized(id) !== main) return;
      injected = true;
      return code + '\nimport { installNativeJournal } from ' + JSON.stringify(normalized(installerPath)) + ';\n'
        + 'import { loadEntriesForPlanSafety, saveEntry } from "./domain/journal-store";\n'
        + 'import { updateEntryPreservingMemo } from "./domain/journal-update";\n'
        + 'void installNativeJournal(window, {entries: () => { const snapshot = loadEntriesForPlanSafety(); if (snapshot.status !== "complete") throw Error("JOURNAL_UNAVAILABLE"); return snapshot.entries; }, save: saveEntry, update: updateEntryPreservingMemo});\n';
    },
    generateBundle() { if (!injected) throw Error('Pinned native journal entry not found'); },
  };
}
export default async function config(env) {
  const appRoot = process.cwd();
  const vite = await import(pathToFileURL(createRequire(join(appRoot, 'package.json')).resolve('vite')).href);
  const base = await vite.loadConfigFromFile(env, join(appRoot, 'vite.config.ts'), appRoot);
  if (!base?.config) throw Error('Pinned Vite config unavailable');
  return vite.mergeConfig(base.config, {plugins: [nativeHealthJournalPlugin(appRoot, fileURLToPath(new URL('../web-adapter/install-native-journal.js', import.meta.url)))]});
}
