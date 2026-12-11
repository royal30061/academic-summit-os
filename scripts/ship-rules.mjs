/* What goes inside the APK. prepare-web.mjs and tests/ship.test.js both use this one list. */
export const EXCLUDED_DIRS = new Set(['.git', '.github', 'node_modules', 'android', 'www', '_archive', 'sql', 'scripts', 'downloads', 'docs', 'tests', 'tools', 'native']);
const EXCLUDED_FILES = [/\.bak$/i, /\.zip$/i, /\.apk$/i, /\.test\.js$/i, /\.(md|sh|py|sql|yml|yaml|mjs|pin)$/i, /^README/i, /^package(-lock)?\.json$/i, /^capacitor\.config\./i];
export function shouldShip(name, isDir) {
  if (name.startsWith('.')) return false;
  if (EXCLUDED_DIRS.has(name)) return false;
  if (/^academic-summit-upgrade/i.test(name)) return false;     // internal upgrade trees and zips
  if (!isDir && EXCLUDED_FILES.some(function (r) { return r.test(name); })) return false;
  return true;
}
