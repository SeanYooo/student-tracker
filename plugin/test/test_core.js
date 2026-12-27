// Run: node plugin/test/test_core.js
// Every record here is made up. Each grading preset gets its own section.
'use strict';
const path = require('path');
const C = require(path.join(__dirname, '..', 'src', 'core.js'));

let pass = 0, fail = 0;
function eq(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  if (!ok) console.log(`FAIL ${name}\n  got:  ${JSON.stringify(got)}\n  want: ${JSON.stringify(want)}`);
}
const NOW = new Date(2030, 2, 10, 15, 0, 0); // 10 March 2030, mid-afternoon
const clone = (o) => JSON.parse(JSON.stringify(o));
// A grading preset with cutoffs filled in, the way the Settings screen stores it
function withCutoffs(key, mins, extra) {
  const g = clone(C.GRADING_PRESETS[key]);
  g.scale.forEach((r, i) => { if (mins[i] !== undefined) r.min = mins[i]; });
  return Object.assign(g, extra || {});
}
const empty = () => ({ tasks: [], courses: [], components: [], terms: [], transactions: [], accounts: [], categories: [], goals: [], bills: [], dashboard: [] });
// One term; each course gets one component (weight 1) and one scored task at `pct` percent
function term(courses) {
  const R = empty();
  R.terms.push({ path: 'T/Fall.md', fm: { term: 'Fall 2030' } });
  courses.forEach((c, i) => {
    const cp = `C/${i}.md`;
    R.courses.push({ path: cp, fm: Object.assign({ course_code: 'X' + i, term: ['T/Fall.md'], units: 3 }, c.fm || {}) });
    if (c.pct !== undefined) {
      R.components.push({ path: `G/${i}.md`, fm: { component: 'All', course: [cp], weight: 1 } });
      R.tasks.push({ path: `K/${i}.md`, fm: { title: 't', course: [cp], component: [`G/${i}.md`], raw_score: c.pct, total_score: 100, done: true, date: '2030-03-01' } });
    }
  });
  return R;
}
const run = (R, grading) => C.computeAll(R, NOW, { grading });
const termOf = (res) => res.terms[0];

// ---------------------------------------------------------------- shared rules
{
  const R = empty();
  R.tasks.push(
    { path: 'a', fm: { date: '2030-03-10', done: false } },
    { path: 'b', fm: { date: '2030-03-11', done: false } },
    { path: 'c', fm: { date: '2030-03-12', done: false } },
    { path: 'd', fm: { date: '2030-03-09', done: false } },
    { path: 'e', fm: { done: false } },
    { path: 'f', fm: { date: '2030-03-01', done: true } },
  );
  const f = run(R, C.GRADING_PRESETS.gpa4).fields;
  eq('due today', f.get('a').days_left, 'Due today');
  eq('due tomorrow', f.get('b').days_left, 'Due tomorrow');
  eq('2 days', f.get('c').days_left, '2 days');
  eq('overdue', f.get('d').days_left, 'Overdue');
  eq('no date', f.get('e').days_left, 'No date');
  eq('done', f.get('f').days_left, 'Done');
  eq('days_until is a number', f.get('b').days_until, 1);
  eq('days fields are volatile', C.VOLATILE.tasks.includes('days_left') && C.VOLATILE.tasks.includes('days_until'), true);
}
{
  eq('parseCutoffs', C.parseCutoffs('A 93, B+: 87; B=81%\n bad'), { A: 93, 'B+': 87, B: 81 });
  const g = withCutoffs('qpi', [92, 87, 80, 75, 70, 65, 60]);
  eq('formatCutoffs', C.formatCutoffs({ A: 90, B: 80 }, g), 'A 90, B 80');
  eq('course cutoffs replace defaults', C.gradeFor(91, { cutoffs: 'A 90, B+ 85, B 80, C+ 75, C 70, D+ 65, D 60' }, g), 'A');
  eq('defaults when course has none', C.gradeFor(91, {}, g), 'B+');
  eq('course lists only A: the rest come from the defaults', C.gradeFor(50, { cutoffs: 'A 90' }, g), 'F');
  eq('course lists only A, no defaults: below A is unknown', C.gradeFor(50, { cutoffs: 'A 90' }, C.GRADING_PRESETS.qpi), '');
  eq('course lists only A: above A is A', C.gradeFor(95, { cutoffs: 'A 90' }, g), 'A');
}
{
  const res = run(term([{ pct: 95 }]), C.GRADING_PRESETS.qpi); // preset has no cutoffs
  eq('no cutoffs anywhere: no calculated grade', res.fields.get('C/0.md').final_grade, '');
  eq('no cutoffs anywhere: no average', termOf(res).average, null);
  eq('no cutoffs anywhere: units without grade', termOf(res).units_without_grade, 3);
}
{
  const res = run(term([]), C.GRADING_PRESETS.gpa4);
  eq('empty term: no average', termOf(res).average, null);
  eq('empty term: no honors', termOf(res).honors, '');
}

