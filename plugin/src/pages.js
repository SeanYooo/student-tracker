// Run by build.sh: prints the starter vault's pages as one constant, so an install from the
// directory can create them. vault/ stays the only place they are edited.
'use strict';
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', '..', 'vault');
const out = {};
(function walk(dir) {
  for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (e.name.startsWith('.')) continue;
    const p = dir ? `${dir}/${e.name}` : e.name;
    if (e.isDirectory()) { walk(p); continue; }
    // Records and exports are the user's own, never pages
    if (/\/Data\/[^/]+\//.test(p) || p.startsWith('System/') || !/\.(md|base)$/.test(p)) continue;
    out[p] = fs.readFileSync(path.join(root, p), 'utf8');
  }
})('');
if (!out['Home.md'] || Object.keys(out).length < 20) { console.error('pages missing from vault/'); process.exit(1); }
console.log(`const PAGES = ${JSON.stringify(out, null, 1)};`);
