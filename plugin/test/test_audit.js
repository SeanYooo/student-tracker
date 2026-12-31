// Run: node plugin/test/test_audit.js   (after sh plugin/build.sh)
// Bugs found by the audit before 0.5: each one failed before its fix. Runs in memory, no real vault.
'use strict';
const fs = require('fs'), path = require('path'), Module = require('module'), stub = require('./obsidian-stub');
const orig = Module._resolveFilename;
Module._resolveFilename = function (req, ...rest) { return req === 'obsidian' ? path.join(__dirname, 'obsidian-stub.js') : orig.call(this, req, ...rest); };
global.window = { localStorage: stub.storage, setTimeout: (f) => { f(); return 0; }, clearTimeout() {}, setInterval() { return 0; }, requestAnimationFrame() {} };
global.document = { activeElement: null, body: new stub.El('body'), querySelectorAll: () => [] };
global.createDiv = (o) => new stub.El('div', o); global.createFragment = (fn) => { const f = new stub.El('fragment'); fn(f); return f; };
const file = path.join(__dirname, '..', 'main.js');
const src = fs.readFileSync(file, 'utf8') + '\n;module.exports.__t = { HQCore, goalShort, askDeleteTxn, RENDER, CourseModal, TaskModal, TermModal, FinalGradesModal, AccountModal, ConfirmModal, activeTermRec, weakFirst, needPct, needScore, fileSafe, exportCSV, loadSample, setFm, normalizeSettings, get CFG() { return CFG; }, setCFG: (c) => { CFG = c; }, getCFG: () => CFG };';
const m = new Module(file); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file)); m._compile(src, file);
const Plugin = m.exports, T = m.exports.__t, C = T.HQCore;
let pass = 0, fail = 0;
const ok = (name, cond, got) => { if (cond) pass++; else { fail++; console.log('FAIL', name, got === undefined ? '' : JSON.stringify(got)); } };
const D = 'Academics/Data', L = (p, l) => `[[${p}|${l}]]`;

async function setup(preset, build) {
  const v = new stub.Vault(), P = new Plugin(); stub.attach(P, v); await P.onload();
  P.hqData = T.normalizeSettings({ gradingPreset: preset, grading: JSON.parse(JSON.stringify(C.GRADING_PRESETS[preset])), locale: 'en-US', onboarded: true }); T.setCFG(P.hqData); P.share.state = 'ok';
  v.add(`${D}/Terms/T1.md`, { term: 'T1', year: 2025, period: 'First Semester', status: 'Completed' }); v.add(`${D}/Terms/T2.md`, { term: 'T2', year: 2025, period: 'Second Semester', status: 'Active', start: '2026-01-10', end: '2026-05-20' });
  if (build) build(v); await P.recompute(); return { v, P };
}
const course = (v, code, term, fm) => v.add(`${D}/Courses/${code}.md`, Object.assign({ course_code: code, term: L(`${D}/Terms/${term}`, term), units: 3, status: 'In progress' }, fm));
const part = (v, code, name, weight, fm) => v.add(`${D}/Grade Components/${code} ${name}.md`, Object.assign({ component: `${code} · ${name}`, course: L(`${D}/Courses/${code}`, code), weight }, fm));
const task = (v, code, name, title, raw, total, fm) => v.add(`${D}/Tasks/${code} ${title}.md`, Object.assign({ title, course: L(`${D}/Courses/${code}`, code), component: L(`${D}/Grade Components/${code} ${name}`, name), raw_score: raw, total_score: total, done: raw !== null }, fm));
const form = (x) => { x.msg = new stub.El('div'); return x; };

