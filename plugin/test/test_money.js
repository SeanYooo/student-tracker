// Run: node plugin/test/test_money.js   (after sh plugin/build.sh)
// The money-per-day figure, one-tap repeat expenses and the allowance date, through the built plugin.
// The sums themselves are tested in test_core.js. Every record is made up.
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
m._compile(fs.readFileSync(file, 'utf8') + '\n;module.exports.__t = { RENDER, DASHBOARD, TransactionModal, TxnEditModal, billPayment, monthPicker, AllowanceModal, moneyState, moneyToday, repeatChoices, logAgain, saveAllowance, normalizeSettings, setCFG: (s) => { CFG = s; FMT_CACHE.clear(); } };', file);
const T = m.exports.__t;
let pass = 0, fail = 0;
const eq = (n, a, b) => { if (JSON.stringify(a) === JSON.stringify(b)) pass++; else { fail++; console.log('FAIL', n, '\n  got ', JSON.stringify(a), '\n  want', JSON.stringify(b)); } };
const day = (n) => { const d = new Date(); return C.ymd(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); };
const short = (s) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(C.parseDate(s));
const find = (el, tag, out = []) => { for (const c of el.children || []) { if (c.tagName === tag) out.push(c); if (c.children) find(c, tag, out); } return out; };
const A = 'Finance/Data/Accounts/Wallet.md', K = 'Finance/Data/Categories/Food.md', X = 'Finance/Data/Transactions/';
const link = (p) => `[[${p.replace('.md', '')}|x]]`;

async function setup(o = {}) {
  const v = new stub.Vault(), P = new m.exports(); stub.attach(P, v); await P.onload();
  T.setCFG(P.hqData = T.normalizeSettings({ gradingPreset: 'gpa4', grading: C.GRADING_PRESETS.gpa4, currency: o.currency || '', locale: 'en-US', onboarded: true })); P.share.state = 'ok';
  v.add(A, { account: 'Wallet', kind: 'Liquid', starting_balance: o.start === undefined ? 1000 : o.start }); v.add(K, { category: 'Food', kind: 'Expense', monthly_limit: 300 });
  if (o.dash !== null) v.add(T.DASHBOARD, Object.assign({ report_month: null, mine: 'keep' }, o.dash), 'My own words');
  (o.tx || []).forEach((t, i) => v.add(`${X}T${i}.md`, Object.assign({ type: 'Expense', account: link(A), category: link(K) }, t)));
  (o.bills || []).forEach((b, i) => v.add(`Finance/Data/Bills/B${i}.md`, Object.assign({ active: true, frequency: 'Monthly' }, b)));
  await P.recompute(); return { P, v };
}
const lead = (P) => { const s = T.moneyState(P, P.result); return [s.big, s.unit, s.sum]; };
const home = (P) => { const el = new stub.El('div'); T.moneyToday(P, P.result, el); return el; };
const coffee = [{ description: 'Coffee', amount: 4, date: day(-3) }, { description: 'Coffee', amount: 4.5, date: day(-1) }];

