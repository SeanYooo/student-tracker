// Run: node plugin/test/test_shared.js   (after sh plugin/build.sh)
// Can the shared settings note, a second device or a sync accident ever change or blank a stored grade?
// Two copies of the built plugin share one in-memory vault. Every record is made up.
'use strict';
const fs = require('fs'), path = require('path'), Module = require('module');
const stub = require('./obsidian-stub');
const orig = Module._resolveFilename;
Module._resolveFilename = function (r, ...a) { return r === 'obsidian' ? path.join(__dirname, 'obsidian-stub.js') : orig.call(this, r, ...a); };
global.window = { localStorage: stub.storage, setTimeout: (f) => { f(); return 0; }, clearTimeout() {}, setInterval() { return 0; }, requestAnimationFrame() {} };
global.document = { activeElement: null, body: new stub.El('body'), querySelector: () => null, addEventListener() {}, querySelectorAll: () => [] };
global.MutationObserver = class { observe() {} disconnect() {} };
global.createDiv = (o) => new stub.El('div', o); global.createFragment = (fn) => { const f = new stub.El('f'); fn(f); return f; };
const C = require('../src/core.js');
const file = path.join(__dirname, '..', 'main.js');
const src = fs.readFileSync(file, 'utf8') + '\n;module.exports.__t = { RENDER, HQBlock, PAGES, DB, loadSample, SetupModal, AccountModal, normalizeSettings, shareStart, shareChanged, shareSave, shareBanner, shareBlind, SHARED_PATH, planPages, createPages, pagePath, addTodo, CourseModal, AssessmentModal, decisions, setCFG: (s) => { CFG = s; }, getCFG: () => CFG };';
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

