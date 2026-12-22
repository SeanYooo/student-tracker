// =====================================================================
// Money: accounts, transactions, budget, bills, goals and reports.
// =====================================================================

function monthPicker(plugin, res, parent) {
  const d = res.dashboard;
  const w = parent.createDiv({ cls: 'hq-monthpick' });
  // ‹ month › like the Calendar: stepping past the current month returns to "current"
  const cur = HQCore.ym(HQCore.parseDate(todayStr()));
  const step = (n) => { const [y, m] = d.month_key.split('-').map(Number); const t = new Date(y, m - 1 + n, 1); const k = HQCore.ym(t); setReportMonth(plugin, k >= cur ? '' : k); };
  const pb = w.createEl('button', { cls: 'hq-icon-btn', attr: { 'aria-label': 'Previous month' } }); setIcon(pb, 'chevron-left'); pb.addEventListener('click', () => step(-1));
  const i = w.createEl('input', { type: 'month', attr: { 'aria-label': 'Month shown' } }); i.value = d.month_key;
  i.addEventListener('change', () => setReportMonth(plugin, i.value));
  const nb = w.createEl('button', { cls: 'hq-icon-btn', attr: { 'aria-label': 'Next month' } }); setIcon(nb, 'chevron-right'); nb.addEventListener('click', () => step(1));
  nb.disabled = d.month_key >= cur;
  if (!d.is_current_month) { const b = w.createEl('button', { cls: 'hq-link-btn', text: 'This month' }); b.addEventListener('click', () => setReportMonth(plugin, '')); }
  return w;
}
// Which of date / type / amount is missing, in words (the engine only says "Missing date, type or amount")
function txnProblem(t, fix) {
  if (!fix || fix === 'OK') return null;
  if (/missing date, type or amount/i.test(fix)) {
    const miss = [!t.fm.date && 'date', !t.fm.type && 'type', !(Number(t.fm.amount) > 0) && 'amount'].filter(Boolean);
    if (miss.length) return 'Missing ' + (miss.length > 1 ? miss.slice(0, -1).join(', ') + ' and ' + miss[miss.length - 1] : miss[0]);
  }
  return fix;
}

async function setReportMonth(plugin, ym) {
  const f = plugin.app.vault.getAbstractFileByPath(DASHBOARD);
  if (!f) { offerPages(plugin, true); return; }
  if (!(f instanceof TFile)) return;
  await plugin.app.fileManager.processFrontMatter(f, (fm) => { fm.report_month = ym ? ym + '-01' : null; });
  plugin.queue();
}

// =====================================================================
// Finance overview: what you can spend leads; what is owed to you is apart
// =====================================================================
// ---------- the Money block on Home ----------
// Draws inside a section that already has its "Money" heading and Details link. Simple version: what is
// free to spend. TO COMPLETE (money pages): when an allowance date is set, lead with HQCore.dailyMoney
// ("55.77" + "a day until Jan 17", then the sum in a caption); add HQCore.repeatExpenses as buttons in a
// .hq-again row (each .hq-textbtn with the amount in <b>), and HQCore.lastLogged in the caption below.
// The classes hq-big, hq-big-unit, hq-cap and hq-again are already styled.
function moneyToday(plugin, res, parent) {
  const d = res.dashboard;
  const p = parent.createDiv({ cls: 'hq-big' + (d.free_to_spend < 0 ? ' hq-bad' : ''), text: money(d.free_to_spend) });
  p.createSpan({ cls: 'hq-big-unit', text: ' free to spend' });
  if (d.budget_limit > 0) parent.createDiv({ cls: 'hq-cap' + (d.budget_remaining < 0 ? ' hq-bad' : ''), text: d.budget_remaining < 0 ? `${money(-d.budget_remaining)} over this month’s budget of ${money(d.budget_limit)}` : `${money(d.budget_remaining)} left of this month’s ${money(d.budget_limit)} budget` });
  else parent.createDiv({ cls: 'hq-cap', text: 'What is in your accounts, minus what is set aside in goals.' });
}

