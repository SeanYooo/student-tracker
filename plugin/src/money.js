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
// What you can spend: per day until the next allowance when its date is known,
// otherwise what is free. The date and how often it comes are two optional
// properties in Finance/Data/Dashboard.md. The sum itself is HQCore.dailyMoney.
// =====================================================================
const STALE_DAYS = 4; // this long without logging, the figure is probably too high
function moneyState(plugin, res) {
  const R = plugin.records, d = res.dashboard, now = new Date(), today = HQCore.parseDate(todayStr());
  const fm = (R.dashboard[0] || { fm: {} }).fm;
  const day = HQCore.dailyMoney({ free: d.free_to_spend, now, nextAllowance: fm.next_allowance, every: fm.allowance_every,
    bills: R.bills.map((b) => ({ name: billName(b), amount: b.fm.amount, first_due: b.fm.first_due, frequency: b.fm.frequency, active: b.fm.active, paid: !!billPayment(plugin, res, b), missed: billMissed(plugin, b) })) });
  const log = HQCore.lastLogged(R.transactions, now), stale = !!log && log.days >= STALE_DAYS;
  const logged = !log ? 'Nothing logged yet, so this only knows your starting balances.' : stale ? `Nothing logged for ${plural(log.days, 'day')}, so the real amount is probably lower.` : `Last transaction ${log.days === 0 ? 'today' : log.days === 1 ? 'yesterday' : `${log.days} days ago`}.`;
  const out = { day, logged, stale: stale || !log, dated: day.perDay !== null, bad: false };
  if (out.dated) {
    const until = HQCore.parseDate(day.until), when = fmtDate(until, { month: 'short', day: 'numeric', year: day.days > 330 ? 'numeric' : undefined });
    const bills = day.billsDue > 0 ? `, minus ${money(day.billsDue)} in bills` : '';
    if (day.short > 0) { out.bad = true; out.big = money(day.short); out.unit = `short until ${when}`; out.sum = `${money(day.free)} free${bills}.`; }
    else {
      out.big = money(day.perDay); out.unit = day.days === 1 ? 'left for today' : `a day until ${when}`;
      out.sum = day.left === 0 && day.billsDue > 0 ? `${money(day.free)} free, all of it needed for bills.` : `${money(day.free)} free${bills}, over ${plural(day.days, 'day')}.`;
    }
  } else {
    out.bad = d.free_to_spend < 0; out.big = money(d.free_to_spend); out.unit = 'free to spend';
    out.sum = day.why === 'passed' ? `Your allowance date, ${shortDate(HQCore.parseDate(fm.next_allowance), today, { plain: true })}, has arrived or passed.` : '';
  }
  return out;
}
// The one figure that leads a money page, with a line under it
function bigFigure(parent, value, unit, cap, bad) {
  const p = parent.createDiv({ cls: 'hq-big' + (bad ? ' hq-bad' : ''), text: value });
  p.createSpan({ cls: 'hq-big-unit', text: ' ' + unit });
  if (cap) parent.createDiv({ cls: 'hq-cap', text: cap });
  return p;
}
function allowanceLink(plugin, parent, label) {
  const b = parent.createEl('button', { cls: 'hq-link-btn hq-allow', text: label });
  b.addEventListener('click', () => {
    if (!fileOf(plugin, DASHBOARD)) { new Notice('The note that keeps your allowance date is missing. Create it first.'); offerPages(plugin, true, 'Finance/Finance Overview.md'); return; }
    new AllowanceModal(plugin).open();
  });
  return b;
}
// Draws the lead figure, the ways to log a usual expense, and when money was last logged
function moneyLead(plugin, res, parent, opt = {}) {
  const st = moneyState(plugin, res);
  bigFigure(parent, st.big, st.unit, opt.full ? st.sum.replace(' free', ' free to spend') : st.sum, st.bad);
  if (opt.under) parent.createDiv({ cls: 'hq-cap' + (opt.underBad ? ' hq-bad' : ''), text: opt.under });
  if (!st.dated) allowanceLink(plugin, parent, st.day.why === 'passed' ? 'Set the next date' : 'Set your next allowance');
  else if (opt.full) allowanceLink(plugin, parent, 'Change allowance date');
  const list = repeatChoices(plugin);
  if (list.length) {
    const row = parent.createDiv({ cls: 'hq-again', attr: { role: 'group', 'aria-label': 'Log a usual expense again' } });
    for (const g of list) {
      const b = row.createEl('button', { cls: 'hq-textbtn', attr: { 'aria-label': `Log ${g.description}, ${money(g.amount)}, today` } });
      b.createSpan({ cls: 'hq-again-name', text: g.description }); b.createEl('b', { text: money(g.amount) });
      b.addEventListener('click', () => logAgain(plugin, g, row));
    }
  }
  const cap = parent.createDiv({ cls: 'hq-cap' }); if (list.length) cap.appendText('Tap to log again today. ');
  cap.createSpan({ cls: st.stale ? 'hq-strong' : '', text: st.logged });
  return st;
}
// The Money block on Home, inside a section that already has its heading
function moneyToday(plugin, res, parent) { moneyLead(plugin, res, parent); }

// ---------- one-tap repeat expenses ----------
// Bills have their own button, and an expense whose account or category is gone cannot be logged again
function repeatChoices(plugin) {
  const R = plugin.records;
  return HQCore.repeatExpenses(R.transactions, new Date(), { n: 20, skip: R.bills.map((b) => billName(b).trim().toLowerCase()) })
    .filter((g) => R.accounts.some((a) => a.path === g.account) && R.categories.some((c) => c.path === g.category && c.fm.kind === 'Expense')).slice(0, 3);
}
// One press, one note. The page redraws after a save and the buttons can change places, so every
// repeat button waits a moment: a double press can never log twice or hit the wrong one.
async function logAgain(plugin, g, row) {
  if (plugin.repeatBusy || Date.now() < (plugin.repeatAt || 0)) return;
  plugin.repeatBusy = true; if (row) row.addClass('is-saving');
  try {
    const R = plugin.collect(), acct = R.accounts.find((a) => a.path === g.account), cat = R.categories.find((c) => c.path === g.category), date = todayStr();
    if (!acct || !cat) { new Notice(`The ${acct ? 'category' : 'account'} for ${g.description} is gone. Use Add expense instead.`); return; }
    const f = await plugin.createRecord(DB.transactions, `${date} ${g.description}`, [
      ['description', g.description], ['date', date], ['type', 'Expense'], ['amount', g.amount],
      ['category', plugin.linkTo(cat, cat.fm.category || baseName(cat.path))], ['account', plugin.linkTo(acct, acct.fm.account || baseName(acct.path))],
      ['to_account', null], ['savings_goal', null], ['notes', null],
    ]);
    toast(`Logged ${g.description}, ${money(g.amount)}`, async () => {
      if (plugin.app.vault.getAbstractFileByPath(f.path) !== f) throw new Error('that note is no longer there');
      await trash(plugin, [f.path]);
    });
  } catch (e) { console.error(e); new Notice('Could not save: ' + e.message); } finally {
    plugin.repeatBusy = false; plugin.repeatAt = Date.now() + 1500; if (row) row.removeClass('is-saving');
  }
}