// Press a button on the banner, the way a person would
const buttonsIn = (e) => (e.children || []).flatMap((k) => [...(k.tagName === 'BUTTON' ? [k] : []), ...buttonsIn(k)]);
async function press(P, re) {
  const el = new stub.El('div'); P.T.shareBanner(el, P); const b = buttonsIn(el).find((x) => re.test(x.text())); if (!b) return `no button ${re}: ${el.text()}`;
  for (const f of (b.listeners || {}).click || []) await f({}); return '';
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
    const none = await press(a, /Put it back|Keep the last working/); ok(`${act}: the banner has the button`, !none, none);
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
  // ---- grades that arrive with new settings are never put back to the old scale ----
  { const { v, disk } = await oldVault('gwa'), b = await device(v, disk);
    const n = await oldVault('gpa4'), fresh = new Map([...n.v.map].map(([p, x]) => [p, clone(x.fm)])), want = () => [...v.map].filter(([p]) => /Data\/Courses\//.test(p)).map(([p, x]) => [p, x.fm.final_grade, (fresh.get(p) || {}).final_grade]);
    const other = await device(n.v, n.disk); void other;
    note(v, b.T).raw = note(n.v, b.T).raw; await b.T.shareChanged(b);
    ok('clash: waiting', b.share.state === 'clash', b.share);
    for (const [p, x] of v.map) x.fm = clone(fresh.get(p) || x.fm);
    const seen = [], pfm = b.app.fileManager.processFrontMatter; b.app.fileManager.processFrontMatter = async (f, fn) => { await pfm(f, fn); seen.push([f.path, v.map.get(f.path).fm.final_grade, (fresh.get(f.path) || {}).final_grade]); };
    await b.recompute();
    ok('clash settles: no old-scale grade is written, not even for a moment', b.share.state === 'ok' && seen.every(([, a, w]) => a === w) && want().every(([, a, w]) => a === w), seen); }
  // ---- settings that change while grades are being saved stop the saving ----
  { const { v, disk } = await oldVault('gwa'), b = await device(v, disk); let n = 0;
    for (const [p, x] of v.map) if (/Data\/Courses\//.test(p)) x.fm.live_pct = 0.123;
    const pfm = b.app.fileManager.processFrontMatter; b.app.fileManager.processFrontMatter = async (f, fn) => { n++; await pfm(f, fn); b.share.state = 'clash'; b.share.pending = null; };
    await b.recompute(); ok('saving stops at once', n === 1, n); }
  // ---- a note that syncs in while the plugin starts is noticed ----
  { const { v, disk } = await oldVault('gwa'), first = await device(v, disk), raw = note(v, first.T).raw, x = note(v, first.T);
    const vault = v, Plugin = load(), p = new Plugin(), on = {}; stub.attach(p, vault); p.T = Plugin.__t; p.disk = clone(first.disk); v.map.delete(first.T.SHARED_PATH);
    let ready; p.app.workspace.onLayoutReady = (f) => { ready = f; }; p.app.vault.on = (k, f) => { (on[k] = on[k] || []).push(f); return {}; };
    p.app.workspace.getActiveFile = p.app.workspace.getActiveFile || (() => null);
    await p.onload(); const going = ready();
    ok('the note is listened for before it is first read', (on.create || []).length > 0, Object.keys(on));
    x.raw = raw; v.map.set(first.T.SHARED_PATH, x); for (const f of on.create || []) f({ path: first.T.SHARED_PATH });
    await going; await p.shareQ; ok('a note that arrives during startup is used', p.share.state === 'ok', p.share); }
  // ---- nothing is saved that could not be read back ----
  { const { v, disk } = await oldVault('gwa'), a = await device(v, disk), raw = note(v, a.T).raw; let err = null;
    for (const [n, ch] of [['currency', (s) => { s.currency = 'PESO'; }], ['region', (s) => { s.locale = '!!'; }], ['a grade listed twice', (s) => { s.grading.scale.push({ label: s.grading.scale[0].label, points: 9 }); }]]) {
      const keep = clone(a.T.getCFG()); err = null; ch(a.T.getCFG()); try { await a.saveSettings(); } catch (e) { err = e; }
      ok(`not saved: ${n}`, !!(err && err.problems.length) && note(v, a.T).raw === raw, err && err.message); Object.assign(a.T.getCFG(), keep); }
    const s = a.T.normalizeSettings(SET('gwa', { currency: 'PESO', locale: '!!' })); ok('values from an older version that cannot be kept become blank', s.currency === '' && s.locale === '');
    const up = await oldVault('gwa', { currency: 'PESO' }).catch(() => null); if (up) { const d = await device(up.v, up.disk); ok('upgrade with an odd currency works', d.share.state === 'ok' && grades(up.v) === up.before, d.share); } else ok('upgrade with an odd currency works', false);
    const w = new stub.Vault(), n = await device(w, null), m = new n.T.AccountModal(n); m.msg = new stub.El('div'); Object.assign(m.v, { name: 'Wallet', currency: '₱' }); await m._save();
    ok('first account: a currency that is not a code is explained', /three-letter/.test(m.msg.text()) && !n.collect().accounts.length, m.msg.text());
    m.v.currency = 'php'; await m._save(); ok('first account: the currency is saved', n.T.getCFG().currency === 'PHP' && n.collect().accounts.length === 1); }
  // ---- a note from a newer version is never overwritten ----
  { const { v, disk } = await oldVault('gwa'), a = await device(v, disk); setNote(v, a.T, (t) => t.replace(/tracker_settings: \d+/, 'tracker_settings: 99')); const raw = note(v, a.T).raw, was = grades(v); v.writes = [];
    const b = await restart(a, v), el = new stub.El('div'); b.T.shareBanner(el, b); let err = null; try { await b.saveSettings(); } catch (e) { err = e; }
    const tags = (e) => (e.children || []).flatMap((c) => [c.tagName, ...tags(c)]);
    ok('newer note: asks for an update and has no button', b.share.state === 'newer' && /Update Student Tracker/.test(el.text()) && !tags(el).includes('BUTTON'), [b.share.state, el.text()]);
    ok('newer note: nothing is written', !!err && note(v, a.T).raw === raw && grades(v) === was && !v.writes.length, v.writes); }
  // ---- a to-do never goes into your own Inbox note ----
  { const v = new stub.Vault(); v.add('Inbox.md', {}, 'My own inbox'); const a = await device(v, null); let asked = 0; stub.Modal.prototype.open = function () { asked++; };
    const done = await a.T.addTodo(a, 'Buy ink', ''); await new Promise((r) => setImmediate(r)); ok('your own Inbox is left alone', done === false && asked === 1 && v.map.get('Inbox.md').body === 'My own inbox' && v.map.get('Inbox.md').raw === undefined, [done, asked]); }
  // ---- a date that cannot be read does not take Home down ----
  { const { v, disk } = await oldVault('gwa'), a = await device(v, disk); for (const d of ['TBA', '12/24/2030']) { const t = v.files().find((f) => /Data\/Tasks\//.test(f.path)); Object.assign(v.map.get(t.path).fm, { date: d, done: false }); const other = v.files().filter((f) => /Data\/Courses\//.test(f.path)).map((f) => v.map.get(f.path).fm.final_grade).join(); await a.recompute(); ok(`the rest is still worked out with the date ${d}`, !!a.result.fields.get(t.path) && v.files().filter((f) => /Data\/Courses\//.test(f.path)).map((f) => v.map.get(f.path).fm.final_grade).join() === other); const el = new stub.El('div'); let e1 = null; try { a.T.RENDER.home(el, a, a.result, {}, {}); } catch (e) { e1 = e.message; } ok(`Home draws with the date ${d}`, e1 === null, e1); } }
  // ---- setup: one course, one score, a grade ----
  { const v = new stub.Vault(), a = await device(v, null), m = new a.T.SetupModal(a); m.msg = new stub.El('div'); m.draw = () => {}; m.v.preset = 'gwa'; await m.next();
    ok('setup: the second step follows', m.step === 1);
    const none = () => !v.files().some((f) => /\/Data\//.test(f.path)), tries = [[{ course: '' }, /course code/], [{ course: 'CS 101' }, /current term/], [{ period: '0', start: '2026-08-10', end: '2026-08-01' }, /after they start/], [{ start: '', end: '', syllabus: 'Quizzes' }, /needs a name and a number/], [{ syllabus: 'Quizzes 60, Finals 60' }, /more than 100/], [{ syllabus: 'Quizzes 20, Finals 80', part: 'Quizzes', raw: '18', total: '' }, /both numbers/]];
    for (const [x, why] of tries) { Object.assign(m.v, x); await m.next(); ok(`setup: refused with nothing made: ${why.source}`, why.test(m.msg.text()) && none(), m.msg.text()); }
    m.step = 0; await m.next(); ok('setup: going back and on again keeps what was typed', m.step === 1 && m.v.course === 'CS 101');
    Object.assign(m.v, { total: '20', units: '3', start: '2026-08-10', end: '2026-12-12', year: '2026', period: '1' }); await m.next(); await a.recompute(); const R = a.records, t = R.terms[0];
    ok('setup: the term has its dates and is current', R.terms.length === 1 && t.fm.start === '2026-08-10' && t.fm.end === '2026-12-12' && t.fm.status === 'Active' && t.fm.period === a.T.getCFG().termPeriods[1], t && t.fm);
    ok('setup: the course, its parts and the score are there', R.courses.length === 1 && R.components.length === 2 && R.tasks.length === 1 && (a.result.fields.get(R.courses[0].path) || {}).live_grade === '90%', [R.courses.map((x) => x.fm), a.result.fields.get(R.courses[0].path)]);
    ok('setup: finished', a.T.getCFG().onboarded === true && /"gwa"/.test(note(v, a.T).raw)); }
  { const v = new stub.Vault(), a = await device(v, null), m = new a.T.SetupModal(a); m.msg = new stub.El('div'); m.draw = () => {}; m.v.preset = 'gpa4'; m.v.usual = true; await m.next(); await m.finish(true); await a.recompute();
    ok('setup: skipping makes nothing up', a.records.terms.length === 0 && a.records.courses.length === 0 && a.T.getCFG().onboarded);
    ok('setup: usual minimums only when chosen', a.T.getCFG().grading.scale[0].min === 93 && require('../src/core.js').GRADING_PRESETS.gpa4.scale[0].min === undefined); }
  for (const [what, change, want] of [['nothing', {}, 'CS 101 3 | Finals 0.8, Quizzes 0.2 | 18'], ['weights', { syllabus: 'Quizzes 40, Finals 60' }, 'CS 101 3 | Finals 0.6, Quizzes 0.4 | 18'], ['a name', { syllabus: 'Quiz 20, Finals 80', part: 'Quiz' }, 'CS 101 3 | Finals 0.8, Quiz 0.2 | 18'], ['the score', { raw: '15' }, 'CS 101 3 | Finals 0.8, Quizzes 0.2 | 15'], ['units and code', { units: '4', course: 'CS 102' }, 'CS 102 4 | Finals 0.8, Quizzes 0.2 | 18']])
    for (const where of ['create', 'append']) { const v = new stub.Vault(), a = await device(v, null), m = new a.T.SetupModal(a); m.msg = new stub.El('div'); m.draw = () => {}; m.v.preset = 'gwa'; await m.next(); Object.assign(m.v, { course: 'CS 101', units: '3', period: '0', syllabus: 'Quizzes 20, Finals 80', part: 'Quizzes', raw: '18', total: '20' });
      const V = a.app.vault, real = V[where].bind(V); let err = null; V[where] = async (f, t) => { if (/Finals/.test(f.path || f)) throw new Error('disk full'); return real(f, t); }; await m.next().catch((e) => { err = e; }); V[where] = real;
      await a.recompute(); const left = a.records.terms.length + a.records.courses.length + a.records.components.length + a.records.tasks.length; Object.assign(m.v, change); await m.next(); await a.recompute(); const R = a.records;
      const got = `${R.courses.map((x) => `${x.fm.course_code} ${x.fm.units}`).join()} | ${R.components.map((x) => `${x.fm.component.split(' · ')[1]} ${x.fm.weight}`).sort().join(', ')} | ${R.tasks.map((x) => x.fm.raw_score).join()}`;
      ok(`setup: a failed ${where} leaves nothing, and trying again after changing ${what} saves it once`, !!err && left === 0 && got === want && R.terms.length === 1, [err && err.message, left, got, R.terms.length]); }
  // ---- a degree honors line whose number is not typed yet ----
  { const v = new stub.Vault(), a = await device(v, null), m = new a.T.SetupModal(a); m.msg = new stub.El('div'); m.draw = () => {}; m.v.preset = 'gwa'; await m.next(); a.T.getCFG().grading.honors = [{ name: 'Cum Laude', threshold: null, scope: 'degree' }]; await a.saveSettings();
    const b = await restart(a, v); ok('degree honors without a number survive a restart', b.share.state === 'ok', b.share); }
  // ---- renaming a course while links are left for later ----
  { const { v, disk } = await oldVault('gwa'), a = await device(v, disk); const c = a.records.courses.find((x) => x.fm.course_code === 'SAMPLE 101'), mine = () => a.records.components.filter((g) => [].concat(g.fm.course)[0] === c.path).length, n = mine(), tasks = a.records.tasks.filter((t) => [].concat(t.fm.course)[0] === c.path).length;
    const rn = a.app.fileManager.renameFile; a.app.fileManager.renameFile = async (f, np) => { await rn(f, np); await a.recompute(); };
    const m = new a.T.CourseModal(a, { rec: c }); m.msg = new stub.El('div'); m.v.course_code = 'NEW 999'; await m._save(); await a.recompute();
    const now = a.records.courses.find((x) => x.fm.course_code === 'NEW 999');
    ok('a renamed course keeps its components and work', n > 0 && now && now.path !== c.path && a.records.components.filter((g) => [].concat(g.fm.course)[0] === now.path).length === n && a.records.tasks.filter((t) => [].concat(t.fm.course)[0] === now.path).length === tasks, [n, tasks, now && now.path]); }
  // ---- a new assessment does not silently stay out of the grade ----
  { const { v, disk } = await oldVault('gwa'), a = await device(v, disk), g = a.records.components[0], course = [].concat(g.fm.course)[0], n = () => v.files().filter((f) => /Data\/Tasks\//.test(f.path)).length, n0 = n();
    const m = new a.T.AssessmentModal(a, { course }); m.msg = new stub.El('div'); m.v.title = 'Quiz 9'; await m._save(false); ok('component must be picked', n() === n0 && /Choose which part/.test(m.msg.text()));
    m.v.ungraded = true; await m._save(false); ok('None can be picked', n() === n0 + 1); }
  // ---- a cold start: Obsidian has not read the notes in yet ----
  { const { v, disk, before } = await oldVault('gwa'), other = await oldVault('gpa4'), a = await device(v, disk), o = await device(other.v, other.disk); note(v, a.T).raw = note(other.v, o.T).raw; v.writes = [];
    const Plugin = load(), p = new Plugin(); stub.attach(p, v); p.T = Plugin.__t; p.disk = null; let calls = 0; const real = p.app.metadataCache.getFileCache;
    p.app.metadataCache.getFileCache = (f) => (/Data\//.test(f.path) && calls++ < 60 ? null : real(f)); await p.onload(); await start(p);
    ok('cold start with the wrong note: waits, sees the clash, changes nothing', p.share.state === 'clash' && !v.writes.length && grades(v) === before, [p.share.state, v.writes.length]); }
  { const { v, disk, before } = await oldVault('gwa'), a = await device(v, disk); await a.recompute(); const all = () => JSON.stringify([...v.map].filter(([, x]) => x.fm).map(([p, x]) => [p, x.fm])), was = all(); v.writes = [];
    const Plugin = load(), p = new Plugin(); stub.attach(p, v); p.T = Plugin.__t; p.disk = clone(a.disk); const real = p.app.metadataCache.getFileCache; let asks = 0;
    // Notes are read in one after another, in file order
    const order = v.files().map((f) => f.path); p.app.metadataCache.getFileCache = (f) => (/Data\//.test(f.path) && order.indexOf(f.path) > asks++ / 40 ? null : real(f)); await p.onload(); await start(p);
    ok('cold start with the right note: nothing is written from half a vault', p.share.state === 'ok' && !v.writes.length && all() === was && grades(v) === before, [p.share.state, v.writes]); }
  // ---- grades that depend on the minimums in Settings ----
  { const mins = (s) => { s.grading.scale.forEach((r, i, l) => { if (i < l.length - 1) r.min = 96 - i * 4; }); return s; }, { v, disk } = await oldVault('gwa'), a = await device(v, mins(clone(disk)));
    for (const [p, x] of v.map) if (/Data\/Courses\//.test(p)) x.fm.cutoffs = null;
    a.T.getCFG().rescale = a.T.getCFG().rescale || C.gradingKey(a.T.getCFG()); await a.recompute(); await a.recompute(); await a.recompute(); const held = grades(v), graded = a.records.courses.filter((c) => c.fm.calc_grade).length;
    ok('minimums: the guard is back on once grades are done', graded > 0 && !a.T.getCFG().rescale, [graded, a.T.getCFG().rescale]);
    const saved = note(v, a.T); v.map.delete(a.T.SHARED_PATH); v.writes = []; const b = await device(v, disk);
    ok('minimums: a device without them does not write its own note', b.share.state === 'unknown' && grades(v) === held && !v.map.has(a.T.SHARED_PATH), b.share);
    const c = await device(v, null), m = new c.T.SetupModal(c); m.msg = new stub.El('div'); m.draw = () => {}; m.v.preset = 'gwa'; await m.next();
    ok('minimums: choosing the bare system warns first', m.step === 0 && /do not match/.test(m.msg.text()) && grades(v) === held, m.msg.text());
    v.map.set(a.T.SHARED_PATH, saved); saved.raw = note((await (async () => { const w = await oldVault('gwa'); await device(w.v, w.disk); return w; })()).v, a.T).raw; v.writes = []; const d = await device(v, null);
    ok('minimums: a note without them is held', d.share.state === 'clash' && grades(v) === held && !v.writes.length, d.share); }
  // ---- another device's grades arrive before its settings ----
  { const { v, disk } = await oldVault('gwa'), b = await device(v, disk), n = await oldVault('gpa4'), o = await device(n.v, n.disk); v.writes = [];
    for (const [p, x] of v.map) if (n.v.map.has(p) && n.v.map.get(p).fm) x.fm = clone(n.v.map.get(p).fm); const now = grades(v); await b.recompute();
    ok('grades first: held, nothing changed', b.share.state === 'clash' && grades(v) === now && !v.writes.length, [b.share.state, v.writes]);
    note(v, b.T).raw = note(n.v, o.T).raw; await b.T.shareChanged(b); ok('then the settings: follows by itself', b.share.state === 'ok' && b.T.getCFG().gradingPreset === 'gpa4' && grades(v) === now, b.share); }
  // ---- changing the system on purpose still works, also after a restart halfway ----
  { const { v, disk } = await oldVault('gwa'), a = await device(v, disk); const c = a.T.getCFG(); c.gradingPreset = 'gpa4'; c.grading = clone(C.GRADING_PRESETS.gpa4); let n = 0;
    const pfm = a.app.fileManager.processFrontMatter; a.app.fileManager.processFrontMatter = async (f, fn) => { if (n++ >= 1) throw new Error('closed'); await pfm(f, fn); };
    await a.saveSettings(); const b = await restart(a, v); await b.recompute(); await b.recompute();
    ok('a chosen change of system is finished', b.share.state === 'ok' && !b.T.getCFG().rescale && !C.gradesFit(b.records, C.GRADING_PRESETS.gpa4).clash.length, [b.share, b.T.getCFG().rescale]);
    b.T.getCFG().currency = 'USD'; await b.saveSettings(); ok('changing the currency does not switch the guard off', !b.T.getCFG().rescale); }
  // ---- a score that cannot be read is not a zero ----
  { const { v, disk } = await oldVault('gwa'), a = await device(v, disk), t = a.records.tasks.find((x) => C.isScored(x.fm)), x = v.map.get(t.path);
    for (const odd of ['88/100', '8,5', '85%', 'abs', ' ']) { x.fm.raw_score = odd; await a.recompute(); const w = (() => { const y = a.records.tasks.find((q) => q.path === t.path); return a.result.fields.get(y.path).percentage; })(); ok(`"${odd}" is not a zero, and Review says so`, w === '' && a.T.decisions(a, a.result).some((i) => /can’t be read/.test(i.title)), w); } }
  // ---- setup skipped, then a term is added ----
  { const v = new stub.Vault(), a = await device(v, { setupLater: true }); await a.createRecord(a.T.DB.terms, 'T1', [['term', 'T1'], ['status', 'Active']]);
    v.add(`${a.T.DB.terms}/T2.md`, { term: 'T2', status: 'Active' }); await a.recompute(); const el = new stub.El('div'); a.T.shareBanner(el, a); ok('skipped setup: asks to finish it', a.share.state === 'unknown' && /Finish setup to see your courses/.test(el.text()) && !/another device/.test(el.text()), [a.share.state, el.text()]);
    const o = await oldVault('gwa'), b = await device(o.v, null), e2 = new stub.El('div'); b.T.shareBanner(e2, b); ok('a second device still gets its own message', /another device/.test(e2.text()), e2.text()); }
  // ---- nothing redraws under someone who is typing ----
  { const { v, disk } = await oldVault('gwa'), a = await device(v, disk), el = new stub.El('div'), b = new a.T.HQBlock(el, a, 'home', {}, {}); let n = 0; b.draw = () => { n++; };
    const x = { type: 'date', dataset: { hqKey: 'k' }, ownerDocument: { activeElement: null } }; x.ownerDocument.activeElement = x; b.typedIn = x; const st = global.window.setTimeout; let waits = 0; global.window.setTimeout = () => { waits++; };
    b.typedAt = Date.now() - 60000; b.render(); x.type = 'text'; b.typedAt = Date.now(); b.render(); ok('a half-typed date and fresh text are left alone', n === 0 && waits === 2, [n, waits]);
    global.window.setTimeout = st; b.typedAt = Date.now() - 2000; ok('a pause in text is enough', b.typing() === false); b.typedAt = 0; x.type = 'date'; ok('Enter ends it', b.typing() === false); x.ownerDocument.activeElement = null; b.typedAt = Date.now(); ok('leaving the field ends it', b.typing() === false); }
  // ---- while saving is on hold, only a clear choice may save ----
  {
    const gwaFiles = async () => { const w = await oldVault('gwa'); const d = await device(w.v, w.disk); return { w, d }; };
    const swap = (v, o) => { for (const [p, x] of v.map) if (o.map.has(p) && o.map.get(p).fm && x.fm) x.fm = clone(o.map.get(p).fm); };
    { const { v, disk } = await oldVault('gpa4'), a = await device(v, disk), { w } = await gwaFiles(); v.map.delete(a.T.SHARED_PATH); await a.T.shareChanged(a); swap(v, w.v); await a.recompute(); const held = grades(v);
      ok('put it back: first', a.share.state === 'missing', a.share); const e1 = await press(a, /Put it back/); await a.recompute();
      ok('put it back: says the grades do not match and changes nothing', !e1 && a.share.state === 'clash' && grades(v) === held, [e1, a.share.state]);
      const el = new stub.El('div'); a.T.shareBanner(el, a); ok('then offers to choose settings', /do not match/.test(el.text()) && /Choose settings/.test(el.text()) && !/settings in the note/.test(el.text()), el.text());
      const e2 = await press(a, /Keep the last/); ok('a second, clear choice goes ahead', !e2 && a.share.state === 'ok' && v.map.has(a.T.SHARED_PATH) && grades(v) !== held, [e2, a.share.state]); }
    { const { v, disk } = await oldVault('gpa4'), a = await device(v, disk), held = grades(v); v.map.delete(a.T.SHARED_PATH); await a.T.shareChanged(a); const e = await press(a, /Put it back/);
      ok('put it back: with matching grades it just works', !e && a.share.state === 'ok' && v.map.has(a.T.SHARED_PATH) && grades(v) === held && !a.T.getCFG().rescale, [e, a.share.state]); }
    { const { v, disk } = await oldVault('gpa4'), a = await device(v, disk), { w, d } = await gwaFiles(), theirs = note(w.v, d.T).raw, held = grades(v); note(v, a.T).raw = theirs;
      let err = null; a.T.getCFG().currency = 'USD'; try { await a.saveSettings(); } catch (x) { err = x; } ok('a note that just arrived is not written over', err && err.problems && note(v, a.T).raw === theirs && a.T.getCFG().currency === 'PHP', [err && err.message, a.T.getCFG().currency]);
      await a.T.shareChanged(a); ok('it is then held', a.share.state === 'clash', a.share.state);
      err = null; a.T.getCFG().currency = 'USD'; a.T.getCFG().grading.scale[0].min = 50; try { await a.saveSettings(); } catch (x) { err = x; }
      ok('on hold: a settings change is refused and undone', err && /paused/.test(err.message) && note(v, a.T).raw === theirs && a.share.state === 'clash' && a.T.getCFG().currency === 'PHP' && a.T.getCFG().grading.scale[0].min !== 50 && a.T.getCFG().gradingPreset === 'gpa4' && grades(v) === held, [err && err.message, a.share.state]); }
    { const { v, disk } = await oldVault('gpa4'), a = await device(v, disk), { w, d } = await gwaFiles(); swap(v, w.v); note(v, a.T).raw = note(w.v, d.T).raw.replace(/decimals: 2/, 'decimals: 0'); await a.T.shareChanged(a); const now = grades(v), first = a.share.state;
      const e = await press(a, /Keep the last/); await a.recompute(); await a.recompute(); ok('declining a hand edit: it never comes back by itself', first === 'edited' && !e && a.share.state === 'clash' && a.T.getCFG().gradingPreset === 'gpa4' && grades(v) === now, [first, e, a.share.state, a.T.getCFG().gradingPreset]);
      const { v: v2, disk: d2 } = await oldVault('gwa'), b = await device(v2, d2); setNote(v2, b.T, (t) => t.replace(/decimals: 2/, 'decimals: 1')); await b.T.shareChanged(b); const s1 = b.share.state, e2 = await press(b, /Use the edited/); ok('accepting a hand edit works', s1 === 'edited' && !e2 && b.share.state === 'ok' && b.T.getCFG().grading.decimals === 1, [s1, e2, b.share.state, b.T.getCFG().grading.decimals]); }
    { const { v, disk } = await oldVault('gpa4'), a = await device(v, disk), held = grades(v); note(v, a.T).raw = 'nonsense'; await a.T.shareChanged(a); const { w } = await gwaFiles(); swap(v, w.v); const now = grades(v);
      const e = await press(a, /Keep the last/); ok('a broken note: mismatch is shown before anything is replaced', !e && a.share.state === 'clash' && grades(v) === now && now !== held, [e, a.share.state]); }
  }
  console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