RENDER.wallet = function (el, plugin, res) {
  const d = res.dashboard, F0 = res.fields;
  const liquid = d.total_position - d.receivables;
  const top = el.createDiv({ cls: 'hq-wallet2' });
  const s = top.createDiv({ cls: 'hq-figs' });
  // If an account is promised to goals beyond what it holds, the lead figure says so instead of looking clean
  const short = plugin.records.accounts.map((a) => { const f = F0.get(a.path) || {}; return [a, (Number(f.in_savings_goals) || 0) - (Number(f.current_balance) || 0)]; }).filter(([, v]) => v > 0.004);
  figure(s, 'Free to spend', money(d.free_to_spend), { lead: true, tone: d.free_to_spend < 0 || short.length ? 'bad' : null, sub: short.length ? `Goals count ${money(short.reduce((a, [, v]) => a + v, 0))} that ${short.map(([a]) => a.fm.account || baseName(a.path)).join(' and ')} does not hold` : `${money(liquid)} in accounts, ${money(d.set_aside)} set aside in goals`, define: 'Money in your accounts minus what is set aside in savings goals. Money owed to you is not included.', plugin, path: 'Finance/Accounts.md' });

  // Logging stays fast: each type is one click away, quietly
  const recv = plugin.records.accounts.find((a) => a.fm.kind === 'Receivable');
  const q = top.createDiv({ cls: 'hq-quickadd', attr: { role: 'group', 'aria-label': 'Add a transaction' } });
  q.createSpan({ cls: 'hq-quickadd-label', text: 'Log' });
  const b = (label, preset) => { const x = q.createEl('button', { cls: 'hq-textbtn', text: label }); x.addEventListener('click', () => openTxn(plugin, preset)); };
  b('Expense', { type: 'Expense' }); b('Income', { type: 'Income' }); b('Transfer', { type: 'Transfer' });
  const more = q.createEl('button', { cls: 'hq-textbtn hq-quickadd-more', text: 'More', attr: { 'aria-haspopup': 'menu' } });
  more.addEventListener('click', (e) => {
    e.preventDefault(); const m = new Menu();
    if (recv) menuItem(m, 'Lend money (someone owes you)', 'hand-coins', () => openTxn(plugin, { type: 'Transfer', to_account: recv.path, description: 'Receivable' }));
    menuItem(m, 'Put money in a savings goal', 'piggy-bank', () => openTxn(plugin, { type: 'Savings Deposit' }));
    menuItem(m, 'Take money out of a goal', 'undo-2', () => openTxn(plugin, { type: 'Savings Withdrawal' }));
    menuItem(m, 'Refund', 'rotate-ccw', () => openTxn(plugin, { type: 'Refund' }));
    const r = more.getBoundingClientRect(); m.showAtPosition({ x: r.left, y: r.bottom + 4 });
  });
};
// Honest checks: the engine's four reconciliations plus the account checks it does not make
RENDER['finance-checks'] = function (el, plugin, res) {
  urgentLines(plugin, el, res, 'fin', null, { detail: true }); // urgent money problems first, each with its way out
  if (decisions(plugin, res, 'fin').length) { reviewPointer(plugin, el, res, 'fin'); return; } // the rest wait in Review
  if (!plugin.records.accounts.length) { emptyState(el, 'No accounts yet. Add the places your money is: a wallet, a bank, an e-wallet.', ['Add account', () => new AccountModal(plugin).open()]); return; }
  const n = res.dashboard.checks.length;
  const p = el.createEl('details', { cls: 'hq-disclose hq-checks2' });
  p.createEl('summary', { text: `All ${n + 2} checks pass` });
  for (const ck of res.dashboard.checks) p.createDiv({ cls: 'hq-quiet', text: ck.text });
  p.createDiv({ cls: 'hq-quiet', text: 'Every account matches the balance you typed from its app' });
  p.createDiv({ cls: 'hq-quiet', text: 'No account holds more goal money than it has' });
};
RENDER['finance-home'] = function (el, plugin, res) {
  const R = plugin.records, F = res.fields, d = res.dashboard;
  const today = HQCore.parseDate(todayStr());
  const cols = el.createDiv({ cls: 'hq-cols' });
  const main = cols.createDiv({ cls: 'hq-col-main' });
  // This month
  const mon = main.createEl('section', { cls: 'hq-group' });
  const mh = mon.createDiv({ cls: 'hq-h hq-h-month' });
  monthPicker(plugin, res, mh).addClass('is-title');
  { const a = mh.createEl('a', { cls: 'hq-h-link', text: 'Budget', href: '#' }); openLink(plugin, a, 'Finance/Budget.md'); }
  const net = d.net_saved, rate = d.savings_rate;
  lede(mon, [
    [money(d.income) + ' in', d.income > 0 ? 'hq-good' : ''],
    money(d.expenses) + ' out',
    net < -0.004 ? `${money(-net)} more went out than came in` : net > 0.004 ? (rate === null || rate === undefined ? `${money(net)} kept` : `${money(net)} kept (${Math.round(rate * 1000) / 10}%)`) : 'Even',
  ]);
  budgetRows(plugin, res, mon, { compact: true });
  // Recent activity: one line each
  const act = main.createEl('section', { cls: 'hq-group' });
  head(act, 'Recent transactions', { link: ['All transactions', 'Finance/Transactions.md'], plugin });
  const tx = R.transactions.filter((t) => t.fm.date && t.fm.type && Number(t.fm.amount) > 0).sort((a, b) => String(b.fm.date).localeCompare(String(a.fm.date)) || b.path.localeCompare(a.path)).slice(0, 10);
  if (!tx.length) emptyState(act, R.accounts.length ? 'No transactions yet.' : 'No accounts yet. Add one, then log what comes in and goes out.', R.accounts.length ? ['Add transaction', () => new TransactionModal(plugin).open()] : ['Add account', () => new AccountModal(plugin).open()]);
  else { const tb = act.createDiv({ cls: 'hq-ledger2' }); for (const t of tx) ledgerRow(plugin, res, tb, t, today, { date: true }); }
  // Side: bills, accounts, goals
  const side = cols.createDiv({ cls: 'hq-col-side' });
  const bills = R.bills.filter((b) => b.fm.active !== false && (F.get(b.path) || {}).next_due).map((b) => ({ b, d: HQCore.parseDate(F.get(b.path).next_due) })).filter((x) => x.d - today <= 14 * DAY_MS).sort((a, b) => a.d - b.d);
  const bs = side.createEl('section', { cls: 'hq-group' });
  head(bs, 'Bills', { note: 'next 14 days', link: ['All bills', 'Finance/Bills & Recurring.md'], plugin });
  if (!bills.length) bs.createDiv({ cls: 'hq-quiet', text: 'No bills due in the next 14 days.' });
  else { const l = bs.createDiv({ cls: 'hq-kv' }); for (const { b, d: dd } of bills) { const r = l.createDiv({ cls: 'hq-kv-row hq-clickable' + (dd - today <= 3 * DAY_MS ? ' is-soon' : '') }); r.createSpan({ cls: 'hq-kv-k', text: b.fm.bill || b.fm.title }); r.createSpan({ cls: 'hq-kv-m', text: weekdayDate(dd, today) }); r.createSpan({ cls: 'hq-kv-v', text: money(b.fm.amount) }); openLink(plugin, r, b.path); } }
  const as = side.createEl('section', { cls: 'hq-group' });
  head(as, 'Accounts', { link: ['Details', 'Finance/Accounts.md'], plugin });
  const al = as.createDiv({ cls: 'hq-kv' });
  for (const a of R.accounts.slice().sort((x, y) => (x.fm.kind === 'Receivable') - (y.fm.kind === 'Receivable') || ((F.get(y.path) || {}).current_balance || 0) - ((F.get(x.path) || {}).current_balance || 0))) {
    const f = F.get(a.path) || {}, owed = a.fm.kind === 'Receivable';
    const r = al.createDiv({ cls: 'hq-kv-row hq-clickable' + (owed ? ' is-owed' : '') });
    r.createSpan({ cls: 'hq-kv-k', text: a.fm.account || a.file.basename });
    r.createSpan({ cls: 'hq-kv-m' + ((f.free_to_spend || 0) < -0.004 && !owed ? ' hq-bad' : ''), text: owed ? 'owed to you' : (f.in_savings_goals || 0) > 0.004 ? `${money(f.free_to_spend)} free` : '' });
    r.createSpan({ cls: 'hq-kv-v' + (f.current_balance < 0 ? ' hq-bad' : ''), text: money(f.current_balance) });
    openLink(plugin, r, a.path);
  }
  const goals = R.goals.filter((x) => x.fm.goal);
  if (goals.length) {
    const gs = side.createEl('section', { cls: 'hq-group' });
    head(gs, 'Savings goals', { link: ['Goals', 'Finance/Savings Goals.md'], plugin });
    const gl = gs.createDiv({ cls: 'hq-meters2' });
    for (const x of goals.sort((a, b) => ((F.get(b.path) || {}).progress_pct || 0) - ((F.get(a.path) || {}).progress_pct || 0))) {
      const f = F.get(x.path) || {};
      const m = gl.createDiv({ cls: 'hq-m hq-clickable' });
      const t = m.createDiv({ cls: 'hq-m-top' }); t.createSpan({ cls: 'hq-m-name', text: x.fm.goal }); const mv = t.createSpan({ cls: 'hq-m-val' }); mv.createSpan({ cls: (f.current_saved || 0) > 0.004 ? '' : 'hq-dim', text: money(f.current_saved || 0) }); mv.createSpan({ cls: 'hq-m-of-inline', text: ` of ${money(x.fm.target)}` });
      const bar = m.createDiv({ cls: 'hq-bar' }); bar.createDiv({ cls: 'hq-bar-fill' + (f.goal_status === HQCore.GOAL.REACHED ? ' hq-good' : ''), attr: { style: `width:${Math.min(100, f.progress_pct || 0)}%` } });
      editLink(plugin, m, x.path, () => new GoalModal(plugin, x).open());
    }
  }
};
// Is this link an account of kind Receivable (money owed to you)?
function isOwed(plugin, link) { const p = first(link); return !!p && plugin.records.accounts.some((a) => a.path === p && a.fm.kind === 'Receivable'); }
// One transaction, one line: [date] description · category/account · amount
function ledgerRow(plugin, res, parent, t, today, opt = {}) {
  const raw = (plugin.app.metadataCache.getFileCache(t.file) || {}).frontmatter || {};
  const ty = t.fm.type || '', amt = Number(t.fm.amount) || 0;
  const flow = ty === 'Income' || ty === 'Refund' ? 'in' : ty === 'Expense' ? 'out' : 'move';
  const fix = (res.fields.get(t.path) || {}).fix_needed;
  const row = parent.createDiv({ cls: 'hq-lr is-' + flow + (fix && fix !== 'OK' ? ' is-fix' : ''), attr: { role: 'button', tabindex: '0' } });
  if (opt.date) row.createSpan({ cls: 'hq-lr-date', text: t.fm.date ? shortDate(HQCore.parseDate(t.fm.date), today, { plain: true }) : '—' });
  if (opt.chev) chevron(row);
  row.createSpan({ cls: 'hq-lr-desc', text: t.fm.description || ty || 'Untitled transaction' });
  const cat = linkLabel(raw.category), a1 = linkLabel(raw.account), a2 = linkLabel(raw.to_account);
  row.createSpan({ cls: 'hq-lr-meta' + (fix && fix !== 'OK' ? ' hq-bad' : ''), text: fix && fix !== 'OK' ? txnProblem(t, fix) : ty === 'Transfer' ? (isOwed(plugin, t.fm.to_account) ? `Lent · from ${a1}` : isOwed(plugin, t.fm.account) ? `Paid back · to ${a2}` : `${a1} → ${a2}`) : ty.startsWith('Savings') ? `${ty === 'Savings Deposit' ? 'To' : 'From'} ${linkLabel(raw.savings_goal) || 'savings'} · ${a1}` : [ty === 'Refund' ? 'Refund' : cat, a1].filter(Boolean).join(' · ') });
  row.createSpan({ cls: 'hq-lr-amt hq-num', text: flow === 'in' ? money(amt, { signed: true }) : flow === 'out' ? MINUS + fmtMoney(amt) : fmtMoney(amt) });
  rowMenu(row, (m) => txnMenu(plugin, t, m));
  if (opt.onOpen) opt.onOpen(row, { raw, ty, flow, fix, a1, a2, cat });
  else { editLink(plugin, row, t.path, () => new TxnEditModal(plugin, t).open()); row.setAttr('title', 'Edit (⌘-click opens the note)'); row.addEventListener('keydown', (e) => { if (e.key === 'Enter') row.click(); }); }
  const more = row.createDiv({ cls: 'hq-lr-more' }); moreButton(more, `More for ${t.fm.description || 'transaction'}`, (m) => txnMenu(plugin, t, m));
  return row;
}
// Budget rows: categories with a limit first (most used first); untouched ones collapse to one quiet line
function budgetRows(plugin, res, parent, opt = {}) {
  const R = plugin.records, F = res.fields;
  const cats = R.categories.filter((c) => c.fm.kind === 'Expense' && Number(c.fm.monthly_limit) > 0).map((c) => ({ c, f: F.get(c.path) || {}, lim: Number(c.fm.monthly_limit) }))
    .sort((a, b) => (b.f.month_spent || 0) / b.lim - (a.f.month_spent || 0) / a.lim || b.lim - a.lim);
  if (!cats.length) { emptyState(parent, plugin.records.categories.some((c) => c.fm.kind === 'Expense') ? 'No monthly limits yet. Type one next to a category on Budget.' : 'No spending categories yet.', plugin.records.categories.some((c) => c.fm.kind === 'Expense') ? ['Open Budget', () => plugin.open('Finance/Budget.md')] : ['Add category', () => new CategoryModal(plugin).open()]); return; }
  const used = cats.filter((x) => (x.f.month_spent || 0) > 0), idle = cats.filter((x) => !(x.f.month_spent > 0));
  const box = parent.createDiv({ cls: 'hq-meters2' });
  for (const { c, f, lim } of used) {
    const spent = f.month_spent || 0, tone = f.status === HQCore.BUDGET.OVER ? 'bad' : f.status === HQCore.BUDGET.NEAR ? 'warn' : '';
    const m = box.createDiv({ cls: 'hq-m hq-clickable' });
    const t = m.createDiv({ cls: 'hq-m-top' }); t.createSpan({ cls: 'hq-m-name', text: c.fm.category });
    t.createSpan({ cls: 'hq-m-val' + (tone ? ' hq-' + tone : ''), text: lim - spent < 0 ? `${money(spent - lim)} over` : `${money(lim - spent)} left` });
    t.createSpan({ cls: 'hq-m-of', text: `${money(spent)} of ${money(lim)}` });
    const bar = m.createDiv({ cls: 'hq-bar' }); bar.createDiv({ cls: 'hq-bar-fill' + (tone ? ' hq-' + tone : ''), attr: { style: `width:${Math.min(100, (spent / lim) * 100)}%` } });
    openLink(plugin, m, c.path);
  }
  if (idle.length) {
    const det = parent.createEl('details', { cls: 'hq-disclose hq-idle' });
    det.createEl('summary', { text: `${idle.length} ${idle.length === 1 ? 'category' : 'categories'} untouched · ${money(idle.reduce((n, x) => n + x.lim, 0))} budgeted` });
    const q = det.createDiv({ cls: 'hq-quiet' }); idle.forEach(({ c, lim }, i) => { if (i) q.appendText(' · '); noteLink(plugin, q, `${c.fm.category} ${money(lim)}`, c.path); });
  }
}