// ---------- the next allowance ----------
// Writes only next_allowance and allowance_every. Undo puts back exactly what was there.
async function saveAllowance(plugin, date, every) {
  const f = fileOf(plugin, DASHBOARD); if (!f) throw new Error('the note that keeps it is missing');
  const patch = { next_allowance: date || null, allowance_every: (date && every) || null }, before = {};
  await plugin.app.fileManager.processFrontMatter(f, (fm) => { for (const [k, v] of Object.entries(patch)) { before[k] = fm[k]; if (v !== null || k in fm) fm[k] = v; } });
  plugin.queue();
  toast(date ? `Next allowance: ${fmtDate(HQCore.parseDate(date), { month: 'short', day: 'numeric' })}` : 'Allowance date removed', async () => {
    await plugin.app.fileManager.processFrontMatter(f, (fm) => { for (const [k, v] of Object.entries(before)) if (v === undefined) delete fm[k]; else fm[k] = v; });
    plugin.queue();
  });
}
class AllowanceModal extends Modal {
  constructor(plugin) {
    super(plugin.app); this.plugin = plugin;
    const fm = (plugin.records.dashboard[0] || { fm: {} }).fm, d = HQCore.parseDate(fm.next_allowance);
    this.v = { date: d ? HQCore.ymd(d) : '', every: HQCore.ALLOWANCE_EVERY.includes(fm.allowance_every) ? fm.allowance_every : '' }; this.had = !!d;
  }
  onOpen() { modalBase(this, 'Next allowance'); this.draw(); }
  draw() {
    const c = this.contentEl, v = this.v; c.empty();
    c.createDiv({ cls: 'hq-form-hint', text: 'What is free, minus bills due before then, is split over the days left.' });
    new Setting(c).setName('Date it comes').addText((x) => { x.inputEl.type = 'date'; x.setValue(v.date).onChange((s) => (v.date = s)); window.setTimeout(() => x.inputEl.focus(), 30); });
    new Setting(c).setName('Comes again').setDesc('With this set, the next date moves on by itself').addDropdown((d) => { d.addOption('', 'I will set each date'); for (const e of HQCore.ALLOWANCE_EVERY) d.addOption(e, e); d.setValue(v.every).onChange((s) => (v.every = s)); });
    formFoot(this, c, 'Save', this.had ? { delLabel: 'Remove date', del: () => { v.date = ''; this.run(null, null); } } : {});
    labelFields(c);
  }
  save() { return guardedSave(this, false); }
  run(date, every) { return saveAllowance(this.plugin, date, every).then(() => this.close(), (e) => { console.error(e); this.msg.setText('Could not save: ' + e.message); }); }
  async _save() {
    const v = this.v, d = /^\d{4}-\d{2}-\d{2}$/.test(v.date || '') ? HQCore.parseDate(v.date) : null;
    if (!d) { this.msg.setText('Pick a date.'); return; }
    if (!v.every && d <= HQCore.parseDate(todayStr())) { this.msg.setText('Pick a date after today, or choose how often it comes.'); return; }
    await this.run(v.date, v.every);
  }
}
// Give each field in a form its visible name, so a screen reader says it too
function labelFields(c) {
  for (const it of c.querySelectorAll('.setting-item')) {
    const n = it.querySelector('.setting-item-name'), x = it.querySelector('input:not([type=checkbox]), select, textarea');
    if (n && x && !x.getAttribute('aria-label')) x.setAttribute('aria-label', n.textContent);
  }
}

// ---------- the Money overview ----------
RENDER.wallet = function (el, plugin, res) {
  const d = res.dashboard, F0 = res.fields;
  if (!plugin.records.accounts.length) { el.createDiv({ cls: 'hq-quiet', text: 'What you can spend shows here once you add an account.' }); return; }
  // If an account is promised to goals beyond what it holds, the figure says so instead of looking clean
  const short = plugin.records.accounts.map((a) => { const f = F0.get(a.path) || {}; return [a, (Number(f.in_savings_goals) || 0) - (Number(f.current_balance) || 0)]; }).filter(([, v]) => v > 0.004);
  const from = short.length ? `Goals count ${money(short.reduce((a, [, v]) => a + v, 0))} that ${short.map(([a]) => a.fm.account || baseName(a.path)).join(' and ')} does not hold.`
    : `${money(d.total_position - d.receivables)} in your accounts, ${money(d.set_aside)} set aside in goals.`;
  moneyLead(plugin, res, el, { full: true, under: from, underBad: short.length > 0 });
};
// Money problems show at the top. When every check passes, the Overview keeps that at the end of the page.
function checksPass(el, plugin, res) {
  const p = el.createEl('details', { cls: 'hq-disclose hq-checks2' });
  p.createEl('summary', { text: `All ${res.dashboard.checks.length + 2} checks pass` });
  for (const ck of res.dashboard.checks) p.createDiv({ cls: 'hq-quiet', text: ck.text });
  p.createDiv({ cls: 'hq-quiet', text: 'Every account you checked matches its app' });
  p.createDiv({ cls: 'hq-quiet', text: 'No account holds more goal money than it has' });
}
const onPage = (ctx, page) => pageOf((ctx && ctx.sourcePath) || '') === page;
RENDER['finance-checks'] = function (el, plugin, res, opts, ctx) {
  urgentLines(plugin, el, res, 'fin', null, { detail: true }); // urgent money problems first, each with its way out
  if (decisions(plugin, res, 'fin').length) { reviewPointer(plugin, el, res, 'fin'); return; } // the rest wait in Review
  if (!plugin.records.accounts.length) { emptyState(el, 'No accounts yet. Add the places your money is: a wallet, a bank, an e-wallet.', ['Add account', () => new AccountModal(plugin).open()]); return; }
  if (!onPage(ctx, 'Finance/Finance Overview.md')) checksPass(el, plugin, res);
};
RENDER['finance-home'] = function (el, plugin, res) {
  const R = plugin.records, F = res.fields, d = res.dashboard;
  const today = HQCore.parseDate(todayStr());
  // Nothing to show yet: the section above already says what to add first
  if (!R.accounts.length && !R.transactions.length && !R.bills.length && !R.goals.length) { el.createDiv({ cls: 'hq-quiet', text: 'Your month, bills and goals show here after that.' }); return; }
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
  const tx = R.transactions.filter((t) => t.fm.date && t.fm.type && Number(t.fm.amount) > 0).sort((a, b) => String(b.fm.date).localeCompare(String(a.fm.date)) || b.path.localeCompare(a.path)).slice(0, 6);
  if (!tx.length) emptyState(act, R.accounts.length ? 'No transactions yet.' : 'No accounts yet. Add one, then log what comes in and goes out.', R.accounts.length ? ['Add transaction', () => new TransactionModal(plugin).open()] : ['Add account', () => new AccountModal(plugin).open()]);
  else { const tb = act.createDiv({ cls: 'hq-ledger2' }); for (const t of tx) ledgerRow(plugin, res, tb, t, today, { date: true }); }
  // Side: bills, accounts, goals
  const side = cols.createDiv({ cls: 'hq-col-side' });
  const bills = R.bills.filter((b) => b.fm.active !== false && (F.get(b.path) || {}).next_due).map((b) => ({ b, d: HQCore.parseDate(billMissed(plugin, b) || F.get(b.path).next_due) })).filter((x) => x.d - today <= 14 * DAY_MS).sort((a, b) => a.d - b.d);
  const bs = side.createEl('section', { cls: 'hq-group' });
  head(bs, 'Bills', { note: 'next 14 days', link: ['All bills', 'Finance/Bills & Recurring.md'], plugin });
  if (!bills.length) bs.createDiv({ cls: 'hq-quiet', text: 'No bills due in the next 14 days.' });
  else { const l = bs.createDiv({ cls: 'hq-kv' }); for (const { b, d: dd } of bills) { const r = l.createDiv({ cls: 'hq-kv-row hq-clickable' + '' }); r.createSpan({ cls: 'hq-kv-k', text: b.fm.bill || b.fm.title }); const st = billState(plugin, res, b, today); r.createSpan({ cls: 'hq-kv-m', text: st.paid || st.missed ? st.text : weekdayDate(dd, today) }); r.createSpan({ cls: 'hq-kv-v', text: money(b.fm.amount) }); openLink(plugin, r, b.path); } }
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
      const bar = m.createDiv({ cls: 'hq-bar' }); bar.createDiv({ cls: 'hq-bar-fill', attr: { style: `width:${Math.min(100, f.progress_pct || 0)}%` } });
      openLink(plugin, m, 'Finance/Savings Goals.md');
    }
  }
  if (R.accounts.length && !decisions(plugin, res, 'fin').length) checksPass(el, plugin, res);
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
  if (opt.date) row.createSpan({ cls: 'hq-lr-date', text: t.fm.date ? shortDate(HQCore.parseDate(t.fm.date), today, { plain: true }) : 'No date' });
  row.createSpan({ cls: 'hq-lr-desc', text: t.fm.description || ty || 'Untitled transaction' });
  const cat = linkLabel(raw.category), a1 = linkLabel(raw.account), a2 = linkLabel(raw.to_account);
  row.createSpan({ cls: 'hq-lr-meta' + (fix && fix !== 'OK' ? ' hq-bad' : ''), text: fix && fix !== 'OK' ? txnProblem(t, fix) : ty === 'Transfer' ? (isOwed(plugin, t.fm.to_account) ? `Lent · from ${a1}` : isOwed(plugin, t.fm.account) ? `Paid back · to ${a2}` : `${a1} → ${a2}`) : ty.startsWith('Savings') ? `${ty === 'Savings Deposit' ? 'To' : 'From'} ${linkLabel(raw.savings_goal) || 'savings'} · ${a1}` : [ty === 'Refund' ? 'Refund' : cat, a1].filter(Boolean).join(' · ') });
  row.createSpan({ cls: 'hq-lr-amt hq-num', text: flow === 'in' ? money(amt, { signed: true }) : flow === 'out' ? MINUS + fmtMoney(amt) : fmtMoney(amt) });
  rowMenu(row, (m) => txnMenu(plugin, t, m));
  if (opt.onOpen) opt.onOpen(row, { raw, ty, flow, fix, a1, a2, cat });
  else { editLink(plugin, row, t.path, () => new TxnEditModal(plugin, t).open()); row.setAttr('title', 'Edit (⌘-click opens the note)'); row.addEventListener('keydown', (e) => { if (e.key === 'Enter') row.click(); }); }
  if (opt.chev) chevron(row);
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
    t.createSpan({ cls: 'hq-m-of', text: `${money(spent)} of ${money(lim)}${f.status === HQCore.BUDGET.NEAR ? ', near the limit' : ''}` });
    const bar = m.createDiv({ cls: 'hq-bar' }); bar.createDiv({ cls: 'hq-bar-fill' + (tone ? ' hq-' + tone : ''), attr: { style: `width:${Math.min(100, (spent / lim) * 100)}%` } });
    openLink(plugin, m, c.path);
  }
  if (idle.length) {
    const det = parent.createEl('details', { cls: 'hq-disclose hq-idle' });
    det.createEl('summary', { text: `${idle.length} ${idle.length === 1 ? 'category' : 'categories'} untouched · ${money(idle.reduce((n, x) => n + x.lim, 0))} budgeted` });
    const q = det.createDiv({ cls: 'hq-quiet' }); idle.forEach(({ c, lim }, i) => { if (i) q.appendText(' · '); noteLink(plugin, q, `${c.fm.category} ${money(lim)}`, c.path); });
  }
}

