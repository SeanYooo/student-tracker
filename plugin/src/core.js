/*
 * Student Tracker: calculation core.
 *
 * Pure JavaScript with no Obsidian APIs, so it can be tested with Node (see plugin/test).
 *
 * Input:  records grouped by folder. Every record is { path, fm } where links have
 *         already been resolved to arrays of record paths by the plugin.
 * Config: the grading system and a money formatter (see defaultConfig and GRADING_PRESETS).
 * Output: { fields: Map(path -> calculated frontmatter values), terms, dashboard }.
 */
'use strict';

const DAY = 86400000;

// ---------- dates ----------
function parseDate(v) {
  if (!v) return null;
  if (v instanceof Date) return v;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v));
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const ym = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
// Whole days, truncated toward zero (used where both dates are midnights)
const daysBetween = (a, b) => Math.trunc((a - b) / DAY);
// Calendar days from b's date to a's date, ignoring the time of day (and safe across DST changes)
const dayDiff = (a, b) => Math.round((startOfDay(a) - startOfDay(b)) / DAY);
function addDays(d, n) { const r = new Date(d); r.setDate(r.getDate() + n); return r; }
// Add months, clamping to the last day of the target month (Jan 31 + 1 month = Feb 28)
function addMonths(d, n) {
  const r = new Date(d.getFullYear(), d.getMonth() + n, 1, d.getHours(), d.getMinutes(), d.getSeconds());
  const last = new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate();
  r.setDate(Math.min(d.getDate(), last));
  return r;
}
// Whole months between two dates, truncated toward zero
function monthsBetween(a, b) {
  const whole = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  const anchor = addMonths(a, whole);
  let adjust;
  if (b - anchor < 0) { const a2 = addMonths(a, whole - 1); adjust = (b - anchor) / (anchor - a2); }
  else { const a2 = addMonths(a, whole + 1); adjust = (b - anchor) / (a2 - anchor); }
  return Math.trunc(-(whole + adjust)) || 0;
}

// ---------- values ----------
const num = (v) => (v === null || v === undefined || v === '' || isNaN(Number(v)) ? 0 : Number(v));
const isBlank = (v) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0);
const sum = (arr, f) => arr.reduce((a, x) => a + num(f(x)), 0);
const r2 = (x) => Math.round(x * 100) / 100;
const round6 = (x) => Math.round(x * 1e6) / 1e6;
const pct2 = (x) => String(r2(x * 100)) + '%';

// =====================================================================
// GRADING SYSTEMS
// =====================================================================
// scale: best to worst. `min` is the default minimum percentage for that grade; the last row is
// the failing grade and needs no minimum. `points` is what the grade is worth in the average.
// `dropped` grades (withdrawals) leave the course out of the average and the term's units.
// Any other official grade that is not on the scale (INC, P, AUD...) counts as units without a grade.
// Presets carry no cutoffs: schools and courses differ, so the minimums come from Settings
// (the default for every course) or from a course's own `cutoffs`. Without them, no grade is calculated.
const GRADING_PRESETS = {
  gpa4: {
    name: 'GPA (4.0 scale)', kind: 'letter', averageName: 'GPA', higherIsBetter: true, decimals: 2,
    scale: [
      { label: 'A', points: 4.0 }, { label: 'A-', points: 3.7 }, { label: 'B+', points: 3.3 }, { label: 'B', points: 3.0 },
      { label: 'B-', points: 2.7 }, { label: 'C+', points: 2.3 }, { label: 'C', points: 2.0 }, { label: 'C-', points: 1.7 },
      { label: 'D+', points: 1.3 }, { label: 'D', points: 1.0 }, { label: 'D-', points: 0.7 }, { label: 'F', points: 0 },
    ],
    dropped: ['W'], honors: [],
  },
  gwa: {
    name: 'GWA (1.00 to 5.00)', kind: 'letter', averageName: 'GWA', higherIsBetter: false, decimals: 2,
    scale: [
      { label: '1.00', points: 1.0 }, { label: '1.25', points: 1.25 }, { label: '1.50', points: 1.5 }, { label: '1.75', points: 1.75 },
      { label: '2.00', points: 2.0 }, { label: '2.25', points: 2.25 }, { label: '2.50', points: 2.5 }, { label: '2.75', points: 2.75 },
      { label: '3.00', points: 3.0 }, { label: '5.00', points: 5.0 },
    ],
    dropped: ['W', 'DRP'], honors: [],
  },
  percentage: {
    name: 'Percentage (0 to 100)', kind: 'percentage', averageName: 'Average', higherIsBetter: true, decimals: 2,
    scale: [], passMark: null, dropped: ['W'], honors: [],
  },
  qpi: {
    name: 'QPI (4.0 with half steps)', kind: 'letter', averageName: 'QPI', higherIsBetter: true, decimals: 2,
    scale: [
      { label: 'A', points: 4.0 }, { label: 'B+', points: 3.5 }, { label: 'B', points: 3.0 }, { label: 'C+', points: 2.5 },
      { label: 'C', points: 2.0 }, { label: 'D+', points: 1.5 }, { label: 'D', points: 1.0 }, { label: 'F', points: 0 },
    ],
    dropped: ['W'], honors: [],
  },
};
// "Custom" starts as a copy of a preset; the user edits the rows in Settings.