// =====================================================================
// Accounts: one table, the bank balance editable in place
// =====================================================================
RENDER.accounts = function (el, plugin, res) {
  const R = plugin.records, F = res.fields;
  const list = R.accounts.map((a) => ({ a, f: F.get(a.path) || {} })).sort((x, y) => (x.a.fm.kind === 'Receivable') - (y.a.fm.kind === 'Receivable') || (y.f.current_balance || 0) - (x.f.current_balance || 0));
  if (!list.length) { emptyState(el, 'No accounts yet. Add the places your money is: a wallet, a bank, an e-wallet.', ['Add account', () => new AccountModal(plugin).open()]); return; }
  const tbl = el.createDiv({ cls: 'hq-scroll' }).createEl('table', { cls: 'hq-t hq-t-accounts' });
  const hr = tbl.createEl('thead').createEl('tr');
  for (const [h, c, tip] of [['Account', ''], ['Balance', 'num', 'Starting balance + income + refunds − expenses ± transfers'], ['In goals', 'num', 'Set aside in savings goals from this account'], ['Free', 'num', 'Balance minus money in goals'], ['App shows', 'num', 'Type the balance your bank or e-wallet app shows. It is only used to check for missing transactions.'], ['Gap', 'num', 'App shows − balance. Not zero means a transaction is missing or wrong.']]) hr.createEl('th', { cls: c, text: h, attr: { title: tip || null } });
  const body = tbl.createEl('tbody');
  let tot = 0, totFree = 0;
  for (const { a, f } of list) {
    const owed = a.fm.kind === 'Receivable';
    const tr = body.createEl('tr', { cls: owed ? 'is-owed' : '' });
    const n = tr.createEl('td', { cls: 'hq-t-name' }); const an = n.createEl('a', { cls: 'hq-item-text', href: '#', text: a.fm.account || a.file.basename, attr: { title: 'Show its transactions (⌘-click opens the note)' } }); editLink(plugin, an, a.path, () => showTxnsFor(plugin, a.path)); rowMenu(tr, (mm) => accountMenu(plugin, a, mm)); n.createSpan({ cls: 'hq-t-sub', text: owed ? 'Owed to you' : a.fm.kind || '' });
    tr.createEl('td', { cls: 'num' + (f.current_balance < 0 ? ' hq-bad' : ''), text: money(f.current_balance) });
    tr.createEl('td', { cls: 'num', text: owed ? '' : money(f.in_savings_goals) });
    tr.createEl('td', { cls: 'num' + ((f.free_to_spend || 0) < -0.004 && !owed ? ' hq-bad' : ''), text: owed ? '' : money(f.free_to_spend) });
    const ab = tr.createEl('td', { cls: 'num hq-t-edit' });
    cell(ab, { key: 'actual:' + a.path, value: a.fm.actual_balance, type: 'number', label: `Balance shown in the ${a.fm.account || ''} app`, placeholder: '–', col: 'actual', cls: 'num', commit: (s) => { const v = numOrNull(s); if (s.trim() !== '' && v === null) return rerender(plugin); return setFm(plugin, a.path, { actual_balance: v }); } });
    const has = !blank(a.fm.actual_balance), g = f.difference_vs_actual || 0;
    tr.createEl('td', { cls: 'num' + (has && Math.abs(g) >= 0.01 ? '' : ' hq-dim'), text: has ? (Math.abs(g) < 0.01 ? 'Matches' : money(g, { signed: true })) : '' });
    if (!owed) { tot += f.current_balance || 0; totFree += f.free_to_spend || 0; }
  }
  const ft = tbl.createEl('tfoot').createEl('tr');
  ft.createEl('td', { text: 'In your accounts' }); ft.createEl('td', { cls: 'num', text: money(tot) }); ft.createEl('td', { cls: 'num', text: money(res.dashboard.set_aside) }); ft.createEl('td', { cls: 'num', text: money(totFree) }); ft.createEl('td'); ft.createEl('td');
};

// =====================================================================
// Budget: a month control on the page itself, one row per category
// =====================================================================
RENDER.budget = function (el, plugin, res) {
  const R = plugin.records, F = res.fields, d = res.dashboard;
  const bar = el.createDiv({ cls: 'hq-pagebar' });
  monthPicker(plugin, res, bar);
  const lim = d.budget_limit;
  lede(bar, [lim > 0 ? [d.budget_remaining < 0 ? `${money(-d.budget_remaining)} over budget` : `${money(d.budget_remaining)} left`, d.budget_remaining < 0 ? 'hq-bad' : 'hq-strong'] : 'No limits set', lim > 0 ? `of ${money(lim)} budgeted` : null, `${money(d.expenses)} spent`, d.budget_note ? d.budget_note.replace(/^\s*·\s*/, '') : null]);
  const tbl = el.createDiv({ cls: 'hq-scroll' }).createEl('table', { cls: 'hq-t hq-t-budget' });
  const hr = tbl.createEl('thead').createEl('tr');
  for (const [h, c] of [['Category', ''], ['Monthly limit', 'num'], ['Spent', 'num'], ['', 'bar'], ['Left', 'num'], ['Share of spending', 'num']]) hr.createEl('th', { cls: c, text: h });
  const body = tbl.createEl('tbody');
  const rows = R.categories.filter((c) => c.fm.kind === 'Expense').map((c) => ({ c, f: F.get(c.path) || {}, lim: Number(c.fm.monthly_limit) || 0 }));
  if (!rows.length) { tbl.remove(); emptyState(el, 'No spending categories yet. Add the kinds of things you spend on, each with an optional monthly limit.', ['Add category', () => new CategoryModal(plugin).open()]); return; }
  const total = rows.reduce((a, x) => a + (x.f.month_spent || 0), 0) || 1;
  rows.sort((a, b) => (b.lim > 0) - (a.lim > 0) || (b.lim ? (b.f.month_spent || 0) / b.lim : 0) - (a.lim ? (a.f.month_spent || 0) / a.lim : 0) || (b.f.month_spent || 0) - (a.f.month_spent || 0));
  for (const { c, f, lim: l } of rows) {
    const spent = f.month_spent || 0, tone = f.status === HQCore.BUDGET.OVER ? 'bad' : f.status === HQCore.BUDGET.NEAR ? 'warn' : '';
    const tr = body.createEl('tr', { cls: !spent && !l ? 'is-idle' : '' });
    noteLink(plugin, tr.createEl('td', { cls: 'hq-t-name' }), c.fm.category, c.path);
    const lc = tr.createEl('td', { cls: 'num hq-t-edit' });
    cell(lc, { key: 'limit:' + c.path, value: l || '', type: 'number', label: `Monthly limit for ${c.fm.category}`, placeholder: 'no limit', col: 'limit', cls: 'num', commit: (s) => { const v = numOrNull(s); if (s.trim() !== '' && (v === null || v < 0)) { new Notice('A limit is an amount of zero or more'); return rerender(plugin); } return setFm(plugin, c.path, { monthly_limit: v }); } });
    tr.createEl('td', { cls: 'num', text: money(spent) });
    const bc = tr.createEl('td', { cls: 'bar' }); if (l > 0) { const b = bc.createDiv({ cls: 'hq-bar' }); b.createDiv({ cls: 'hq-bar-fill' + (tone ? ' hq-' + tone : ''), attr: { style: `width:${Math.min(100, (spent / l) * 100)}%` } }); }
    tr.createEl('td', { cls: 'num' + (tone ? ' hq-' + tone : ''), text: l > 0 ? (l - spent < 0 ? `${money(spent - l)} over` : money(l - spent)) : '' });
    tr.createEl('td', { cls: 'num', text: spent ? `${Math.round((spent / total) * 100)}%` : '' });
  }
};

// ---------- Reports ----------
// One lead figure (what was kept), then the three that explain it
RENDER['report-summary'] = function (el, plugin, res) {
  const X = plugin.records.transactions.map(HQCore.txnDerived).filter((x) => x.month);
  const months = [...new Set(X.map((x) => x.month))].sort();
  if (!months.length) { emptyState(el, 'Reports fill in once you log transactions.', ['Add transaction', () => new TransactionModal(plugin).open()]); return; }
  const s = (f) => X.reduce((a, x) => a + f(x), 0);
  const inc = s((x) => x.income), exp = s((x) => x.expense), ref = s((x) => x.refund), net = inc - exp + ref;
  const [y0, m0] = months[0].split('-'), [y1, m1] = months[months.length - 1].split('-');
  const span = `${monthName(+m0 - 1, 'short')}${y0 !== y1 ? ' ' + y0 : ''} to ${monthName(+m1 - 1, 'short')} ${y1}`;
  const w = el.createDiv({ cls: 'hq-figs hq-report-figs' });
  figure(w, `Kept over ${months.length} month${months.length === 1 ? '' : 's'}`, money(net), { lead: true, tone: net < 0 ? 'bad' : null, sub: span, define: 'Income minus expenses plus refunds. Transfers and savings moves are excluded.' });
  // Monthly averages use finished months only; the current month is not over
  const nowKey = HQCore.ym(HQCore.parseDate(todayStr()));
  const full = months.filter((m) => m !== nowKey), F2 = X.filter((x) => full.includes(x.month));
  const avg = (f) => full.length ? F2.reduce((a, x) => a + f(x), 0) / full.length : null;
  const per = (v) => v === null ? 'No full month yet' : `${money(v)} a month, full months`;
  const incBy = full.map((m) => [m, F2.filter((x) => x.month === m).reduce((a, x) => a + x.income, 0)]).sort((a, b) => b[1] - a[1]);
  const spike = incBy.length > 1 && incBy[0][1] > 2.5 * Math.max(incBy[1][1], 1) ? incBy[0] : null;
  figure(w, 'Income', money(inc), { sub: spike ? `${money(avg((x) => x.income))} a month, but ${monthName(+spike[0].split('-')[1] - 1, 'short')} alone was ${money(spike[1])}` : per(avg((x) => x.income)) });
  figure(w, 'Spent, after refunds', money(exp - ref), { sub: per(avg((x) => x.expense - x.refund)) });
  figure(w, 'Savings rate', inc > 0 && net > 0 ? `${Math.round((net / inc) * 1000) / 10}%` : '–', { sub: inc > 0 && net <= 0 ? 'More went out than came in' : 'Share of income kept' });
};