// One line for a bill, goal, account or category: name and details, a note, an amount and what you can do.
// On a phone it folds to two lines; nothing is cut off or hidden.
function moneyRow(list, cls) {
  const row = list.createDiv({ cls: 'hq-mrow' + (cls ? ' ' + cls : '') });
  return { row, main: row.createDiv({ cls: 'hq-mrow-main' }), note: row.createDiv({ cls: 'hq-mrow-note' }), amt: row.createDiv({ cls: 'hq-mrow-amt hq-num' }), acts: row.createDiv({ cls: 'hq-mrow-acts' }) };
}
function rowName(main, name, title, run, meta) {
  const b = main.createEl('button', { cls: 'hq-mrow-name', text: name, attr: { title } }); b.addEventListener('click', run);
  if (meta) main.createDiv({ cls: 'hq-mrow-meta', text: meta });
  return b;
}
function rowBar(row, pct, label, bad) {
  const v = Math.max(0, Math.min(100, pct || 0));
  const b = row.createDiv({ cls: 'hq-bar', attr: { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(v)), 'aria-label': label } });
  b.createDiv({ cls: 'hq-bar-fill' + (bad ? ' hq-bad' : ''), attr: { style: `width:${v}%` } });
}

// =====================================================================
// Accounts: what each one holds, and a check against its own app
// =====================================================================
RENDER.accounts = function (el, plugin, res) {
  const R = plugin.records, F = res.fields, d = res.dashboard;
  const list = R.accounts.map((a) => ({ a, f: F.get(a.path) || {} })).sort((x, y) => (x.a.fm.kind === 'Receivable') - (y.a.fm.kind === 'Receivable') || (y.f.current_balance || 0) - (x.f.current_balance || 0));
  if (!list.length) { emptyState(el, 'No accounts yet. Add the places your money is: a wallet, a bank, an e-wallet.', ['Add account', () => new AccountModal(plugin).open()]); return; }
  const have = d.total_position - d.receivables;
  bigFigure(el, money(have), 'in your accounts', `${money(d.free_to_spend)} free to spend, ${money(d.set_aside)} set aside in goals.${Math.abs(d.receivables) > 0.004 ? ` ${money(d.receivables)} owed to you is not counted.` : ''}`, have < 0);
  const box = el.createDiv({ cls: 'hq-mlist is-accounts' });
  for (const { a, f } of list) {
    const owed = a.fm.kind === 'Receivable', name = a.fm.account || a.file.basename, goals = f.in_savings_goals || 0;
    const r = moneyRow(box, owed ? 'is-owed' : '');
    rowName(r.main, name, 'Show its transactions', () => showTxnsFor(plugin, a.path), owed ? 'Owed to you' : goals > 0.004 ? `${money(f.free_to_spend)} free, ${money(goals)} in goals` : '');
    if (!blank(a.fm.actual_balance)) { const g = f.difference_vs_actual || 0, off = Math.abs(g) >= 0.01; r.note.setText(off ? `Its app shows ${money(Math.abs(g))} ${g > 0 ? 'more' : 'less'}` : 'Matches its app'); r.note.toggleClass('hq-strong', off); }
    r.amt.setText(money(f.current_balance)); r.amt.toggleClass('hq-bad', f.current_balance < 0);
    if (!owed) { const b = r.acts.createEl('button', { cls: 'hq-textbtn', text: 'Check balance', attr: { 'aria-label': `Check the balance of ${name}` } }); b.addEventListener('click', () => new CheckBalanceModal(plugin, a).open()); }
    moreButton(r.acts, `More for ${name}`, (m) => accountMenu(plugin, a, m));
    rowMenu(r.row, (m) => accountMenu(plugin, a, m));
  }
};
// Type what the bank or e-wallet app shows. It is only compared; no balance changes.
class CheckBalanceModal extends Modal {
  constructor(plugin, a) { super(plugin.app); this.plugin = plugin; this.a = a; this.v = blank(a.fm.actual_balance) ? '' : String(a.fm.actual_balance); }
  onOpen() { modalBase(this, `Check ${this.a.fm.account || baseName(this.a.path)}`); this.draw(); }
  draw() {
    const c = this.contentEl; c.empty(); const bal = ((this.plugin.result.fields.get(this.a.path)) || {}).current_balance || 0;
    c.createDiv({ cls: 'hq-form-hint', text: `Your transactions add up to ${money(bal)}. If the app shows something else, a transaction is missing or wrong.` });
    new Setting(c).setName(amountLabel('Balance the app shows')).addText((x) => { x.inputEl.type = 'number'; x.inputEl.step = '0.01'; x.setValue(this.v).onChange((s) => (this.v = s)); window.setTimeout(() => x.inputEl.focus(), 30); });
    formFoot(this, c, 'Save', blank(this.a.fm.actual_balance) ? {} : { delLabel: 'Clear', del: () => { this.v = ''; this.put(null); } });
    labelFields(c);
  }
  save() { return guardedSave(this, false); }
  async put(v) { await setFmUndoable(this.plugin, this.a.path, { actual_balance: v }, v === null ? 'Balance check cleared' : 'Balance checked'); this.close(); }
  async _save() { const v = numOrNull(this.v); if (v === null) { this.msg.setText('Type the balance the app shows.'); return; } await this.put(v); }
}