// A course's own cutoffs, typed as text: "A 93, B+ 87, B 81". Blank means the grading system's defaults.
function parseCutoffs(text) {
  const out = {};
  for (const part of String(text || '').split(/[,;\n]/)) {
    const m = /^\s*([^\s:=]+)\s*[:=]?\s*(-?\d+(?:\.\d+)?)\s*%?\s*$/.exec(part);
    if (m) out[m[1]] = Number(m[2]);
  }
  return out;
}
function formatCutoffs(map, grading) {
  return grading.scale.slice(0, -1).filter((r) => map[r.label] !== undefined).map((r) => `${r.label} ${map[r.label]}`).join(', ');
}
// The minimum percentage for each grade except the failing one: the course's own, else the defaults.
// A course that lists its own cutoffs uses only those; a grade it leaves out has no known minimum.
function cutoffsFor(courseFm, grading) {
  const own = parseCutoffs(courseFm && courseFm.cutoffs);
  const useOwn = Object.keys(own).length > 0;
  return grading.scale.slice(0, -1).map((r) => (useOwn ? (own[r.label] !== undefined ? own[r.label] : null) : (isFinite(Number(r.min)) && r.min !== null && r.min !== '' ? Number(r.min) : null)));
}
// The grade a percentage earns, checked from the best grade down. A grade is only given when the
// cutoffs prove it: reaching an unknown minimum first means it could be that grade or a lower one,
// so no grade is returned (''). The failing grade needs every minimum, since it means "below all".
function gradeFor(pct100, courseFm, grading) {
  if (grading.kind === 'percentage') return String(r2(pct100));
  const cuts = cutoffsFor(courseFm, grading);
  const rows = grading.scale;
  if (!rows.length) return '';
  // The sliver added below undoes computer rounding: exactly 83 can come out as 82.99999999999999
  for (let i = 0; i < rows.length - 1; i++) {
    if (cuts[i] === null) return '';
    if (pct100 + 1e-9 >= cuts[i]) return rows[i].label;
  }
  return rows[rows.length - 1].label;
}
const hasCutoffs = (courseFm, grading) => grading.kind === 'percentage' || (grading.scale.length > 1 && cutoffsFor(courseFm, grading)[0] !== null);
// What an official or calculated grade is worth: { counts, points, dropped }
function gradeValue(label, grading) {
  const l = String(label === null || label === undefined ? '' : label).trim();
  if (!l) return { counts: false, points: 0, dropped: false };
  if ((grading.dropped || []).some((d) => String(d).toUpperCase() === l.toUpperCase())) return { counts: false, points: 0, dropped: true };
  if (grading.kind === 'percentage') { const n = Number(l.replace('%', '')); return isFinite(n) ? { counts: true, points: n, dropped: false } : { counts: false, points: 0, dropped: false }; }
  // Number-like labels match by value, so an official "1.0" finds the "1.00" row
  const row = grading.scale.find((r) => r.label.toUpperCase() === l.toUpperCase() || (isFinite(Number(l)) && isFinite(Number(r.label)) && Number(r.label) === Number(l)));
  return row ? { counts: true, points: row.points, dropped: false } : { counts: false, points: 0, dropped: false };
}
function isFailing(label, grading) {
  const v = gradeValue(label, grading);
  if (!v.counts) return false;
  if (grading.kind === 'percentage') return grading.passMark !== null && grading.passMark !== undefined && grading.passMark !== '' && v.points < num(grading.passMark);
  const last = grading.scale[grading.scale.length - 1];
  return !!last && v.points === last.points;
}
// Honors (optional): the best band the average reaches, and the nearest band not yet reached
function honorsFor(avg, grading) {
  const better = (a, b) => (grading.higherIsBetter ? a >= b : a <= b);
  const bands = (grading.honors || []).filter((h) => h && h.name && h.threshold !== '' && h.threshold !== null && isFinite(Number(h.threshold)))
    .map((h) => ({ name: String(h.name), threshold: Number(h.threshold) }))
    .sort((a, b) => (grading.higherIsBetter ? b.threshold - a.threshold : a.threshold - b.threshold)); // best first
  if (avg === null || avg === undefined) return { name: '', next: null };
  const got = bands.find((b) => better(avg, b.threshold));
  const notYet = bands.filter((b) => !better(avg, b.threshold));
  return { name: got ? got.name : '', next: notYet.length ? notYet[notYet.length - 1] : null };
}

