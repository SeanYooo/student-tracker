// Run: npm run check   Builds, then fails if the built files in the repository were not the ones the source gives,
// or if the version differs between the manifest, versions.json, package.json, its lockfile and the changelog.
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const root = path.join(__dirname, '..', '..'), rd = (p) => fs.readFileSync(path.join(root, p), 'utf8'), out = ['main.js', 'styles.css', 'manifest.json'].map((f) => `vault/.obsidian/plugins/student-tracker/${f}`);
const before = out.map(rd), bad = [];
execFileSync('sh', [path.join(root, 'plugin', 'build.sh')], { stdio: 'pipe' });
out.forEach((p, i) => { if (rd(p) !== before[i]) bad.push(`${p} was not built from the current source. Run npm run build and commit it.`); });
const m = JSON.parse(rd('manifest.json')), v = JSON.parse(rd('versions.json')), pkg = JSON.parse(rd('package.json'));
if (v[m.version] !== m.minAppVersion) bad.push(`versions.json has no ${m.version} for Obsidian ${m.minAppVersion}.`);
if (pkg.version !== m.version) bad.push(`package.json says ${pkg.version}, manifest.json says ${m.version}.`);
const lock = JSON.parse(rd('package-lock.json'));
if (lock.version !== m.version || lock.packages[''].version !== m.version) bad.push(`package-lock.json does not say ${m.version}. Run npm install --package-lock-only.`);
if (!rd('CHANGELOG.md').includes(`## ${m.version}`)) bad.push(`CHANGELOG.md has no ${m.version}.`);
if (/\brequire\((['"])(?!obsidian\1)/.test(rd('plugin/main.js'))) bad.push('main.js loads something other than obsidian, which breaks on phones.');
if (bad.length) { console.log(bad.join('\n')); process.exit(1); }
console.log(`Build matches the source. Version ${m.version}.`);
