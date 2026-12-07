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
  eq('course lists only A: below A is unknown', C.gradeFor(50, { cutoffs: 'A 90' }, g), '');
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

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