// =====================================================================
// Budget: what is left this month, then one row per category
// =====================================================================
RENDER.budget = function (el, plugin, res) {
  const R = plugin.records, F = res.fields, d = res.dashboard, lim = d.budget_limit;
  const rows = R.categories.filter((c) => c.fm.kind === 'Expense').map((c) => ({ c, f: F.get(c.path) || {}, lim: Number(c.fm.monthly_limit) || 0 }));
  if (!rows.length) { emptyState(el, 'No spending categories yet. Add the kinds of things you spend on, each with an optional monthly limit.', ['Add category', () => new CategoryModal(plugin).open()]); return; }
  monthPicker(plugin, res, el);
  // The budget's own pace, for this month only. Home and Overview show what the money itself allows, which can be more.
  const now = HQCore.parseDate(todayStr()), left = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1;
  const daily = d.is_current_month && lim > 0 && d.budget_remaining > 0 ? `${money(Math.floor(d.budget_remaining / left * 100 + 1e-6) / 100)} a day for the next ${plural(left, 'day')}. ` : '';
  if (lim > 0) bigFigure(el, money(Math.abs(d.budget_remaining)), d.budget_remaining < 0 ? 'over budget' : `left of ${money(lim)}`, `${daily}${money(d.expenses)} spent${d.budget_remaining < 0 ? ` of ${money(lim)}` : ' so far'}.`, d.budget_remaining < 0);
  else bigFigure(el, money(d.expenses), 'spent', `Type a monthly limit next to a category to see what is left.`);
  rows.sort((a, b) => (b.lim > 0) - (a.lim > 0) || (b.lim ? (b.f.month_spent || 0) / b.lim : 0) - (a.lim ? (a.f.month_spent || 0) / a.lim : 0) || (b.f.month_spent || 0) - (a.f.month_spent || 0));
  const box = el.createDiv({ cls: 'hq-mlist is-budget' });
  for (const { c, f, lim: l } of rows) {
    const spent = f.month_spent || 0, over = l > 0 && spent > l + 0.004, name = c.fm.category || baseName(c.path);
    const r = moneyRow(box, !spent && !l ? 'is-idle' : '');
    rowName(r.main, name, 'Edit category', () => new CategoryModal(plugin, c).open());
    r.note.setText(`${money(spent)} spent${f.status === HQCore.BUDGET.NEAR ? ', near the limit' : ''}`);
    r.amt.setText(l > 0 ? (over ? `${money(spent - l)} over` : `${money(l - spent)} left`) : ''); r.amt.toggleClass('hq-bad', over);
    r.acts.createSpan({ cls: 'hq-mrow-meta', text: 'Limit', attr: { 'aria-hidden': 'true' } });
    cell(r.acts, { key: 'limit:' + c.path, value: l || '', type: 'number', label: `Monthly limit for ${name}`, placeholder: 'none', col: 'limit', cls: 'num', commit: (s) => { const v = numOrNull(s); if (s.trim() !== '' && (v === null || v < 0)) { new Notice('A limit is an amount of zero or more'); return rerender(plugin); } return setFm(plugin, c.path, { monthly_limit: v }); } });
    if (l > 0) rowBar(r.row, (spent / l) * 100, `${name}, share of the limit used`, over);
    rowMenu(r.row, (m) => { menuItem(m, 'Edit…', 'pencil', () => new CategoryModal(plugin, c).open()); menuItem(m, 'Open note', 'file-text', () => plugin.open(c.path)); });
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
  figure(w, `Kept over ${months.length} month${months.length === 1 ? '' : 's'}`, money(net), { lead: true, tone: net < 0 ? 'bad' : null, sub: months.length > 1 ? span : 'So far', define: 'Income minus expenses plus refunds. Transfers and savings moves are excluded.' });
  // Monthly averages use finished months only; the current month is not over
  const nowKey = HQCore.ym(HQCore.parseDate(todayStr()));
  const full = months.filter((m) => m !== nowKey), F2 = X.filter((x) => full.includes(x.month));
  const avg = (f) => full.length > 1 ? F2.reduce((a, x) => a + f(x), 0) / full.length : null;
  const per = (v) => v === null ? null : `${money(v)} a month over ${full.length} full months`;
  const incBy = full.map((m) => [m, F2.filter((x) => x.month === m).reduce((a, x) => a + x.income, 0)]).sort((a, b) => b[1] - a[1]);
  const spike = incBy.length > 2 && incBy[0][1] > 2.5 * Math.max(incBy[1][1], 1) ? incBy[0] : null;
  figure(w, 'Income', money(inc), { sub: spike ? `${money(avg((x) => x.income))} a month, but ${monthName(+spike[0].split('-')[1] - 1, 'short')} alone was ${money(spike[1])}` : per(avg((x) => x.income)) });
  figure(w, 'Spent, after refunds', money(exp - ref), { sub: per(avg((x) => x.expense - x.refund)) });
  figure(w, 'Share kept', inc > 0 && net > 0 ? `${Math.round((net / inc) * 1000) / 10}%` : '–', { sub: inc > 0 && net <= 0 ? 'More went out than came in' : 'Of what came in' });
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
  head(el, 'Spending by category', { note: months.length === 1 ? 'this month' : `last ${months.length} months` });
  if (!rows.length) { el.createDiv({ cls: 'hq-quiet', text: 'No spending in these months.' }); return; }
  const most = Math.max(...rows.map((r) => r.total), 0.01), avgOn = full.length > 1; // one month is not an average
  const tb = el.createDiv({ cls: 'hq-t-wrap' }).createEl('table', { cls: 'hq-t hq-t-trend' });
  const hr = tb.createEl('thead').createEl('tr');
  hr.createEl('th', { text: 'Category' });
  for (const m of months) hr.createEl('th', { cls: 'num', text: label(m) });
  if (avgOn) hr.createEl('th', { cls: 'num', text: 'A month', attr: { title: `Average over the ${full.length} finished months` } });
  hr.createEl('th', { cls: 'num', text: 'Total' });
  const avgOf = (r) => full.reduce((a, m) => a + (r.by[m] || 0), 0) / full.length;
  const body = tb.createEl('tbody');
  const num = (tr, text, name, cls) => tr.createEl('td', { cls: 'num' + (cls ? ' ' + cls : ''), text, attr: { 'data-l': name } });
  for (const r of rows) {
    const tr = body.createEl('tr'), td = tr.createEl('td', { cls: 'hq-t-name' });
    const a = td.createSpan({ text: r.name }); if (r.path) openLink(plugin, a, r.path);
    td.createDiv({ cls: 'hq-bar', attr: { 'aria-hidden': 'true' } }).createDiv({ cls: 'hq-bar-fill', attr: { style: `width:${Math.max(0, (r.total / most) * 100)}%` } });
    for (const m of months) num(tr, r.by[m] ? money(r.by[m]) : '–', label(m), r.by[m] ? '' : 'hq-dim');
    if (avgOn) num(tr, avgOf(r) ? money(avgOf(r)) : '–', 'A month', avgOf(r) ? '' : 'hq-dim');
    num(tr, money(r.total), '', 'hq-strong is-total');
  }
  const ft = tb.createEl('tfoot').createEl('tr');
  ft.createEl('td', { text: 'Total' });
  for (const m of months) num(ft, money(rows.reduce((a, r) => a + (r.by[m] || 0), 0)), label(m));
  if (avgOn) num(ft, money(rows.reduce((a, r) => a + avgOf(r), 0)), 'A month');
  num(ft, money(rows.reduce((a, r) => a + r.total, 0)), '', 'is-total');
};


// =====================================================================
// Reports: the bars answer "did I keep money?", month by month, with every
// amount written out. The same numbers as a table, with transfers and goal
// moves, wait in a fold. The scale survives one unusual month.
// =====================================================================
RENDER.cashflow = function (el, plugin, res, opts, ctx) {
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
  // On Reports the bars above already say this, so the table is folded. On a page of your own it is open.
  const det = el.createEl('details', { cls: 'hq-disclose' }); det.open = !onPage(ctx, 'Finance/Reports.md');
  det.createEl('summary', { text: 'Every month as a table' });
  const tbl = det.createDiv({ cls: 'hq-scroll' }).createEl('table', { cls: 'hq-t hq-t-cash' });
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
  det.createDiv({ cls: 'hq-note hq-t-cap', text: 'Moved, but not earned or spent' });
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
  const rows = months.map((m) => { const t = X.filter((x) => x.month === m); const s = (f) => t.reduce((a, x) => a + f(x), 0); const inc = s((x) => x.income), exp = s((x) => x.expense) - s((x) => x.refund); return { m, inc, exp, net: inc - exp }; }).reverse();
  // One unusual month (a big one-off inflow) should not flatten the rest: cut its bar and say so
  const vals = rows.flatMap((r) => [r.inc, r.exp]).filter((v) => v > 0).sort((a, b) => b - a);
  const clip = vals.length > 2 && vals[0] > 2.5 * vals[1] ? vals[1] * 1.25 : null, top = Math.max(0.01, clip || vals[0] || 0);
  const name = (m) => { const [yy, mm] = m.split('-'); return `${monthName(+mm - 1)} ${yy}`; };
  head(el, 'Month by month', { note: rows.length > 1 ? 'newest first' : '' });
  const box = el.createDiv({ cls: 'hq-cash' });
  const draw = (r) => {
    const g = box.createDiv({ cls: 'hq-cash-row' }), h = g.createDiv({ cls: 'hq-cash-month' });
    h.createEl('b', { text: name(r.m) }); if (r.m === nowKey) h.createSpan({ cls: 'hq-quiet', text: ' so far' });
    const bars = g.createDiv({ cls: 'hq-cash-bars' });
    for (const [k, v, l] of [['inc', r.inc, 'In'], ['exp', r.exp, 'Out']]) {
      const b = bars.createDiv({ cls: 'hq-cash-line' }), over = v > top + 0.004;
      b.createSpan({ cls: 'hq-cash-k', text: l });
      b.createDiv({ cls: 'hq-cash-track' }).createDiv({ cls: `hq-cash-bar s-${k}` + (over ? ' is-cut' : ''), attr: { style: `width:${v > 0 ? Math.max(1, Math.min(100, (v / top) * 100)) : 0}%` } });
      b.createSpan({ cls: 'hq-cash-v hq-num', text: money(v) });
    }
    g.createDiv({ cls: 'hq-cash-net', text: r.net < -0.004 ? `${money(-r.net)} more out than in` : r.net > 0.004 ? `${money(r.net)} kept` : 'Even' });
  };
  rows.slice(0, 6).forEach(draw);
  if (clip) el.createDiv({ cls: 'hq-cap', text: 'A bar with a gap is longer than there is room for. Its amount is right.' });
  if (rows.length > 6) { const b = el.createEl('button', { cls: 'hq-textbtn hq-more', text: `Show ${plural(rows.length - 6, 'earlier month')}` }); b.addEventListener('click', () => { rows.slice(6).forEach(draw); b.remove(); }); }
};

class TransactionModal extends Modal {
  constructor(plugin) { super(plugin.app); this.plugin = plugin; this.v = { type: 'Expense', date: todayStr(), amount: '', description: '', account: store.get('last-account') || null, to_account: null, category: null, savings_goal: null, notes: '' }; }
  onOpen() { this.titleEl.setText('Add transaction'); this.kinds = !['Expense', 'Income'].includes(this.v.type); this.modalEl.addClass('hq-modal'); this.modalEl.addClass('hq-modal-txn'); this.scope.register(['Mod'], 'Enter', (e) => { e.preventDefault(); if (!this.saving) this.save(false); return false; }); this.draw(); }
  draw() {
    const { contentEl: c } = this; c.empty();
    const R = this.plugin.collect(); const v = this.v;
    const seg = c.createDiv({ cls: 'hq-seg' });
    const SHORT = { 'Savings Deposit': 'To savings', 'Savings Withdrawal': 'From savings' };
    // The four less common types wait behind one button
    for (const t of this.kinds ? TXN_TYPES : ['Expense', 'Income']) { const b = seg.createEl('button', { text: SHORT[t] || t, cls: v.type === t ? 'is-active' : '', attr: { title: t, 'aria-pressed': String(v.type === t) } }); b.addEventListener('click', () => { v.type = t; this.draw(); }); }
    if (!this.kinds) seg.createEl('button', { text: 'More types', attr: { 'aria-expanded': 'false' } }).addEventListener('click', () => { this.kinds = true; this.draw(); });
    // A remembered account may be gone by now
    for (const [k, list] of [['account', R.accounts], ['to_account', R.accounts], ['category', R.categories], ['savings_goal', R.goals]]) if (v[k] && !list.some((r) => r.path === v[k])) v[k] = null;
    new Setting(c).setName(amountLabel('Amount')).addText((x) => { x.inputEl.type = 'number'; x.inputEl.step = '0.01'; x.setValue(String(v.amount)).onChange((s) => (v.amount = s)); window.setTimeout(() => x.inputEl.focus(), 30); });
    new Setting(c).setName('Description').addText((x) => x.setValue(v.description).onChange((s) => (v.description = s)));
    new Setting(c).setName('Date').addText((x) => { x.inputEl.type = 'date'; x.setValue(v.date).onChange((s) => (v.date = s)); });
    const pick = (name, key, list, label) => new Setting(c).setName(name).addDropdown((dd) => { dd.addOption('', 'Choose'); for (const [r, l] of list) dd.addOption(r.path, l); dd.setValue(v[key] || '').onChange((s) => (v[key] = s || null)); });
    const accts = options(R.accounts, 'account');
    pick(v.type === 'Transfer' ? 'From account' : 'Account', 'account', accts);
    if (v.type === 'Transfer') pick('To account', 'to_account', accts);
    if (v.type === 'Savings Deposit' || v.type === 'Savings Withdrawal') pick('Savings goal', 'savings_goal', options(R.goals.filter((g) => g.fm.goal), 'goal'));
    const kind = v.type === 'Income' ? 'Income' : v.type === 'Expense' || v.type === 'Refund' ? 'Expense' : null;
    const adding = !!kind && v.newCat !== undefined; // one or the other, never both
    if (!adding) pick('Category' + (kind ? '' : ' (optional)'), 'category', options(kind ? R.categories.filter((k) => k.fm.kind === kind || k.fm.kind === 'Adjustment') : R.categories, 'category'));
    if (kind) { // the right category may not exist yet
      if (!adding) c.createEl('button', { cls: 'hq-link-btn hq-new-cat', text: 'New category' }).addEventListener('click', () => { v.newCat = ''; v.category = null; this.draw(); });
      else { new Setting(c).setName('New category').setDesc('Saved with this transaction').addText((x) => { x.setPlaceholder('e.g. Phone').setValue(v.newCat).onChange((t) => (v.newCat = t)); window.setTimeout(() => x.inputEl.focus(), 60); });
        c.createEl('button', { cls: 'hq-link-btn hq-new-cat', text: 'Choose an existing one' }).addEventListener('click', () => { delete v.newCat; this.draw(); }); }
    }
    const more = c.createEl('details', { cls: 'hq-form-sec' }); more.createEl('summary', { text: 'Notes' }); more.open = !!v.notes;
    new Setting(more).setName('Notes').addText((x) => x.setValue(v.notes).onChange((s) => (v.notes = s)));
    labelFields(c);
    const foot = c.createDiv({ cls: 'hq-form-foot' }); formMsg(this, foot);
    foot.createSpan({ cls: 'hq-faint hq-kbd', text: '⌘↵ to save' });
    const save = foot.createEl('button', { text: 'Save transaction', cls: 'mod-cta' }); save.addEventListener('click', () => this.save(false));
    const again = foot.createEl('button', { text: 'Save and add another' }); again.addEventListener('click', () => this.save(true));
  }
  // The category to check: a chosen one, or the one typed as new
  cat() { const v = this.v; return v.category ? [v.category] : (v.newCat || '').trim() && ['Expense', 'Refund', 'Income'].includes(v.type) ? ['new'] : []; }
  // Creates the typed category once everything else is right, and adds it to the list being saved from
  async makeCat(R) {
    const v = this.v, name = (v.newCat || '').trim(); if (v.category || !this.cat().length) return;
    const have = R.categories.find((k) => String(k.fm.category || '').toLowerCase() === name.toLowerCase());
    if (have) v.category = have.path;
    else { const f = await createCategory(this.plugin, { name, kind: v.type === 'Income' ? 'Income' : 'Expense' }); v.category = f.path; R.categories.push({ path: f.path, fm: { category: name } }); }
    delete v.newCat;
  }
  async save(again) {
    if (this.saving) return; this.saving = true;
    try { await this._save(again); } finally { this.saving = false; }
  }
  async _save(again) {
    const v = this.v, R = this.plugin.collect();
    const fm = { date: v.date, type: v.type, amount: v.amount === '' ? null : Number(v.amount), account: v.account ? [v.account] : [], to_account: v.to_account ? [v.to_account] : [], category: this.cat(), savings_goal: v.savings_goal ? [v.savings_goal] : [] };
    const chk = HQCore.txnDerived({ fm }).fix;
    if (!(fm.amount > 0)) { this.msg.setText('Enter an amount greater than zero.'); return; }
    if (chk !== 'OK') { this.msg.setText(chk); return; }
    await this.makeCat(R);
    const find = (list, p) => list.find((r) => r.path === p);
    const L = (list, p, key) => { const r = p && find(list, p); return r ? this.plugin.linkTo(r, r.fm[key] || r.path.split('/').pop().replace(/\.md$/, '')) : null; };
    const desc = v.description.trim() || v.type;
    await this.plugin.createRecord(DB.transactions, `${v.date} ${desc}`, [
      ['description', desc], ['date', v.date], ['type', v.type], ['amount', fm.amount],
      ['category', L(R.categories, v.category, 'category')], ['account', L(R.accounts, v.account, 'account')],
      ['to_account', L(R.accounts, v.to_account, 'account')], ['savings_goal', L(R.goals, v.savings_goal, 'goal')], ['notes', v.notes.trim() || null],
    ]);
    if (v.account) store.set('last-account', v.account);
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
    foot.empty(); formMsg(this, foot);
    const del = foot.createEl('button', { text: 'Delete', cls: 'hq-danger-link' });
    del.addEventListener('click', () => { this.close(); new ConfirmModal(this.plugin, { title: 'Delete this transaction?', danger: true, confirm: 'Delete', body: `${this.rec.fm.type} ${fmtMoney(Number(this.rec.fm.amount) || 0)} on ${this.rec.fm.date}: ${this.rec.fm.description || ''}. Balances recalculate without it.`, note: 'Recoverable from the trash', run: async () => { await trash(this.plugin, [this.rec.path]); new Notice('Transaction moved to the trash'); } }).open(); });
    foot.createSpan({ cls: 'hq-faint hq-kbd', text: '⌘↵ to save' });
    foot.createEl('button', { text: 'Open note' }).addEventListener('click', () => { this.close(); this.plugin.app.workspace.openLinkText(this.rec.path, '', false); });
    foot.createEl('button', { text: 'Save changes', cls: 'mod-cta' }).addEventListener('click', () => this.save(false));
  }
  async _save() {
    const v = this.v, R = this.plugin.collect();
    const fm = { date: v.date, type: v.type, amount: v.amount === '' ? null : Number(v.amount), account: v.account ? [v.account] : [], to_account: v.type === 'Transfer' && v.to_account ? [v.to_account] : [], category: this.cat(), savings_goal: v.type.startsWith('Savings') && v.savings_goal ? [v.savings_goal] : [] };
    if (!(fm.amount > 0)) { this.msg.setText('Enter an amount greater than zero.'); return; }
    const chk = HQCore.txnDerived({ fm }).fix; if (chk !== 'OK') { this.msg.setText(chk); return; }
    await this.makeCat(R);
    const L = (list, p, key) => { const r = p && list.find((x) => x.path === p); return r ? lk(r.path, r.fm[key] || baseName(r.path)) : null; };
    await setFm(this.plugin, this.rec.path, {
      description: v.description.trim() || v.type, date: v.date, type: v.type, amount: fm.amount,
      category: L(R.categories, v.category, 'category'), account: L(R.accounts, v.account, 'account'),
      to_account: v.type === 'Transfer' ? L(R.accounts, v.to_account, 'account') : null, savings_goal: v.type.startsWith('Savings') ? L(R.goals, v.savings_goal, 'goal') : null, notes: v.notes.trim() || null,
    });
    new Notice('Transaction saved'); this.close();
  }
}

const TXN_FILTERS = [['All', null, 'All types'], ['Spending', ['Expense']], ['Income', ['Income', 'Refund'], 'Income and refunds'], ['Transfers', ['Transfer']], ['Savings', ['Savings Deposit', 'Savings Withdrawal']]];
RENDER['txn-history'] = function (el, plugin, res) {
  const R = plugin.records, F = res.fields, today = HQCore.parseDate(todayStr());
  const st = plugin.txnState || (plugin.txnState = { q: '', filter: 'All', account: '', month: '', limit: 60 });
  const all = R.transactions.slice().sort((a, b) => String(b.fm.date || '').localeCompare(String(a.fm.date || '')) || b.path.localeCompare(a.path));
  if (!all.length) { emptyState(el, R.accounts.length ? 'No transactions yet. Log the first one.' : 'No accounts yet. Add an account first, then log transactions from it.', R.accounts.length ? ['Add transaction', () => new TransactionModal(plugin).open()] : ['Add account', () => new AccountModal(plugin).open()]); return; }
  const mkey = (t) => { const m = String(t.fm.date || '').slice(0, 7); return /^\d{4}-\d{2}$/.test(m) ? m : ''; };
  const mname = (m) => fmtDate(HQCore.parseDate(m + '-01'), { month: 'long', year: 'numeric' });
  // Search, then three choices. On a phone the choices wait behind one Filter button.
  const bar = el.createDiv({ cls: 'hq-txn-bar' + (st.open ? ' is-open' : '') });
  const sw = bar.createDiv({ cls: 'hq-search' }); const si = sw.createSpan({ cls: 'hq-search-icon' }); setIcon(si, 'search');
  const q = sw.createEl('input', { type: 'search', attr: { placeholder: 'Search', 'aria-label': 'Search transactions', 'data-hq-key': 'txn-q' } }); q.value = st.q;
  const fb = bar.createEl('button', { cls: 'hq-textbtn hq-filter-btn', attr: { 'aria-expanded': String(!!st.open) } });
  fb.addEventListener('click', () => { st.open = !st.open; bar.toggleClass('is-open', st.open); fb.setAttr('aria-expanded', String(st.open)); });
  const picks = bar.createDiv({ cls: 'hq-filters' });
  const pick = (label, key, list) => {
    const s = picks.createEl('select', { cls: 'dropdown', attr: { 'aria-label': label } });
    for (const [v, l] of list) s.createEl('option', { value: v, text: l });
    s.value = st[key]; s.addEventListener('change', () => { st[key] = s.value; st.limit = 60; draw(); }); return s;
  };
  const inputs = [pick('Type', 'filter', TXN_FILTERS.map((x) => [x[0], x[2] || x[0]])), pick('Account', 'account', [['', 'All accounts'], ...options(R.accounts, 'account').map(([r, l]) => [r.path, l])]),
    pick('Month', 'month', [['', 'All months'], ...[...new Set(all.map(mkey).filter(Boolean))].map((m) => [m, mname(m)])])];
  const sum = el.createDiv({ cls: 'hq-txn-sum2' }), listEl = el.createDiv({ cls: 'hq-ledger2 hq-txn-list2' }), foot = el.createDiv({ cls: 'hq-txn-foot' });
  const flows = (rows) => { let inn = 0, out = 0; for (const t of rows) { const a = Number(t.fm.amount) || 0; if (t.fm.type === 'Income' || t.fm.type === 'Refund') inn += a; else if (t.fm.type === 'Expense') out += a; } return { inn, out }; };

  const draw = () => {
    const types = (TXN_FILTERS.find((x) => x[0] === st.filter) || [])[1], needle = st.q.trim().toLowerCase();
    const n = (st.filter !== 'All') + !!st.account + !!st.month, on = n > 0 || !!needle;
    fb.setText(n ? `Filter (${n})` : 'Filter');
    const rows = all.filter((t) => {
      if (types && !types.includes(t.fm.type)) return false;
      if (st.account && first(t.fm.account) !== st.account && first(t.fm.to_account) !== st.account) return false;
      if (st.month && !String(t.fm.date || '').startsWith(st.month)) return false;
      if (needle) { const raw = (plugin.app.metadataCache.getFileCache(t.file) || {}).frontmatter || {}; const hay = [raw.description, raw.notes, raw.type, linkLabel(raw.category), linkLabel(raw.account), linkLabel(raw.to_account), linkLabel(raw.savings_goal), String(raw.amount)].join(' ').toLowerCase(); if (!hay.includes(needle)) return false; }
      return true;
    });
    // Say what was found only while something is being looked for; each month carries its own totals
    sum.empty(); sum.toggleClass('is-on', on);
    if (on) {
      const f = flows(rows);
      lede(sum, [plural(rows.length, 'match', 'matches'), f.inn ? `${money(f.inn)} in` : null, f.out ? `${money(f.out)} out` : null]);
      const c = sum.createEl('button', { cls: 'hq-link-btn', text: 'Clear' });
      c.addEventListener('click', () => { Object.assign(st, { q: '', filter: 'All', account: '', month: '', limit: 60 }); q.value = ''; inputs[0].value = 'All'; inputs[1].value = ''; inputs[2].value = ''; draw(); q.focus(); });
    }
    listEl.empty(); foot.empty();
    if (!rows.length) { listEl.createDiv({ cls: 'hq-quiet', text: 'No matches.' }); return; }
    const row = (box, t, o) => ledgerRow(plugin, res, box, t, today, Object.assign({ chev: true, onOpen: (r, x) => {
      expandable(r, 't:' + t.path, (rr) => buildInspector(rr, {
        items: [
          ['Type', x.ty || null],
          ['Problem', x.fix && x.fix !== 'OK' ? txnProblem(t, x.fix) : null, { skip: !x.fix || x.fix === 'OK', tone: 'bad' }],
        ],
        body: x.raw.notes ? String(x.raw.notes) : '',
        actions: [['Edit', 'pencil', () => new TxnEditModal(plugin, t).open()], ['Log again', 'copy', () => copyTxn(plugin, t)], ['Open note', 'file-text', () => plugin.open(t.path)]],
      }));
      r.addEventListener('keydown', (e) => { if (e.target === r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); r.click(); } });
    } }, o));
    const broken = rows.filter((t) => (F.get(t.path) || {}).fix_needed && F.get(t.path).fix_needed !== 'OK'), ok = rows.filter((t) => !broken.includes(t));
    if (broken.length) {
      const g = listEl.createEl('section', { cls: 'hq-group' }); head(g, 'Needs a fix', { count: broken.length, tone: 'late' });
      for (const t of broken) row(g, t, { date: true });
    }
    let month = null, sec = null, day = null, box = null;
    for (const t of ok.slice(0, st.limit)) {
      const m = mkey(t), ds = String(t.fm.date || '');
      if (m !== month) {
        month = m; day = null; sec = listEl.createEl('section', { cls: 'hq-group' });
        const f = flows(ok.filter((x) => mkey(x) === m)); // the whole month, even if only part of it is listed
        head(sec, m ? mname(m) : 'No date', { note: [f.inn ? `${money(f.inn)} in` : null, f.out ? `${money(f.out)} out` : null].filter(Boolean).join(', ') });
      }
      if (ds !== day) {
        day = ds; const dd = HQCore.parseDate(ds), g = sec.createDiv({ cls: 'hq-day' }), h = g.createDiv({ cls: 'hq-day-date' });
        if (dd) { h.setAttr('title', fmtDate(dd, { weekday: 'long', month: 'long', day: 'numeric' })); h.createSpan({ text: +dd === +today ? 'Today' : fmtDate(dd, { weekday: 'short' }) }); h.createEl('b', { text: String(dd.getDate()) }); }
        box = g.createDiv({ cls: 'hq-day-items' });
      }
      row(box, t);
    }
    if (ok.length > st.limit) { const more = foot.createEl('button', { cls: 'hq-textbtn', text: `Show ${Math.min(60, ok.length - st.limit)} more of ${ok.length - st.limit}` }); more.addEventListener('click', () => { st.limit += 60; draw(); }); }
    const exp = foot.createEl('button', { cls: 'hq-link-btn hq-export', text: on ? `Export these ${rows.length} as CSV` : 'Export as CSV' });
    exp.addEventListener('click', () => exportCSV(plugin, ['transactions'], on ? { only: new Set(rows.map((t) => t.path)), suffix: ' (filtered)' } : {}));
  };
  q.addEventListener('input', () => { st.q = q.value; st.limit = 60; draw(); });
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
  } else {
    menuItem(m, 'Lend money…', 'hand-coins', () => new PrefilledTxnModal(plugin, { type: 'Transfer', to_account: a.path }, 'Lend money').open());
    menuItem(m, 'Log money paid back…', 'undo-2', () => new PrefilledTxnModal(plugin, { type: 'Transfer', account: a.path }, 'Money paid back').open());
  }
  menuItem(m, 'Show its transactions', 'list', () => showTxnsFor(plugin, a.path));
  menuItem(m, 'Edit account…', 'pencil', () => new AccountModal(plugin, a).open());
  menuItem(m, 'Open note', 'file-text', () => plugin.open(a.path));
}