// =====================================================================
// ACADEMICS
// =====================================================================
// A score counts only when both numbers can be read. "88/100", "85%" or "abs" typed as the score is not a zero.
const isScored = (f) => realNum(f.raw_score) && num(f.total_score) > 0;
function computeAcademics(R, now, out, cfg) {
  const grading = cfg.grading;
  const courses = Object.fromEntries(R.courses.map((r) => [r.path, r]));
  const first = (rel) => (Array.isArray(rel) && rel.length ? rel[0] : null);

  // ---- Tasks ----
  const T = {};
  for (const t of R.tasks) {
    const f = t.fm;
    // A score counts once it is entered and the total is above zero; a blank score is never zero
    const graded = isScored(f);
    const pctGraded = graded ? num(f.raw_score) / num(f.total_score) : 0;
    const capped = graded ? Math.min(pctGraded, 1) : 0;
    T[t.path] = { t, graded, pctGraded, capped, done: f.done === true, course: first(f.course), component: first(f.component) };
  }
  // ---- Grade components ----
  const C = {};
  for (const g of R.components) {
    const tasks = Object.values(T).filter((x) => x.component === g.path);
    const taskCount = tasks.length, gradedCount = tasks.filter((x) => x.graded).length;
    const weight = num(g.fm.weight);
    const avg = gradedCount > 0 ? sum(tasks, (x) => x.pctGraded) / gradedCount : 0; // average of scored items
    const weightedScore = gradedCount > 0 ? Math.min(avg * weight, weight) : 0; // what it adds to the projection
    const actual = taskCount > 0 ? (weight / taskCount) * sum(tasks, (x) => x.capped) : 0; // points earned so far
    const weightCounted = gradedCount > 0 ? weight : 0;
    C[g.path] = { weight, taskCount, gradedCount, actual, weightedScore, weightCounted, course: first(g.fm.course) };
    out.set(g.path, {
      task_count: taskCount, graded_count: gradedCount,
      avg_pct: round6(avg), avg_score: gradedCount > 0 ? pct2(avg) : '',
      weighted_score: round6(weightedScore), weighted_pts: pct2(weightedScore),
      actual: round6(actual), actual_pts: pct2(actual), weight_counted: weightCounted,
    });
  }
  for (const x of Object.values(T)) {
    const f = x.t.fm;
    const comp = x.component && C[x.component];
    const course = x.course && courses[x.course];
    const compWeight = comp ? comp.weight : 0, compTasks = comp ? comp.taskCount : 0;
    let days = '', daysUntil = null;
    if (x.done) days = 'Done';
    else if (parseDate(f.date)) { // a date that cannot be read counts as no date
      daysUntil = dayDiff(parseDate(f.date), now);
      days = daysUntil < 0 ? 'Overdue' : daysUntil === 0 ? 'Due today' : daysUntil === 1 ? 'Due tomorrow' : daysUntil + ' days';
    } else days = 'No date';
    out.set(x.t.path, {
      percentage: x.graded ? pct2(num(f.raw_score) / num(f.total_score)) : '',
      task_grade: x.graded && course && grading.kind !== 'percentage' && hasCutoffs(course.fm, grading) ? gradeFor(x.pctGraded * 100, course.fm, grading) : '',
      weighting: compTasks > 0 ? pct2(compWeight / compTasks) : '',
      actual: x.graded && compTasks > 0 ? pct2((x.capped * compWeight) / compTasks) : '',
      days_left: days, days_until: daysUntil,
      category: course ? course.fm.course_code || '' : '', // calendar colour key
    });
  }
  // ---- Courses ----
  const CO = {}, parts = new Map();
  for (const c of R.courses) {
    const f = c.fm;
    const tasks = Object.values(T).filter((x) => x.course === c.path);
    const cmp = Object.values(C).filter((x) => x.course === c.path);
    const sumActual = sum(cmp, (x) => x.actual), sumWeighted = sum(cmp, (x) => x.weightedScore), sumWeightCounted = sum(cmp, (x) => x.weightCounted);
    const live = sumWeightCounted > 0 ? sumWeighted / sumWeightCounted : 0; // projected
    parts.set(c.path, gradeParts(cmp));
    const calcGrade = sumWeightCounted > 0 && hasCutoffs(f, grading) ? gradeFor(live * 100, f, grading) : '';
    const withdrawn = f.status === 'Withdrawn';
    const official = isBlank(f.official_grade) ? '' : String(f.official_grade).trim();
    const finalGrade = official || (withdrawn ? (grading.dropped || [])[0] || 'W' : calcGrade);
    const v = gradeValue(finalGrade, grading);
    const dropped = withdrawn || v.dropped;
    const counts = !dropped && v.counts;
    const gradedUnits = counts && !isBlank(f.units) ? num(f.units) : 0;
    const wp = counts ? v.points * gradedUnits : 0;
    CO[c.path] = { units: dropped ? 0 : num(f.units), gradedUnits, wp, term: first(f.term) };
    out.set(c.path, {
      completed: tasks.filter((x) => x.done).length, pending: tasks.filter((x) => !x.done).length,
      grade_pct: round6(sumActual), course_grade: pct2(sumActual), // earned so far
      live_pct: round6(live), live_grade: sumWeightCounted > 0 ? pct2(live) : '', // projected
      weighted_so_far: pct2(sumWeighted) + ' of ' + pct2(sumWeightCounted),
      calc_grade: calcGrade, final_grade: finalGrade,
      grade_points: counts ? v.points : null, graded_units: gradedUnits, weighted_points: r2(wp),
    });
  }
  // ---- Terms ----
  const terms = [];
  for (const t of R.terms) {
    const cs = Object.values(CO).filter((x) => x.term === t.path);
    const totalUnits = sum(cs, (x) => x.units), gradedUnits = sum(cs, (x) => x.gradedUnits), totalPoints = sum(cs, (x) => x.wp);
    const dec = Number.isInteger(grading.decimals) ? grading.decimals : 2, f10 = Math.pow(10, dec);
    // No graded units yet: no average and no honors
    const average = gradedUnits > 0 ? Math.round((totalPoints / gradedUnits) * f10) / f10 : null;
    const h = honorsFor(average, grading);
    const v = { total_units: totalUnits, graded_units: gradedUnits, total_points: r2(totalPoints), average, units_without_grade: totalUnits - gradedUnits, honors: h.name };
    out.set(t.path, v);
    terms.push({ path: t.path, term: t.fm.term, ...v, next_name: h.next ? h.next.name : '', next_threshold: h.next ? h.next.threshold : null, gap: h.next && average !== null ? r2(Math.abs(h.next.threshold - average)) : null });
  }
  terms.parts = parts;
  return terms;
}
// Where the whole course grade stands, as shares of 1: earned for good, still open, and gone.
// Work not scored yet, components with no items and weight not entered yet all count as open.
function gradeParts(cmp) {
  const total = sum(cmp, (x) => x.weight);
  if (!cmp.length) return { locked: null, open: null, lost: null, best: null, note: 'No grade components yet.' };
  if (total > 1.000001) return { locked: null, open: null, lost: null, best: null, note: `Weights add up to ${pct2(total)}, more than 100%.` };
  const locked = sum(cmp, (x) => x.actual);
  const open = sum(cmp, (x) => (x.taskCount ? (x.weight * (x.taskCount - x.gradedCount)) / x.taskCount : x.weight)) + (1 - total);
  return { locked: round6(locked), open: round6(open), lost: round6(Math.max(0, 1 - locked - open)), best: round6(locked + open), note: total < 0.999999 ? `${pct2(1 - total)} of the grade has no component yet.` : '' };
}

// =====================================================================
// MONEY
// =====================================================================
// Statuses are stored as these plain words; the interface compares against the constants.
const BUDGET = { OVER: 'Over budget', NEAR: 'Near limit', OK: 'On track', NO_LIMIT: 'No limit set', NONE: '' };
const GOAL = { REACHED: 'Goal reached', ACTIVE: 'In progress', PAST: 'Past deadline', NO_TARGET: 'Set a target' };
const BILL = { PAUSED: 'Paused', OVERDUE: 'Overdue', SOON: 'Due soon', UPCOMING: 'Upcoming' };
const FIX = {
  OK: 'OK', MISSING: 'Missing date, type or amount', NOT_POSITIVE: 'Amount must be more than zero',
  ACCOUNTS: 'Choose both accounts', GOAL: 'Choose account and savings goal', CATEGORY: 'Choose account and category',
  SAME: 'Transfer: From and To are the same account',
};

// Where spending stands against a monthly limit
function budgetStatus(spent, limit) {
  if (!(num(limit) > 0)) return spent > 0 ? BUDGET.NO_LIMIT : BUDGET.NONE;
  return spent > num(limit) ? BUDGET.OVER : spent >= num(limit) * 0.8 ? BUDGET.NEAR : BUDGET.OK;
}

let ADJUST_CATS = new Set();
function txnDerived(t) {
  const f = t.fm, type = f.type, amt = num(f.amount);
  const isAdj = ADJUST_CATS.has((f.category || [])[0]);
  const has = (k) => (Array.isArray(f[k]) ? f[k].length > 0 : !isBlank(f[k]));
  let fix;
  if (!f.date || isBlank(type) || isBlank(f.amount)) fix = FIX.MISSING;
  else if (!(amt > 0)) fix = FIX.NOT_POSITIVE;
  else if (type === 'Transfer') fix = !has('account') || !has('to_account') ? FIX.ACCOUNTS : JSON.stringify(f.account) === JSON.stringify(f.to_account) ? FIX.SAME : FIX.OK;
  else if (type === 'Savings Deposit' || type === 'Savings Withdrawal') fix = !has('account') || !has('savings_goal') ? FIX.GOAL : FIX.OK;
  else fix = !has('account') || !has('category') ? FIX.CATEGORY : FIX.OK;
  const ok = fix === FIX.OK;
  const v = ok ? amt : 0; // an invalid transaction moves no money
  const d = parseDate(f.date);
  return {
    t, type, amt, date: d, fix,
    month: d ? ym(d) : '',
    income: type === 'Income' && !isAdj ? v : 0,
    expense: type === 'Expense' && !isAdj ? v : 0,
    adjust: isAdj ? (type === 'Income' ? v : type === 'Expense' ? -v : 0) : 0, // balance corrections: not income or spending
    refund: type === 'Refund' ? v : 0,
    transfer: type === 'Transfer' ? v : 0,
    deposit: type === 'Savings Deposit' ? v : 0,
    withdrawal: type === 'Savings Withdrawal' ? v : 0,
    savingsNet: type === 'Savings Deposit' ? v : type === 'Savings Withdrawal' ? -v : 0,
    account: (f.account || [])[0] || null, to: (f.to_account || [])[0] || null,
    category: (f.category || [])[0] || null, goal: (f.savings_goal || [])[0] || null,
  };
}