// Spending per category over the last six months: the question Reports should answer
RENDER['category-trend'] = function (el, plugin, res) {
  const R = plugin.records;
  const X = R.transactions.map(HQCore.txnDerived).filter((x) => x.month && (x.expense || x.refund));
  const all = [...new Set(R.transactions.map(HQCore.txnDerived).filter((x) => x.month).map((x) => x.month))].sort();
  const months = all.slice(-6);
  if (!months.length) return; // the summary above says what to do
  const cats = new Map();
  for (const x of X) {
    if (!months.includes(x.month)) continue;
    const cp = (x.t.fm.category || [])[0] || '';
    const rec = R.categories.find((c) => c.path === cp);
    const name = rec ? rec.fm.category : 'No category';
    if (!cats.has(name)) cats.set(name, { name, path: rec ? rec.path : null, by: {} });
    const row = cats.get(name); row.by[x.month] = (row.by[x.month] || 0) + x.expense - x.refund;
  }
  const rows = [...cats.values()].map((r) => Object.assign(r, { total: months.reduce((a, m) => a + (r.by[m] || 0), 0) })).filter((r) => r.total !== 0).sort((a, b) => b.total - a.total);
  const nowKey = HQCore.ym(HQCore.parseDate(todayStr()));
  const label = (m) => { const [y, mm] = m.split('-'); return monthName(+mm - 1, 'short') + (m === nowKey ? ' (so far)' : ''); };
  const full = months.filter((m) => m !== nowKey);
  head(el, 'Spending by category', { note: `${months.length === 1 ? 'this month' : `last ${months.length} months`}` });
  const wrap = el.createDiv({ cls: 'hq-t-wrap' });
  const tb = wrap.createEl('table', { cls: 'hq-t hq-t-trend' });
  const hr = tb.createEl('thead').createEl('tr');
  hr.createEl('th', { text: 'Category' });
  for (const m of months) hr.createEl('th', { cls: 'num' + (m === nowKey ? ' is-now' : ''), text: label(m), attr: m === nowKey ? { title: 'This month, so far' } : {} });
  hr.createEl('th', { cls: 'num', text: 'Average', attr: { title: full.length ? `A month, over the ${full.length} finished ${full.length === 1 ? 'month' : 'months'}` : 'Only this month so far' } });
  const avgOf = (r) => full.length ? full.reduce((a, m) => a + (r.by[m] || 0), 0) / full.length : r.total;
  const body = tb.createEl('tbody');
  for (const r of rows) {
    const tr = body.createEl('tr');
    const td = tr.createEl('td', { cls: 'hq-t-name' });
    const a = td.createSpan({ text: r.name }); if (r.path) openLink(plugin, a, r.path);
    for (const m of months) {
      const v = r.by[m] || 0;
      tr.createEl('td', { cls: 'num' + (m === nowKey ? ' is-now' : '') + (v ? '' : ' hq-dim'), text: v ? money(v) : '–' });
    }
    tr.createEl('td', { cls: 'num hq-strong', text: money(avgOf(r)) });
  }
  const ft = tb.createEl('tfoot').createEl('tr');
  ft.createEl('td', { text: 'Total' });
  for (const m of months) { const v = rows.reduce((a, r) => a + (r.by[m] || 0), 0); ft.createEl('td', { cls: 'num' + (m === nowKey ? ' is-now' : ''), text: money(v) }); }
  ft.createEl('td', { cls: 'num', text: money(rows.reduce((a, r) => a + avgOf(r), 0)) });
};


// =====================================================================
// Reports: the cash flow table answers "did I
// keep money?"; transfers and goal moves wait in a fold; the chart's scale
// survives one unusual month.
// =====================================================================
RENDER.cashflow = function (el, plugin, res) {
  const X = plugin.records.transactions.map(HQCore.txnDerived).filter((x) => x.month);
  if (!X.length) return; // the summary above says what to do
  const nowKey = HQCore.ym(HQCore.parseDate(todayStr()));
  const months = [...new Set(X.map((x) => x.month))].sort(); // oldest first, like the chart and the category table
  const rows = months.map((m) => {
    const t = X.filter((x) => x.month === m); const s = (f) => t.reduce((a, x) => a + f(x), 0);
    const inc = s((x) => x.income), spent = s((x) => x.expense) - s((x) => x.refund);
    return { m, inc, spent, net: inc - spent, goals: s((x) => x.savingsNet), tr: s((x) => x.transfer) };
  });
  const name = (m) => { const [yy, mm] = m.split('-'); return `${monthName(+mm - 1, 'short')} ${yy}` + (m === nowKey ? ' (so far)' : ''); };
  const kept = (r) => r.net > 0.004 ? (r.inc > 0 ? `${Math.round((r.net / r.inc) * 1000) / 10}%` : '–') : '–';
  const tbl = el.createDiv({ cls: 'hq-scroll' }).createEl('table', { cls: 'hq-t hq-t-cash' });
  const hr = tbl.createEl('thead').createEl('tr');
  for (const [h, c, tip] of [['Month', ''], ['Income', 'num'], ['Spent', 'num', 'Expenses minus refunds'], ['Net', 'num', 'Income minus spending'], ['Kept', 'num', 'Share of income kept; blank when more went out than came in']]) hr.createEl('th', { cls: c, text: h, attr: { title: tip || null } });
  const body = tbl.createEl('tbody');
  const line = (tr, r, label) => {
    tr.createEl('td', { text: label });
    tr.createEl('td', { cls: 'num' + (r.inc ? '' : ' hq-dim'), text: money(r.inc) });
    tr.createEl('td', { cls: 'num', text: money(r.spent) });
    tr.createEl('td', { cls: 'num', text: money(r.net, { signed: true }), attr: r.net < -0.004 ? { title: `${money(-r.net)} more went out than came in` } : {} });
    tr.createEl('td', { cls: 'num' + (r.net > 0.004 ? '' : ' hq-dim'), text: kept(r) });
  };
  for (const r of rows) line(body.createEl('tr', { cls: r.m === nowKey ? 'is-now' : '' }), r, name(r.m));
  if (rows.length > 1) {
    const T = (k) => rows.reduce((a, r) => a + r[k], 0);
    line(tbl.createEl('tfoot').createEl('tr'), { inc: T('inc'), spent: T('spent'), net: T('net') }, `${rows.length} months`);
  }
  // The money that moved but was not earned or spent
  const det = el.createEl('details', { cls: 'hq-disclose' });
  det.createEl('summary', { text: 'Transfers and goal moves (not counted above)' });
  const t2 = det.createDiv({ cls: 'hq-scroll' }).createEl('table', { cls: 'hq-t hq-t-cash' });
  const h2 = t2.createEl('thead').createEl('tr');
  for (const [h, c, tip] of [['Month', ''], ['Into goals', 'num', 'Put into savings goals minus taken out. Negative means more came out of goals than went in.'], ['Between accounts', 'num', 'Money moved between your own accounts']]) h2.createEl('th', { cls: c, text: h, attr: { title: tip || null } });
  const b2 = t2.createEl('tbody');
  for (const r of rows) { const tr = b2.createEl('tr'); tr.createEl('td', { text: name(r.m) }); tr.createEl('td', { cls: 'num' + (r.goals ? '' : ' hq-dim'), text: money(r.goals, { signed: true }) }); tr.createEl('td', { cls: 'num' + (r.tr ? '' : ' hq-dim'), text: money(r.tr) }); }
  det.createDiv({ cls: 'hq-note', text: 'A negative Into goals means more was taken out of goals than put in that month.' });
};
RENDER['cashflow-chart'] = function (el, plugin, res) {
  const X = plugin.records.transactions.map(HQCore.txnDerived).filter((x) => x.month);
  const months = [...new Set(X.map((x) => x.month))].sort().slice(-12);
  if (!months.length) return; // the summary above says what to do
  const nowKey = HQCore.ym(HQCore.parseDate(todayStr()));
  const rows = months.map((m) => { const t = X.filter((x) => x.month === m); const s = (f) => t.reduce((a, x) => a + f(x), 0); const inc = s((x) => x.income), exp = s((x) => x.expense) - s((x) => x.refund); return { m, inc, exp, net: inc - exp }; });
  // One unusual month (a big one-off inflow) should not flatten the rest: clip it and say so
  const vals = rows.flatMap((r) => [r.inc, r.exp]).filter((v) => v > 0).sort((a, b) => b - a);
  const clip = vals.length > 2 && vals[0] > 2.5 * vals[1] ? vals[1] * 1.25 : null;
  const max = Math.max(1, clip || vals[0] || 1);
  const nice = (v) => { const p = Math.pow(10, Math.floor(Math.log10(v))); return Math.ceil(v / p) * p; };
  const top = nice(max);
  const wrap = el.createDiv({ cls: 'hq-chart' });
  const legend = wrap.createDiv({ cls: 'hq-legend' });
  for (const [k, l] of [['inc', 'Income'], ['exp', 'Spent']]) { const s = legend.createSpan({ cls: 'hq-legend-item' }); s.createSpan({ cls: 'hq-swatch s-' + k }); s.appendText(l); }
  if (clip) legend.createSpan({ cls: 'hq-legend-item hq-legend-note', text: 'A cut bar is taller than the scale; hover it for the amount' });
  const plot = wrap.createDiv({ cls: 'hq-chart-plot' });
  const axis = plot.createDiv({ cls: 'hq-chart-axis' });
  for (const f of [1, 0.5, 0]) { const t = axis.createDiv({ cls: 'hq-chart-tick', attr: { style: `bottom:${f * 100}%` } }); t.createSpan({ text: compactMoney(top * f) }); }
  const cols = plot.createDiv({ cls: 'hq-chart-cols' }); cols.style.setProperty('--hq-cols', String(Math.max(rows.length, 3)));
  const tip = wrap.createDiv({ cls: 'hq-tip' });
  rows.forEach((r, i) => {
    const [yy, mm] = r.m.split('-');
    const col = cols.createDiv({ cls: 'hq-chart-col' + (r.m === nowKey ? ' is-current' : '') });
    const bars = col.createDiv({ cls: 'hq-chart-bars' });
    for (const [k, v, l] of [['inc', r.inc, 'Income'], ['exp', r.exp, 'Spent']]) {
      const over = v > top;
      const b = bars.createDiv({ cls: 'hq-chart-bar s-' + k + (over ? ' is-clipped' : ''), attr: { style: `height:${over ? 100 : Math.max(v > 0 ? 1.5 : 0, (v / top) * 100)}%`, tabindex: '0', 'aria-label': `${monthName(+mm - 1)} ${yy}: ${l} ${money(v)}` } });
      if (over) b.createSpan({ cls: 'hq-chart-val', text: compactMoney(v) });
      const show = () => { tip.empty(); tip.createDiv({ cls: 'hq-tip-title', text: `${monthName(+mm - 1)} ${yy}` + (r.m === nowKey ? ', so far' : '') }); for (const [kk, ll, vv] of [['inc', 'Income', r.inc], ['exp', 'Spent', r.exp]]) { const ln = tip.createDiv({ cls: 'hq-tip-row' + (kk === k ? ' is-on' : '') }); ln.createSpan({ cls: 'hq-swatch s-' + kk }); ln.createSpan({ text: ll }); ln.createSpan({ cls: 'hq-tip-v', text: money(vv) }); } const n = tip.createDiv({ cls: 'hq-tip-row hq-tip-net' }); n.createSpan(); n.createSpan({ text: 'Net' }); n.createSpan({ cls: 'hq-tip-v', text: money(r.net, { signed: true }) });
        const pr = wrap.getBoundingClientRect(), br = b.getBoundingClientRect(); tip.style.left = `${Math.min(pr.width - 190, Math.max(0, br.left - pr.left + br.width / 2 - 90))}px`; tip.style.top = `${Math.max(0, br.top - pr.top - 8)}px`; tip.addClass('is-on'); };
      b.addEventListener('mouseenter', show); b.addEventListener('focus', show);
      b.addEventListener('mouseleave', () => tip.removeClass('is-on')); b.addEventListener('blur', () => tip.removeClass('is-on'));
    }
    const lab = col.createDiv({ cls: 'hq-chart-label' });
    lab.createDiv({ text: monthName(+mm - 1, 'short') + (i === 0 || mm === '01' ? ` ${yy}` : '') + (r.m === nowKey ? ' (so far)' : '') });
    lab.createDiv({ cls: 'hq-chart-net', text: `Net ${r.net >= 0 ? '+' : ''}${compactMoney(r.net)}` });
  });
};

