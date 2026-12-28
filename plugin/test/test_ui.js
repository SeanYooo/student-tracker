// Run: node plugin/test/test_ui.js   (after sh plugin/build.sh)
// The forms and lists added in 0.3: school setups, final grades, degree progress, course notes and
// the checks that stop a wrong grade before it is saved. Runs in memory, no real vault.
'use strict';
const fs = require('fs'), path = require('path'), Module = require('module'), stub = require('./obsidian-stub');
const orig = Module._resolveFilename;
Module._resolveFilename = function (req, ...rest) { return req === 'obsidian' ? path.join(__dirname, 'obsidian-stub.js') : orig.call(this, req, ...rest); };
global.window = { localStorage: stub.storage, setTimeout: (f) => { f(); return 0; }, clearTimeout() {}, setInterval() { return 0; }, requestAnimationFrame() {} };
global.document = { activeElement: null, body: new stub.El('body'), querySelectorAll: () => [] };
global.createDiv = (o) => new stub.El('div', o); global.createFragment = (fn) => { const f = new stub.El('fragment'); fn(f); return f; };
const file = path.join(__dirname, '..', 'main.js');
const src = fs.readFileSync(file, 'utf8') + '\n;module.exports.__t = { HQCore, RENDER, SCHOOL_PROFILES, ProfileModal, DegreeModal, FinalGradesModal, CourseModal, TermModal, degreeSection, coursesHeadline, gradeSetupIssues, notesOf, isOwnNote, markReviewed, copyProfile, saveProfileFile, sortedTerms, normalizeSettings, limitLeft, setCFG: (s) => { CFG = s; FMT_CACHE.clear(); }, getCFG: () => CFG };';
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
  // ---- every bundled school setup is read by the same strict reader a pasted one is ----
  for (const p of T.SCHOOL_PROFILES) {
    const got = C.settingsFromProfile(JSON.stringify(p.profile), T.normalizeSettings({}));
    ok(`${p.id}: reads without problems`, !!got.settings, got.problems); ok(`${p.id}: says where it comes from`, /^https:\/\//.test(p.source) && p.note.length > 20);
    if (got.settings) ok(`${p.id}: copying it again gives the same`, C.gradingKey(got.settings) === C.gradingKey(C.settingsFromProfile(JSON.stringify(C.profileFromSettings(got.settings)), T.normalizeSettings({})).settings));
  }
  // ---- what the Philippine setups say, once picked ----
  { const use = (id) => C.settingsFromProfile(JSON.stringify(T.SCHOOL_PROFILES.find((p) => p.id === id).profile), T.normalizeSettings({})).settings, is = (n, got, want) => ok(n, JSON.stringify(got) === JSON.stringify(want), got);
    const a = use('ateneo').grading, u = use('ust').grading;
    is('ateneo: scale and average', [a.averageName, a.scale.map((r) => [r.label, r.points])], ['QPI', [['A', 4], ['B+', 3.5], ['B', 3], ['C+', 2.5], ['C', 2], ['D', 1], ['F', 0]]]);
    is('ateneo: W counts as 0, WP is left out, D+ is not a grade', ['W', 'WP', 'D+'].map((g) => C.gradeValue(g, a)), [{ counts: true, points: 0, dropped: false }, { counts: false, points: 0, dropped: true }, { counts: false, points: 0, dropped: false }]);
    is('ust: INC waits; FA, WP and WF are named as not on the scale, never given a value', [C.markFor('INC', u).effect, ...['FA', 'WP', 'WF'].map((g) => C.gradesLost({ courses: [{ path: 'x', fm: { official_grade: g } }] }, u).length + ':' + C.gradeValue(g, u).counts)], ['pending', '1:false', '1:false', '1:false']);
    is('ateneo and ust: terms', ['ateneo', 'ust'].map((id) => use(id).termPeriods), [['First Semester', 'Second Semester', 'Intersession'], ['First Term', 'Second Term', 'Special Term']]);
    { const co = (code, units, official_grade) => ({ path: code, fm: { course_code: code, term: ['T'], units, official_grade } }), R = C.degreeProgress({ courses: [co('A', 3, 'A'), co('B', 3, 'W'), co('C', 3, 'WP'), co('NSTP', 0, 'C')], terms: [{ path: 'T', fm: { term: 'T', status: 'Completed' } }], derived: new Map(), grading: a, degree: {} });
      is('ateneo: a W pulls the QPI down without completing units, WP and a 0-unit NSTP do not count', [R.average, R.completed], [2, 3]); }
    ok('ateneo: a percentage gives no grade until minimums are added', !C.hasCutoffs({}, a));
    is('ust: average and grades at each minimum', [u.averageName, [100, 96, 95.9, 94, 92, 89, 87, 84, 82, 79, 75, 74.9, 0].map((n) => C.gradeFor(n, {}, u))], ['GWA', ['1.00', '1.00', '1.25', '1.25', '1.50', '1.75', '2.00', '2.25', '2.50', '2.75', '3.00', '5.00', '5.00']]); }
  // ---- importing one ----
  { const { v, P } = await setup('gpa4', (v) => { course(v, 'A1', 'T1', { official_grade: 'B+', cutoffs: 'A 90, B 80' }); }), x = form(new T.ProfileModal(P));
    await x._save(); ok('import: nothing chosen, nothing changed', /Pick a school/.test(x.msg.text()) && T.getCFG().gradingPreset === 'gpa4');
    x.fx = new stub.El('div'); x.got = C.settingsFromProfile(JSON.stringify(T.SCHOOL_PROFILES[0].profile), T.getCFG()); x.effect();
    ok('import: says which grades stop counting', /A1 \(B\+\)/.test(x.fx.text()) && /retyping: A1/.test(x.fx.text()), x.fx.text());
    await x._save(); const old = v.files().find((f) => /System\/Exports\/School setup/.test(f.path));
    ok('import: the old setup is kept first', !!old && /"averageName": "GPA"/.test(v.map.get(old.path).raw), old);
    ok('import: the new one is in use and typed grades stay', T.getCFG().grading.averageName === 'GWA' && v.map.get(`${D}/Courses/A1.md`).fm.official_grade === 'B+');
    T.getCFG().degree = { required: 120, priorUnits: 60, priorAverage: 1.5 }; x.got = C.settingsFromProfile(JSON.stringify(T.SCHOOL_PROFILES.find((p) => p.id === 'uk-honours').profile), T.getCFG()); x.fx = new stub.El('div'); x.effect(); ok('import: says an earlier average is cleared', /earlier GWA of 1.5/.test(x.fx.text()), x.fx.text());
    await x._save(); ok('import: an average from another scale is cleared, units stay', JSON.stringify(T.getCFG().degree) === '{"required":120,"priorUnits":60}', T.getCFG().degree);
    P.share.state = 'clash'; x.msg.setText(''); await x._save(); ok('import: refused while the settings are in question', /need a decision/.test(x.msg.text())); }
  // ---- grade minimums that contradict each other are not saved ----
  { const { v, P } = await setup('gpa4', (v) => { course(v, 'A1', 'T2', {}); }), rec = P.records.courses[0], x = form(new T.CourseModal(P, { rec }));
    x.v.cut = { A: 80, 'A-': 90 }; await x._save(); ok('minimums out of order are refused', /should be lower than/.test(x.msg.text()) && !v.map.get(rec.path).fm.cutoffs, x.msg.text());
    x.v.cut = { A: 93, 'A-': 90 }; x.v.official_grade = 'Z'; await x._save(); ok('an unknown official grade is questioned once', /not on your grading scale/.test(x.msg.text()) && !v.map.get(rec.path).fm.official_grade);
    await x._save(); ok('and saved the second time', v.map.get(rec.path).fm.official_grade === 'Z' && v.map.get(rec.path).fm.cutoffs === 'A 93, A- 90');
    const y = form(new T.CourseModal(P, { rec })); y.v.official_grade = 'INC'; await y._save(); ok('INC is not questioned', v.map.get(rec.path).fm.official_grade === 'INC', y.msg.text());
    ok('no retake property unless used', !('retake' in v.map.get(rec.path).fm)); }
  // ---- numbers the grade cannot use show in Review ----
  { const { P } = await setup('gpa4', (v) => { course(v, 'A1', 'T2', { cutoffs: 'A 80, A- 90', units: '3 units' }); course(v, 'A2', 'T1', { official_grade: 'ZZ' }); course(v, 'A3', 'T1', { units: 0, official_grade: 'A' }); part(v, 'A1', 'Quiz', '30%'); part(v, 'A1', 'Exam', 60); task(v, 'A1', 'Exam', 'E1', -5, 100); });
    const t = T.gradeSetupIssues(P, P.result).map((x) => x.title).join(' | ');
    for (const [n, re] of [['minimums', /minimums that don’t work/], ['units', /Credits that can’t be read/], ['weights', /Weights that can’t be read/], ['over 100%', /more than 100%/], ['below zero', /below zero/], ['unknown grade', /not on your scale/]]) ok(`Review: ${n}`, re.test(t), t);
    const clean = await setup('gpa4', (v) => { course(v, 'A1', 'T2', { cutoffs: 'A 90' }); part(v, 'A1', 'Quiz', 1); task(v, 'A1', 'Quiz', 'Q1', 9, 10); }); ok('Review: nothing for clean notes', T.gradeSetupIssues(clean.P, clean.P.result).length === 0); }
  // ---- final grades for a term ----
  { const { v, P } = await setup('gwa', (v) => { course(v, 'A1', 'T2'); course(v, 'A2', 'T2'); course(v, 'A3', 'T2', { status: 'Withdrawn' }); }), x = form(new T.FinalGradesModal(P, T.sortedTerms(P)[1]));
    ok('final grades: withdrawn courses are left out', x.rows.length === 2); ok('final grades: a term past its end is offered as over', x.finish === true);
    x.rows[0].v = '1.5x'; await x._save(); ok('final grades: a typo is refused', /not a grade/.test(x.msg.text()));
    x.rows[0].v = '1.50'; await x._save(); ok('final grades: only what was typed is saved', v.map.get(`${D}/Courses/A1.md`).fm.official_grade === '1.50' && !('official_grade' in v.map.get(`${D}/Courses/A2.md`).fm) && v.map.get(`${D}/Terms/T2.md`).fm.status === 'Completed'); }
  // ---- the degree on Compare courses ----
  { const { P } = await setup('gwa', (v) => { course(v, 'A1', 'T1', { official_grade: '1.50' }); course(v, 'A2', 'T1', { official_grade: '2.00' }); course(v, 'A4', 'T1', {}); course(v, 'A3', 'T2'); part(v, 'A3', 'Quiz', 1); task(v, 'A3', 'Quiz', 'Q1', 9, 10); });
    T.getCFG().degree = { required: 120, priorUnits: 30, priorAverage: 1.75 }; T.getCFG().grading.honors = [{ name: 'Cum Laude', threshold: 1.75, scope: 'degree' }];
    const el = new stub.El('div'); T.degreeSection(P, P.result, el); const t = el.text();
    ok('degree: average, units and honors', /1\.75 .*overall GWA/.test(t) && /36 of 120 units finished/.test(t) && /Cum Laude/.test(t) && /or lower on the units left/.test(t), t);
    ok('degree: what is left out is named', /Left out: .*A4.*no final grade/.test(t), t); ok('degree: says it is unofficial', /Unofficial/.test(t));
    const x = form(new T.DegreeModal(P)); x.v.priorAverage = '9'; await x._save(); ok('degree: an average off the scale is refused', /between 1 and 5/.test(x.msg.text()) && T.getCFG().degree.priorAverage === 1.75, x.msg.text()); }
  // ---- notes linked to a course ----
  { const { v, P } = await setup('gwa', (v) => { course(v, 'A1', 'T2'); v.add('Lectures/One.md', { course: L(`${D}/Courses/A1`, 'A1') }); v.add('Lectures/Two.md', { reviewed: '2026-01-05' }); v.add('Home.md', {}); part(v, 'A1', 'Quiz', 1); });
    const c = P.records.courses[0]; P.app.metadataCache.resolvedLinks = { 'Lectures/One.md': { [c.path]: 1 }, 'Lectures/Two.md': { [c.path]: 1 }, 'Home.md': { [c.path]: 1 }, [`${D}/Grade Components/A1 Quiz.md`]: { [c.path]: 1 } };
    ok('notes: your own notes only, not reviewed first', T.notesOf(P, c).map((n) => n.name).join() === 'One,Two', T.notesOf(P, c).map((n) => n.path));
    await T.markReviewed(P, T.notesOf(P, c)[0]); ok('notes: reviewed is a date on the note', /^\d{4}-\d\d-\d\d$/.test(v.map.get('Lectures/One.md').fm.reviewed)); }
  // ---- the heading of Courses in every state: none, a little, some, all, official ----
  { const head = async (grades) => { const { P } = await setup('percentage', (v) => { grades.forEach(([raw, more, og], i) => { const n = `C${i}`; course(v, n, 'T2', og ? { official_grade: og } : {}); part(v, n, 'Quizzes', more ? 0.1 : 1); if (more) part(v, n, 'Final', 0.9); if (raw !== null) task(v, n, 'Quizzes', 'Q1', raw, 10); }); }); const h = T.coursesHeadline(P, P.result), el = new stub.El('div'); T.RENDER['acad-manager'](el, P, P.result, {}, {}); return [h.title, h.sub, el.text()]; };
    const none = await head([[null], [null]]), little = await head([[9, true], [8, true]]), some = await head([[9], [null]]), all = await head([[9], [8]]), off = await head([[9, false, '91'], [8, false, '82']]);
    ok('heading: nothing graded', /No course has a grade yet/.test(none[1]), none);
    ok('heading: no average in the title from a little work', !/\d/.test(little[0]) && /85.* so far, from the 10%/.test(little[1]), little.slice(0, 2));
    ok('heading: some courses graded', /3 of 6 credits have a grade/.test(some[1]), some.slice(0, 2)); ok('heading: all scored', /All 6 credits have a calculated grade/.test(all[1]), all.slice(0, 2)); ok('heading: all official', /an official grade/.test(off[1]), off.slice(0, 2));
    { const { P } = await setup('gwa', (v) => { course(v, 'Y1', 'T2'); part(v, 'Y1', 'Exam', 1); task(v, 'Y1', 'Exam', 'E', 9, 10); }); ok('heading: scores but no minimums', /^No GWA yet. It needs the grade minimums/.test(T.coursesHeadline(P, P.result).sub), T.coursesHeadline(P, P.result).sub); }
    { const { P } = await setup('gpa4', (v) => course(v, 'Z1', 'T2', { units: null, official_grade: 'A' })); ok('heading: a grade without units', /^No average yet/.test(T.coursesHeadline(P, P.result).sub), T.coursesHeadline(P, P.result).sub); }
    ok('a part with one score is said to count as finished', /counts Quizzes as finished/.test(little[2]) && !/as finished/.test(all[2])); }
  // ---- a finished term suggests the next one as current ----
  { const { P } = await setup('gwa'); ok('new term: current when the last one is over', new T.TermModal(P).v.active === true); }
  { const { P } = await setup('gwa', (v) => { Object.assign(v.map.get(`${D}/Terms/T2.md`).fm, { end: '2999-01-01' }); }); ok('new term: not while the current one runs', new T.TermModal(P).v.active === false); }
  console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