function computeFinance(R, now, out, cfg) {
  const money = cfg.fmtMoney;
  ADJUST_CATS = new Set(R.categories.filter((c) => c.fm.kind === 'Adjustment').map((c) => c.path));
  const today = startOfDay(now), curMonth = ym(now);
  const X = R.transactions.map(txnDerived);
  for (const x of X) {
    out.set(x.t.path, {
      month: x.month, fix_needed: x.fix,
      net_spend: x.expense - x.refund, net_flow: x.income - x.expense + x.refund,
      effect_on_total_money: x.income + x.refund - x.expense + x.adjust,
    });
  }
  // The month the finance pages show (Dashboard.md `report_month`, blank = this month)
  const dash = R.dashboard[0];
  const reportMonth = dash ? parseDate(dash.fm.report_month) : null;
  const monthKey = reportMonth ? ym(reportMonth) : ym(today);

  // ---- Accounts ----
  const A = {};
  for (const a of R.accounts) {
    const from = X.filter((x) => x.account === a.path), to = X.filter((x) => x.to === a.path);
    const income = sum(from, (x) => x.income), expenses = sum(from, (x) => x.expense), refunds = sum(from, (x) => x.refund);
    const tin = sum(to, (x) => x.transfer), tout = sum(from, (x) => x.transfer);
    const inGoals = sum(from, (x) => x.savingsNet), adjust = sum(from, (x) => x.adjust);
    const start = num(a.fm.starting_balance);
    const current = start + income + refunds - expenses + tin - tout + adjust;
    const free = current - inGoals;
    const hasActual = !isBlank(a.fm.actual_balance);
    const diff = hasActual ? num(a.fm.actual_balance) - current : 0;
    A[a.path] = { kind: a.fm.kind, start, income, expenses, refunds, tin, tout, inGoals, current, adjust };
    out.set(a.path, {
      income: r2(income), expenses: r2(expenses), refunds: r2(refunds), transfers_in: r2(tin), transfers_out: r2(tout),
      in_savings_goals: r2(inGoals), current_balance: r2(current), free_to_spend: r2(free), difference_vs_actual: r2(diff),
      balance: money(current), free: money(free), in_goals: money(inGoals), gap_vs_actual: hasActual ? money(diff) : '',
    });
  }
  // ---- Categories (spending follows the report month) ----
  const K = {};
  for (const c of R.categories) {
    const tx = X.filter((x) => x.category === c.path);
    const mt = tx.filter((x) => x.month === monthKey);
    const monthSpent = sum(mt, (x) => x.expense) - sum(mt, (x) => x.refund);
    const spentThisMonth = sum(tx.filter((x) => x.month === curMonth), (x) => x.expense - x.refund);
    const limit = num(c.fm.monthly_limit), isExp = c.fm.kind === 'Expense';
    // Sums are rounded first, so 0.1 + 0.2 is never "over" a limit of 0.3
    const status = isExp ? budgetStatus(r2(monthSpent), limit) : BUDGET.NONE;
    // `now` is this month's, whichever month is on show: a warning is about today, not about the page
    K[c.path] = { kind: c.fm.kind, limit, status, now: isExp ? budgetStatus(r2(spentThisMonth), limit) : BUDGET.NONE };
    out.set(c.path, {
      month_spent: r2(monthSpent), spent: isExp ? money(Math.max(0, monthSpent)) : '',
      left: isExp && limit > 0 ? money(limit - monthSpent) : '',
      pct_used: isExp && limit > 0 ? String(Math.round((monthSpent / limit) * 100)) + '%' : '',
      status, budget_delta: isExp ? r2(limit - monthSpent) : 0,
      spent_this_month: r2(spentThisMonth), remaining: limit > 0 ? r2(limit - spentThisMonth) : 0,
    });
  }
  // ---- Savings goals ----
  for (const g of R.goals) {
    const tx = X.filter((x) => x.goal === g.path);
    const deposits = sum(tx, (x) => x.deposit), withdrawals = sum(tx, (x) => x.withdrawal);
    const saved = deposits - withdrawals;
    const savedThisMonth = sum(tx.filter((x) => x.month === curMonth), (x) => x.savingsNet);
    const target = num(g.fm.target), noTarget = isBlank(g.fm.target) || target === 0;
    const rem = Math.max(0, target - saved);
    const dl = parseDate(g.fm.deadline);
    const monthsTo = dl ? (dl.getFullYear() - today.getFullYear()) * 12 + dl.getMonth() - today.getMonth() + 1 : null;
    const past = dl ? daysBetween(dl, today) < 0 : false;
    let monthsLeft = '';
    if (!noTarget && dl) monthsLeft = rem === 0 || past ? '0' : String(monthsTo);
    let needed = '';
    if (!noTarget) {
      if (rem === 0) needed = money(0);
      else if (!dl) needed = 'Set a deadline';
      else if (past) needed = 'Past deadline';
      else needed = money(monthsTo > 0 ? rem / monthsTo : rem);
    }
    const status = noTarget ? GOAL.NO_TARGET : saved >= target ? GOAL.REACHED : dl && past ? GOAL.PAST : GOAL.ACTIVE;
    out.set(g.path, {
      deposits: r2(deposits), withdrawals: r2(withdrawals), current_saved: r2(saved),
      saved: money(saved), left_to_save: isBlank(g.fm.target) ? '' : money(rem),
      progress_pct: target > 0 ? Math.round((saved / target) * 100) : 0,
      progress: noTarget ? '' : String(Math.round((saved / target) * 100)) + '%',
      months_left: monthsLeft, monthly_saving_needed: needed, goal_status: status,
      saved_this_month: r2(savedThisMonth), this_month: money(savedThisMonth), remaining: r2(target - saved),
    });
  }
  // ---- Bills ----
  for (const b of R.bills) {
    const f = b.fm;
    const next = nextDue(parseDate(f.first_due), f.frequency, now);
    const dd = next ? daysBetween(next, today) : null;
    const active = f.active === true;
    const amt = num(f.amount), fr = f.frequency;
    const monthly = !active ? 0 : fr === 'Weekly' ? (amt * 52) / 12 : fr === 'Every 2 weeks' ? (amt * 26) / 12 : fr === 'Monthly' ? amt : fr === 'Every 3 months' ? amt / 3 : fr === 'Every 6 months' ? amt / 6 : fr === 'Yearly' ? amt / 12 : 0;
    out.set(b.path, {
      next_due: next ? ymd(next) : '',
      // Date-relative (see VOLATILE): worked out on every render, never stored
      days_until_due: dd === null ? '' : String(dd),
      due_status: !active ? BILL.PAUSED : dd === null ? BILL.UPCOMING : dd < 0 ? BILL.OVERDUE : dd <= 7 ? BILL.SOON : BILL.UPCOMING,
      due_within_7_days: dd !== null && dd >= 0 && dd <= 7,
      monthly_equivalent: r2(monthly),
      title: f.bill || b.path.split('/').pop().replace(/\.md$/, ''), date: next ? ymd(next) : '', allDay: true, // calendar fields
    });
  }
  // ---- Dashboard ----
  const linked = X.filter((x) => (x.account && A[x.account]) || (x.to && A[x.to]) || (x.category && K[x.category]));
  const mt = linked.filter((x) => x.month === monthKey);
  const accts = Object.values(A), liq = accts.filter((a) => a.kind === 'Liquid');
  const cats = Object.values(K);
  const inc = r2(sum(mt, (x) => x.income)), exp = r2(sum(mt, (x) => x.expense) - sum(mt, (x) => x.refund));
  const liquid = r2(sum(liq, (a) => a.current)), recv = r2(sum(accts.filter((a) => a.kind === 'Receivable'), (a) => a.current));
  const aside = r2(sum(liq, (a) => a.inGoals)), lim = r2(sum(cats.filter((c) => c.kind === 'Expense'), (c) => c.limit));
  const over = cats.filter((c) => c.now === BUDGET.OVER).length, near = cats.filter((c) => c.now === BUDGET.NEAR).length;
  const tr = r2(sum(accts, (a) => a.tin) - sum(accts, (a) => a.tout));
  const sv = r2(sum(linked.filter((x) => x.goal), (x) => x.savingsNet) - sum(accts, (a) => a.inGoals));
  const pos = r2(sum(accts, (a) => a.current) - (sum(accts, (a) => a.start) + sum(linked, (x) => x.income) + sum(linked, (x) => x.refund) - sum(linked, (x) => x.expense) + sum(linked, (x) => x.adjust)));
  const checks = [
    { id: 'over_budget', ok: over === 0, text: over === 0 ? 'No category is over budget' + (near ? ` (${near} near the limit)` : '') : `${over} ${over === 1 ? 'category is' : 'categories are'} over budget` },
    { id: 'transfers', ok: tr === 0, text: tr === 0 ? 'Transfers reconcile' : `Transfers are off by ${money(tr)}` },
    { id: 'savings', ok: sv === 0, text: sv === 0 ? 'Savings goals match money set aside' : `Savings goals and money set aside differ by ${money(sv)}` },
    { id: 'balances', ok: pos === 0, text: pos === 0 ? 'Balances reconcile with transactions' : `Balances are off by ${money(pos)} (a transaction is missing an account)` },
  ];
  let budgetNote = '';
  if (lim !== 0 && lim - exp >= 0 && monthKey === ym(today)) {
    const dl = daysBetween(addMonths(parseDate(monthKey + '-01'), 1), today);
    if (dl > 0) budgetNote = `about ${money((lim - exp) / dl)} a day for ${dl} more ${dl === 1 ? 'day' : 'days'}`;
  }
  const dashboard = {
    month_key: monthKey, is_current_month: !reportMonth || monthKey === ym(today),
    income: inc, expenses: exp, net_saved: r2(inc - exp), savings_rate: inc > 0 ? (inc - exp) / inc : null,
    liquid_cash: liquid, receivables: recv, set_aside: aside, set_aside_this_month: r2(sum(mt, (x) => x.savingsNet)),
    free_to_spend: r2(liquid - aside), total_position: r2(liquid + recv),
    budget_limit: lim, budget_remaining: r2(lim - exp), budget_note: budgetNote,
    over_budget: over, near_limit: near, checks,
  };
  if (dash) {
    out.set(dash.path, {
      month_key: monthKey, income: inc, expenses: exp, net_saved: dashboard.net_saved,
      savings_rate: dashboard.savings_rate === null ? null : Math.round(dashboard.savings_rate * 1000) / 10,
      total_liquid_cash: liquid, receivables: recv, set_aside: aside, free_to_spend: dashboard.free_to_spend,
      total_position: dashboard.total_position, budget_remaining: dashboard.budget_remaining,
      checks_failing: checks.filter((c) => !c.ok).map((c) => c.id),
    });
  }
  return dashboard;
}