(async () => {
  const fm = (v, p) => (v.map.get(p) || {}).fm;
  { const { v, P } = await setup('gwa', (v) => course(v, 'A1', 'T2', { cutoffs: 'A 93, B 83' })), rec = P.records.courses[0], x = form(new T.CourseModal(P, { rec }));
    x.v.instructor = 'Reyes'; await x._save(); ok('a course with minimums from another scale can be saved', fm(v, rec.path).instructor === 'Reyes', x.msg.text()); }
  { const { v, P } = await setup('gpa4', (v) => { course(v, 'A1', 'T2'); part(v, 'A1', 'Quiz', 1); }), x = form(new T.TaskModal(P)), n = () => P.collect().tasks.length;
    Object.assign(x.v, { title: 'Q', course: `${D}/Courses/A1.md`, component: `${D}/Grade Components/A1 Quiz.md`, raw: '18' }); await x._save();
    ok('a score without "out of" is refused in Add task', n() === 0 && /out of/.test(x.msg.text())); x.v.total = '0'; await x._save(); ok('out of zero is refused', n() === 0); x.v.total = '20'; await x._save(); ok('and saved once complete', n() === 1); }
  { const { P } = await setup('gpa4', (v) => { v.map.get(`${D}/Terms/T2.md`).fm.status = 'Completed'; v.add(`${D}/Terms/T3.md`, { term: 'T3', year: 2026, period: 'First Semester', status: 'Planned' }); v.add(`${D}/Terms/T4.md`, { term: 'T4', year: 2026, period: 'Second Semester', status: 'Planned' }); });
    ok('after a term ends, the next planned one leads, not the last', T.activeTermRec(P).code === 'T3', T.activeTermRec(P).code); }
  { const { v, P } = await setup('percentage', (v) => course(v, 'A1', 'T2')), x = form(new T.FinalGradesModal(P, { code: 'T2', path: `${D}/Terms/T2.md`, status: 'Active', rec: { fm: { status: 'Active' }, path: `${D}/Terms/T2.md` } }));
    if (x.rows.length) { x.rows[0].v = '915'; await x._save(); ok('915% is questioned', !fm(v, `${D}/Courses/A1.md`).official_grade && /outside/.test(x.msg.text())); await x._save(); ok('and kept the second time', fm(v, `${D}/Courses/A1.md`).official_grade === '915'); } else ok('final grades lists the course', false); }
  { const { v, P } = await setup('gpa4'), x = form(new T.TermModal(P, P.records.terms.find((t) => t.fm.term === 'T2'))); x.v.start_date = '2027-05-20'; x.v.end_date = '2026-12-01'; await x._save(); ok('a term cannot end before it starts', fm(v, `${D}/Terms/T2.md`).end === '2026-05-20' && /end after/.test(x.msg.text())); }
  ok('a needed average is rounded up', T.needPct(0.96428) === '96.5%' && T.needPct(0.9) === '90%' && T.needPct(0.964) === '96.4%', [T.needPct(0.96428), T.needPct(0.964)]);
  { // a hair over 74.7 of 80 needs 74.8: 74.7 would come out just under 83
    const quiz = (20 / 28 + 30 / 43 + 51 / 53 + 22 / 24 + 1) / 5, before = quiz * 0.2 + (30 / 47) * 0.3, r = (0.83 - before) / 0.5;
    const pct = (score) => (before + (score / 80) * 0.5) * 100, need = T.needScore(r, 80);
    ok('a needed score always earns the grade', need === 74.8 && pct(need) >= 83 && pct(74.7) < 83 - 1e-9, [need, r * 80, pct(74.7)]);
    ok('a needed score that comes out exact is not raised', [[0.6, 100, 60], [(0.83 - 0.53) / 0.5, 100, 60], [0.07 * 3 / 0.3, 50, 35]].every(([x, tot, want]) => T.needScore(x, tot) === want)); }
  { await setup('gwa'); ok('weakest first: no grade goes last on both kinds of scale', JSON.stringify([null, 1, 3].sort(T.weakFirst)) === '[3,1,null]'); await setup('gpa4'); ok('and when higher is better', JSON.stringify([null, 4, 1].sort(T.weakFirst)) === '[1,4,null]'); }
  ok('a long name is cut to fit a file', Buffer.byteLength(T.fileSafe('ñ'.repeat(400))) <= 180 && T.fileSafe('Quiz 1: a/b') === 'Quiz 1 a-b' && T.fileSafe('?') === 'Untitled');
  { const { v, P } = await setup('gpa4'); await P.createRecord(`${D}/Tasks`, 'coffee', [['title', 'coffee']]); const f = await P.createRecord(`${D}/Tasks`, 'Coffee', [['title', 'Coffee']]); ok('names that differ only in capitals get their own file', f.path === `${D}/Tasks/Coffee (2).md`, f.path); }
  { const { P } = await setup('gpa4'); let e = null; try { await T.setFm(P, 'gone.md', { a: 1 }); } catch (x) { e = x; } ok('saving a note that is gone says so', !!e); }
  { const { v, P } = await setup('gpa4', (v) => { course(v, 'A1', 'T2'); course(v, 'A2', 'T2'); }), one = (p) => T.exportCSV(P, ['courses'], { only: new Set([`${D}/Courses/${p}.md`]), suffix: ' (filtered)' }); const a = await one('A1'), b = await one('A2'); ok('two filtered exports on a day are two files', a[0] !== b[0] && v.map.has(a[0]) && v.map.has(b[0]), [a, b]); }
  { const v = new stub.Vault(), P = new Plugin(); stub.attach(P, v); await P.onload(); P.hqData = T.normalizeSettings({}); T.setCFG(P.hqData); P.share.state = 'new'; await P.recompute();
    const x = form(new T.AccountModal(P)); x.askCurrency = true; x.v.name = 'Wallet'; x.v.start = '100'; x.v.currency = 'PHP'; await x._save(); await P.recompute();
    ok('an account before setup does not choose a grading system', !v.map.has('Student Tracker settings.md') && T.CFG.currency === 'PHP', P.share.state);
    const el = new stub.El('div'); T.RENDER.accounts(el, P, P.result); ok('and Money shows it', /Wallet/.test(el.text())); }
  { const { v, P } = await setup('gpa4'); await Promise.all([T.loadSample(P), T.loadSample(P)]); ok('sample data loads once when pressed twice', !v.files().some((f) => / \(2\)\.md$/.test(f.path)) && v.files().length > 20); }
  { const { v, P } = await setup('gpa4', (v) => { v.add('Finance/Data/Accounts/Old.md', { account: 'New name', kind: 'Liquid', starting_balance: 10 }); v.add('Finance/Data/Savings Goals/G.md', { goal: 'Laptop', target: 500 }); const tx = (n, type, amount) => v.add(`Finance/Data/Transactions/${n}.md`, { description: n, date: '2026-01-05', type, amount, account: L('Finance/Data/Accounts/Old', 'Old'), savings_goal: L('Finance/Data/Savings Goals/G', 'G') }); tx('D1', 'Savings Deposit', 100); tx('D2', 'Savings Deposit', 50); tx('W', 'Savings Withdrawal', 120); });
    const t = (n) => P.records.transactions.find((x) => x.fm.description === n), s = T.goalShort(P, t('D1')); ok('a deposit already spent cannot be deleted', s && Math.abs(s.by - 70) < 0.01 && s.name === 'Laptop', [s, P.records.goals.length]); ok('a withdrawal can', T.goalShort(P, t('W')) === null); ok('and the edit form refuses it the same way', T.askDeleteTxn(P, t('D1')) === false && /askDeleteTxn\(this\.plugin, this\.rec\)/.test(require('fs').readFileSync(require('path').join(__dirname, '../src/money.js'), 'utf8')));
    v.add('Finance/Data/Transactions/X.md', { description: 'X', date: '2026-01-06', type: 'Expense', amount: 1, account: '[[Finance/Data/Accounts/Deleted|My Bank]]' });
    const [p] = await T.exportCSV(P, ['transactions']), csv = JSON.stringify([...v.map.entries()].filter(([k]) => k === p)); ok('CSV keeps the name of an account that was deleted', /My Bank/.test(csv)); ok('CSV uses the names accounts and goals have now', /New name/.test(csv) && /Laptop/.test(csv) && !/,Old,/.test(csv), csv.slice(0, 500)); }
  { const pays = ['2026-06-02', '2026-06-05'], due = C.paymentDues('2026-01-01', 'Monthly', pays, [false, false]); ok('two halves of one payment do not pay the next bill', due.join() === '2026-06-01,2026-06-01', due); ok('paying the next one early does', C.paymentDues('2026-01-01', 'Monthly', pays, [true, true]).join() === '2026-06-01,2026-07-01'); }
  console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