// ---------------------------------------------------------------- GPA 4.0
{
  const g = withCutoffs('gpa4', [93, 90, 87, 83, 80, 77, 73, 70, 67, 63, 60], { honors: [{ name: "Dean's List", threshold: 3.5 }] });
  eq('gpa: 94 is A', C.gradeFor(94, {}, g), 'A');
  eq('gpa: 85 is B', C.gradeFor(85, {}, g), 'B');
  eq('gpa: 59 is F', C.gradeFor(59, {}, g), 'F');
  const res = run(term([{ pct: 95 }, { pct: 85 }, { fm: { official_grade: 'W' }, pct: 20 }, { fm: { official_grade: 'INC' } }, { fm: { status: 'Withdrawn' }, pct: 10 }]), g);
  const t = termOf(res);
  eq('gpa: average of A and B', t.average, 3.5);
  eq('gpa: W and Withdrawn leave the units', t.total_units, 9);
  eq('gpa: INC is units without grade', t.units_without_grade, 3);
  eq('gpa: honors reached', t.honors, "Dean's List");
  eq('gpa: withdrawn course shows W', res.fields.get('C/4.md').final_grade, 'W');
  eq('gpa: official grade wins', run(term([{ fm: { official_grade: 'B-' }, pct: 99 }]), g).terms[0].average, 2.7);
  eq('gpa: F is failing', C.isFailing('F', g), true);
  eq('gpa: A is not failing', C.isFailing('A', g), false);
  const low = termOf(run(term([{ pct: 85 }]), g));
  eq('gpa: next honors band', [low.honors, low.next_name, low.gap], ['', "Dean's List", 0.5]);
}

// ---------------------------------------------------------------- GWA 1.00 to 5.00 (lower is better)
{
  const g = withCutoffs('gwa', [97, 94, 91, 88, 85, 82, 79, 76, 75], { honors: [{ name: 'With honors', threshold: 1.75 }] });
  eq('gwa: 98 is 1.00', C.gradeFor(98, {}, g), '1.00');
  eq('gwa: 89 is 1.75', C.gradeFor(89, {}, g), '1.75');
  eq('gwa: 74 is 5.00', C.gradeFor(74, {}, g), '5.00');
  const t = termOf(run(term([{ pct: 98 }, { pct: 92 }]), g));
  eq('gwa: average of 1.00 and 1.50', t.average, 1.25);
  eq('gwa: lower is better for honors', t.honors, 'With honors');
  const t2 = termOf(run(term([{ pct: 86 }]), g));
  eq('gwa: 2.00 misses 1.75 honors', [t2.honors, t2.next_name, t2.gap], ['', 'With honors', 0.25]);
  eq('gwa: official "1.0" matches "1.00"', termOf(run(term([{ fm: { official_grade: '1.0' } }]), g)).average, 1);
  eq('gwa: DRP is dropped', termOf(run(term([{ fm: { official_grade: 'DRP' } }, { pct: 98 }]), g)).total_units, 3);
  eq('gwa: 5.00 is failing', C.isFailing('5.00', g), true);
}

// ---------------------------------------------------------------- Percentage
{
  const g = Object.assign(clone(C.GRADING_PRESETS.percentage), { passMark: 75 });
  const res = run(term([{ pct: 90 }, { pct: 80 }, { fm: { official_grade: 'W' }, pct: 10 }]), g);
  eq('percentage: course grade is its percentage', res.fields.get('C/0.md').final_grade, '90');
  eq('percentage: unit-weighted average', termOf(res).average, 85);
  eq('percentage: W leaves the average', termOf(res).total_units, 6);
  eq('percentage: below pass mark fails', C.isFailing('70', g), true);
  eq('percentage: no task letter', res.fields.get('K/0.md').task_grade, '');
  eq('percentage: blank pass mark never fails', C.isFailing('10', C.GRADING_PRESETS.percentage), false);
}

