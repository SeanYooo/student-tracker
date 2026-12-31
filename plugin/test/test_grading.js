// Run: node plugin/test/test_grading.js
// Grading edge cases, school profiles, syllabus lines, degree progress and dates across clock changes.
// Every record and school here is made up. The date checks run again in time zones that change their clocks.
'use strict';
const path = require('path'), { spawnSync } = require('child_process');
const C = require(path.join(__dirname, '..', 'src', 'core.js'));
let pass = 0, fail = 0;
function eq(name, got, want) { const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : (fail++, console.log(`FAIL ${name}\n  got:  ${JSON.stringify(got)}\n  want: ${JSON.stringify(want)}`)); }
const near = (name, got, want) => eq(name, Math.abs(got - want) < 1e-9, true);
const clone = (o) => JSON.parse(JSON.stringify(o));
const preset = (k, mins, extra) => { const g = clone(C.GRADING_PRESETS[k]); (mins || []).forEach((m, i) => { g.scale[i].min = m; }); return Object.assign(g, extra || {}); };

// ---------------------------------------------------------------- dates: checked against plain counting, day by day
function dates() {
  const step = { Weekly: 7, 'Every 2 weeks': 14 }, months = { Monthly: 1, 'Every 3 months': 3, 'Every 6 months': 6, Yearly: 12 };
  // The simple, slow answer: list due dates one by one until one is today or later
  const slow = (d, f, now) => { for (let i = 0; ; i++) { const x = step[f] ? new Date(d.getFullYear(), d.getMonth(), d.getDate() + i * step[f]) : C.addMonths(d, i * months[f]); if (C.ymd(x) >= C.ymd(now)) return C.ymd(x); } };
  const bad = [];
  for (const start of ['2026-01-05', '2026-01-31', '2026-02-28', '2026-03-01', '2026-03-29', '2026-10-31', '2027-11-07'])
    for (const f of [...Object.keys(step), ...Object.keys(months)])
      for (let i = 0; i < 800; i += 1) for (const h of [0, 23]) {
        const d = C.parseDate(start), now = new Date(d.getFullYear(), d.getMonth(), d.getDate() + i, h, 30), got = C.ymd(C.nextDue(d, f, now));
        if (got !== slow(d, f, now)) bad.push([start, f, C.ymd(now), h, got]);
      }
  eq('next due date matches plain counting', bad.slice(0, 3), []);
  eq('a missed weekly bill is found, and the search ends', C.missedDue('2026-03-02', 'Weekly', [], new Date(2026, 5, 10)), '2026-06-08');
  eq('days between dates ignore clock changes', C.daysBetween(new Date(2026, 2, 9), new Date(2026, 2, 7)), 2);
  eq('no months added', C.ymd(C.addMonths(new Date(2028, 0, 31), 1)), '2028-02-29');
  eq('back a month from the 31st', C.ymd(C.addMonths(new Date(2026, 2, 31), -1)), '2026-02-28');
  eq('whole months between', [C.monthsBetween(new Date(2026, 5, 15), new Date(2026, 0, 15)), C.monthsBetween(new Date(2026, 5, 14), new Date(2026, 0, 15))], [5, 4]);
}
dates();
if (process.argv[2] === 'dates') { console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); }
for (const TZ of ['America/New_York', 'Europe/London', 'Asia/Manila', 'Australia/Sydney', 'America/Santiago']) {
  const r = spawnSync(process.execPath, [__filename, 'dates'], { env: Object.assign({}, process.env, { TZ }), timeout: 60000, encoding: 'utf8' });
  eq(`dates in ${TZ}`, r.status, 0); if (r.status) console.log(r.stdout);
}
eq('a day that does not exist is no date', [C.parseDate('2026-02-31'), C.parseDate('2026-13-01')], [null, null]);