(async () => {
  // ---- what the lead figure says ----
  let { P } = await setup(); eq('no date: what is there, no guess', lead(P), ['1,000.00', 'in your accounts', '']);
  eq('no date: one link', find(home(P), 'BUTTON').map((b) => b.text()), ['Set your next allowance']);
  const at = day(10), dash = { next_allowance: at };
  ({ P } = await setup({ dash, bills: [{ bill: 'Phone', amount: 100, first_due: day(2) }] }));
  eq('with a date: per day', lead(P), ['90.00', `a day until ${short(at)}`, '1,000.00 free, minus 100.00 in bills, over 10 days.']);
  ({ P } = await setup({ dash, bills: [{ bill: 'Phone', amount: 100, first_due: day(2) }], tx: [{ description: 'Phone', amount: 100, date: day(0) }] }));
  eq('a bill already paid is not taken twice', lead(P), ['90.00', `a day until ${short(at)}`, '900.00 free, over 10 days.']);
  ({ P } = await setup({ dash: { next_allowance: day(1) } })); eq('one day left', lead(P), ['1,000.00', 'left for today', '1,000.00 free, over 1 day.']);
  ({ P } = await setup({ dash, start: 60, bills: [{ bill: 'Phone', amount: 100, first_due: day(2) }] })); eq('short', lead(P), ['40.00', `short until ${short(at)}`, '60.00 free, minus 100.00 in bills.']);
  ({ P } = await setup({ dash, start: 100, bills: [{ bill: 'Phone', amount: 100, first_due: day(2) }] })); eq('exactly zero', lead(P), ['0.00', `a day until ${short(at)}`, '100.00 free, all of it needed for bills.']);
  ({ P } = await setup({ dash, start: -20 })); eq('already negative', lead(P), ['20.00', `short until ${short(at)}`, '−20.00 free.']);
  ({ P } = await setup({ dash: { next_allowance: day(-1) } })); eq('passed: no number per day', [lead(P)[0], lead(P)[1], T.moneyState(P, P.result).dated], ['1,000.00', 'in your accounts', false]);
  eq('passed: says so and offers the next', [/has arrived or passed/.test(lead(P)[2]), find(home(P), 'BUTTON')[0].text()], [true, 'Set the next date']);
  ({ P } = await setup({ dash: { next_allowance: day(-1), allowance_every: 'Weekly' } })); eq('weekly moves on by itself', lead(P)[1], `a day until ${short(day(6))}`);
  ({ P } = await setup({ dash: { next_allowance: 'soon' } })); eq('a date that is not a date: no guess', lead(P)[1], 'in your accounts');
  ({ P } = await setup({ dash: null })); eq('no dashboard note', lead(P)[1], 'in your accounts');
  ({ P } = await setup({ dash, currency: 'PHP', start: 1234567.89 })); eq('large pesos', lead(P)[0], '₱123,456.78');
  // ---- a bill that was missed, and one paid late ----
  const late = { bill: 'Rent', amount: 100, first_due: day(-1) };
  ({ P } = await setup({ dash, bills: [late] })); eq('a repeating bill missed yesterday still counts', lead(P), ['90.00', `a day until ${short(at)}`, '1,000.00 free, minus 100.00 in bills, over 10 days.']);
  { const el = new stub.El('div'); T.RENDER.bills(el, P, P.result, {}, {}); eq('and Bills says it is overdue', /1 day overdue/.test(el.text()), true); }
  ({ P } = await setup({ dash, bills: [late], tx: [{ description: 'Rent', amount: 100, date: day(0) }] })); eq('paid a day late: not taken twice', lead(P)[2], '900.00 free, over 10 days.');
  ({ P } = await setup({ dash, bills: [{ bill: 'Lab fee', amount: 100, first_due: day(-5), frequency: 'One-time' }] })); eq('a one-time bill not paid counts', lead(P)[0], '90.00');
  ({ P } = await setup({ dash, bills: [{ bill: 'Lab fee', amount: 100, first_due: day(-5), frequency: 'One-time' }], tx: [{ description: 'Lab fee', amount: 100, date: day(-2) }] })); eq('a one-time bill paid late is paid', lead(P)[2], '900.00 free, over 10 days.');
  // ---- which due date a payment settles ----
  const paid = async (bill, tx) => { const s = await setup({ dash, bills: [Object.assign({ bill: 'Gym', amount: 10 }, bill)], tx: tx.map(([n, o]) => Object.assign({ description: 'Gym', amount: 10, date: day(n) }, o)) }); const p = T.billPayment(s.P, s.P.result, s.P.records.bills[0]); return p ? p.fm.date : null; };
  const wk = (n) => ({ first_due: day(n), frequency: 'Weekly' });
  eq('paid early in the very first cycle', await paid(wk(5), [[0]]), day(0));
  eq('paid early, the last one has its own payment', await paid(wk(-2), [[-2], [0]]), day(0));
  eq('one payment after a due date is a late one', await paid(wk(-2), [[0]]), null);
  eq('a payment on the last due date is not for the next', await paid(wk(-2), [[-2]]), null);
  eq('a payment from before the cycle does not count', await paid(wk(5), [[-2]]), null);
  ({ P } = await setup({ dash: { next_allowance: day(10) }, bills: [{ bill: 'Phone', amount: 100, first_due: day(9), frequency: 'Every 3 months' }], tx: [{ description: 'Phone', amount: 100, date: day(-60) }] }));
  eq('a bill paid early is not taken twice', lead(P)[2], '900.00 free, over 10 days.');
  { const el = new stub.El('div'); T.RENDER.bills(el, P, P.result, {}, {}); eq('and has no Mark paid', /Mark paid/.test(el.text()), false); }
  eq('each payment gets its own due date', C.paymentDues('2026-01-31', 'Monthly', ['2026-03-05', '2026-01-10', '2026-02-02', '2026-03-02', 'soon']), ['2026-03-31', '2026-01-31', '2026-02-28', '2026-03-31', '']);
  eq('paid early is not overdue once the day passes', [C.missedDue('2026-01-01', 'Monthly', ['2026-01-01', '2026-01-04'], new Date(2026, 1, 3)), C.missedDue('2026-01-01', 'Monthly', ['2026-01-04'], new Date(2026, 1, 3))], [null, '2026-02-01']);
  eq('an expense with no amount pays nothing', await paid(wk(2), [[0, { amount: null }]]), null); eq('nor one with no account', await paid(wk(2), [[0, { account: null }]]), null);
  const once = { first_due: day(-5), frequency: 'One-time' };
  eq('one-time: an old payment of that name is another bill', await paid(once, [[-90]]), null); eq('one-time: paid ahead', await paid(once, [[-40]]), day(-40)); eq('one-time: paid late', await paid(once, [[0]]), day(0));
  // ---- when money was last logged ----
  const says = async (tx) => { const s = await setup({ dash, tx }); const x = T.moneyState(s.P, s.P.result); return [x.logged, x.stale]; };
  eq('logged today', await says([{ description: 'A', amount: 1, date: day(0) }]), ['Last transaction today.', false]); eq('logged 3 days ago', await says([{ description: 'A', amount: 1, date: day(-3) }]), ['Last transaction 3 days ago.', false]);
  eq('logged long ago is a warning', await says([{ description: 'A', amount: 1, date: day(-5) }]), ['Nothing logged for 5 days, so the real amount is probably lower.', true]);
  // ---- repeat expenses ----
  let s = await setup({ dash, tx: coffee }); P = s.P; let v = s.v;
  const btn = find(home(P), 'BUTTON').find((b) => /Coffee/.test(b.text())); eq('button shows the latest amount', btn.text(), ' Coffee 4.50'.trim());
  const before = new Set(v.map.keys()); made.length = 0;
  await Promise.all([btn.on.click[0](), btn.on.click[0]()]); await new Promise((r) => setTimeout(r, 5)); await btn.on.click[0]();
  let added = [...v.map.keys()].filter((p) => !before.has(p)); eq('a double press logs once', added, [`${X}${day(0)} Coffee.md`]);
  const mine = v.map.get(added[0]).raw;
  const f = new T.TransactionModal(P); f.msg = new stub.El('div'); Object.assign(f.v, { amount: '4.5', description: 'Coffee', account: A, category: K }); await f._save(false);
  eq('the note is the same as the form writes', v.map.get(`${X}${day(0)} Coffee (2).md`).raw, mine);
  const undo = find(made[0], 'BUTTON')[0]; await undo.on.click[0]({ stopPropagation() {} });
  eq('undo removes only that note', [...v.map.keys()].filter((p) => !before.has(p)), [`${X}${day(0)} Coffee (2).md`]);
  await undo.on.click[0]({ stopPropagation() {} }); eq('undo twice removes nothing else', v.map.has(`${X}${day(0)} Coffee (2).md`), true);
  s = await setup({ tx: coffee, bills: [{ bill: 'Coffee', amount: 4, first_due: day(3) }] }); eq('bills get no repeat button', T.repeatChoices(s.P).length, 0);
  for (const [n, p] of [['account', A], ['category', K]]) { s = await setup({ tx: coffee }); const g = T.repeatChoices(s.P)[0]; s.v.map.delete(p); const k = s.v.map.size; await T.logAgain(s.P, g); await s.P.recompute(); eq(`${n} gone: nothing logged, no button`, [s.v.map.size - k, T.repeatChoices(s.P).length], [0, 0]); }
  // ---- a category made while saving ----
  s = await setup({}); { const f = new T.TransactionModal(s.P), cats = () => [...s.v.map.keys()].filter((p) => /Data\/Categories\//.test(p)).length, n = cats(); f.msg = new stub.El('div'); Object.assign(f.v, { amount: '', description: 'Load', account: A, category: null, newCat: 'Phone' });
    await f._save(false); eq('nothing is made while the form is wrong', cats(), n); f.v.amount = '50'; await f._save(false);
    const t = s.v.map.get(`${X}${day(0)} Load.md`); eq('the new category is made and used', [cats(), /Phone/.test(t.raw || JSON.stringify(t.fm))], [n + 1, true]); }
  // ---- a renamed account, category or goal ----
  const G = 'Finance/Data/Savings Goals/Laptop.md', G2 = 'Finance/Data/Savings Goals/Trip.md', J = 'Finance/Data/Categories/Fix.md';
  const page = (P, q) => { P.txnState = { q, filter: 'All', account: '', category: '', month: '', limit: 60, fresh: true }; const el = new stub.El('div'); T.RENDER['txn-history'](el, P, P.result, {}, {}); return find(el, 'SPAN').filter((x) => x.hasClass('hq-lr-meta')).map((x) => x.text()); };
  s = await setup({ tx: [{ description: 'Lunch', amount: 5, date: day(0) }], bills: [{ bill: 'Phone', amount: 10, first_due: day(9), pay_from: link(A) }] }); s.v.map.get(A).fm.account = 'Pocket'; s.v.map.get(K).fm.category = 'Meals'; await s.P.recompute();
  eq('rows show the new names', page(s.P, ''), ['Meals  ·  Pocket']); eq('search finds the new names', ['meals', 'pocket', 'nowhere'].map((q) => page(s.P, q).length), [1, 1, 0]);
  { const el = new stub.El('div'); T.RENDER.bills(el, s.P, s.P.result, {}, {}); eq('and so does a bill', /from Pocket/.test(el.text()), true); }
  // ---- a goal never goes below zero by an edit ----
  s = await setup({ tx: [{ type: 'Savings Deposit', amount: 100, date: day(-3), savings_goal: link(G) }, { type: 'Savings Withdrawal', amount: 80, date: day(-1), savings_goal: link(G) }] }); s.v.add(G, { goal: 'Laptop' }); s.v.add(G2, { goal: 'Trip' }); s.v.add(J, { category: 'Fix', kind: 'Adjustment' }); await s.P.recompute();
  const edit = (i, o) => { const f = new T.TxnEditModal(s.P, s.P.records.transactions.find((t) => t.path === `${X}T${i}.md`)); f.msg = new stub.El('div'); Object.assign(f.v, o); return f; }, says2 = (i, o) => { const p = edit(i, o).problem(s.P.records); return p && p[0]; };
  eq('a deposit cannot drop below what was taken out', [says2(0, { amount: '50' }), says2(0, { amount: '80' }), says2(0, { amount: '120' })], ['amount', null, null]);
  eq('nor move away from it', [says2(0, { savings_goal: G2 }), says2(0, { type: 'Expense', category: K })], ['savings_goal', 'amount']);
  { const f = edit(0, { amount: '50' }); await f._save(); eq('refused: says why, writes nothing', [/80\.00/.test(f.msg.text()), s.v.map.get(`${X}T0.md`).fm.amount], [true, 100]); }
  s.v.map.get(`${X}T0.md`).fm.amount = 50; await s.P.recompute(); eq('a goal already below zero adds nothing to spend', [s.P.result.dashboard.free_to_spend, s.P.result.fields.get(A).free_to_spend], [1000, 1000]);
  eq('and can be put right a step at a time', [says2(0, { amount: '60' }), says2(0, { description: 'x' }), says2(1, { amount: '70' })], [null, null, null]);
  { const f = new T.TransactionModal(s.P); Object.assign(f.v, { type: 'Refund', amount: '5', account: A, category: null, newCat: 'fix' }); eq('a refund cannot take an adjustment by name', f.problem(s.P.records)[0], 'category'); f.v.type = 'Expense'; eq('an expense can', f.problem(s.P.records), null); }
  { const keeps = (type) => { const f = new T.TransactionModal(s.P); Object.assign(f.v, { type, category: J }); f.guess = {}; f.draw(); return f.v.category; }; eq('adjustments are for income and expenses only', ['Income', 'Expense', 'Refund'].map(keeps), [J, J, null]); }
  { s.v.add(`${X}R.md`, { type: 'Refund', amount: 5, date: day(0), account: link(A), category: link(J) }); await s.P.recompute(); const f = new T.TxnEditModal(s.P, s.P.records.transactions.find((t) => t.path === `${X}R.md`)); f.contentEl.querySelector = () => null; f.draw(); eq('a saved refund keeps its own', f.v.category, J); }
  // ---- an account with no kind ----
  s.v.add('Finance/Data/Accounts/Old.md', { account: 'Old', starting_balance: 30 }); s.v.add('Finance/Data/Accounts/Ana.md', { account: 'Ana', kind: 'Receivable', starting_balance: 7 }); await s.P.recompute(); eq('no kind counts as money you have', [s.P.result.dashboard.liquid_cash, s.P.result.dashboard.receivables], [1035, 7]);
  // ---- the month picker ----
  { const el = new stub.El('div'); s.P.queue = () => {}; T.monthPicker(s.P, s.P.result, el); const i = find(el, 'INPUT')[0], D = s.v.map.get(T.DASHBOARD).fm, type = async (x) => { i.value = x; i.on.change[0](); await new Promise((r) => setTimeout(r, 1)); return D.report_month; }; eq('a half-typed year is ignored', [await type('0202-05'), await type('2025-05'), await type('')], [null, '2025-05-01', null]); }
  // ---- the allowance date ----
  s = await setup({ tx: coffee }); ({ P, v } = s); const x = v.map.get(T.DASHBOARD), was = JSON.stringify(x.fm), rest = () => JSON.stringify([...v.map].filter(([p]) => p !== T.DASHBOARD).map(([p, r]) => [p, r.fm])), others = rest();
  P.queue = () => {}; made.length = 0; await T.saveAllowance(P, at, 'Monthly');
  eq('writes the two properties', [x.fm.next_allowance, x.fm.allowance_every], [at, 'Monthly']); eq('and nothing else', JSON.stringify(Object.assign({}, x.fm, { next_allowance: undefined, allowance_every: undefined })), was);
  eq('the text of the note stays', x.body, 'My own words'); await P.recompute(); eq('no other note changes', rest(), others);
  await find(made[0], 'BUTTON')[0].on.click[0]({ stopPropagation() {} }); eq('undo leaves the note as it was', JSON.stringify(x.fm), was);
  const form = async (date, every) => { const a = new T.AllowanceModal(P); a.onOpen(); Object.assign(a.v, { date, every }); await a._save(); return a.msg.text(); };
  eq('form: no date', await form('', ''), 'Pick a date.'); eq('form: today needs a repeat', await form(day(0), ''), 'Pick a date after today, or choose how often it comes.'); eq('form: refusals write nothing', JSON.stringify(x.fm), was);
  eq('form: a past date that repeats is fine', [await form(day(-3), 'Weekly'), x.fm.next_allowance], ['', day(-3)]);
  s = await setup({ dash: null }); let err = ''; try { await T.saveAllowance(s.P, at, ''); } catch (e) { err = e.message; } eq('no note to write to: refused, nothing created', [/missing/.test(err), s.v.map.has(T.DASHBOARD)], [true, false]);
  // ---- every old section still draws alone on a page ----
  s = await setup({ dash, tx: coffee.concat([{ description: 'Old', amount: 20, date: day(-70) }]) });
  for (const k of ['wallet', 'finance-checks', 'finance-home', 'accounts', 'budget', 'txn-history', 'report-summary', 'category-trend', 'cashflow', 'cashflow-chart']) { const el = new stub.El('div'); T.RENDER[k](el, s.P, s.P.result, {}, { sourcePath: 'My page.md' }); eq(`${k} says something on any page`, el.text().trim().length > 0, true); }
  console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