// Next due date of a recurring bill
function nextDue(d, f, now) {
  if (!d || f === 'One-time' || daysBetween(d, now) >= 0) return d;
  if (f === 'Weekly' || f === 'Every 2 weeks') {
    const step = f === 'Weekly' ? 7 : 14;
    return addDays(d, Math.ceil(daysBetween(now, d) / step) * step);
  }
  const m = f === 'Monthly' ? 1 : f === 'Every 3 months' ? 3 : f === 'Every 6 months' ? 6 : 12;
  const k = Math.ceil(monthsBetween(now, d) / m);
  const cand = addMonths(d, k * m);
  return daysBetween(cand, now) < 0 ? addMonths(d, (k + 1) * m) : cand;
}

// Plain-number money formatter used when no locale formatter is supplied (tests, first run)
function plainMoney(v) {
  const n = Number(v) || 0, a = Math.abs(n);
  const s = a.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (n < -0.004 ? '-' : '') + s;
}
function defaultConfig() { return { grading: GRADING_PRESETS.gpa4, fmtMoney: plainMoney }; }

function computeAll(R, now, cfg) {
  const c = Object.assign(defaultConfig(), cfg || {});
  const out = new Map();
  const terms = computeAcademics(R, now, out, c);
  const dashboard = computeFinance(R, now, out, c);
  const parts = terms.parts; delete terms.parts; // display only: never written into notes
  return { fields: out, terms, dashboard, parts };
}

// Date-relative values: recalculated on every render, never written into notes
const VOLATILE = { tasks: ['days_left', 'days_until'], bills: ['days_until_due', 'due_status', 'due_within_7_days'] };

