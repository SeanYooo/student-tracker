// Run: node plugin/test/test_shared.js   (after sh plugin/build.sh)
// Can the shared settings note, a second device or a sync accident ever change or blank a stored grade?
// Two copies of the built plugin share one in-memory vault. Every record is made up.
'use strict';
const fs = require('fs'), path = require('path'), Module = require('module');
const stub = require('./obsidian-stub');
const orig = Module._resolveFilename;
Module._resolveFilename = function (r, ...a) { return r === 'obsidian' ? path.join(__dirname, 'obsidian-stub.js') : orig.call(this, r, ...a); };
global.window = { localStorage: stub.storage, setTimeout: (f) => { f(); return 0; }, clearTimeout() {}, setInterval() { return 0; }, requestAnimationFrame() {} };
global.document = { activeElement: null, body: new stub.El('body'), querySelectorAll: () => [] };
global.createDiv = (o) => new stub.El('div', o); global.createFragment = (fn) => { const f = new stub.El('f'); fn(f); return f; };
const C = require('../src/core.js');
const file = path.join(__dirname, '..', 'main.js');
const src = fs.readFileSync(file, 'utf8') + '\n;module.exports.__t = { RENDER, HQBlock, PAGES, DB, loadSample, SetupModal, normalizeSettings, shareStart, shareChanged, shareSave, shareBanner, shareBlind, SHARED_PATH, planPages, createPages, pagePath, setCFG: (s) => { CFG = s; }, getCFG: () => CFG };';
// Each device gets its own copy of the plugin, with its own settings in memory
function load() { const m = new Module(file); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file)); m._compile(src, file); return m.exports; }
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) pass++; else { fail++; console.log('FAIL', n, x === undefined ? '' : JSON.stringify(x)); } };
const clone = (o) => JSON.parse(JSON.stringify(o));
const SET = (preset, extra) => Object.assign({ gradingPreset: preset, grading: clone(C.GRADING_PRESETS[preset]), currency: 'PHP', locale: 'en-PH', onboarded: true }, extra);

async function device(vault, disk) {
  const Plugin = load(), p = new Plugin(); stub.attach(p, vault); p.T = Plugin.__t; p.disk = disk ? clone(disk) : null;
  await p.onload(); await start(p); return p;
}
async function start(p) { p.records = p.collect(); await p.T.shareStart(p); await p.recompute(); }
async function restart(p, vault) { return device(vault, p.disk); }
const grades = (v) => JSON.stringify(v.files().filter((f) => /Academics\/Data\/(Courses|Terms|Tasks)/.test(f.path)).map((f) => { const m = v.map.get(f.path).fm; return [f.path, m.final_grade, m.calc_grade, m.grade_points, m.average, m.task_grade]; }));
const note = (v, T) => v.map.get(T.SHARED_PATH);
const setNote = (v, T, fn) => { const x = note(v, T); x.raw = fn(x.raw); };
// A vault as v0.1 left it: records and stored grades, settings only in the first device's plugin data
async function oldVault(preset, extra) {
  const v = new stub.Vault(), a = await device(v, SET(preset, extra));
  a.share.state = 'ok'; await a.T.loadSample(a); await a.recompute(); await a.recompute();
  v.map.delete(a.T.SHARED_PATH); v.writes = [];
  return { v, disk: SET(preset, extra), before: grades(v) };
}