// ---------------------------------------------------------------- a course's own minimums on top of the defaults
{
  const g = preset('gpa4', [93, 90, 87, 83, 80, 77, 73, 70, 67, 63, 60]), at = (p, cutoffs) => C.gradeFor(p, { cutoffs }, g);
  eq('one own minimum, the rest from the defaults', [at(94, 'A 95'), at(96, 'A 95'), at(85, 'A 95')], ['A-', 'A', 'B']);
  eq('a curve: defaults that no longer fit are unknown, never a wrong grade', [at(81, 'A 80'), at(79, 'A 80'), at(60, 'A 80')], ['A', '', '']);
  eq('filling the gap brings the grades back', at(76.5, 'A 80, A- 79, B+ 78.5, B 78, B- 77.5'), 'C');
  // No course that had a grade before may get a different one: old rule = own minimums only
  const old = (p, own) => { for (const r of g.scale.slice(0, -1)) { if (own[r.label] === undefined) return ''; if (p >= own[r.label]) return r.label; } return 'F'; };
  let changed = 0, seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 20000; i++) { const own = {}; let top = 100; for (const r of g.scale.slice(0, -1)) { top -= rnd() * 9; if (rnd() < 0.7) own[r.label] = Math.round(top); } const p = rnd() * 100, was = old(p, own); if (Object.keys(own).length && was && was !== at(p, C.formatCutoffs(own, g))) changed++; }
  eq('20,000 random courses: no existing grade changes', changed, 0);
  const uk = { kind: 'letter', higherIsBetter: true, scale: [{ label: 'Upper Second', points: 2 }, { label: 'Third', points: 1 }, { label: 'Fail', points: 0 }] };
  eq('grade names with spaces', C.gradeFor(61, { cutoffs: 'Upper Second 60, Third 40' }, uk), 'Upper Second');
  eq('grade names in any case', C.gradeFor(95, { cutoffs: 'a 93' }, preset('gpa4')), 'A');
  eq('1.0 finds the 1.00 row', C.gradeFor(97, { cutoffs: '1.0 96' }, preset('gwa')), '1.00');
  eq('good minimums have no problems', C.cutoffProblems('A 93, A- 90', g), []);
  for (const [n, t, re] of [['out of order', 'A 80, A- 90', /A- \(90\) should be lower than A \(80\)/], ['over 100', 'A 105', /between 0 and 100/], ['equal', 'A 90, A- 90', /should be lower/], ['twice', 'A 90, a 91', /twice/], ['another scale', '1.00 90', /not a grade on your scale/], ['no number', 'A ninety', /should look like/], ['failing', 'F 10', /failing/]]) eq(`problem found: ${n}`, re.test(C.cutoffProblems(t, g).join(' ')), true);
  eq('default minimums out of order', C.scaleProblems(preset('gpa4', [90, 93])).length, 1);
  eq('shipped scales are in order', Object.values(C.GRADING_PRESETS).map((x) => C.scaleProblems(x).length), [0, 0, 0, 0]);
}
// ---------------------------------------------------------------- parts of a grade: items still to come, dropped scores
{
  const m = (s, n, fm) => C.componentMath(s, n, fm || {}), r = (o) => ['avg', 'earned', 'best'].map((k) => Math.round(o[k] * 1e4) / 1e4);
  eq('one quiz scored, none expected', r(m([0.5], 1)), [0.5, 0.5, 0.5]);
  eq('one quiz scored of five expected', r(m([0.5], 1, { expected_items: 5 })), [0.5, 0.1, 0.9]);
  eq('more entered than expected', r(m([1, 1, 0], 3, { expected_items: 2 })), [0.6667, 0.6667, 0.6667]);
  eq('lowest one dropped', r(m([1, 0.8, 0.2], 3, { drop_lowest: 1 })), [0.9, 0.9, 0.9]);
  eq('the first score is never dropped', r(m([0.4], 4, { drop_lowest: 1 }))[0], 0.4);
  eq('dropping: worst and best case', r(m([1, 0.4], 4, { drop_lowest: 1 })), [1, 0.4667, 1]);
  eq('dropping more than there are', r(m([0.7], 1, { drop_lowest: 5 })), [0.7, 0.7, 0.7]);
  eq('odd values are ignored', r(m([0.5, 0.7], 2, { drop_lowest: 'one', expected_items: -3 })), [0.6, 0.6, 0.6]);
  // Bounds hold whatever the rest turns out to be
  let out = 0; for (let i = 0; i < 3000; i++) { const n = 1 + i % 6, k = i % (n + 1), all = Array.from({ length: n }, (_, j) => ((i * 7919 + j * 104729) % 101) / 100), fm = { expected_items: n, drop_lowest: i % 3 }, now = m(all.slice(0, k), k, fm), end = m(all, n, fm); if (end.earned < now.earned - 1e-9 || end.earned > now.best + 1e-9) out++; }
  eq('3,000 random parts end between earned and best', out, 0);
  const R = { tasks: [{ path: 't', fm: { course: ['c'], component: ['g'], raw_score: 5, total_score: 10 } }], courses: [{ path: 'c', fm: { units: 3 } }], components: [{ path: 'g', fm: { course: ['c'], weight: 0.2, expected_items: 5 } }], terms: [], transactions: [], accounts: [], categories: [], goals: [], bills: [], dashboard: [] };
  const p = C.computeAll(R, new Date(2030, 0, 1), { grading: preset('gpa4') }).parts.get('c');
  eq('one quiz of five leaves the rest open', [p.locked, p.open, p.lost, p.scored], [0.02, 0.96, 0.02, 0.04]);
}
// ---------------------------------------------------------------- marks that are not on the scale
{
  const pm = C.parseMarks('INC pending, P credit, 4.00 conditional, X conditional 4');
  eq('marks are read', [pm.marks.length, pm.problems.length, pm.marks[2].points], [4, 0, 4]);
  eq('marks survive being written', C.parseMarks(pm.marks.map(C.formatMark)).marks, pm.marks);
  eq('a mark without a meaning is a problem', C.parseMarks('INC, Z conditional').problems.length, 2);
  const g = preset('gwa', [], { marks: pm.marks });
  eq('4.00 counts and is not failing', [C.gradeValue('4.0', g), C.isFailing('4.00', g)], [{ counts: true, points: 4, dropped: false }, false]);
  eq('INC does not count', C.gradeValue('INC', g).counts, false);
}
// ---------------------------------------------------------------- a calculated grade typed over in the note
{
  const g = preset('gwa', [97, 94, 91, 88, 85, 82, 79, 76, 75]);
  const c = (o) => ({ path: 'c', fm: Object.assign({ course_code: 'X 1', live_pct: 0.89, calc_grade: '1.75', final_grade: '1.75', grade_points: 1.75, graded_units: 3, weighted_points: 5.25 }, o) });
  eq('nothing wrong', C.handEdits({ courses: [c()] }, g), []);
  eq('final grade typed over', C.handEdits({ courses: [c({ final_grade: '1.00' })] }, g), ['X 1']);
  eq('grade points typed over', C.handEdits({ courses: [c({ grade_points: 1 })] }, g), ['X 1']);
  eq('another school\'s grades are not a slip', C.handEdits({ courses: [c({ calc_grade: 'B+', final_grade: 'B+', grade_points: 3.3, weighted_points: 9.9 })] }, g), null);
  eq('one slip next to a real clash: hold', C.handEdits({ courses: [c({ final_grade: '1.00' }), c({ calc_grade: 'B', final_grade: 'B', grade_points: 3, weighted_points: 9 })] }, g), null);
}
// ---------------------------------------------------------------- transactions typed by hand
{
  const t = (o) => C.txnDerived({ path: 'x', fm: Object.assign({ type: 'Expense', amount: 5, date: '2026-05-01', account: ['a'], category: ['c'] }, o) }).fix;
  eq('hand-typed values that cannot be used are reported', [t({}), t({ type: 'expense' }), t({ date: '12/05/2026' }), t({ date: '2026-02-31' })], [C.FIX.OK, C.FIX.MISSING, C.FIX.MISSING, C.FIX.MISSING]);
}
// ---------------------------------------------------------------- the line from a syllabus
{
  const w = (t) => { const r = C.parseWeights(t); return [r.parts.map((p) => `${p.name}=${p.weight}`).join('|'), r.total, r.problems.length]; };
  eq('plain', w('Quizzes 20, Midterm 30, Finals 50'), ['Quizzes=20|Midterm=30|Finals=50', 100, 0]);
  eq('percent signs, colons, lines', w('Quizzes: 20%\n- Midterm - 30%\nFinals (50%)'), ['Quizzes=20|Midterm=30|Finals=50', 100, 0]);
  eq('weight first', w('20% Quizzes; 30% for Midterm'), ['Quizzes=20|Midterm=30', 50, 0]);
  eq('numbers in names', w('Exam 1 20, Exam 2 30'), ['Exam 1=20|Exam 2=30', 50, 0]);
  eq('decimals', w('Labs 12.5'), ['Labs=12.5', 12.5, 0]);
  const three = ['Quizzes=20|Midterm=30|Finals=50', 100, 0];
  for (const x of ['Quizzes 20% Midterm 30% Finals 50%', 'Quizzes (20%) Midterm (30%) Finals (50%)', 'Quizzes 20% | Midterm 30% | Finals 50%', 'Quizzes 20% + Midterm 30% and Finals 50%', '20% Quizzes 30% Midterm 50% Finals', 'Quizzes\t20%\tMidterm\t30%\tFinals\t50%']) eq('run together: ' + x, w(x), three);
  eq('dashes are not part of a name', [w('20% - Quizzes'), w('Midterm — 30%'), w('– Labs – 10%')].map((x) => x[0]), ['Quizzes=20', 'Midterm=30', 'Labs=10']);
  eq('a percentage inside a name stays', [w('Quiz (best 80%) 20%'), w('20% Quiz (best 80%)')], [['Quiz (best 80%)=20', 20, 0], ['Quiz (best 80%)=20', 20, 0]]);
  eq('two parts it cannot tell apart are named, not merged', [w('Quizzes 20% (10 items) Midterm 30%')].map((x) => [x[0], x[2]]), [['', 1]]);
  eq('no percent signs: split only when it adds up to 100', ['Quizzes 20 Midterm 30 Finals 50', 'Quizzes 20\tMidterm 30.5\tFinals 49.5', 'Module 10 Quiz 20', 'Exam 1 20'].map((x) => w(x)[0]), ['Quizzes=20|Midterm=30|Finals=50', 'Quizzes=20|Midterm=30.5|Finals=49.5', 'Module 10 Quiz=20', 'Exam 1=20']);
  eq('ordinals', [w('Exam 20% 2nd Exam 30%'), w('20% for Finals and 5% for 2nd Exam'), w('A 5% | 2nd Exam 6%')].map((x) => x[0]), ['Exam=20|2nd Exam=30', 'Finals=20|2nd Exam=5', 'A=5|2nd Exam=6']);
  eq('a percentage that describes a part is not a weight', ['Attendance 80% minimum 10%', 'Top 10% quiz 20%', 'Quizzes 10% each 30%', 'Top 10% quiz 30', 'Attendance 80 % minimum 20', 'Top 10 % quiz 90'].map((x) => { const r = w(x); return [r[0], r[2]]; }), [['Attendance 80% minimum=10', 0], ['Top 10% quiz=20', 0], ['Quizzes 10% each=30', 0], ['Top 10% quiz=30', 0], ['Attendance 80 % minimum=20', 0], ['Top 10 % quiz=90', 0]]);
  eq('pasted names that end in a number', w(C.oneLine('Exam 1\n20%\nExam 2\n30%')), ['Exam 1=20|Exam 2=30', 50, 0]);
  eq('pasted lines', ['Quizzes 20\nMidterm 30\r\nFinals 50\n', '- Quizzes 20%,\n\n- Midterm 30%\n- Finals 50%', 'Quizzes\n20%\nMidterm\n30%\nFinals\n(50%)', 'Quizzes\t20\nMidterm\t30\nFinals\t50'].map((x) => w(C.oneLine(x))), [three, three, three, three]);
  eq('one pasted line is unchanged', C.oneLine('Quizzes 20, Midterm 30'), 'Quizzes 20, Midterm 30');
  eq('over 100', w('A 60, B 50')[2], 1); eq('twice', w('Quiz 10, quiz 20')[2], 1); eq('no number', w('Attendance')[2], 1); eq('only a number', w('20')[2], 1); eq('zero', w('Bonus 0')[2], 1); eq('empty', w('  '), ['', 0, 0]);
}
// ---------------------------------------------------------------- school profiles
{
  const base = { schoolName: '', gradingPreset: 'gpa4', grading: preset('gpa4'), termPreset: 'semesters', termPeriods: ['Fall', 'Spring'], termName: '{period} {year}', yearSpans: true, currency: 'USD', locale: 'en-US', weekStart: 0, datePaste: 'MDY', submissionTypes: ['Online'], retakes: 'all', degree: { required: 120 } };
  const mine = Object.assign({}, base, { schoolName: 'Example University', gradingPreset: 'gwa', grading: preset('gwa', [97, 94], { marks: C.parseMarks('4.00 conditional').marks, honors: [{ name: 'Cum laude', threshold: 1.75, scope: 'degree' }] }), retakes: 'latest', dismissed: { 'My Bank': 1 } });
  const text = JSON.stringify(C.profileFromSettings(mine), null, 2);
  eq('a profile holds nothing personal', /USD|en-US|120|My Bank|dismissed|Online/.test(text), false);
  const r = C.settingsFromProfile(text, base);
  eq('a profile reads back', r.problems, []);
  eq('with the same grading', C.gradingKey(Object.assign({}, base, r.settings)), C.gradingKey(Object.assign({}, mine, { gradingPreset: 'custom' })));
  eq('and only the fields a profile may change', Object.keys(r.settings).sort(), ['grading', 'gradingPreset', 'retakes', 'schoolName', 'termName', 'termPeriods', 'termPreset', 'yearSpans']);
  eq('pasted with a code fence', C.settingsFromProfile('```json\n' + text + '\n```', base).problems, []);
  const bad = (n, ch) => { const p = JSON.parse(text); ch(p); const x = C.settingsFromProfile(JSON.stringify(p), base); eq(`profile refused: ${n}`, x.settings === null && x.problems.length > 0, true); };
  bad('another format', (p) => { p.format = 'x'; }); bad('newer', (p) => { p.version = 2; }); bad('one grade', (p) => { p.grading.scale.length = 1; }); bad('grade twice', (p) => { p.grading.scale[1].label = '1.0'; });
  bad('grades out of order', (p) => { p.grading.scale[0].points = 9; }); bad('minimums out of order', (p) => { p.grading.scale[1].min = 99; }); bad('points as text', (p) => { p.grading.scale[0].points = 'best'; });
  bad('a comma in a name', (p) => { p.grading.scale[0].label = 'A, B'; }); bad('no terms', (p) => { p.terms.periods = []; }); bad('odd kind', (p) => { p.grading.kind = 'vibes'; }); bad('mark also on the scale', (p) => { p.grading.marks = ['5.00 conditional']; }); bad('retakes', (p) => { p.retakes = 'mine'; });
  for (const x of ['', 'hello', '[]', 'null', '{"format":"student-tracker-profile","version":1}', 'x'.repeat(30000)]) eq(`not a profile: ${x.slice(0, 12)}`, C.settingsFromProfile(x, base).settings, null);
  const evil = C.settingsFromProfile(text.replace('"school"', '"__proto__": {"polluted": true}, "currency": "EUR", "school"'), base);
  eq('extra keys are ignored', [evil.problems.length, 'currency' in evil.settings, ({}).polluted], [0, false, undefined]);
  const R = { courses: [{ path: 'a', fm: { course_code: 'CS 1', official_grade: 'B+' } }, { path: 'b', fm: { official_grade: '1.5' } }, { path: 'c', fm: { official_grade: 'INC' } }, { path: 'd', fm: { official_grade: 'DRP' } }] };
  eq('grades a new scale would drop are named', C.gradesLost(R, preset('gwa')).map((x) => x.grade), ['B+']);
  // The settings note keeps all of it
  const n = C.settingsFromNote(clone(C.noteFromSettings(mine)));
  eq('note: marks, honors scope, retakes and degree', [n.checked, n.settings.grading.marks, n.settings.grading.honors, n.settings.retakes, n.settings.degree], [true, mine.grading.marks, mine.grading.honors, 'latest', { required: 120 }]);
}
// ---------------------------------------------------------------- degree progress
{
  const terms = [['T1', 'Completed'], ['T2', 'Completed'], ['T3', 'Active']].map(([p, status]) => ({ path: p, fm: { term: p, status } }));
  const co = (path, term, code, units, official, extra) => ({ path, fm: Object.assign({ course_code: code, term: [term], units, official_grade: official }, extra || {}) });
  const run = (courses, o = {}) => C.degreeProgress(Object.assign({ courses, terms, derived: new Map(), grading: preset('gwa'), degree: {} }, o));
  const two = [co('a', 'T1', 'M 1', 3, '1.00'), co('b', 'T2', 'M 2', 5, '2.00')];
  const p = run(two, { degree: { required: 20 } });
  near('average is weighted by units, not by term', p.average, 13 / 8);
  eq('units done and left', [p.completed, p.remaining, p.required], [8, 12, 20]);
  eq('trend', p.trend.map((t) => [t.path, t.average, Math.round(t.soFar * 1e4) / 1e4, t.units]), [['T1', 1, 1, 3], ['T2', 2, 1.625, 5]]);
  // Retakes, by policy
  const re = [co('a', 'T1', 'M 1', 3, '5.00'), co('b', 'T2', 'm-1', 3, '1.00')];
  eq('retake: every attempt counts', [run(re).average, run(re).completed], [3, 3]);
  eq('retake: latest', run(re, { retakes: 'latest' }).average, 1);
  const worse = [co('a', 'T1', 'M 1', 3, '2.00'), co('b', 'T2', 'M 1', 3, '3.00', { retake: true })];
  eq('retake: best keeps the better one', [run(worse, { retakes: 'best' }).average, run(worse, { retakes: 'latest' }).average, run(worse).completed], [2, 3, 3]);
  eq('the same code passed twice is two courses', run([co('a', 'T1', 'PE 2', 2, '1.00'), co('b', 'T2', 'PE 2', 2, '1.50')], { retakes: 'latest' }), Object.assign({}, run([co('a', 'T1', 'PE 2', 2, '1.00'), co('b', 'T2', 'PE 3', 2, '1.50')], { retakes: 'latest' })));
  // Marks and odd ones
  const g4 = preset('gwa', [], { marks: C.parseMarks('4.00 conditional').marks });
  eq('4.00: in the average, not completed', (({ average, completed }) => [average, completed])(run([co('a', 'T1', 'X', 3, '4.00')], { grading: g4 })), [4, 0]);
  eq('P completes, INC waits, W is left out, zero units is deliberate', (({ average, completed, missing }) => [average, completed, missing.length])(run([co('a', 'T1', 'A', 3, 'P'), co('b', 'T1', 'B', 3, 'INC'), co('c', 'T1', 'C', 3, 'DRP'), co('d', 'T1', 'D', 0, '1.00')])), [null, 3, 0]);
  eq('what cannot be counted is named', run([co('a', 'T1', 'A', null, '1.00'), co('b', 'T1', 'B', 3, 'ZZ'), co('c', 'T1', 'C', 3, null)]).missing.map((m) => [m.name, m.why]), [['A', 'units'], ['B', 'grade-unknown'], ['C', 'grade']]);
  // Units from before
  const before = { required: 100, priorUnits: 50, priorAverage: 2 };
  near('earlier units join the average', run(two, { degree: before }).average, (100 + 13) / 58);
  eq('earlier units without an average', (({ partial, completed, honors }) => [partial, completed, honors.length])(run(two, { degree: { required: 100, priorUnits: 50 } })), [true, 58, 0]);
  // Honors
  const gh = preset('gwa', [], { honors: [{ name: 'Cum laude', threshold: 1.75, scope: 'degree' }, { name: 'Summa', threshold: 1.2, scope: 'degree' }, { name: 'Term list', threshold: 1.5 }] });
  const h = run(two, { grading: gh, degree: { required: 20 } }).honors;
  eq('honors: what the rest has to average, rounded to the safe side', h.map((x) => [x.name, x.state, x.need]), [['Summa', 'out', null], ['Cum laude', 'reach', 1.83]]);
  eq('honors: finished', run(two, { grading: gh, degree: { required: 8 } }).honors.map((x) => x.state), ['missed', 'met']);
  eq('degree honors never label one term', [C.honorsFor(1.1, gh).name, C.honorsFor(1.1, gh, 'degree').name], ['Term list', 'Summa']);
  // If this term holds
  const live = run(two.concat(co('c', 'T3', 'M 3', 3, null)), { derived: new Map([['c', { final_grade: '1.00' }]]) });
  eq('a course in progress is never in the recorded figures', [live.average, live.completed], [13 / 8, 8]); near('it only shows as "if this term holds"', live.projected.average, 16 / 11);
  // Percentages
  const pc = preset('percentage'); eq('percentage without a pass mark says so', run([co('a', 'T1', 'A', 3, '40')], { grading: pc }).noPassMark, true);
  eq('percentage with one', run([co('a', 'T1', 'A', 3, '40')], { grading: Object.assign({}, pc, { passMark: 50 }) }).completed, 0);
  eq('empty', (({ average, completed, trend }) => [average, completed, trend])(run([])), [null, 0, []]);
}
{ // Failed once under "latest": finishing the degree means passing it, so honors are still possible
  const g = JSON.parse(JSON.stringify(C.GRADING_PRESETS.gwa)); g.honors = [{ name: 'H', threshold: 1.75, scope: 'degree' }];
  const co = (n, og, term) => ({ path: n, fm: { course_code: n.slice(0, 2), units: 3, official_grade: og, term: `[[${term}]]` } });
  const run = (courses, retakes) => C.degreeProgress({ courses, terms: [{ path: 'T1.md', fm: {} }, { path: 'T2.md', fm: {} }], derived: new Map(), grading: g, degree: { required: 12 }, retakes });
  const early = [co('M1', '5.00', 'T1'), co('M2', '1.00', 'T1')];
  const a = run(early, 'latest').honors[0], b = run(early, 'all').honors[0], c = run(early.concat([co('M1b', '1.50', 'T2'), co('M3', '1.50', 'T2'), co('M4', '1.50', 'T2')]), 'latest').honors[0];
  eq('retake replaces the failure: still in reach', [a.state, a.need], ['reach', 2]); eq('every attempt counts: out of reach', b.state, 'out'); eq('and finishing that way does reach it', c.state, 'met');
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