// ---------------------------------------------------------------- QPI (half steps)
{
  const g = withCutoffs('qpi', [92, 87, 80, 75, 70, 65, 60], { honors: [{ name: 'First Honors', threshold: 3.7 }, { name: 'Second Honors', threshold: 3.35 }] });
  eq('qpi: 88 is B+', C.gradeFor(88, {}, g), 'B+');
  eq('qpi: 66 is D+', C.gradeFor(66, {}, g), 'D+');
  const t = termOf(run(term([{ pct: 95 }, { pct: 88 }]), g));
  eq('qpi: average of A and B+', t.average, 3.75);
  eq('qpi: highest band reached', t.honors, 'First Honors');
  const t2 = termOf(run(term([{ pct: 95 }, { pct: 81 }]), g));
  eq('qpi: middle band and next band', [t2.average, t2.honors, t2.next_name, t2.gap], [3.5, 'Second Honors', 'First Honors', 0.2]);
  eq('qpi: no honors configured', termOf(run(term([{ pct: 95 }]), withCutoffs('qpi', [92, 87, 80, 75, 70, 65, 60]))).honors, '');
}

// ---------------------------------------------------------------- Custom scale
{
  const g = { name: 'Custom', kind: 'letter', averageName: 'Score', higherIsBetter: true, decimals: 1,
    scale: [{ label: 'Distinction', points: 3, min: 85 }, { label: 'Merit', points: 2, min: 70 }, { label: 'Pass', points: 1, min: 50 }, { label: 'Fail', points: 0 }],
    dropped: ['Withdrawn'], honors: [] };
  const t = termOf(run(term([{ pct: 90 }, { pct: 72 }, { pct: 60, fm: { units: 6 } }]), g));
  eq('custom: weighted by units, 1 decimal', t.average, 1.8);
  eq('custom: labels', C.gradeFor(40, {}, g), 'Fail');
}

// ---------------------------------------------------------------- Money (currency comes from the formatter)
{
  const R = empty();
  R.accounts.push({ path: 'A/Wallet.md', fm: { account: 'Wallet', kind: 'Liquid', starting_balance: 1000 } });
  R.accounts.push({ path: 'A/Bank.md', fm: { account: 'Bank', kind: 'Liquid', starting_balance: 0 } });
  R.categories.push({ path: 'K/Food.md', fm: { category: 'Food', kind: 'Expense', monthly_limit: 500 } });
  R.categories.push({ path: 'K/Adj.md', fm: { category: 'Adjustment', kind: 'Adjustment' } });
  R.goals.push({ path: 'G/Trip.md', fm: { goal: 'Trip', target: 1000, deadline: '2030-12-31' } });
  R.transactions.push(
    { path: 'x1', fm: { date: '2030-03-02', type: 'Expense', amount: 450, category: ['K/Food.md'], account: ['A/Wallet.md'] } },
    { path: 'x2', fm: { date: '2030-03-03', type: 'Transfer', amount: 200, account: ['A/Wallet.md'], to_account: ['A/Bank.md'] } },
    { path: 'x3', fm: { date: '2030-03-04', type: 'Savings Deposit', amount: 100, account: ['A/Bank.md'], savings_goal: ['G/Trip.md'] } },
    { path: 'x4', fm: { date: '2030-03-05', type: 'Expense', amount: 25, category: ['K/Adj.md'], account: ['A/Bank.md'] } },
    { path: 'x5', fm: { date: '2030-03-06', type: 'Transfer', amount: 5, account: ['A/Bank.md'], to_account: ['A/Bank.md'] } },
  );
  const money = (v) => 'EUR ' + Number(v).toFixed(2);
  const res = C.computeAll(R, NOW, { grading: C.GRADING_PRESETS.gpa4, fmtMoney: money });
  const f = res.fields;
  eq('money: wallet balance', f.get('A/Wallet.md').current_balance, 350);
  eq('money: bank after adjustment', f.get('A/Bank.md').current_balance, 175);
  eq('money: free to spend excludes goals', f.get('A/Bank.md').free_to_spend, 75);
  eq('money: formatter is used', f.get('A/Wallet.md').balance, 'EUR 350.00');
  eq('money: adjustment is not spending', res.dashboard.expenses, 450);
  eq('money: near limit status', f.get('K/Food.md').status, C.BUDGET.NEAR);
  eq('money: same-account transfer flagged', f.get('x5').fix_needed, C.FIX.SAME);
  eq('money: checks pass', res.dashboard.checks.every((c) => c.ok), true);
  eq('money: default formatter has no symbol', C.plainMoney(-1234.5), '-1,234.50');
}