// ---------- transactions ----------
class PrefilledTxnModal extends TransactionModal {
  constructor(plugin, v, title) { super(plugin); Object.assign(this.v, v); this.title = title; }
  onOpen() { super.onOpen(); if (this.title) this.titleEl.setText(this.title); }
}
// The same transaction again, dated today, to look over before saving
function copyTxn(plugin, t) {
  new PrefilledTxnModal(plugin, { type: t.fm.type || 'Expense', amount: blank(t.fm.amount) ? '' : String(t.fm.amount), description: t.fm.description || '', account: first(t.fm.account), to_account: first(t.fm.to_account), category: first(t.fm.category), savings_goal: first(t.fm.savings_goal), notes: '' }, 'Log again').open();
}
function txnMenu(plugin, t, m) {
  menuItem(m, 'Edit…', 'pencil', () => new TxnEditModal(plugin, t).open());
  menuItem(m, 'Log again today…', 'copy', () => copyTxn(plugin, t));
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
const billPays = (plugin, b) => { const name = billName(b).trim().toLowerCase(); return plugin.records.transactions.filter((t) => t.fm.type === 'Expense' && t.fm.date && String(t.fm.description || '').trim().toLowerCase().startsWith(name)); };
// The due date a repeating bill has just missed, or null
const billMissed = (plugin, b) => (b.fm.active === true ? HQCore.missedDue(b.fm.first_due, b.fm.frequency, billPays(plugin, b).map((t) => t.fm.date), new Date()) : null);
function billPayment(plugin, res, b) {
  const nd = (res.fields.get(b.path) || {}).next_due; if (!nd) return null;
  const next = HQCore.parseDate(nd), f = b.fm.frequency;
  const prev = freqDays(f) ? new Date(next.getTime() - freqDays(f) * DAY_MS) : freqMonths(f) ? HQCore.addMonths(next, -freqMonths(f)) : null;
  // Counts for the coming due date only in the second half of the cycle; earlier is a late payment for the last one
  const from = prev ? new Date(prev.getTime() + (next - prev) / 2) : null;
  // A one-time bill has no next cycle, so paying it late still pays it
  const hits = billPays(plugin, b)
    .filter((t) => { const d = HQCore.parseDate(t.fm.date); return d && (d <= next || f === 'One-time') && (!from || d > from); })
    .sort((a, c) => String(c.fm.date).localeCompare(String(a.fm.date)));
  return hits[0] || null;
}
function payBill(plugin, b) {
  new PrefilledTxnModal(plugin, { type: 'Expense', amount: blank(b.fm.amount) ? '' : String(b.fm.amount), description: billName(b), account: first(b.fm.pay_from) || null, category: first(b.fm.budget_category) || null, date: todayStr(), notes: '' }, `Log payment: ${billName(b)}`).open();
}
class BillModal extends Modal {
  constructor(plugin, rec) {
    super(plugin.app); this.plugin = plugin; this.rec = rec || null; const f = rec ? rec.fm : {};
    this.v = { bill: f.bill || f.title || '', amount: blank(f.amount) ? '' : String(f.amount), frequency: f.frequency || 'Monthly', first_due: f.first_due || todayStr(), pay_from: first(f.pay_from) || store.get('last-account') || null, budget_category: first(f.budget_category), active: rec ? f.active === true : true, notes: f.notes || '' };
  }
  onOpen() { modalBase(this, this.rec ? 'Edit bill' : 'Add bill'); this.draw(); }
  draw() {
    const c = this.contentEl; c.empty(); const v = this.v, R = this.plugin.records;
    new Setting(c).setName('Name').addText((x) => { x.setPlaceholder('e.g. Phone plan').setValue(v.bill).onChange((s) => (v.bill = s)); window.setTimeout(() => x.inputEl.focus(), 30); });
    new Setting(c).setName(amountLabel('Amount')).addText((x) => { x.inputEl.type = 'number'; x.inputEl.step = '0.01'; x.setValue(v.amount).onChange((s) => (v.amount = s)); });
    new Setting(c).setName('Repeats').addDropdown((d) => { for (const f of FREQS) d.addOption(f, f); d.setValue(v.frequency).onChange((s) => (v.frequency = s)); });
    new Setting(c).setName(this.rec ? 'First due date' : 'Next due date').setDesc('Later due dates follow from this and how often it repeats').addText((x) => { x.inputEl.type = 'date'; x.setValue(v.first_due).onChange((s) => (v.first_due = s)); });
    new Setting(c).setName('Pay from').addDropdown((d) => { d.addOption('', 'Choose'); for (const [r, l] of options(R.accounts.filter((a) => a.fm.kind !== 'Receivable'), 'account')) d.addOption(r.path, l); d.setValue(v.pay_from || '').onChange((s) => (v.pay_from = s || null)); });
    new Setting(c).setName('Budget category').addDropdown((d) => { d.addOption('', 'Choose'); for (const [r, l] of options(R.categories.filter((k) => k.fm.kind !== 'Income'), 'category')) d.addOption(r.path, l); d.setValue(v.budget_category || '').onChange((s) => (v.budget_category = s || null)); });
    new Setting(c).setName('Active').setDesc('Paused bills stay listed but leave the calendar and budget').addToggle((t) => t.setValue(v.active).onChange((b) => (v.active = b)));
    new Setting(c).setName('Notes').addText((x) => x.setValue(v.notes).onChange((s) => (v.notes = s)));
    formFoot(this, c, this.rec ? 'Save' : 'Add bill', this.rec ? { del: () => { this.close(); deleteBill(this.plugin, this.rec); } } : {}); labelFields(c);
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
  menuItem(m, paid ? 'Log another payment…' : 'Mark paid…', 'banknote', () => payBill(plugin, b));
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
  const missed = HQCore.parseDate(billMissed(plugin, b));
  if (missed) return { text: `${Math.round((today - missed) / DAY_MS)}d overdue`, cls: 'is-late', due: missed, missed };
  const paid = billPayment(plugin, res, b);
  if (paid) return { text: `Paid ${shortDate(HQCore.parseDate(paid.fm.date), today, { plain: true })}`, cls: 'is-paid', paid };
  if (!f.next_due) return { text: 'No due date', cls: 'is-none' };
  const d = HQCore.parseDate(f.next_due), n = Math.round((d - today) / DAY_MS);
  return { text: n < 0 ? `${-n}d overdue` : n === 0 ? 'Due today' : n === 1 ? 'Due tomorrow' : `Due ${shortDate(d, today, { plain: true })}`, cls: n < 0 ? 'is-late' : n <= 1 ? 'is-soon' : '', due: d };
}

RENDER.bills = function (el, plugin, res) {
  const R = plugin.records, F = res.fields, today = HQCore.parseDate(todayStr());
  if (!R.bills.length) { emptyState(el, 'No bills yet. Add the ones that repeat: rent, a phone plan, subscriptions. Marking one paid logs a normal expense.', ['Add bill', () => new BillModal(plugin).open()]); return; }
  const due = (b) => String((F.get(b.path) || {}).next_due || '9999');
  const bills = R.bills.slice().sort((a, b) => (a.fm.active !== true) - (b.fm.active !== true) || due(a).localeCompare(due(b)));
  const monthly = R.bills.reduce((s, b) => s + (Number((F.get(b.path) || {}).monthly_equivalent) || 0), 0);
  const soon = bills.filter((b) => { const s = billState(plugin, res, b, today); return s.due && s.due - today <= 7 * DAY_MS; });
  bigFigure(el, money(monthly), 'a month', `${plural(bills.filter((b) => b.fm.active === true).length, 'active bill')}. ${soon.length ? `${money(soon.reduce((s, b) => s + (Number(b.fm.amount) || 0), 0))} due in the next 7 days.` : 'Nothing due in the next 7 days.'}`);
  const list = el.createDiv({ cls: 'hq-mlist is-bills' });
  for (const b of bills) {
    const st = billState(plugin, res, b, today), name = billName(b), r = moneyRow(list, st.cls);
    rowName(r.main, name, 'Edit bill', () => new BillModal(plugin, b).open(), [b.fm.frequency, linkLabel(((plugin.app.metadataCache.getFileCache(b.file) || {}).frontmatter || {}).pay_from)].filter(Boolean).join(', from '));
    r.note.setText(st.text); r.amt.setText(money(Number(b.fm.amount) || 0));
    if (b.fm.active === true && !st.paid) { const p = r.acts.createEl('button', { cls: 'hq-textbtn', text: 'Mark paid', attr: { 'aria-label': `Mark ${name} paid`, title: `Logs a ${money(Number(b.fm.amount) || 0)} expense. No money is sent.` } }); p.addEventListener('click', () => payBill(plugin, b)); }
    moreButton(r.acts, `More for ${name}`, (m) => billMenu(plugin, res, b, m));
    rowMenu(r.row, (m) => billMenu(plugin, res, b, m));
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
    formFoot(this, c, this.rec ? 'Save' : 'Add goal', this.rec ? { del: () => { this.close(); deleteGoal(this.plugin, this.rec); } } : {}); labelFields(c);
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
  const R = plugin.records, F = res.fields, of = (g) => F.get(g.path) || {};
  const goals = R.goals.filter((g) => g.fm.goal || of(g).current_saved).sort((a, b) => (of(b).current_saved || 0) - (of(a).current_saved || 0));
  if (!goals.length) { emptyState(el, 'No savings goals yet. Add one, then use Add money to set money aside for it.', ['Add goal', () => new GoalModal(plugin).open()]); return; }
  bigFigure(el, money(goals.reduce((s, g) => s + (of(g).current_saved || 0), 0)), 'set aside', 'It is still in your accounts, but not counted as free to spend.');
  const list = el.createDiv({ cls: 'hq-mlist is-goals' });
  for (const g of goals) {
    const f = of(g), name = g.fm.goal || 'Untitled goal', tgt = Number(g.fm.target) || 0, end = HQCore.parseDate(g.fm.deadline);
    const by = end ? fmtDate(end, { month: 'short', day: 'numeric', year: end.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined }) : '';
    const need = f.goal_status === HQCore.GOAL.ACTIVE && /\d/.test(f.monthly_saving_needed || '');
    const r = moneyRow(list);
    rowName(r.main, name, 'Edit goal', () => new GoalModal(plugin, g).open(), tgt ? `${money(f.current_saved || 0)} of ${money(tgt)}` : `${money(f.current_saved || 0)} saved`);
    r.note.setText(need ? `${f.monthly_saving_needed} a month to finish by ${by}` : f.goal_status === HQCore.GOAL.ACTIVE ? 'No deadline' : f.goal_status || '');
    r.amt.setText(tgt ? `${Math.max(0, f.progress_pct || 0)}%` : '');
    const add = r.acts.createEl('button', { cls: 'hq-textbtn', text: 'Add money', attr: { 'aria-label': `Add money to ${name}` } }); add.addEventListener('click', () => goalMove(plugin, g, 'Savings Deposit'));
    moreButton(r.acts, `More for ${name}`, (m) => goalMenu(plugin, g, m));
    if (tgt) rowBar(r.row, f.progress_pct, `${name} progress`);
    rowMenu(r.row, (m) => goalMenu(plugin, g, m));
  }
};
