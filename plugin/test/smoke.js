// Run: node plugin/test/smoke.js   (after sh plugin/build.sh)
// Loads the built plugin against a small in-memory stand-in for Obsidian, then:
//   1. draws every page section in an empty vault, checking each says something,
//   2. loads the sample data through the real loader and draws every section again,
//   3. repeats for each grading preset, and removes the sample data at the end.
// Nothing here touches a real vault.
'use strict';
const fs = require('fs'), path = require('path'), Module = require('module');
const stub = require('./obsidian-stub');
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, ...rest) { return req === 'obsidian' ? path.join(__dirname, 'obsidian-stub.js') : origResolve.call(this, req, ...rest); };

global.window = { localStorage: stub.storage, setTimeout: (f) => { f(); return 0; }, clearTimeout() {}, setInterval() { return 0; }, requestAnimationFrame() {} };
global.document = { activeElement: null, body: new stub.El('body'), querySelectorAll: () => [] };
global.createDiv = (o) => new stub.El('div', o);
global.createFragment = (fn) => { const f = new stub.El('fragment'); fn(f); return f; };

const file = path.join(__dirname, '..', 'main.js');
const src = fs.readFileSync(file, 'utf8') + '\n;module.exports.__t = { RENDER, loadSample, clearSample, sampleFiles, normalizeSettings, setCFG: (s) => { CFG = s; FMT_CACHE.clear(); }, getCFG: () => CFG };';
const m = new Module(file); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file)); m._compile(src, file);
const Plugin = m.exports, T = m.exports.__t;

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log('FAIL', name, extra || ''); } };

const SECTIONS = ['header', 'home', 'month', 'acad-trend', 'acad-manager', 'acad-overview', 'acad-strip', 'course-ledger', 'taskboard', 'todos', 'review',
  'wallet', 'finance-checks', 'finance-home', 'accounts', 'budget', 'txn-history', 'report-summary', 'category-trend', 'cashflow', 'cashflow-chart', 'bills', 'goals'];
async function drawAll(plugin, label, expectText) {
  for (const kind of SECTIONS) {
    const el = new stub.El('div');
    let err = null;
    try { T.RENDER[kind](el, plugin, plugin.result, {}, { sourcePath: 'Home.md' }); } catch (e) { err = e; }
    ok(`${label}: ${kind} draws`, !err, err && (err.stack || '').split('\n').slice(0, 3).join(' | '));
    if (!err && expectText.includes(kind)) ok(`${label}: ${kind} says something`, el.text().trim().length > 0, '(empty)');
  }
}

(async () => {
  const presets = ['gpa4', 'gwa', 'percentage', 'qpi'];
  for (const preset of presets) {
    const vault = new stub.Vault();
    const plugin = new Plugin(); stub.attach(plugin, vault);
    await plugin.onload();
    const cfg = T.normalizeSettings({ gradingPreset: preset, grading: JSON.parse(JSON.stringify(require(path.join(__dirname, '..', 'src', 'core.js')).GRADING_PRESETS[preset])), currency: 'EUR', locale: 'en-GB', onboarded: true });
    plugin.hqData = cfg; T.setCFG(cfg);
    plugin.share.state = 'ok'; // the settings note has its own test: test_shared.js
    await plugin.recompute();
    // Every empty screen should say what to do next
    await drawAll(plugin, `${preset} empty`, ['acad-manager', 'taskboard', 'accounts', 'budget', 'txn-history', 'report-summary', 'bills', 'goals', 'finance-checks', 'home']);
    await T.loadSample(plugin);
    await plugin.recompute();
    const R = plugin.records;
    ok(`${preset}: sample loaded`, R.courses.length === 6 && R.terms.length === 2 && R.tasks.length > 10 && R.transactions.length > 10 && R.accounts.length === 3, JSON.stringify(Object.fromEntries(Object.entries(R).map(([k, v]) => [k, v.length]))));
    ok(`${preset}: every sample note is marked`, T.sampleFiles(plugin).length === vault.files().filter((f) => f.path.includes('/Data/')).length);
    const term = plugin.result.terms[0];
    ok(`${preset}: sample term has an average`, term && term.average !== null, JSON.stringify(term));
    await drawAll(plugin, `${preset} sample`, SECTIONS.filter((k) => !['todos', 'review', 'finance-checks', 'acad-trend'].includes(k)));
    // Remove sample data: only notes marked sample go
    vault.add('Finance/Data/Accounts/Mine.md', { account: 'Mine', kind: 'Liquid', starting_balance: 5 });
    T.clearSample(plugin);
    await stub.lastConfirm.run();
    ok(`${preset}: sample removed, own note kept`, T.sampleFiles(plugin).length === 0 && vault.files().some((f) => f.path.endsWith('Mine.md')));
  }
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