class TransactionModal extends Modal {
  constructor(plugin) { super(plugin.app); this.plugin = plugin; this.v = { type: 'Expense', date: todayStr(), amount: '', description: '', account: window.localStorage.getItem('hq-last-account') || null, to_account: null, category: null, savings_goal: null, notes: '' }; }
  onOpen() { this.titleEl.setText('Add transaction'); this.modalEl.addClass('hq-modal'); this.modalEl.addClass('hq-modal-txn'); this.scope.register(['Mod'], 'Enter', (e) => { e.preventDefault(); if (!this.saving) this.save(false); return false; }); this.draw(); }
  draw() {
    const { contentEl: c } = this; c.empty();
    const R = this.plugin.collect(); const v = this.v;
    const seg = c.createDiv({ cls: 'hq-seg' });
    const SHORT = { 'Savings Deposit': 'To savings', 'Savings Withdrawal': 'From savings' };
    for (const t of TXN_TYPES) { const b = seg.createEl('button', { text: SHORT[t] || t, cls: v.type === t ? 'is-active' : '', attr: { title: t } }); b.addEventListener('click', () => { v.type = t; this.draw(); }); }
    new Setting(c).setName(amountLabel('Amount')).addText((x) => { x.inputEl.type = 'number'; x.inputEl.step = '0.01'; x.setValue(String(v.amount)).onChange((s) => (v.amount = s)); window.setTimeout(() => x.inputEl.focus(), 30); });
    new Setting(c).setName('Description').addText((x) => x.setValue(v.description).onChange((s) => (v.description = s)));
    new Setting(c).setName('Date').addText((x) => { x.inputEl.type = 'date'; x.setValue(v.date).onChange((s) => (v.date = s)); });
    const pick = (name, key, list, label) => new Setting(c).setName(name).addDropdown((dd) => { dd.addOption('', '—'); for (const [r, l] of list) dd.addOption(r.path, l); dd.setValue(v[key] || '').onChange((s) => (v[key] = s || null)); });
    const accts = options(R.accounts, 'account');
    pick(v.type === 'Transfer' ? 'From account' : 'Account', 'account', accts);
    if (v.type === 'Transfer') pick('To account', 'to_account', accts);
    if (v.type === 'Savings Deposit' || v.type === 'Savings Withdrawal') pick('Savings goal', 'savings_goal', options(R.goals.filter((g) => g.fm.goal), 'goal'));
    const kind = v.type === 'Income' ? 'Income' : v.type === 'Expense' || v.type === 'Refund' ? 'Expense' : null;
    pick('Category' + (kind ? '' : ' (optional)'), 'category', options(kind ? R.categories.filter((k) => k.fm.kind === kind || k.fm.kind === 'Adjustment') : R.categories, 'category'));
    new Setting(c).setName('Notes').addText((x) => x.setValue(v.notes).onChange((s) => (v.notes = s)));
    this.msg = c.createDiv({ cls: 'hq-form-msg' });
    const foot = c.createDiv({ cls: 'hq-form-foot' });
    foot.createSpan({ cls: 'hq-faint hq-kbd', text: '⌘↵ to save' });
    const save = foot.createEl('button', { text: 'Save transaction', cls: 'mod-cta' }); save.addEventListener('click', () => this.save(false));
    const again = foot.createEl('button', { text: 'Save and add another' }); again.addEventListener('click', () => this.save(true));
  }
  async save(again) {
    if (this.saving) return; this.saving = true;
    try { await this._save(again); } finally { this.saving = false; }
  }
  async _save(again) {
    const v = this.v, R = this.plugin.collect();
    const fm = { date: v.date, type: v.type, amount: v.amount === '' ? null : Number(v.amount), account: v.account ? [v.account] : [], to_account: v.to_account ? [v.to_account] : [], category: v.category ? [v.category] : [], savings_goal: v.savings_goal ? [v.savings_goal] : [] };
    const chk = HQCore.txnDerived({ fm }).fix;
    if (!(fm.amount > 0)) { this.msg.setText('Enter an amount greater than zero.'); return; }
    if (chk !== 'OK') { this.msg.setText(chk); return; }
    const find = (list, p) => list.find((r) => r.path === p);
    const L = (list, p, key) => { const r = p && find(list, p); return r ? this.plugin.linkTo(r, r.fm[key] || r.path.split('/').pop().replace(/\.md$/, '')) : null; };
    const desc = v.description.trim() || v.type;
    await this.plugin.createRecord(DB.transactions, `${v.date} ${desc}`, [
      ['description', desc], ['date', v.date], ['type', v.type], ['amount', fm.amount],
      ['category', L(R.categories, v.category, 'category')], ['account', L(R.accounts, v.account, 'account')],
      ['to_account', L(R.accounts, v.to_account, 'account')], ['savings_goal', L(R.goals, v.savings_goal, 'goal')], ['notes', v.notes.trim() || null],
    ]);
    if (v.account) window.localStorage.setItem('hq-last-account', v.account);
    new Notice(`Saved: ${v.type} ${fmtMoney(fm.amount)}`);
    if (again) { this.v = Object.assign({}, v, { amount: '', description: '', notes: '' }); this.draw(); } else this.close();
  }
}

// =====================================================================
// Transactions: searchable banking-style history with edit and delete
// =====================================================================
class TxnEditModal extends TransactionModal {
  constructor(plugin, rec) {
    super(plugin); this.rec = rec; const f = rec.fm;
    this.v = { type: f.type || 'Expense', date: f.date || todayStr(), amount: blank(f.amount) ? '' : String(f.amount), description: f.description || '', account: first(f.account), to_account: first(f.to_account), category: first(f.category), savings_goal: first(f.savings_goal), notes: f.notes || '' };
  }
  onOpen() { super.onOpen(); this.titleEl.setText('Edit transaction'); }
  draw() {
    super.draw();
    const foot = this.contentEl.querySelector('.hq-form-foot'); if (!foot) return;
    foot.empty();
    const del = foot.createEl('button', { text: 'Delete', cls: 'hq-danger-link' });
    del.addEventListener('click', () => { this.close(); new ConfirmModal(this.plugin, { title: 'Delete this transaction?', danger: true, confirm: 'Delete', body: `${this.rec.fm.type} ${fmtMoney(Number(this.rec.fm.amount) || 0)} on ${this.rec.fm.date}: ${this.rec.fm.description || ''}. Balances recalculate without it.`, note: 'Recoverable from the trash', run: async () => { await trash(this.plugin, [this.rec.path]); new Notice('Transaction moved to the trash'); } }).open(); });
    foot.createSpan({ cls: 'hq-faint hq-kbd', text: '⌘↵ to save' });
    foot.createEl('button', { text: 'Open note' }).addEventListener('click', () => { this.close(); this.plugin.app.workspace.openLinkText(this.rec.path, '', false); });
    foot.createEl('button', { text: 'Save changes', cls: 'mod-cta' }).addEventListener('click', () => this.save(false));
  }
  async _save() {
    const v = this.v, R = this.plugin.collect();
    const fm = { date: v.date, type: v.type, amount: v.amount === '' ? null : Number(v.amount), account: v.account ? [v.account] : [], to_account: v.type === 'Transfer' && v.to_account ? [v.to_account] : [], category: v.category ? [v.category] : [], savings_goal: v.type.startsWith('Savings') && v.savings_goal ? [v.savings_goal] : [] };
    if (!(fm.amount > 0)) { this.msg.setText('Enter an amount greater than zero.'); return; }
    const chk = HQCore.txnDerived({ fm }).fix; if (chk !== 'OK') { this.msg.setText(chk); return; }
    const L = (list, p, key) => { const r = p && list.find((x) => x.path === p); return r ? lk(r.path, r.fm[key] || baseName(r.path)) : null; };
    await setFm(this.plugin, this.rec.path, {
      description: v.description.trim() || v.type, date: v.date, type: v.type, amount: fm.amount,
      category: L(R.categories, v.category, 'category'), account: L(R.accounts, v.account, 'account'),
      to_account: v.type === 'Transfer' ? L(R.accounts, v.to_account, 'account') : null, savings_goal: v.type.startsWith('Savings') ? L(R.goals, v.savings_goal, 'goal') : null, notes: v.notes.trim() || null,
    });
    new Notice('Transaction saved'); this.close();
  }
}

