// Run: node plugin/test/test_pages.js   (after sh plugin/build.sh)
// How the pages behave around a record: typed text, scores, bills, filters and forms. Every record is made up.
'use strict';
const fs = require('fs'), path = require('path'), Module = require('module');
const stub = require('./obsidian-stub');
const orig = Module._resolveFilename;
Module._resolveFilename = function (r, ...a) { return r === 'obsidian' ? path.join(__dirname, 'obsidian-stub.js') : orig.call(this, r, ...a); };
global.window = { localStorage: stub.storage, setTimeout: () => 0, clearTimeout() {}, setInterval() { return 0; }, requestAnimationFrame() {} };
global.document = { activeElement: null, body: new stub.El('body'), querySelectorAll: () => [] };
const made = [];
global.createDiv = (o) => new stub.El('div', o); global.createFragment = (fn) => { const f = new stub.El('f'); fn(f); made.push(f); return f; };
stub.El.prototype.addEventListener = function (k, fn) { ((this.on = this.on || {})[k] = this.on[k] || []).push(fn); };
const C = require('../src/core.js');
const file = path.join(__dirname, '..', 'main.js');
const m = new Module(file); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file));
m._compile(fs.readFileSync(file, 'utf8') + '\n;module.exports.__t = { RENDER, DASHBOARD, TransactionModal, TxnEditModal, TaskModal, AssessmentModal, store, targetSection, billRow, keepFocus, saveScore, isPayment, billState, monthSpan, leftText, spentTone, byNeed, datedLater, showTxns, openPath, termScored, avgSource, gradeNow, normalizeSettings, setCFG: (s) => { CFG = s; FMT_CACHE.clear(); } };', file);
const T = m.exports.__t;
let pass = 0, fail = 0;
const eq = (n, a, b) => { if (JSON.stringify(a) === JSON.stringify(b)) pass++; else { fail++; console.log('FAIL', n, '\n  got ', JSON.stringify(a), '\n  want', JSON.stringify(b)); } };
const has = (n, el, re) => eq(n, re.test(typeof el === 'string' ? el : el.text()), true), not = (n, el, re) => eq(n, re.test(typeof el === 'string' ? el : el.text()), false);
const day = (n) => { const d = new Date(); return C.ymd(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); };
const all = (el, fn, out = []) => { for (const c of el.children || []) { if (c.classes && fn(c)) out.push(c); if (c.children) all(c, fn, out); } return out; };
const cls = (el, c) => all(el, (x) => x.classes.has(c));
const A = 'Finance/Data/Accounts/Wallet.md', B = 'Finance/Data/Accounts/Bank.md', K = 'Finance/Data/Categories/Food.md', K2 = 'Finance/Data/Categories/Fun.md', INC = 'Finance/Data/Categories/Pay.md', G = 'Finance/Data/Goals/Trip.md', X = 'Finance/Data/Transactions/';
const link = (p) => `[[${p.replace('.md', '')}|${p.split('/').pop().replace('.md', '')}]]`;

async function setup(o = {}) {
  const v = new stub.Vault(), P = new m.exports(); stub.attach(P, v); await P.onload();
  T.setCFG(P.hqData = T.normalizeSettings({ gradingPreset: 'gpa4', grading: C.GRADING_PRESETS.gpa4, currency: '', locale: 'en-US', onboarded: true })); P.share.state = 'ok';
  v.add(A, { account: 'Wallet', kind: 'Liquid', starting_balance: 1000 }); v.add(B, { account: 'Bank', kind: 'Liquid', starting_balance: 0 });
  v.add(K, { category: 'Food', kind: 'Expense', monthly_limit: 300 }); v.add(K2, { category: 'Fun', kind: 'Expense', monthly_limit: null }); v.add(INC, { category: 'Pay', kind: 'Income' });
  v.add(G, { goal: 'Trip', target_amount: 500 }); v.add(T.DASHBOARD, { report_month: null });
  (o.tx || []).forEach((t, i) => v.add(`${X}T${i}.md`, Object.assign({ type: 'Expense', account: link(A), category: link(K) }, t)));
  (o.bills || []).forEach((b, i) => v.add(`Finance/Data/Bills/B${i}.md`, Object.assign({ active: true, frequency: 'Monthly' }, b)));
  for (const [p, fm] of Object.entries(o.add || {})) v.add(p, fm);
  await P.recompute(); return { P, v };
}
const draw = (P, kind, ctx) => { const el = new stub.El('div'); T.RENDER[kind](el, P, P.result, {}, ctx || { sourcePath: 'My page.md' }); return el; };