(async () => {
  // ---- the note round-trips every grading system exactly ----
  const T0 = load().__t;
  for (const k of ['gpa4', 'gwa', 'percentage', 'qpi']) {
    const s = T0.normalizeSettings(SET(k, { schoolName: 'Sample "School": #1', submissionTypes: ['Online', 'In person'] }));
    s.grading.scale.forEach((r, i) => { if (i < 3) r.min = 96.5 - i * 4; }); s.grading.honors = [{ name: 'Dean’s list', threshold: 3.35 }, { name: 'Blank', threshold: null }];
    const r = C.settingsFromNote(clone(C.noteFromSettings(s)));
    ok(`${k}: note reads back with no problems`, r.settings && r.checked, r.problems);
    ok(`${k}: grading is identical`, r.settings && C.gradingKey(r.settings) === C.gradingKey(s));
    ok(`${k}: other settings are identical`, r.settings && ['schoolName', 'termPreset', 'termName', 'yearSpans', 'currency', 'locale', 'weekStart', 'datePaste'].every((x) => r.settings[x] === s[x]) && JSON.stringify(r.settings.submissionTypes) === JSON.stringify(s.submissionTypes));
  }
  // ---- anything unclear is refused, never guessed ----
  const good = C.noteFromSettings(T0.normalizeSettings(SET('gwa')));
  const refuse = (n, ch) => { const r = C.settingsFromNote(Object.assign(clone(good), ch)); ok(`refused: ${n}`, r.settings === null && r.problems.length > 0, r); };
  refuse('unknown system', { grading_system: 'gwaa' }); refuse('no system', { grading_system: null }); refuse('broken scale line', { grade_scale: ['1.00 = 1', '1.25 1.25'] });
  refuse('empty scale', { grade_scale: [] }); refuse('one-grade scale', { grade_scale: ['1.00 = 1'] }); refuse('grade listed twice', { grade_scale: ['A = 4', 'a = 3', 'F = 0'] });
  refuse('text for true/false', { higher_is_better: 'nope' }); refuse('decimals', { decimals: 9 }); refuse('blank decimals', { decimals: null }); refuse('newer version', { tracker_settings: 99 }); refuse('no version', { tracker_settings: null });
  refuse('currency', { currency: 'PESOS' }); refuse('region', { region: '!!' }); refuse('no terms', { terms: [] }); refuse('week start', { week_starts_on: 'Someday' });
  for (const x of [null, undefined, 'text', []]) ok('refused: not properties', C.settingsFromNote(x).settings === null);
  ok('hand-edited grading fails its check', C.settingsFromNote(Object.assign(clone(good), { grade_scale: good.grade_scale.slice(1) })).checked === false);
  ok('hand-edited currency still passes the grading check', C.settingsFromNote(Object.assign(clone(good), { currency: 'USD' })).checked === true);

  for (const preset of ['gwa', 'qpi', 'percentage', 'gpa4']) {
    // ---- upgrade: the note appears, no number changes ----
    { const { v, disk, before } = await oldVault(preset);
      const all = JSON.stringify([...v.map].map(([p, x]) => [p, x.fm]));
      const a = await device(v, disk);
      ok(`${preset}: upgrade creates the note`, a.share.state === 'ok' && !!note(v, a.T));
      ok(`${preset}: upgrade writes only the note`, v.writes.length === 1 && v.writes[0] === a.T.SHARED_PATH, v.writes);
      ok(`${preset}: upgrade changes no record`, JSON.stringify([...v.map].filter(([p]) => p !== a.T.SHARED_PATH).map(([p, x]) => [p, x.fm])) === all);
      // second device, never set up: reads the note and changes nothing
      v.writes = []; const b = await device(v, null);
      ok(`${preset}: second device takes the shared scale`, b.share.state === 'ok' && b.T.getCFG().gradingPreset === preset && b.T.getCFG().currency === 'PHP');
      await a.recompute(); await b.recompute(); await a.recompute(); await b.recompute();
      ok(`${preset}: two devices settle with no writes`, v.writes.length === 0 && grades(v) === before, v.writes.slice(0, 3));
    }
    // ---- second device opens first, with no note yet: the original bug ----
    { const { v, before } = await oldVault(preset);
      const b = await device(v, null);
      ok(`${preset}: unset device waits`, b.share.state === 'unknown' && b.T.shareBlind(b), b.share);
      await b.recompute(); await b.recompute();
      ok(`${preset}: unset device writes nothing`, v.writes.length === 0 && grades(v) === before, v.writes);
      const el = new stub.El('div'); new b.T.HQBlock(el, b, 'acad-manager', {}, {}).draw(el);
      ok(`${preset}: unset device shows no guessed grade`, el.text().trim() === '', el.text());
      const h = new stub.El('div'); new b.T.HQBlock(h, b, 'header', { sourcePath: 'Home.md' }, {}).draw(h);
      ok(`${preset}: unset device says why`, /grades are safe/.test(h.text()));
    }
  }
  // ---- second device saved v0.1 defaults by accident (GPA) in a GWA or QPI vault ----
  for (const preset of ['gwa', 'qpi']) for (const onboarded of [true, false]) {
    const { v, before } = await oldVault(preset);
    const b = await device(v, SET('gpa4', { onboarded }));
    ok(`${preset}: wrong GPA settings (onboarded ${onboarded}) are not used`, b.share.state === 'unknown' && v.writes.length === 0 && grades(v) === before, b.share);
  }
  // ---- delete, break and hand-edit the note ----
  for (const act of ['delete', 'empty', 'garbage', 'yaml', 'preset', 'scale row', 'default minimum', 'no front matter']) {
    const { v, disk, before } = await oldVault('gwa', { grading: Object.assign(clone(C.GRADING_PRESETS.gwa), { scale: clone(C.GRADING_PRESETS.gwa.scale).map((r, i) => (i < 9 ? Object.assign(r, { min: 96 - i * 3 }) : r)) }) });
    let a = await device(v, disk); const P = a.T.SHARED_PATH, saved = note(v, a.T).raw;
    ok('fixture has a stored grade', /"[1-5]\.\d\d"/.test(before));
    if (act === 'delete') v.map.delete(P);
    else setNote(v, a.T, (t) => ({ empty: '', garbage: '%%% not a note', yaml: t.replace('grading_system:', 'grading_system'), preset: t.replace('"gwa"', '"gpa4"'), 'scale row': t.replace(/ {2}- "1\.50[^\n]*\n/, ''), 'default minimum': t.replace('from 96', 'from 9'), 'no front matter': t.replace(/^---[\s\S]*?\n---\n/, '') })[act]);
    v.writes = [];
    await a.T.shareChanged(a); await a.recompute();
    ok(`${act}: paused`, !['ok', 'new'].includes(a.share.state), a.share.state);
    ok(`${act}: nothing written`, v.writes.length === 0 && grades(v) === before, v.writes);
    ok(`${act}: figures still use the last working scale`, a.T.getCFG().gradingPreset === 'gwa' && a.T.getCFG().grading.scale.length === 10 && !a.T.shareBlind(a));
    a = await restart(a, v); await a.recompute();
    ok(`${act}: still paused after a restart`, !['ok', 'new'].includes(a.share.state) && v.writes.length === 0 && grades(v) === before, a.share.state);
    const c = await device(v, null);
    ok(`${act}: a new device is safe too`, c.share.state !== 'ok' && v.writes.length === 0 && grades(v) === before, c.share.state);
    // what the "put it back" button does
    await a.saveSettings();
    const strip = (t) => t.replace(/^---[\s\S]*?\n---\n/, (m) => m);
    ok(`${act}: putting it back works`, a.share.state === 'ok' && grades(v) === before && strip(note(v, a.T).raw).startsWith(saved.split('\n---\n')[0]), a.share);
  }
  // ---- text you add to the note is kept ----
  { const { v, disk } = await oldVault('gwa'); const a = await device(v, disk);
    setNote(v, a.T, (t) => t + '\nMy own line\n'); await a.T.shareChanged(a);
    a.T.getCFG().schoolName = 'Sample'; await a.saveSettings();
    ok('own text kept, settings updated', /My own line/.test(note(v, a.T).raw) && /school: "Sample"/.test(note(v, a.T).raw) && (note(v, a.T).raw.match(/^---$/gm) || []).length === 2); }
  // ---- a real change on one device: the other waits until the grades agree, then follows ----
  { const { v, disk } = await oldVault('gwa'); const a = await device(v, disk), b = await device(v, null); await b.recompute();
    const stale = new Map([...v.map].map(([p, x]) => [p, clone(x.fm)]));
    a.T.getCFG().gradingPreset = 'gpa4'; a.T.getCFG().grading = clone(C.GRADING_PRESETS.gpa4); await a.saveSettings(); await a.recompute();
    // sync delivers the note first, with the old grades still in place
    const fresh = new Map([...v.map].map(([p, x]) => [p, x.fm]));
    // give the old grades a value the new scale cannot explain
    for (const [p, x] of v.map) if (p.startsWith('Academics/Data/Courses/')) x.fm = Object.assign(clone(stale.get(p)), { final_grade: '1.25', calc_grade: '1.25', grade_points: 1.25 });
    v.writes = []; const held = grades(v);
    await b.T.shareChanged(b);
    ok('note first, grades later: waits', b.share.state === 'clash' && v.writes.length === 0 && grades(v) === held, b.share);
    for (const [p, x] of v.map) x.fm = fresh.get(p) || x.fm;
    await b.recompute(); await b.recompute();
    ok('grades arrive: follows by itself', b.share.state === 'ok' && b.T.getCFG().gradingPreset === 'gpa4', b.share); }
  // ---- records sync in before the note, on a brand new device ----
  { const { v, before } = await oldVault('gwa'); const empty = new stub.Vault(); const b = await device(empty, null);
    ok('empty vault: setup is offered', b.share.state === 'new');
    for (const [p, x] of v.map) empty.map.set(p, x);
    await b.recompute(); ok('records arrive first: waits', b.share.state === 'unknown' && empty.writes.length === 0 && grades(v) === before, b.share); }
  // ---- setup never assumes a grading system ----
  { const v = new stub.Vault(), a = await device(v, null), s = new a.T.SetupModal(a); s.msg = new stub.El('div');
    ok('setup: nothing preselected, nothing saved', s.v.preset === '' && (await s.applyBasics()) === false && v.writes.length === 0);
    s.v.preset = 'gwa'; ok('setup: the chosen system is saved', (await s.applyBasics()) === true && /"gwa"/.test(note(v, a.T).raw)); }
  // ---- conflict copies and other people's notes ----
  { const { v, disk } = await oldVault('gwa'); const a = await device(v, disk); const spend = a.result.dashboard.free_to_spend;
    const t = v.files().find((f) => f.path.includes('Transactions/') && f.path.includes('Coffee')), x = v.map.get(t.path);
    v.add(t.path.replace('.md', ' (Conflicted copy MacBook 202612231030).md'), clone(x.fm));
    v.add('Finance/Data/Bills/My reading list.md', { title: 'Mine', date: '2026-01-01' }); v.writes = [];
    await a.recompute();
    ok('a conflict copy is not counted twice', a.result.dashboard.free_to_spend === spend && a.conflicts.length === 1);
    ok('an unrelated note in our folder is untouched', !v.writes.length && JSON.stringify(v.map.get('Finance/Data/Bills/My reading list.md').fm) === '{"title":"Mine","date":"2026-01-01"}', v.writes); }
  for (const [n, want] of [['a/Lunch (Conflicted copy MacBook 202612231030).md', true], ["a/Lunch (Sam's conflicted copy 2026-12-23).md", true], ['a/L (Conflicted copy iPhone (2) 202612231030).md', true], ['a/L.sync-conflict-20261223-101010-ABC.md', true], ['a/Lunch (2).md', false], ['a/Essay on conflicted copy.md', false]]) ok('conflict name: ' + n, C.isConflictCopy(n) === want);
  // ---- pages: created on request, never over an existing note ----
  { const v = new stub.Vault(); v.add('Home.md', {}, 'My own home'); v.add('Notes/x.md', {}, 'x'); const a = await device(v, null);
    ok('nothing is created without asking', v.writes.length === 0);
    let opened = null, asked = 0; a.app.workspace.openLinkText = async (p) => { opened = p; }; stub.Modal.prototype.open = function () { asked++; };
    await a.open('Home.md'); ok('a note of yours called Home.md is not opened as our Home', opened === null && asked === 1, { opened, asked });
    const plan = await a.T.planPages(a), n = Object.keys(a.T.PAGES).length;
    ok('every page is offered', plan.length === n && n >= 24, n);
    await a.T.createPages(a, plan);
    ok('own Home.md is untouched', v.map.get('Home.md').body === 'My own home' && !v.writes.includes('Home.md'));
    ok('ours goes beside it and links find it', a.T.pagePath(a, 'Home.md') === 'Student Tracker/Home.md' && v.map.has('Student Tracker/Home.md') && a.T.pagePath(a, 'Academics/Courses.md') === 'Academics/Courses.md');
    await a.open('Home.md'); ok('Home opens ours once created', opened === 'Student Tracker/Home.md', opened);
    ok('asking again offers nothing', (await a.T.planPages(a)).length === 0);
    const links = [...new Set([...fs.readFileSync(file, 'utf8').matchAll(/'((?:Academics|Finance)\/[^'/]+\.md|(?:Home|Inbox|Review|Guide)\.md)'/g)].map((m) => m[1]))];
    ok('every page the plugin links to exists', links.length > 10 && links.every((l) => l in a.T.PAGES), links.filter((l) => !(l in a.T.PAGES))); }
  console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