const TXN_FILTERS = [['All', null], ['Spending', ['Expense']], ['Income', ['Income', 'Refund']], ['Transfers', ['Transfer']], ['Savings', ['Savings Deposit', 'Savings Withdrawal']]];
RENDER['txn-history'] = function (el, plugin, res) {
  const R = plugin.records;
  const st = plugin.txnState || (plugin.txnState = { q: '', filter: 'All', account: '', month: '', limit: 60 });
  const all = R.transactions.slice().sort((a, b) => String(b.fm.date || '').localeCompare(String(a.fm.date || '')) || b.path.localeCompare(a.path));
  const bar = el.createDiv({ cls: 'hq-txn-bar' });
  const sw = bar.createDiv({ cls: 'hq-search' }); const si = sw.createSpan({ cls: 'hq-search-icon' }); setIcon(si, 'search');
  const q = sw.createEl('input', { type: 'search', attr: { placeholder: 'Search description, category, account, notes', 'aria-label': 'Search transactions', 'data-hq-key': 'txn-q' } }); q.value = st.q;
  const seg = bar.createDiv({ cls: 'hq-seg hq-seg-quiet', attr: { role: 'group', 'aria-label': 'Type' } });
  const acct = bar.createEl('select', { cls: 'dropdown', attr: { 'aria-label': 'Account' } });
  acct.createEl('option', { value: '', text: 'All accounts' });
  for (const [r, l] of options(R.accounts, 'account')) acct.createEl('option', { value: r.path, text: l });
  acct.value = st.account;
  const mon = bar.createEl('select', { cls: 'dropdown', attr: { 'aria-label': 'Month' } });
  mon.createEl('option', { value: '', text: 'All months' });
  for (const m of [...new Set(all.map((t) => String(t.fm.date || '').slice(0, 7)).filter((x) => /^\d{4}-\d{2}$/.test(x)))]) mon.createEl('option', { value: m, text: fmtDate(HQCore.parseDate(m + '-01'), { month: 'long', year: 'numeric' }) });
  mon.value = st.month;
  let shown = null;
  const filtered = () => !!(st.q.trim() || st.filter !== 'All' || st.account || st.month);
  const sum = el.createDiv({ cls: 'hq-txn-sum2' });
  const listEl = el.createDiv({ cls: 'hq-ledger2 hq-txn-list2' });

  const draw = () => {
    for (const b of seg.querySelectorAll('button')) b.toggleClass('is-active', b.dataset.f === st.filter);
    const types = (TXN_FILTERS.find((x) => x[0] === st.filter) || [])[1];
    const needle = st.q.trim().toLowerCase();
    const rows = all.filter((t) => {
      if (types && !types.includes(t.fm.type)) return false;
      if (st.account && first(t.fm.account) !== st.account && first(t.fm.to_account) !== st.account) return false;
      if (st.month && !String(t.fm.date || '').startsWith(st.month)) return false;
      if (needle) { const raw = (plugin.app.metadataCache.getFileCache(t.file) || {}).frontmatter || {}; const hay = [raw.description, raw.notes, raw.type, linkLabel(raw.category), linkLabel(raw.account), linkLabel(raw.to_account), linkLabel(raw.savings_goal), String(raw.amount)].join(' ').toLowerCase(); if (!hay.includes(needle)) return false; }
      return true;
    });
    shown = rows;
    let inn = 0, out = 0;
    for (const t of rows) { const a = Number(t.fm.amount) || 0; if (t.fm.type === 'Income' || t.fm.type === 'Refund') inn += a; else if (t.fm.type === 'Expense') out += a; }
    sum.empty();
    lede(sum, [`${rows.length} transaction${rows.length === 1 ? '' : 's'}`, [`in ${money(inn, { signed: inn > 0 })}`, inn > 0 ? 'hq-good' : ''], `out ${money(out)}`, 'transfers and savings moves excluded']);
    const exp = sum.createEl('button', { cls: 'hq-textbtn hq-export', text: filtered() ? `Export these ${rows.length} as CSV` : 'Export CSV' });
    exp.addEventListener('click', () => exportCSV(plugin, ['transactions'], filtered() && shown ? { only: new Set(shown.map((t) => t.path)), suffix: ' (filtered)' } : {}));
    listEl.empty();
    if (!all.length) { emptyState(listEl, R.accounts.length ? 'No transactions yet. Log the first one.' : 'No accounts yet. Add an account first, then log transactions from it.', R.accounts.length ? ['Add transaction', () => new TransactionModal(plugin).open()] : ['Add account', () => new AccountModal(plugin).open()]); return; }
    if (!rows.length) { listEl.createDiv({ cls: 'hq-quiet', text: 'No matches. Clear the search or filters to see everything.' }); return; }
    const today = HQCore.parseDate(todayStr());
    const F = res.fields;
    const broken = rows.filter((t) => (F.get(t.path) || {}).fix_needed && F.get(t.path).fix_needed !== 'OK');
    const ok = rows.filter((t) => !broken.includes(t));
    const row = (box, t) => ledgerRow(plugin, res, box, t, today, { chev: true, onOpen: (r, x) => {
      expandable(r, 't:' + t.path, (rr) => buildInspector(rr, {
        items: [
          ['Type', x.ty || null],
          ['Problem', x.fix && x.fix !== 'OK' ? txnProblem(t, x.fix) : null, { skip: !x.fix || x.fix === 'OK', tone: 'bad' }],
        ],
        body: x.raw.notes ? String(x.raw.notes) : '',
        actions: [['Edit', 'pencil', () => new TxnEditModal(plugin, t).open()], ['Log again', 'copy', () => new PrefilledTxnModal(plugin, { type: t.fm.type || 'Expense', amount: blank(t.fm.amount) ? '' : String(t.fm.amount), description: t.fm.description || '', account: first(t.fm.account), to_account: first(t.fm.to_account), category: first(t.fm.category), savings_goal: first(t.fm.savings_goal), notes: '' }, 'Log again').open()], ['Open note', 'file-text', () => plugin.open(t.path)]],
      }));
      r.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); r.click(); } });
    } });
    if (broken.length) {
      const g = listEl.createDiv({ cls: 'hq-lday is-fix' }); const h = g.createDiv({ cls: 'hq-lday-head' }); h.createSpan({ text: 'Needs a fix' }); h.createSpan({ cls: 'hq-lday-net', text: `${broken.length}` });
      for (const t of broken) row(g, t);
    }
    let day = null, box = null, net = 0, netEl = null;
    const close = () => { if (netEl) netEl.setText(net ? money(net, { signed: true }) : ''); };
    for (const t of ok.slice(0, st.limit)) {
      const ds = t.fm.date || '';
      if (ds !== day) {
        close(); day = ds; net = 0;
        const dd = HQCore.parseDate(ds); const n = dd ? Math.round((today - dd) / DAY_MS) : null;
        box = listEl.createDiv({ cls: 'hq-lday' }); const h = box.createDiv({ cls: 'hq-lday-head' });
        h.createSpan({ text: !dd ? 'No date' : n === 0 ? 'Today' : n === 1 ? 'Yesterday' : fmtDate(dd, { weekday: 'short', month: 'short', day: 'numeric', year: dd.getFullYear() !== today.getFullYear() ? 'numeric' : undefined }) });
        netEl = h.createSpan({ cls: 'hq-lday-net hq-num', attr: { title: 'Net for the day: income and refunds minus expenses' } });
      }
      const a = Number(t.fm.amount) || 0; if (t.fm.type === 'Income' || t.fm.type === 'Refund') net += a; else if (t.fm.type === 'Expense') net -= a;
      row(box, t);
    }
    close();
    if (ok.length > st.limit) { const more = listEl.createEl('button', { cls: 'hq-textbtn hq-more', text: `Show ${Math.min(60, ok.length - st.limit)} more of ${ok.length - st.limit}` }); more.addEventListener('click', () => { st.limit += 60; draw(); }); }
  };
  for (const [l] of TXN_FILTERS) { const b = seg.createEl('button', { text: l, attr: { 'data-f': l } }); b.addEventListener('click', () => { st.filter = l; st.limit = 60; draw(); }); }
  q.addEventListener('input', () => { st.q = q.value; st.limit = 60; draw(); });
  acct.addEventListener('change', () => { st.account = acct.value; st.limit = 60; draw(); });
  mon.addEventListener('change', () => { st.month = mon.value; st.limit = 60; draw(); });
  draw();
};

// ---------- accounts ----------
function showTxnsFor(plugin, acctPath) {
  plugin.txnState = Object.assign(plugin.txnState || { q: '', filter: 'All', month: '', limit: 60 }, { account: acctPath, q: '', filter: 'All', month: '', limit: 60 });
  plugin.open('Finance/Transactions.md'); window.setTimeout(() => rerender(plugin), 300);
}
function accountMenu(plugin, a, m) {
  const owed = a.fm.kind === 'Receivable';
  if (!owed) {
    menuItem(m, 'Log expense from here…', 'minus', () => new PrefilledTxnModal(plugin, { type: 'Expense', account: a.path }, 'Add expense').open());
    menuItem(m, 'Log income here…', 'plus', () => new PrefilledTxnModal(plugin, { type: 'Income', account: a.path }, 'Add income').open());
    menuItem(m, 'Transfer from here…', 'arrow-right-left', () => new PrefilledTxnModal(plugin, { type: 'Transfer', account: a.path }, 'Transfer').open());
  }
  menuItem(m, 'Show its transactions', 'list', () => showTxnsFor(plugin, a.path));
  menuItem(m, 'Open note', 'file-text', () => plugin.open(a.path));
}