// =====================================================================
// CLASS TIMES AND ABSENCES
// =====================================================================
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const clock24 = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
function clockText(m, use12h) {
  if (!use12h) return clock24(m);
  const h = Math.floor(m / 60);
  return `${h % 12 || 12}:${pad(m % 60)} ${h < 12 ? 'AM' : 'PM'}`;
}
const formatMeeting = (m) => `${DAY_NAMES[m.day]} ${clock24(m.start)}-${clock24(m.end)}${m.room ? `, ${m.room}` : ''}`;
// A course's class_times: "Tue 09:30-11:00, A102". Also reads "Tue/Thu 9:30 AM - 11:00 AM".
// A line that could mean two things is returned as a problem, not guessed.
function parseMeetings(v) {
  const meetings = [], problems = [];
  for (const line of listOf(v)) {
    const m = /^([a-z]+(?:\s*[/&+]\s*[a-z]+)*)\.?\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:-|–|to)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:,\s*(.*))?$/i.exec(line);
    const days = m ? m[1].split(/[/&+]/).map((d) => { const t = d.trim().toLowerCase(); return t.length < 3 ? -1 : ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].findIndex((n) => n.startsWith(t) || (t === 'tues' && n === 'tuesday') || (t === 'thurs' && n === 'thursday')); }) : [];
    if (!m || days.includes(-1)) { problems.push(`"${line}" should look like "Tue 09:30-11:00, Room 102".`); continue; }
    const ap2 = (m[7] || '').toLowerCase(), ap1 = (m[4] || '').toLowerCase();
    const mins = (h, mi, ap) => { let x = Number(h); if (Number(mi || 0) > 59 || x > (ap ? 12 : 24) || (ap && x < 1)) return NaN; if (ap === 'pm' && x < 12) x += 12; if (ap === 'am' && x === 12) x = 0; return x * 60 + Number(mi || 0); };
    const end = mins(m[5], m[6], ap2);
    let start = mins(m[2], m[3], ap1 || ap2);
    if (!ap1 && ap2 === 'pm' && start >= end) start = mins(m[2], m[3], 'am'); // "11:00 - 1:00 PM"
    if (!ap1 && !ap2 && start < 360 && m[2].length < 2) { problems.push(`"${line}": add AM or PM.`); continue; }
    if (!(end > start) || end > 1440) { problems.push(`"${line}": the end time should be after the start time.`); continue; }
    for (const day of days) meetings.push({ day, start, end, room: (m[8] || '').trim() });
  }
  meetings.sort((a, b) => ((a.day + 6) % 7) - ((b.day + 6) % 7) || a.start - b.start);
  return { meetings, problems };
}
// Classes on one date, for courses that are running then
function classesOn(courses, date, terms) {
  const day = startOfDay(date), byPath = new Map((terms || []).map((t) => [t.path, t.fm])), out = [];
  for (const c of courses) {
    if (['Withdrawn', 'Completed'].includes(c.fm.status)) continue;
    const t = byPath.get((Array.isArray(c.fm.term) ? c.fm.term : [])[0]);
    if (t) {
      const s = parseDate(t.start), e = parseDate(t.end);
      if ((s && day < s) || (e && day > e)) continue;
      if (!s && !e && ['Completed', 'Planned'].includes(t.status)) continue;
    }
    for (const m of parseMeetings(c.fm.class_times).meetings) if (m.day === day.getDay()) out.push({ path: c.path, code: c.fm.course_code || '', start: m.start, end: m.end, room: m.room });
  }
  return out.sort((a, b) => a.start - b.start || a.end - b.end);
}
// The next class to start, looking up to a week ahead
function nextClass(courses, now, terms) {
  const mins = now.getHours() * 60 + now.getMinutes();
  for (let i = 0; i <= 7; i++) {
    const d = addDays(startOfDay(now), i), hit = classesOn(courses, d, terms).find((c) => i > 0 || c.start > mins);
    if (hit) return Object.assign({ date: d }, hit);
  }
  return null;
}
// Absences are a list of dates on the course; the limit is the most the school allows, typed by the student
function absenceInfo(fm) {
  const dates = [...new Set(listOf(fm.absences).map((x) => x.slice(0, 10)).filter((x) => parseDate(x)))].sort();
  const limit = realNum(fm.absence_limit) && Number(fm.absence_limit) >= 0 ? Number(fm.absence_limit) : null, used = dates.length;
  const left = limit === null ? null : limit - used;
  return { used, limit, left: left === null ? null : Math.max(0, left), state: limit === null ? 'none' : left < 0 ? 'over' : left <= 1 && used > 0 ? 'near' : 'ok', dates };
}