// A page just big enough for keepFocus: fields with keys, in order
function field(tag, key, value, orig) {
  return { tagName: tag, dataset: Object.assign({ hqKey: key }, orig === undefined ? {} : { hqOrig: orig }), value, classList: ['hq-cell'], textContent: '', getAttribute: () => key, focus() { this.doc.activeElement = this; }, setSelectionRange() {} };
}
function page(fields) {
  const doc = { activeElement: null }, el = { ownerDocument: doc, list: [], contains: (x) => el.list.includes(x), querySelectorAll: (s) => (/^input\[/.test(s) ? el.list.filter((x) => x.tagName === 'INPUT') : el.list) };
  el.put = (l) => { el.list = l; l.forEach((x) => (x.doc = doc)); doc.activeElement = null; }; el.put(fields); return el;
}

(async () => {
  // ---- a redraw never moves what you typed into another field ----
  { const est = field('INPUT', 'est:q2', '15', ''), el = page([field('INPUT', 'raw:q1', '18', '18'), est]); est.focus();
    const back = T.keepFocus(el), q1 = field('INPUT', 'raw:q1', '18', '18'); el.put([q1, field('INPUT', 'raw:q2', '', '')]); back();
    eq('an estimate whose field is gone is not put into a score', [el.list.map((x) => x.value), el.list.map((x) => x.dataset.hqDirty || '')], [['18', ''], ['', '']]); }
  { const est = field('INPUT', 'est:q2', '15', ''), el = page([est]); est.focus();
    const back = T.keepFocus(el), b = field('BUTTON', 'est:q2', ''); el.put([field('INPUT', 'raw:q1', '18', '18'), b]); back();
    eq('focus goes back to that estimate', [b.doc.activeElement === b, b.value, el.list[0].value], [true, '', '18']); }
  { const a = field('INPUT', 'raw:q1', '19', '18'), el = page([a]); a.focus(); const back = T.keepFocus(el), n = field('INPUT', 'raw:q1', '18', '18'); el.put([n]); back();
    eq('unsaved text stays in its own field', [n.value, n.dataset.hqDirty], ['19', '1']); }

  // ---- scores ----
  { const Q = 'Academics/Data/Tasks/Quiz.md', s = await setup({ add: { [Q]: { title: 'Quiz', done: false, raw_score: null, total_score: 20 } } }), t = () => s.P.records.tasks.find((x) => x.path === Q);
    made.length = 0; const ok = await T.saveScore(s.P, t(), { raw_score: 18 }), fm = () => s.v.map.get(Q).fm; await s.P.recompute();
    eq('a first score also finishes the work', [ok !== false, fm().raw_score, fm().done], [true, 18, true]);
    const undo = all(made[0], (x) => x.tagName === 'BUTTON')[0]; await undo.on.click[0]({ stopPropagation() {} }); eq('one undo takes both back', [fm().raw_score, fm().done], [null, false]); }

  // ---- bills ----
  const bill = { fm: { bill: 'Phone', budget_category: [K] } }, pay = (d, c) => T.isPayment({ fm: { description: d, category: c ? [c] : [] } }, bill, 'phone');
  eq('what pays a bill', [pay('Phone', K2), pay('phone', K), pay('Phone, December', K), pay('Phone', null)], [true, true, true, true]);
  eq('what does not', [pay('Phonebook', K), pay('Phone case', K2), pay('My phone', K)], [false, false, false]);
  { const s = await setup({ bills: [{ bill: 'Later', amount: 5, first_due: day(6) }, { bill: 'Missed', amount: 7, first_due: day(-3) }] }), el = draw(s.P, 'bills'), t = el.text();
    eq('a missed bill comes first', t.indexOf('Missed') < t.indexOf('Later'), true); has('and is counted apart', el, /7\.00 overdue\./); has('from what is due soon', el, /5\.00 due in the next 7 days/);
    const w = draw(s.P, 'wallet'); has('the lead figure has the bills beside it', w, /Missed[\s\S]*3 days overdue[\s\S]*Later/);
    has('Home lists it too', draw(s.P, 'home'), /Missed[\s\S]*3 days overdue/);
    s.P.views = new Set([{ kind: 'wallet', ctx: { sourcePath: 'Finance/Finance Overview.md' } }]);
    not('bills are drawn once on the Overview', draw(s.P, 'finance-home', { sourcePath: 'Finance/Finance Overview.md' }), /Missed/); has('and still drawn where there is no lead figure', draw(s.P, 'finance-home'), /Missed/); }

  // ---- money ----
  const fullMonth = [{ description: 'A', amount: 100, date: day(0) }, { description: 'Back', type: 'Refund', amount: 30, date: day(0) }, { description: 'Pay', type: 'Income', category: link(INC), amount: 500, date: day(0) }, { description: 'Move', type: 'Transfer', to_account: link(B), amount: 50, date: day(0) }];
  { const s = await setup({ tx: fullMonth }), el = draw(s.P, 'txn-history'); has('a refund lowers spending in the month total', el, /500\.00 in, 70\.00 out/);
    eq('and Overview says the same', [s.P.result.dashboard.income, s.P.result.dashboard.expenses], [500, 70]);
    has('spending without a limit is not blamed on it', draw(s.P, 'budget'), /No limit set/); }
  eq('months in between count', T.monthSpan([{ month: '2025-11' }, { month: '2026-02' }]), ['2025-11', '2025-12', '2026-01', '2026-02']); eq('no months', T.monthSpan([]), []);
  eq('a limit in words', [T.leftText(300, 300), T.leftText(310, 300), T.leftText(250, 300)], ['All used', '10.00 over', '50.00 left']);
  eq('and its tone', [T.spentTone(300, 300), T.spentTone(310, 300), T.spentTone(250, 300), T.spentTone(100, 300)], ['', 'bad', 'warn', '']);
  eq('what needs watching comes first', [{ n: 'used up', lim: 10, f: { month_spent: 10 } }, { n: 'low', lim: 10, f: { month_spent: 1 } }, { n: 'over', lim: 10, f: { month_spent: 11 } }].sort(T.byNeed).map((x) => x.n), ['over', 'low', 'used up']);
  { const s = await setup({ tx: [{ description: 'Next pay', type: 'Income', category: link(INC), amount: 900, date: day(5) }] }); eq('money dated later is said to be counted', T.datedLater(s.P), 'This already counts 900.00 coming in after today.');
    const n = await setup({ tx: fullMonth }); eq('nothing later, nothing said', T.datedLater(n.P), ''); }

  // ---- finding transactions ----
  { const s = await setup({ tx: [{ description: 'Big lunch', amount: 1250, date: '2026-01-05' }, { description: 'Coffee', amount: 90, date: '2026-01-06' }] });
    const find = (st) => { s.P.txnState = Object.assign({ q: '', filter: 'All', account: '', category: '', month: '', limit: 60 }, st); return draw(s.P, 'txn-history'); };
    for (const q of ['lunch big', '1,250', '1250.00', 'January 5', 'wallet lunch']) { const el = find({ q }); eq(`search: ${q}`, [/Big lunch/.test(el.text()), /Coffee/.test(el.text())], [true, false]); }
    has('no match says what to do', find({ q: 'zzz' }), /No transactions match/); has('by category', find({ category: K }), /Coffee/); has('a category since deleted does not hide everything', find({ category: 'gone.md' }), /Coffee/);
    T.showTxns(s.P, { category: K }); eq('a row opens Transactions on its category', [s.P.txnState.category, s.P.txnState.drill], [K, true]);
    await T.openPath(s.P, 'Finance/Transactions.md'); eq('which is cleared next time', !s.P.txnState || !s.P.txnState.category, true); }

  // ---- the transaction form ----
  { const s = await setup({ tx: [{ description: 'Lunch', amount: 90, date: day(-1), account: link(B), category: link(K) }] }), form = (v) => { const f = new T.TransactionModal(s.P); f.msg = new stub.El('div'); f.guess = { category: true, account: true }; Object.assign(f.v, v); return f; }, says = async (v) => { const f = form(v), n = s.v.map.size; await f._save(false); return [f.msg.text(), s.v.map.size - n]; };
    eq('names what is missing', [await says({ amount: '' }), await says({ amount: '5', category: null }), await says({ amount: '5', category: K, account: null })], [['Enter an amount greater than zero.', 0], ['Choose a category.', 0], ['Choose an account.', 0]]);
    eq('a goal cannot give more than it holds', await says({ type: 'Savings Withdrawal', amount: '5', account: A, savings_goal: G }), ['Only 0.00 is in this goal.', 0]);
    eq('a transfer to itself', (await says({ type: 'Transfer', amount: '5', account: A, to_account: A }))[1], 0);
    await form({ amount: '5', description: 'Odd', category: K, account: A, to_account: B, savings_goal: G })._save(false); const odd = s.v.map.get(`${X}${day(0)} Odd.md`).raw; not('fields of another type are not saved', odd, /Trip|Bank/);
    const f = form({ description: 'lunch', category: null, account: A }); f.usual = A; f.recall(s.P.records, s.P.records.categories, {}); eq('a usual description brings its category and account', [f.v.category, f.v.account], [K, B]);
    f.v.description = 'lunches'; f.recall(s.P.records, s.P.records.categories, {}); eq('and takes them away again', [f.v.category, f.v.account], [null, A]);
    const g = form({ description: 'Lunch', category: K2, account: A }); g.guess = { category: false, account: false }; g.recall(s.P.records, s.P.records.categories, {}); eq('never over a choice made by hand', [g.v.category, g.v.account], [K2, A]); }

  // ---- Home's term ruler, and a grade that is not one yet ----
  { const TM = 'Academics/Data/Terms/T1.md', CR = 'Academics/Data/Courses/C1.md', CP = 'Academics/Data/Grade Components/Quizzes.md', add = { [TM]: { term: 'First Term', status: 'Active', start: day(-30), end: day(60) }, [CR]: { course_code: 'ART 1', course_title: 'Art', term: link(TM), units: 3, status: 'Enrolled' }, [CP]: { component: 'Quizzes', course: link(CR), weight: 1 },
      'Academics/Data/Tasks/A.md': { title: 'Quiz 1', date: day(-10), course: link(CR), component: link(CP), done: true, raw_score: 9, total_score: 10 }, 'Academics/Data/Tasks/B.md': { title: 'Quiz 2', date: day(9), course: link(CR), component: link(CP), done: false, total_score: 10 } };
    const s = await setup({ add }), el = draw(s.P, 'home'), bars = cls(el, 'hq-ruler-bar');
    eq('every bar on the ruler has a height', [bars.length > 0, bars.every((x) => /%$/.test(x.style.height || ''))], [true, true]);
    eq('half scored is half settled', T.termScored(s.P, s.P.records.courses), 0.5); eq('so the average is projected', T.avgSource(s.P, s.P.records.terms[0]) , 'Projected'); }
  // ---- found in review: each of these went wrong once ----
  { const W = `${X}T1.md`, s = await setup({ tx: [{ description: 'In', type: 'Savings Deposit', amount: 300, date: day(-9), savings_goal: link(G), category: null }, { description: 'Out', type: 'Savings Withdrawal', amount: 400, date: day(-5), savings_goal: link(G), category: null }] });
    const edit = async (v) => { const f = new T.TxnEditModal(s.P, s.P.records.transactions.find((t) => t.path === W)); f.msg = new stub.El('div'); Object.assign(f.v, v); await f._save(); return f.msg.text(); };
    eq('an old withdrawal can still get a note', [await edit({ notes: 'for the trip' }), s.v.map.get(W).fm.notes], ['', 'for the trip']);
    eq('but cannot take out more than it did', [await edit({ amount: '450' }), s.v.map.get(W).fm.amount], ['Only 300.00 is in this goal.', 400]); }
  eq('a mistyped year does not fill in the centuries between', [T.monthSpan([{ month: '0206-12' }, { month: '2026-11' }, { month: '2026-12' }]), T.monthSpan([{ month: '2002-12' }, { month: '2026-10' }, { month: '2026-12' }])], [['0206-12', '2026-11', '2026-12'], ['2002-12', '2026-10', '2026-11', '2026-12']]);
  { const s = await setup({ tx: [{ description: 'Rent', amount: 300, date: day(0) }] }); not('a limit used up exactly is not a warning', draw(s.P, 'review'), /Near the limit/);
    const n = await setup({ tx: [{ description: 'Food', amount: 270, date: day(0) }] }); has('one nearly used up is', draw(n.P, 'review'), /Near the limit: Food 90%/);
    const one = new stub.El('div'), show = (el) => { el.children = []; T.RENDER.budget(el, n.P, n.P.result, {}, { sourcePath: 'Finance/Budget.md' }); return cls(el, 'hq-limit-btn').length; }, shut = show(one);
    const b = cls(one, 'hq-limit-btn')[0]; try { b.on.click[0]({}); } catch (e) { /* the stub cannot focus */ }
    eq('an open limit stays open while its page redraws', show(one), shut - 1); eq('and is closed on the next visit', show(new stub.El('div')), shut); }
  { const s = await setup(), f = new T.TransactionModal(s.P), said = [], press = (target) => { let run; const c = { addEventListener: (k, fn) => { run = fn; }, querySelector: () => ({ focus: () => said.push('save') }) }; f.enterOn = false; f.enterMoves(c); target.matches = () => true; run({ key: 'Enter', target, preventDefault() {} }); };
    const input = (n) => ({ setAttribute() {}, removeAttribute() {}, focus: () => said.push(n) }); f.msg = { setText: (t) => said.push(t) }; f.at = { amount: input('amount'), description: input('description'), category: input('category') };
    press(f.at.amount); eq('Enter in an empty amount says what is missing and stays', said.splice(0), ['Enter an amount greater than zero.', 'amount']);
    f.v.amount = '5'; press(f.at.amount); f.v.description = 'Tea'; press(f.at.description); Object.assign(f.v, { category: K, account: A }); press(f.at.description); eq('then on to what is next, and Save at the end', said, ['description', 'category', 'save']); }
  { const s = await setup({ bills: [{ bill: 'Net', amount: 9, first_due: day(-3) }] }), t0 = C.parseDate(day(0)), row = (d) => { const el = new stub.El('div'); T.billRow(s.P, s.P.result, el, s.P.records.bills[0], t0, d); return el; };
    not('a bill on a coming date is not called overdue there', row(C.parseDate(day(27))), /overdue/); has('on Home it is', row(), /3 days overdue/); }
  { const T1 = 'Academics/Data/Terms/Old.md', T2 = 'Academics/Data/Terms/New.md', T3 = 'Academics/Data/Terms/Older.md', C1 = 'Academics/Data/Courses/Old1.md', C3 = 'Academics/Data/Courses/Older1.md', C2 = 'Academics/Data/Courses/New1.md', CP = 'Academics/Data/Grade Components/New1 Quizzes.md';
    const s = await setup({ add: { [T1]: { term: 'Old', status: 'Completed' }, [T2]: { term: 'New', status: 'Active' }, [T3]: { term: 'Older', status: 'Completed' }, [C1]: { course_code: 'OLD 1', term: link(T1), units: 3 }, [C2]: { course_code: 'NEW 1', term: link(T2), units: 3 }, [C3]: { course_code: 'OLDER 1', term: link(T3), units: 3 }, [CP]: { component: 'Quizzes', course: link(C2), weight: 0.1 } } });
    T.store.set('view-term', T1); eq('a past term on show keeps its course in Add assessment', [new T.AssessmentModal(s.P, { course: C1 }).v.course, new T.AssessmentModal(s.P, { course: C3 }).v.course], [C1, null]); T.store.set('view-term', null);
    eq('one left over from another term is dropped', new T.AssessmentModal(s.P, { course: C1 }).v.course, null);
    for (const M of [T.TaskModal, T.AssessmentModal]) { const f = new M(s.P); f.draw = () => {}; f.msg = new stub.El('div'); Object.assign(f.v, { title: `${M.name} one`, course: C2, component: CP, done: true, setDone: true }); await f._save(true);
      Object.assign(f.v, { title: `${M.name} two`, raw: '18', total: '20' }); await f._save(true); const r = s.v.map.get(`Academics/Data/Tasks/${M.name} two.md`); eq(`${M.name}: add another starts fresh, so a score finishes it`, [!!r, /done: true/.test(r && r.raw || '')], [true, true]); }
    const say = (avg, locked) => { const el = new stub.El('div'); T.targetSection(el, s.P, s.P.result, s.P.records.courses.find((c) => c.path === C2), s.P.records.components, { rows: [{ l: 'A', cut: 90, r: null }], done: true, ests: [], useEst: false, wsum: 0.1, remaining: 0, left: [], locked, avg, hasAvg: true }); return el; };
    not('rounding is not a score above its total', say(0.333333, 0.033333), /above its total/); has('a real one still is', say(1.05, 0.1), /above its total/); }
  // ---- found by an independent tester ----
  { const a = field('INPUT', 'raw:q1', '9', '9'), el = page([a]); a.focus(); const back = T.keepFocus(el), n = field('INPUT', 'raw:q1', '9', '9'); let sel = 0; n.type = 'number'; n.select = () => sel++; el.put([n]); back();
    eq('an untouched number is selected again, so typing replaces it', sel, 1);
    const b = field('INPUT', 'raw:q1', '12', '9'), e2 = page([b]); b.focus(); const back2 = T.keepFocus(e2), n2 = field('INPUT', 'raw:q1', '9', '9'); n2.type = 'number'; n2.select = () => sel++; e2.put([n2]); back2(); eq('a half-typed one is left as it is', [n2.value, sel], ['12', 1]); }
  { const s = await setup({ tx: [{ description: 'x', amount: 10, date: day(0) }, { description: 'y', amount: 90, category: link(K2), date: day(0) }] }), F2 = s.v.map.get(K2).fm; F2.monthly_limit = 100; await s.P.recompute();
    const el = new stub.El('div'), show = () => { el.children = []; T.RENDER.budget(el, s.P, s.P.result, {}, { sourcePath: 'Finance/Budget.md' }); return cls(el, 'hq-limit').map((x) => x.getAttribute('data-limit')); }; el.querySelectorAll = () => cls(el, 'hq-limit');
    eq('the fullest limit is first', show().slice(0, 2), ['limit:' + K2, 'limit:' + K]); try { cls(el, 'hq-limit-btn')[0].on.click[0]({}); } catch (e) { /* the stub cannot focus */ }
    F2.monthly_limit = 10000; await s.P.recompute(); eq('rows stay in place while limits are being typed', show().slice(0, 2), ['limit:' + K2, 'limit:' + K]);
    const again = new stub.El('div'); T.RENDER.budget(again, s.P, s.P.result, {}, { sourcePath: 'Finance/Budget.md' }); eq('and are sorted again after', cls(again, 'hq-limit').map((x) => x.getAttribute('data-limit')).slice(0, 2), ['limit:' + K, 'limit:' + K2]); }
  { const s = await setup({ bills: [{ bill: 'Apple', amount: 5, first_due: day(-3), budget_category: link(K) }, { bill: 'Apple Music', amount: 7, first_due: day(-3), budget_category: link(K) }], tx: [{ description: 'Apple Music', amount: 7, date: day(0) }] }), t0 = C.parseDate(day(0));
    eq('one bill is not paid by another with a longer name', s.P.records.bills.map((b) => T.billState(s.P, s.P.result, b, t0).cls === 'is-late'), [true, false]); }
  { const s = await setup({ tx: fullMonth }); s.P.txnState = { q: '', filter: 'All', account: '', category: '', month: '2020-03', limit: 60 }; const el = draw(s.P, 'txn-history'); has('a month with nothing in it is still named', el, /March 2020/); has('and is not blamed on words', el, /No transactions here/); }
  { const s = await setup({ tx: [{ description: 'Lunch', amount: 90, date: day(-1), account: link(B), category: link(K) }] }), f = new T.TransactionModal(s.P); f.draw = () => {}; f.msg = new stub.El('div'); f.guess = { category: false, account: true }; Object.assign(f.v, { amount: '5', description: 'Pens', category: K2, account: A }); await f._save(true);
    const cats = s.P.records.categories, say = (d) => { f.v.description = d; f.recall(s.P.records, cats, {}); return f.v.category; }; eq('a category chosen by hand is kept, until the description is a known one', [f.v.category, say('Ink'), say('Lunch'), say('Paper')], [K2, K2, K, K2]); }
  console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