// ---------- transactions ----------
class PrefilledTxnModal extends TransactionModal {
  constructor(plugin, v, title) { super(plugin); Object.assign(this.v, v); this.title = title; }
  onOpen() { super.onOpen(); if (this.title) this.titleEl.setText(this.title); }
}
function txnMenu(plugin, t, m) {
  menuItem(m, 'Edit…', 'pencil', () => new TxnEditModal(plugin, t).open());
  menuItem(m, 'Log again today…', 'copy', () => new PrefilledTxnModal(plugin, { type: t.fm.type || 'Expense', amount: blank(t.fm.amount) ? '' : String(t.fm.amount), description: t.fm.description || '', account: first(t.fm.account), to_account: first(t.fm.to_account), category: first(t.fm.category), savings_goal: first(t.fm.savings_goal), notes: '' }, 'Log again').open());
  menuItem(m, 'Open note', 'file-text', () => plugin.open(t.path));
  m.addSeparator();
  menuItem(m, 'Delete…', 'trash-2', () => new ConfirmModal(plugin, { title: 'Delete this transaction?', danger: true, confirm: 'Delete', body: `${t.fm.type || ''} ${fmtMoney(Number(t.fm.amount) || 0)} on ${t.fm.date || 'no date'}: ${t.fm.description || ''}. Balances recalculate without it.`, note: 'Recoverable from the trash', run: async () => { await trash(plugin, [t.path]); toast(`Deleted ${t.fm.description || 'transaction'}; balances recalculated`); } }).open(), { warning: true });
}

// ---------- bills ----------
const FREQS = ['Weekly', 'Every 2 weeks', 'Monthly', 'Every 3 months', 'Every 6 months', 'Yearly', 'One-time'];
const freqDays = (f) => ({ Weekly: 7, 'Every 2 weeks': 14 }[f] || null);
const freqMonths = (f) => ({ Monthly: 1, 'Every 3 months': 3, 'Every 6 months': 6, Yearly: 12 }[f] || null);
const billName = (b) => b.fm.bill || b.fm.title || baseName(b.path);
// Paid this cycle = an Expense with the bill's name dated after the previous due date, up to the next one.
// Read from transactions (the source of truth); nothing is stored on the bill.
function billPayment(plugin, res, b) {
  const nd = (res.fields.get(b.path) || {}).next_due; if (!nd) return null;
  const next = HQCore.parseDate(nd), f = b.fm.frequency;
  const prev = freqDays(f) ? new Date(next.getTime() - freqDays(f) * DAY_MS) : freqMonths(f) ? HQCore.addMonths(next, -freqMonths(f)) : null;
  const name = billName(b).trim().toLowerCase();
  // Counts for the coming due date only in the second half of the cycle; earlier is a late payment for the last one
  const from = prev ? new Date(prev.getTime() + (next - prev) / 2) : null;
  const hits = plugin.records.transactions.filter((t) => t.fm.type === 'Expense' && String(t.fm.description || '').trim().toLowerCase().startsWith(name) && t.fm.date)
    .filter((t) => { const d = HQCore.parseDate(t.fm.date); return d <= next && (!from || d > from); })
    .sort((a, c) => String(c.fm.date).localeCompare(String(a.fm.date)));
  return hits[0] || null;
}
function payBill(plugin, b) {
  new PrefilledTxnModal(plugin, { type: 'Expense', amount: blank(b.fm.amount) ? '' : String(b.fm.amount), description: billName(b), account: first(b.fm.pay_from) || null, category: first(b.fm.budget_category) || null, date: todayStr(), notes: '' }, `Pay ${billName(b)}`).open();
}
class BillModal extends Modal {
  constructor(plugin, rec) {
    super(plugin.app); this.plugin = plugin; this.rec = rec || null; const f = rec ? rec.fm : {};
    this.v = { bill: f.bill || f.title || '', amount: blank(f.amount) ? '' : String(f.amount), frequency: f.frequency || 'Monthly', first_due: f.first_due || todayStr(), pay_from: first(f.pay_from) || window.localStorage.getItem('hq-last-account') || null, budget_category: first(f.budget_category), active: rec ? f.active === true : true, notes: f.notes || '' };
  }
  onOpen() { modalBase(this, this.rec ? 'Edit bill' : 'Add bill'); this.draw(); }
  draw() {
    const c = this.contentEl; c.empty(); const v = this.v, R = this.plugin.records;
    new Setting(c).setName('Name').addText((x) => { x.setPlaceholder('e.g. Phone plan').setValue(v.bill).onChange((s) => (v.bill = s)); window.setTimeout(() => x.inputEl.focus(), 30); });
    new Setting(c).setName(amountLabel('Amount')).addText((x) => { x.inputEl.type = 'number'; x.inputEl.step = '0.01'; x.setValue(v.amount).onChange((s) => (v.amount = s)); });
    new Setting(c).setName('Repeats').addDropdown((d) => { for (const f of FREQS) d.addOption(f, f); d.setValue(v.frequency).onChange((s) => (v.frequency = s)); });
    new Setting(c).setName(this.rec ? 'First due date' : 'Next due date').setDesc('Later due dates follow from this and how often it repeats').addText((x) => { x.inputEl.type = 'date'; x.setValue(v.first_due).onChange((s) => (v.first_due = s)); });
    new Setting(c).setName('Pay from').addDropdown((d) => { d.addOption('', '—'); for (const [r, l] of options(R.accounts.filter((a) => a.fm.kind !== 'Receivable'), 'account')) d.addOption(r.path, l); d.setValue(v.pay_from || '').onChange((s) => (v.pay_from = s || null)); });
    new Setting(c).setName('Budget category').addDropdown((d) => { d.addOption('', '—'); for (const [r, l] of options(R.categories.filter((k) => k.fm.kind !== 'Income'), 'category')) d.addOption(r.path, l); d.setValue(v.budget_category || '').onChange((s) => (v.budget_category = s || null)); });
    new Setting(c).setName('Active').setDesc('Paused bills stay listed but leave the calendar and budget').addToggle((t) => t.setValue(v.active).onChange((b) => (v.active = b)));
    new Setting(c).setName('Notes').addText((x) => x.setValue(v.notes).onChange((s) => (v.notes = s)));
    formFoot(this, c, this.rec ? 'Save' : 'Add bill', this.rec ? { del: () => { this.close(); deleteBill(this.plugin, this.rec); } } : {});
  }
  save(again) { return guardedSave(this, again); }
  async _save() {
    const P = this.plugin, v = this.v, R = P.records;
    const name = v.bill.trim(); if (!name) { this.msg.setText('Give the bill a name.'); return; }
    const amt = numOrNull(v.amount); if (!(amt > 0)) { this.msg.setText('Enter an amount greater than zero.'); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.first_due || '')) { this.msg.setText('Pick a due date.'); return; }
    const acct = R.accounts.find((a) => a.path === v.pay_from), cat = R.categories.find((k) => k.path === v.budget_category);
    const patch = { title: name, bill: name, amount: amt, frequency: v.frequency, first_due: v.first_due, active: v.active, pay_from: acct ? lk(acct.path, acct.fm.account || baseName(acct.path)) : null, budget_category: cat ? lk(cat.path, cat.fm.category || baseName(cat.path)) : null, notes: v.notes.trim() || null };
    if (this.rec) {
      await setFm(P, this.rec.path, patch);
      const want = normalizePath(`${DB.bills}/${fileSafe(name)}.md`), f = fileOf(P, this.rec.path);
      if (f && want !== f.path && !P.app.vault.getAbstractFileByPath(want)) await P.app.fileManager.renameFile(f, want);
      toast(`Saved ${name}`); this.close(); return;
    }
    if (R.bills.some((b) => billName(b).toLowerCase() === name.toLowerCase())) { this.msg.setText(`There is already a bill called ${name}.`); return; }
    await P.createRecord(DB.bills, name, Object.entries(patch).concat([['allDay', true]]));
    toast(`Added ${name}`); this.close();
  }
}
function deleteBill(P, b) {
  new ConfirmModal(P, { title: `Delete ${billName(b)}?`, danger: true, confirm: 'Delete bill', body: ['The bill leaves the list and the calendar. Past payments stay as transactions.', 'To stop it for a while instead, use Pause.'], note: 'Recoverable from the trash', run: async () => { await trash(P, [b.path]); toast(`Deleted ${billName(b)}`); } }).open();
}
function billMenu(plugin, res, b, m) {
  const paid = billPayment(plugin, res, b);
  menuItem(m, paid ? 'Log another payment…' : 'Pay…', 'banknote', () => payBill(plugin, b));
  if (paid) menuItem(m, 'Open the payment', 'receipt', () => new TxnEditModal(plugin, paid).open());
  menuItem(m, 'Edit…', 'pencil', () => new BillModal(plugin, b).open());
  menuItem(m, b.fm.active !== true ? 'Resume' : 'Pause', b.fm.active !== true ? 'play' : 'pause', () => setFmUndoable(plugin, b.path, { active: b.fm.active !== true }, b.fm.active !== true ? `Resumed ${billName(b)}` : `Paused ${billName(b)}`));
  menuItem(m, 'Open note', 'file-text', () => plugin.open(b.path));
  m.addSeparator();
  menuItem(m, 'Delete…', 'trash-2', () => deleteBill(plugin, b), { warning: true });
}
// A bill's state in words: paid, due, overdue, paused
function billState(plugin, res, b, today) {
  const f = res.fields.get(b.path) || {};
  if (b.fm.active !== true) return { text: 'Paused', cls: 'is-paused' };
  const paid = billPayment(plugin, res, b);
  if (paid) return { text: `Paid ${shortDate(HQCore.parseDate(paid.fm.date), today, { plain: true })}`, cls: 'is-paid', paid };
  if (!f.next_due) return { text: 'No due date', cls: 'is-none' };
  const d = HQCore.parseDate(f.next_due), n = Math.round((d - today) / DAY_MS);
  return { text: n < 0 ? `${-n}d overdue` : n === 0 ? 'Due today' : n === 1 ? 'Due tomorrow' : `Due ${shortDate(d, today, { plain: true })}`, cls: n < 0 ? 'is-late' : n <= 1 ? 'is-soon' : '', due: d };
}