// =====================================================================
// MONEY PER DAY AND REPEAT EXPENSES
// =====================================================================
const ALLOWANCE_EVERY = ['Weekly', 'Every 2 weeks', 'Monthly'];
// Money that can be spent each day until the next allowance: what is free now, minus bills due before
// that day, over the days left (today counts, the allowance day does not). Rounded down.
// bills: [{ amount, first_due, frequency, active, paid, missed }], where paid means the coming due date is already
// paid, and missed is the date of a repeating bill that has passed without a payment (see missedDue).
function dailyMoney(o) {
  const today = startOfDay(o.now), no = (why) => ({ perDay: null, why });
  let next = parseDate(o.nextAllowance); if (!next) return no('no-date');
  if (dayDiff(next, today) <= 0) {
    if (!ALLOWANCE_EVERY.includes(o.every)) return no('passed');
    next = nextDue(next, o.every, addDays(today, 1));
  }
  const days = dayDiff(next, today), due = [];
  for (const b of o.bills || []) {
    if (b.active !== true || !(num(b.amount) > 0)) continue;
    if (b.missed) due.push({ name: b.name || '', date: b.missed, amount: num(b.amount) });
    let d = nextDue(parseDate(b.first_due), b.frequency, today), first = true;
    while (d && dayDiff(d, next) < 0) {
      if (!(first && b.paid)) due.push({ name: b.name || '', date: ymd(d), amount: num(b.amount) });
      first = false;
      if (!b.frequency || b.frequency === 'One-time') break;
      const after = nextDue(parseDate(b.first_due), b.frequency, addDays(d, 1));
      if (!after || dayDiff(after, d) <= 0) break;
      d = after;
    }
  }
  const billsDue = r2(sum(due, (x) => x.amount)), left = r2(num(o.free) - billsDue);
  return { perDay: left > 0 ? Math.floor((left / days) * 100 + 1e-6) / 100 : 0, short: left < 0 ? -left : 0, left, free: r2(num(o.free)), billsDue, bills: due, days, until: ymd(next), why: '' };
}
// The last due date of a repeating bill, if it has passed and no payment matches it; otherwise null.
// A payment belongs to the due date it is closest to, so halfway to the next one this lets go.
function missedDue(firstDue, frequency, payments, now) {
  const start = parseDate(firstDue), today = startOfDay(now), len = { Weekly: 7, 'Every 2 weeks': 14, Monthly: 31, 'Every 3 months': 92, 'Every 6 months': 184, Yearly: 366 }[frequency];
  if (!start || !len || dayDiff(today, start) <= 0) return null;
  const after = (d) => nextDue(start, frequency, addDays(d, 1));
  let last = nextDue(start, frequency, addDays(today, -len)), next = after(last);
  while (dayDiff(next, today) < 0) { last = next; next = after(last); }
  const half = dayDiff(next, last) / 2;
  if (dayDiff(last, today) >= 0 || dayDiff(today, last) > half) return null;
  return payments.some((p) => { const d = parseDate(p); return d && Math.abs(dayDiff(d, last)) <= half; }) ? null : ymd(last);
}
// The last day any money was logged, and how many days ago
function lastLogged(transactions, now) {
  const today = ymd(now), ds = transactions.map((t) => t.fm.date && parseDate(t.fm.date)).filter(Boolean).map(ymd).filter((d) => d <= today).sort();
  const d = ds.pop(); return d ? { date: d, days: dayDiff(startOfDay(now), parseDate(d)) } : null;
}
// Expenses logged at least twice in the last 60 days, most often first, with the latest amount.
// Needing two keeps a one-off laptop from becoming a button. skip: lower-case names to leave out (bills).
function repeatExpenses(transactions, now, o) {
  const opt = Object.assign({ n: 3, days: 60, skip: [] }, o), today = startOfDay(now), by = new Map();
  for (const t of transactions) {
    const d = parseDate(t.fm.date), name = String(t.fm.description || '').trim();
    if (t.fm.type !== 'Expense' || !name || !d || txnDerived(t).fix !== FIX.OK) continue;
    const ago = dayDiff(today, d); if (ago < 0 || ago > opt.days || opt.skip.some((s) => s && name.toLowerCase().startsWith(s))) continue;
    const key = [name.toLowerCase(), t.fm.category[0], t.fm.account[0]].join('|'), g = by.get(key) || { count: 0, last: null };
    g.count++; const at = ymd(d); if (!g.last || at >= g.last) { g.last = at; g.description = name; g.amount = num(t.fm.amount); g.category = t.fm.category[0]; g.account = t.fm.account[0]; g.path = t.path; }
    by.set(key, g);
  }
  return [...by.values()].filter((g) => g.count >= 2).sort((a, b) => b.count - a.count || (a.last < b.last ? 1 : a.last > b.last ? -1 : a.description.localeCompare(b.description))).slice(0, opt.n);
}

// =====================================================================
// SETTINGS NOTE
// The settings every device must share live in one readable note in the vault.
// noteFromSettings writes it, settingsFromNote reads it back strictly: anything
// unclear is reported as a problem and nothing is guessed.
// =====================================================================
const NOTE_VERSION = 1;
const WEEKDAYS = ['Sunday', 'Monday'];
const PRESET_KEYS = ['gpa4', 'gwa', 'percentage', 'qpi', 'custom'];
const TERM_KEYS = ['semesters', 'trimesters', 'quarters', 'custom'];
const realNum = (v) => v !== null && v !== undefined && String(v).trim() !== '' && typeof v !== 'boolean' && isFinite(Number(v));
const listOf = (v) => (Array.isArray(v) ? v : isBlank(v) ? [] : [v]).map((x) => String(x).trim()).filter(Boolean);