// ---------- parts of a grade ----------
{
  const R = empty(); R.courses.push({ path: 'C', fm: { units: 3 } });
  const comp = (p, w) => R.components.push({ path: p, fm: { course: ['C'], weight: w } }), task = (c, raw, tot) => R.tasks.push({ path: 'T' + R.tasks.length, fm: { course: ['C'], component: [c], raw_score: raw, total_score: tot } });
  const parts = () => C.computeAll(R, NOW).parts.get('C');
  eq('parts: no components', parts().locked, null);
  comp('E', 0.3); comp('M', 0.3); comp('F', 0.4);
  for (const x of [18, 17, 19, null]) task('E', x, 20); task('M', 71, 100); task('F', null, 100);
  eq('parts: worked example', parts(), { locked: 0.4155, open: 0.475, lost: 0.1095, best: 0.8905, scored: 0.525, note: '' });
  task('E', 25, 20); eq('parts: a score over 100% loses nothing', parts().lost, 0.105); R.tasks.pop();
  R.components.pop(); R.tasks = R.tasks.filter((t) => t.fm.component[0] !== 'F');
  eq('parts: weight not entered yet is open', [parts().open, /40% of the grade/.test(parts().note)], [0.475, true]);
  comp('X', 0.9); eq('parts: weights over 100% give nothing', [parts().locked, /more than 100%/.test(parts().note)], [null, true]);
  const res = C.computeAll(R, NOW); eq('parts are never stored', ['locked', 'open', 'lost', 'best'].some((k) => k in res.fields.get('C')), false);
}
// ---------- class times ----------
{
  const P = (x) => C.parseMeetings(x), f = (x) => P(x).meetings.map(C.formatMeeting);
  eq('class: saved form round-trips', f(['Tue 09:30-11:00, A102']), ['Tue 09:30-11:00, A102']);
  eq('class: two days', f('Tue/Thu 9:30–11:00'), ['Tue 09:30-11:00', 'Thu 09:30-11:00']);
  eq('class: pm covers both', f('Monday 1:00 - 2:30 PM, Lab, 2nd floor'), ['Mon 13:00-14:30, Lab, 2nd floor']);
  eq('class: across noon', f('Wed 11:00 - 1:00 PM'), ['Wed 11:00-13:00']);
  eq('class: 12 pm and 12 am', f(['Fri 12:00 PM-1:00 PM', 'Sat 12:00 AM-1:00 AM']), ['Fri 12:00-13:00', 'Sat 00:00-01:00']);
  for (const bad of ['Tue 1:00-2:30', 'TBA', 'Tue 11:00-9:30', 'Tue 25:00-26:00', 'Tue 9:70-10:00', 'T 9:30-11:00', 'Foo 9:30-11:00', 'Tue 13:00 PM-14:00 PM']) eq('class: asks about ' + bad, [P(bad).meetings.length, P(bad).problems.length], [0, 1]);
  eq('class: blank', P(null), { meetings: [], problems: [] });
  eq('class: Monday first, then time', f(['Sun 10:00-11:00', 'Mon 13:00-14:00', 'Mon 08:00-09:00']), ['Mon 08:00-09:00', 'Mon 13:00-14:00', 'Sun 10:00-11:00']);
  eq('clock', [C.clockText(780, true), C.clockText(780), C.clockText(0, true), C.clockText(720, true)], ['1:00 PM', '13:00', '12:00 AM', '12:00 PM']);
  // 10 March 2030 is a Sunday; NOW is 15:00
  const T = [{ path: 'T', fm: { start: '2030-01-07', end: '2030-03-17' } }], k = (x, o) => ({ path: x, fm: Object.assign({ course_code: x, term: ['T'], class_times: ['Mon 09:00-10:00', 'Sun 15:00-16:00'] }, o) });
  const n = C.nextClass([k('A')], NOW, T); eq('next class: one starting now has begun, so tomorrow', [n.code, C.ymd(n.date), n.start], ['A', '2030-03-11', 540]);
  eq('next class: withdrawn is skipped', C.nextClass([k('A', { status: 'Withdrawn' })], NOW, T), null);
  eq('classes: none after the term ends', C.classesOn([k('A')], new Date(2030, 2, 18), T).length, 0);
  eq('classes: last day counts', C.classesOn([k('A')], new Date(2030, 2, 17), T).length, 1);
  eq('classes: no term still shows', C.classesOn([k('A', { term: [] })], new Date(2030, 2, 18), T).length, 1);
  eq('next class: none', C.nextClass([], NOW, T), null);
}
// ---------- absences ----------
{
  const A = (absences, absence_limit) => { const x = C.absenceInfo({ absences, absence_limit }); return [x.used, x.limit, x.left, x.state]; };
  eq('absences: nothing set', A(null, null), [0, null, null, 'none']); eq('absences: no limit', A(['2030-01-01'], ''), [1, null, null, 'none']);
  eq('absences: ok', A(['2030-01-01', '2030-01-08'], 6), [2, 6, 4, 'ok']); eq('absences: one left', A(['2030-01-01'], 2), [1, 2, 1, 'near']);
  eq('absences: at the limit', A(['2030-01-01', '2030-01-08'], 2), [2, 2, 0, 'near']); eq('absences: over', A(['2030-01-01', '2030-01-08', '2030-01-15'], 2), [3, 2, 0, 'over']);
  eq('absences: same day once, bad dates out', A(['2030-01-01', '2030-01-01', 'soon'], 3), [1, 3, 2, 'ok']); eq('absences: none allowed, none used', A([], 0), [0, 0, 0, 'ok']); eq('absences: none allowed, one used', A('2030-01-01', 0), [1, 0, 0, 'over']);
}
// ---------- money per day ----------
{
  { const g = { kind: 'letter', scale: [{ label: 'A', min: 90 }, { label: 'B', min: 83 }, { label: 'C', min: 70 }, { label: 'F' }] }; eq('exactly on a cutoff earns the grade', [C.gradeFor(82.99999999999999, {}, g), C.gradeFor(82.9999, {}, g), C.gradeFor(83, {}, g)], ['B', 'C', 'B']); }
  const M = (first, f, now, pays) => C.missedDue(first, f, pays || [], new Date(...now));
  eq('missed: the day after', M('2026-11-22', 'Monthly', [2026, 11, 23]), '2026-12-22'); eq('missed: not on the day', M('2026-11-22', 'Monthly', [2026, 11, 22]), null); eq('missed: not before it starts', M('2026-12-22', 'Monthly', [2026, 11, 20]), null);
  eq('missed: lets go halfway', [M('2026-11-22', 'Monthly', [2027, 0, 6]), M('2026-11-22', 'Monthly', [2027, 0, 8])], ['2026-12-22', null]);
  eq('missed: paid early, late, or for last month', [M('2026-11-22', 'Monthly', [2026, 11, 26], ['2026-12-20']), M('2026-11-22', 'Monthly', [2026, 11, 26], ['2026-12-25']), M('2026-11-22', 'Monthly', [2026, 11, 26], ['2026-11-23'])], [null, null, '2026-12-22']);
  eq('missed: weekly, yearly, month end', [M('2026-12-01', 'Weekly', [2026, 11, 23]), M('2024-12-20', 'Yearly', [2026, 11, 23]), M('2026-10-31', 'Monthly', [2026, 11, 2])], ['2026-12-22', '2026-12-20', '2026-11-30']);
  eq('missed: one-time and odd values', [M('2026-12-01', 'One-time', [2026, 11, 23]), M('soon', 'Monthly', [2026, 11, 23]), M('2026-12-01', 'Sometimes', [2026, 11, 23]), M('2026-12-22', 'Monthly', [2026, 11, 23], ['x', null])], [null, null, null, '2026-12-22']);
  const D = (o) => C.dailyMoney(Object.assign({ free: 1471.05, now: new Date(2026, 11, 22, 12), nextAllowance: '2027-01-17', bills: [] }, o));
  const b = (amount, first_due, frequency, o) => Object.assign({ amount, first_due, frequency, active: true }, o);
  const x = D({ bills: [b(15, '2026-12-27', 'Monthly'), b(6, '2027-01-03', 'Monthly')] });
  eq('per day: worked example', [x.perDay, x.billsDue, x.days, x.until], [55.77, 21, 26, '2027-01-17']);
  eq('per day: no date, no number', [D({ nextAllowance: null }).perDay, D({ nextAllowance: null }).why], [null, 'no-date']);
  eq('per day: a past one-time date, no number', D({ nextAllowance: '2026-12-20' }).why, 'passed'); eq('per day: today without a repeat, no number', D({ nextAllowance: '2026-12-22' }).why, 'passed');
  eq('per day: weekly rolls on', D({ nextAllowance: '2026-12-15', every: 'Weekly' }).until, '2026-12-29'); eq('per day: allowance day starts a new week', D({ nextAllowance: '2026-12-22', every: 'Weekly' }).days, 7);
  eq('per day: month end stays month end', C.dailyMoney({ free: 100, now: new Date(2027, 1, 1), nextAllowance: '2026-12-31', every: 'Monthly' }).until, '2027-02-28');
  eq('per day: one day left', D({ free: 50, nextAllowance: '2026-12-23' }).perDay, 50);
  eq('per day: weekly bill counts each time, not on the allowance day', D({ nextAllowance: '2027-01-05', bills: [b(10, '2026-12-22', 'Weekly')] }).billsDue, 20);
  eq('per day: paid, paused and blank bills are left out', D({ bills: [b(15, '2026-12-27', 'Monthly', { paid: true }), b(9, '2026-12-27', 'Monthly', { active: false }), b(null, '2026-12-27', 'Monthly')] }).billsDue, 0);
  eq('per day: an overdue one-time bill still counts once', D({ bills: [b(40, '2026-12-01', 'One-time')] }).billsDue, 40);
  const s = D({ free: 10, bills: [b(15, '2026-12-27', 'Monthly')] }); eq('per day: bills bigger than money', [s.perDay, s.short], [0, 5]);
  eq('per day: negative money', [D({ free: -20 }).perDay, D({ free: -20 }).short], [0, 20]); eq('per day: rounds down', D({ free: 100, nextAllowance: '2026-12-25' }).perDay, 33.33); eq('per day: exact cents stay', D({ free: 0.3, nextAllowance: '2026-12-25' }).perDay, 0.1);
  eq('last logged', [C.lastLogged([{ fm: { date: '2030-03-08' } }, { fm: { date: '2030-04-01' } }, { fm: {} }], NOW), C.lastLogged([], NOW)], [{ date: '2030-03-08', days: 2 }, null]);
}
// ---------- repeat expenses ----------
{
  let n = 0; const t = (description, amount, date, o) => ({ path: 'X' + n++, fm: Object.assign({ description, amount, date, type: 'Expense', category: ['K'], account: ['W'] }, o) });
  const list = [t('Lunch', 80, '2030-03-01'), t('lunch ', 95, '2030-03-08'), t('Jeep', 13, '2030-03-07'), t('Jeep', 13, '2030-03-08'), t('Jeep', 13, '2030-03-09'), t('Laptop', 40000, '2030-03-05'), t('Old', 5, '2029-12-01'), t('Old', 5, '2029-12-02'),
    t('Internet', 500, '2030-02-10'), t('Internet', 500, '2030-03-09'), t('Bad', 5, '2030-03-01', { account: [] }), t('Bad', 5, '2030-03-02', { account: [] }), t('Pay', 5, '2030-03-01', { type: 'Income' }), t('Pay', 5, '2030-03-02', { type: 'Income' }), t('Soon', 5, '2030-03-20'), t('Soon', 5, '2030-03-21')];
  eq('repeats: twice or more, latest amount, no bills', C.repeatExpenses(list, NOW, { skip: ['internet'] }).map((g) => [g.description, g.amount, g.count]), [['Jeep', 13, 3], ['lunch', 95, 2]]);
  eq('repeats: another account is another button', C.repeatExpenses([t('A', 1, '2030-03-01'), t('A', 1, '2030-03-02', { account: ['Z'] })], NOW).length, 0); eq('repeats: none', C.repeatExpenses([], NOW), []);
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