RENDER.bills = function (el, plugin, res) {
  const R = plugin.records, F = res.fields, today = HQCore.parseDate(todayStr());
  const bills = R.bills.slice().sort((a, b) => (a.fm.active === false) - (b.fm.active !== true) || String((F.get(a.path) || {}).next_due || '9999').localeCompare(String((F.get(b.path) || {}).next_due || '9999')));
  const monthly = R.bills.reduce((s, b) => s + (Number((F.get(b.path) || {}).monthly_equivalent) || 0), 0);
  const unpaid = bills.filter((b) => { const s = billState(plugin, res, b, today); return s.due && s.due - today <= 7 * DAY_MS; });
  lede(el, [[`${money(monthly)} a month`, 'hq-strong'], `${bills.filter((b) => b.fm.active === true).length} active`, unpaid.length ? `${unpaid.length} due in the next 7 days` : 'nothing due this week']);
  if (!bills.length) { emptyState(el, 'No bills yet. Add the ones that repeat: rent, a phone plan, subscriptions. Paying one logs a normal expense.', ['Add bill', () => new BillModal(plugin).open()]); return; }
  const list = el.createDiv({ cls: 'hq-blist' });
  for (const b of bills) {
    const st = billState(plugin, res, b, today);
    const row = list.createDiv({ cls: 'hq-brow ' + st.cls });
    const main = row.createDiv({ cls: 'hq-brow-main' });
    const nm = main.createEl('button', { cls: 'hq-brow-name', text: billName(b), attr: { title: 'Edit bill' } }); nm.addEventListener('click', () => new BillModal(plugin, b).open());
    main.createSpan({ cls: 'hq-brow-meta', text: [b.fm.frequency, linkLabel(((plugin.app.metadataCache.getFileCache(b.file) || {}).frontmatter || {}).pay_from)].filter(Boolean).join(' · ') });
    row.createSpan({ cls: 'hq-brow-state', text: st.text });
    row.createSpan({ cls: 'hq-brow-amt hq-num', text: money(Number(b.fm.amount) || 0) });
    const acts = row.createDiv({ cls: 'hq-brow-acts' });
    if (b.fm.active === true && !st.paid) { const p = acts.createEl('button', { cls: 'hq-textbtn hq-pay', text: 'Pay', attr: { title: `Log a ${money(Number(b.fm.amount) || 0)} expense for ${billName(b)}` } }); p.addEventListener('click', () => payBill(plugin, b)); }
    moreButton(acts, `More for ${billName(b)}`, (m) => billMenu(plugin, res, b, m));
    rowMenu(row, (m) => billMenu(plugin, res, b, m));
  }
};

// ---------- savings goals ----------
class GoalModal extends Modal {
  constructor(plugin, rec) { super(plugin.app); this.plugin = plugin; this.rec = rec || null; const f = rec ? rec.fm : {}; this.v = { goal: f.goal || '', target: blank(f.target) ? '' : String(f.target), deadline: f.deadline || '' }; }
  onOpen() { modalBase(this, this.rec ? 'Edit goal' : 'Add savings goal'); this.draw(); }
  draw() {
    const c = this.contentEl; c.empty(); const v = this.v;
    new Setting(c).setName('Goal').addText((x) => { x.setPlaceholder('e.g. Laptop').setValue(v.goal).onChange((s) => (v.goal = s)); window.setTimeout(() => x.inputEl.focus(), 30); });
    new Setting(c).setName(amountLabel('Target')).addText((x) => { x.inputEl.type = 'number'; x.inputEl.step = '0.01'; x.setValue(v.target).onChange((s) => (v.target = s)); });
    new Setting(c).setName('Deadline').setDesc('Optional. With one, the page shows how much to save each month').addText((x) => { x.inputEl.type = 'date'; x.setValue(v.deadline).onChange((s) => (v.deadline = s)); });
    formFoot(this, c, this.rec ? 'Save' : 'Add goal', this.rec ? { del: () => { this.close(); deleteGoal(this.plugin, this.rec); } } : {});
  }
  save(again) { return guardedSave(this, again); }
  async _save() {
    const P = this.plugin, v = this.v; const name = v.goal.trim();
    if (!name) { this.msg.setText('Name the goal.'); return; }
    const tgt = numOrNull(v.target); if (v.target !== '' && !(tgt > 0)) { this.msg.setText('The target must be an amount greater than zero.'); return; }
    const patch = { goal: name, target: tgt, deadline: v.deadline || null };
    if (this.rec) { await setFm(P, this.rec.path, patch); toast(`Saved ${name}`); this.close(); return; }
    if (P.records.goals.some((g) => String(g.fm.goal || '').toLowerCase() === name.toLowerCase())) { this.msg.setText(`There is already a goal called ${name}.`); return; }
    await P.createRecord(DB.goals, name, Object.entries(patch)); toast(`Added ${name}`); this.close();
  }
}
function deleteGoal(P, g) {
  const used = P.records.transactions.filter((t) => first(t.fm.savings_goal) === g.path);
  if (used.length) { new ConfirmModal(P, { title: `${g.fm.goal || baseName(g.path)} has ${used.length} savings ${used.length === 1 ? 'transaction' : 'transactions'}`, body: ['Deleting it would leave those transactions pointing at nothing, and the money set aside would no longer add up. Withdraw the money to zero first, or keep the goal.'], confirm: 'OK', run: async () => {} }).open(); return; }
  new ConfirmModal(P, { title: `Delete ${g.fm.goal || baseName(g.path)}?`, danger: true, confirm: 'Delete goal', body: 'It has no transactions, so nothing else changes.', note: 'Recoverable from the trash', run: async () => { await trash(P, [g.path]); toast('Goal deleted'); } }).open();
}
const goalMove = (plugin, g, type) => new PrefilledTxnModal(plugin, { type, savings_goal: g.path, description: `${type === 'Savings Deposit' ? 'To' : 'From'} ${g.fm.goal || baseName(g.path)}` }, `${type === 'Savings Deposit' ? 'Add to' : 'Take from'} ${g.fm.goal || baseName(g.path)}`).open();
function goalMenu(plugin, g, m) {
  menuItem(m, 'Add money…', 'plus', () => goalMove(plugin, g, 'Savings Deposit'));
  const saved = ((plugin.result && plugin.result.fields.get(g.path)) || {}).current_saved || 0;
  menuItem(m, 'Take money out…', 'minus', () => goalMove(plugin, g, 'Savings Withdrawal'), { disabled: saved <= 0 });
  menuItem(m, 'Edit…', 'pencil', () => new GoalModal(plugin, g).open());
  menuItem(m, 'Open note', 'file-text', () => plugin.open(g.path));
  m.addSeparator();
  menuItem(m, 'Delete…', 'trash-2', () => deleteGoal(plugin, g), { warning: true });
}
RENDER.goals = function (el, plugin, res) {
  const R = plugin.records, F = res.fields;
  const goals = R.goals.filter((g) => g.fm.goal || (F.get(g.path) || {}).current_saved).sort((a, b) => ((F.get(b.path) || {}).current_saved || 0) - ((F.get(a.path) || {}).current_saved || 0));
  const total = goals.reduce((s, g) => s + ((F.get(g.path) || {}).current_saved || 0), 0);
  if (!goals.length) { emptyState(el, 'No savings goals yet. Add one, then use Add money to set money aside for it.', ['Add goal', () => new GoalModal(plugin).open()]); return; }
  lede(el, [[`${money(total)} set aside`, 'hq-strong'], `across ${goals.length} ${goals.length === 1 ? 'goal' : 'goals'}`, 'still in your accounts, not free to spend']);
  const list = el.createDiv({ cls: 'hq-glist' });
  for (const g of goals) {
    const f = F.get(g.path) || {}, name = g.fm.goal || 'Untitled goal', tgt = Number(g.fm.target) || 0;
    const row = list.createDiv({ cls: 'hq-grow' });
    const main = row.createDiv({ cls: 'hq-grow-main' });
    const nm = main.createEl('button', { cls: 'hq-brow-name', text: name, attr: { title: 'Edit goal' } }); nm.addEventListener('click', () => new GoalModal(plugin, g).open());
    const sub = [tgt ? `${money(f.current_saved || 0)} of ${money(tgt)}` : `${money(f.current_saved || 0)} saved`, g.fm.deadline ? `by ${fmtDate(HQCore.parseDate(g.fm.deadline), { month: 'short', day: 'numeric', year: 'numeric' })}` : null, f.monthly_saving_needed && /\d/.test(f.monthly_saving_needed) && f.goal_status === HQCore.GOAL.ACTIVE ? `${f.monthly_saving_needed} a month` : f.goal_status && f.goal_status !== HQCore.GOAL.ACTIVE ? f.goal_status : null].filter(Boolean);
    main.createSpan({ cls: 'hq-brow-meta', text: sub.join(' · ') });
    const bar = row.createDiv({ cls: 'hq-gbar', attr: { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.max(0, Math.min(100, f.progress_pct || 0))), 'aria-label': `${name} progress` } });
    bar.createDiv({ cls: 'hq-gbar-fill' }).style.width = `${Math.max(0, Math.min(100, f.progress_pct || 0))}%`;
    row.createSpan({ cls: 'hq-brow-amt hq-num', text: tgt ? `${Math.max(0, f.progress_pct || 0)}%` : '' });
    const acts = row.createDiv({ cls: 'hq-brow-acts' });
    const add = acts.createEl('button', { cls: 'hq-textbtn', text: 'Add money' }); add.addEventListener('click', () => goalMove(plugin, g, 'Savings Deposit'));
    moreButton(acts, `More for ${name}`, (m) => goalMenu(plugin, g, m));
    rowMenu(row, (m) => goalMenu(plugin, g, m));
  }
};