// The part of the settings that decides grades, in a fixed order, and a short check value for it.
// The plugin stamps the check when it saves; a note edited by hand no longer matches, so the change is confirmed first.
function gradingKey(s) {
  const g = s.grading;
  return JSON.stringify([s.gradingPreset, g.kind, g.averageName || '', g.higherIsBetter !== false, Number.isInteger(g.decimals) ? g.decimals : 2,
    g.kind === 'percentage' ? [] : (g.scale || []).filter((r) => r.label).map((r) => [r.label, Number(r.points) || 0, realNum(r.min) ? Number(r.min) : null]),
    g.dropped || [], (g.honors || []).filter((h) => h && h.name).map((h) => [String(h.name), realNum(h.threshold) ? Number(h.threshold) : null]),
    g.kind === 'percentage' && realNum(g.passMark) ? Number(g.passMark) : null]);
}
function gradingCheck(s) {
  let h = 5381; const t = gradingKey(s);
  for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0;
  return 'v1-' + h.toString(36);
}
function noteFromSettings(s) {
  const g = s.grading, pct = g.kind === 'percentage';
  const out = {
    tracker_settings: NOTE_VERSION, school: s.schoolName || null,
    grading_system: s.gradingPreset, grading_kind: g.kind, average_name: g.averageName || 'Average',
    higher_is_better: g.higherIsBetter !== false, decimals: Number.isInteger(g.decimals) ? g.decimals : 2,
  };
  if (pct) out.pass_mark = realNum(g.passMark) ? Number(g.passMark) : null;
  else out.grade_scale = (g.scale || []).filter((r) => r.label).map((r) => `${r.label} = ${Number(r.points) || 0}${realNum(r.min) ? `, from ${Number(r.min)}` : ''}`);
  out.withdrawal_grades = (g.dropped || []).slice();
  out.honors = (g.honors || []).filter((h) => h && h.name).map((h) => (realNum(h.threshold) ? `${h.name} = ${Number(h.threshold)}` : String(h.name)));
  Object.assign(out, {
    term_structure: s.termPreset, terms: s.termPeriods.slice(), term_name: s.termName, year_spans_two: s.yearSpans !== false,
    currency: s.currency || null, region: s.locale || null, week_starts_on: WEEKDAYS[s.weekStart] || WEEKDAYS[0], pasted_dates: s.datePaste === 'DMY' ? 'DMY' : 'MDY',
    submission_types: s.submissionTypes.slice(), grading_check: gradingCheck(s),
  });
  return out;
}
// Returns { settings, problems, checked }. With any problem, settings is null: the caller keeps what it had.
function settingsFromNote(fm) {
  const bad = [], no = (t) => { bad.push(t); };
  if (!fm || typeof fm !== 'object' || Array.isArray(fm)) return { settings: null, problems: ['The settings at the top of the note are missing or cannot be read.'], checked: false };
  if (!realNum(fm.tracker_settings)) no('"tracker_settings" is missing.');
  else if (Number(fm.tracker_settings) > NOTE_VERSION) return { settings: null, problems: ['This note was saved by a newer version of Student Tracker. Update the plugin on this device.'], checked: false, newer: true };
  if (!PRESET_KEYS.includes(fm.grading_system)) no('"grading_system" should be one of: ' + PRESET_KEYS.join(', ') + '.');
  if (!['letter', 'percentage'].includes(fm.grading_kind)) no('"grading_kind" should be letter or percentage.');
  const bool = (k) => { if (typeof fm[k] !== 'boolean') no(`"${k}" should be true or false.`); return fm[k]; };
  const oneOf = (k, list) => { if (!list.includes(fm[k])) no(`"${k}" should be one of: ${list.join(', ')}.`); return fm[k]; };
  const higher = bool('higher_is_better'), spans = bool('year_spans_two');
  const dec = fm.decimals; if (!realNum(dec) || !Number.isInteger(Number(dec)) || dec < 0 || dec > 3) no('"decimals" should be 0, 1, 2 or 3.');
  const g = { kind: fm.grading_kind, averageName: String(fm.average_name || 'Average'), higherIsBetter: higher, decimals: Number(dec), scale: [], dropped: listOf(fm.withdrawal_grades), honors: [], passMark: null };
  g.name = (GRADING_PRESETS[fm.grading_system] || { name: 'Custom' }).name;
  if (fm.grading_kind === 'percentage') { if (!isBlank(fm.pass_mark)) { if (realNum(fm.pass_mark)) g.passMark = Number(fm.pass_mark); else no('"pass_mark" should be a number or blank.'); } }
  else {
    for (const line of listOf(fm.grade_scale)) {
      const m = /^(.+?)\s*=\s*(-?\d+(?:\.\d+)?)(?:\s*,\s*from\s+(-?\d+(?:\.\d+)?)\s*%?)?$/.exec(line);
      if (!m) { no(`Grade scale line "${line}" should look like "A = 4" or "A = 4, from 93".`); continue; }
      if (g.scale.some((r) => r.label.toUpperCase() === m[1].toUpperCase())) no(`Grade "${m[1]}" is listed twice.`);
      const r = { label: m[1], points: Number(m[2]) }; if (m[3] !== undefined) r.min = Number(m[3]);
      g.scale.push(r);
    }
    if (g.scale.length < 2) no('"grade_scale" needs at least two grades.');
  }
  for (const line of listOf(fm.honors)) {
    const m = /^(.+?)\s*=\s*(-?\d+(?:\.\d+)?)$/.exec(line);
    if (m) g.honors.push({ name: m[1], threshold: Number(m[2]) }); else if (!line.includes('=')) g.honors.push({ name: line, threshold: null }); else no(`Honors line "${line}" should look like "Dean's list = 3.5".`);
  }
  const terms = listOf(fm.terms); if (!terms.length) no('"terms" needs at least one period.');
  const cur = isBlank(fm.currency) ? '' : String(fm.currency).trim().toUpperCase(); if (cur && !/^[A-Z]{3}$/.test(cur)) no('"currency" should be a three-letter code such as PHP, or blank.');
  const region = isBlank(fm.region) ? '' : String(fm.region).trim();
  if (region) { try { new Intl.NumberFormat(region); } catch (e) { no('"region" should look like en-PH or en-US, or be blank.'); } }
  const settings = {
    schoolName: isBlank(fm.school) ? '' : String(fm.school), gradingPreset: fm.grading_system, grading: g,
    termPreset: oneOf('term_structure', TERM_KEYS), termPeriods: terms, termName: isBlank(fm.term_name) ? '{period} {year}' : String(fm.term_name), yearSpans: spans,
    currency: cur, locale: region, weekStart: Math.max(0, WEEKDAYS.indexOf(oneOf('week_starts_on', WEEKDAYS))), datePaste: oneOf('pasted_dates', ['MDY', 'DMY']), submissionTypes: listOf(fm.submission_types),
  };
  if (bad.length) return { settings: null, problems: bad, checked: false };
  return { settings, problems: [], checked: fm.grading_check === gradingCheck(settings) };
}
// Do these settings agree with the grades already stored in the vault? Counts what agrees and what does not,
// so settings from the wrong school are caught before they can change or blank a stored grade.
// `edited` lists courses whose own cutoffs were just changed in their form, where losing a grade is expected.
function gradesFit(R, grading, edited) {
  let agree = 0; const clash = [];
  for (const c of R.courses) {
    const f = c.fm, name = f.course_code || c.path;
    const label = isBlank(f.final_grade) ? '' : String(f.final_grade), gp = f.grade_points;
    if (label && realNum(gp)) { const v = gradeValue(label, grading); if (v.counts && Math.abs(v.points - Number(gp)) < 0.005) agree++; else { clash.push(name); continue; } }
    if (!isBlank(f.calc_grade)) {
      // A stored grade that these settings could no longer give means their minimums are missing
      const gone = grading.kind !== 'percentage' && realNum(f.live_pct) && !(edited && edited.has(c.path)) && gradeFor(Number(f.live_pct) * 100, f, grading) === '';
      const ok = gone ? false : grading.kind === 'percentage' ? realNum(f.live_pct) && Math.abs(Number(f.calc_grade) - Number(f.live_pct) * 100) < 0.011 : gradeValue(f.calc_grade, grading).counts;
      if (ok) agree++; else clash.push(name);
    }
  }
  return { agree, clash };
}
// Sync tools leave copies such as "Lunch (Conflicted copy MacBook 202612231030).md". Counting one would double its amount.
const isConflictCopy = (path) => /\([^(]*conflicted copy\b.*\)(?: \d+)?\.[a-z0-9]+$/i.test(String(path)) || /\.sync-conflict-\d{8}-\d{6}/.test(String(path));

const HQCore = {
  DAY_NAMES, clockText, formatMeeting, parseMeetings, classesOn, nextClass, absenceInfo, ALLOWANCE_EVERY, dailyMoney, missedDue, lastLogged, repeatExpenses,
  isScored, NOTE_VERSION, noteFromSettings, settingsFromNote, gradingKey, gradingCheck, gradesFit, isConflictCopy,
  computeAll, defaultConfig, GRADING_PRESETS, parseCutoffs, formatCutoffs, cutoffsFor, gradeFor, gradeValue, hasCutoffs, isFailing, honorsFor,
  parseDate, ymd, ym, daysBetween, dayDiff, addMonths, monthsBetween, nextDue, txnDerived, plainMoney,
  BUDGET, GOAL, BILL, FIX, VOLATILE, budgetStatus,
};
if (typeof module !== 'undefined') module.exports = HQCore;
