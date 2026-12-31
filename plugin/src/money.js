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
  const nb = w.createEl('button', { cls: 'hq-icon-btn', attr: { 'aria-label': 'Next month' } }); setIcon(nb, 'chevron-right'); nb.addEventListener('click', () => step(1));
  const i = w.createEl('input', { type: 'month', attr: { 'aria-label': 'Month shown' } }); i.value = d.month_key;
  // A year still being typed reads as 0002 or 0202
  i.addEventListener('change', () => { if (i.value && Number(i.value.split('-')[0]) < 1970) return; setReportMonth(plugin, i.value); });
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
    out.bad = d.free_to_spend < 0; out.big = money(d.free_to_spend); out.unit = d.set_aside > 0.004 ? 'not set aside' : 'in your accounts';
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
// Transactions count as soon as they are written down, whatever their date. When some are dated later, say so.
function datedLater(plugin) {
  const today = todayStr(), X = plugin.records.transactions.filter((t) => String(t.fm.date || '').slice(0, 10) > today).map(HQCore.txnDerived);
  const net = X.reduce((a, x) => a + x.income + x.refund - x.expense, 0); if (Math.abs(net) < 0.005) return '';
  return `This already counts ${money(Math.abs(net))} ${net > 0 ? 'coming in' : 'going out'} after today.`;
}
// Draws the lead figure, the ways to log a usual expense, and when money was last logged
function moneyLead(plugin, res, parent, opt = {}) {
  const st = moneyState(plugin, res);
  bigFigure(parent, st.big, st.unit, st.sum, st.bad);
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
  const later = datedLater(plugin); if (later) parent.createDiv({ cls: 'hq-cap', text: later });
  const cap = parent.createDiv({ cls: 'hq-cap' }); if (list.length) cap.appendText('Tap to log again today. ');
  cap.createSpan({ cls: st.stale ? 'hq-strong' : '', text: st.logged });
  return st;
}
// The Money block on Home, inside a section that already has its heading
function moneyToday(plugin, res, parent) { moneyLead(plugin, res, parent); }

// "224.80 left for Food this month.", the one thing worth knowing right after spending. Nothing without a limit.
function limitLeft(plugin, path, amount, date) {
  const c = path && plugin.records.categories.find((x) => x.path === path), lim = c && Number(c.fm.monthly_limit) || 0;
  if (!(lim > 0) || String(date).slice(0, 7) !== todayStr().slice(0, 7)) return '';
  const left = Math.round((lim - ((plugin.result.fields.get(path) || {}).spent_this_month || 0) - amount) * 100) / 100, name = c.fm.category || baseName(path);
  return left < 0 ? ` ${money(-left)} over the ${name} limit this month.` : ` ${money(left)} left for ${name} this month.`;
}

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

// ---------- the Money overview ----------
RENDER.wallet = function (el, plugin, res) {
  const d = res.dashboard, F0 = res.fields;
  if (!plugin.records.accounts.length) { el.createDiv({ cls: 'hq-quiet', text: 'What you can spend shows here once you add an account.' }); return; }
  // If an account is promised to goals beyond what it holds, the figure says so instead of looking clean
  const short = plugin.records.accounts.map((a) => { const f = F0.get(a.path) || {}; return [a, (Number(f.in_savings_goals) || 0) - (Number(f.current_balance) || 0)]; }).filter(([, v]) => v > 0.004);
  const from = short.length ? `Goals count ${money(short.reduce((a, [, v]) => a + v, 0))} that ${short.map(([a]) => a.fm.account || baseName(a.path)).join(' and ')} does not hold.`
    : `${money(d.total_position - d.receivables)} in your accounts, ${money(d.set_aside)} set aside in goals.`;
  if (!plugin.records.bills.length) { moneyLead(plugin, res, answerBox(el), { full: true, under: from, underBad: short.length > 0 }); return; }
  // The bills it takes out first sit beside it, so what is coming is never below the fold
  const cols = el.createDiv({ cls: 'hq-cols hq-lead' }), main = answerBox(cols, 'hq-col-main');
  moneyLead(plugin, res, main, { full: true, under: from, underBad: short.length > 0 });
  billsSoon(plugin, res, cols.createDiv({ cls: 'hq-col-side' }));
};
// Bills overdue or due in the next 14 days, the late ones first, with a way to settle what is due now
function billsSoon(plugin, res, parent) {
  const today = HQCore.parseDate(todayStr()), sec = parent.createEl('section', { cls: 'hq-group' });
  const list = plugin.records.bills.map((b) => ({ b, st: billState(plugin, res, b, today) })).filter((x) => x.st.due && daysTo(x.st.due, today) <= 14).sort((x, y) => x.st.due - y.st.due);
  head(sec, 'Bills', { note: 'next 14 days', link: ['All bills', 'Finance/Bills & Recurring.md'], plugin });
  if (!list.length) { sec.createDiv({ cls: 'hq-quiet', text: 'Nothing due in the next 14 days.' }); return; }
  for (const { b, st } of list) {
    const r = sec.createDiv({ cls: 'hq-soon' + (st.cls ? ' ' + st.cls : '') }), name = billName(b), t = r.createDiv({ cls: 'hq-soon-main' });
    editLink(plugin, t.createEl('a', { cls: 'hq-soon-name', text: name, href: '#', attr: { title: `Edit bill (${MOD}-click opens the note)` } }), b.path, () => new BillModal(plugin, b).open());
    t.createDiv({ cls: 'hq-soon-when', text: st.text });
    if (daysTo(st.due, today) <= 3) payButton(plugin, r, b);
    r.createSpan({ cls: 'hq-soon-amt hq-num', text: money(b.fm.amount) });
    rowMenu(r, (m) => billMenu(plugin, res, b, m));
  }
}
function payButton(plugin, parent, b) {
  const p = parent.createEl('button', { cls: 'hq-textbtn', text: 'Mark paid', attr: { 'aria-label': `Mark ${billName(b)} paid`, title: `Logs a ${money(Number(b.fm.amount) || 0)} expense. No money is sent.` } });
  p.addEventListener('click', (e) => { e.stopPropagation(); payBill(plugin, b); });
}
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
RENDER['finance-home'] = function (el, plugin, res, opts, ctx) {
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
  goLink(plugin, mh, 'Budget', 'Finance/Budget.md', 'hq-h-link');
  const net = d.net_saved, rate = d.savings_rate;
  lede(mon, [
    [money(d.income) + ' in', d.income > 0 ? 'hq-good' : ''],
    money(d.expenses) + ' out',
    net < -0.004 ? `${money(-net)} more went out than came in` : net > 0.004 ? (rate === null || rate === undefined ? `${money(net)} kept` : `${money(net)} kept (${Math.round(rate * 1000) / 10}%)`) : 'Even',
  ]);
  budgetRows(plugin, res, mon, 5);
  // Recent activity: one line each
  const act = main.createEl('section', { cls: 'hq-group' });
  head(act, 'Recent transactions', { link: ['All transactions', 'Finance/Transactions.md'], plugin });
  const tx = R.transactions.filter((t) => t.fm.date && t.fm.type && Number(t.fm.amount) > 0).sort((a, b) => String(b.fm.date).localeCompare(String(a.fm.date)) || b.path.localeCompare(a.path)).slice(0, 6);
  if (!tx.length) emptyState(act, R.accounts.length ? 'No transactions yet.' : 'No accounts yet. Add one, then log what comes in and goes out.', R.accounts.length ? ['Add transaction', () => new TransactionModal(plugin).open()] : ['Add account', () => new AccountModal(plugin).open()]);
  else { const tb = act.createDiv({ cls: 'hq-ledger2' }); for (const t of tx) ledgerRow(plugin, res, tb, t, today, { date: true }); }
  // Side: bills, accounts, goals
  const side = cols.createDiv({ cls: 'hq-col-side' });
  // Bills are drawn once: beside the lead figure when the page has it, otherwise here
  const at = ctx && ctx.sourcePath; if (!(at && [...plugin.views].some((v) => v.kind === 'wallet' && v.ctx && v.ctx.sourcePath === at) && R.accounts.length && R.bills.length)) billsSoon(plugin, res, side);
  const as = side.createEl('section', { cls: 'hq-group' });
  head(as, 'Accounts', { link: ['Details', 'Finance/Accounts.md'], plugin });
  const al = as.createDiv({ cls: 'hq-kv' });
  for (const a of R.accounts.slice().sort((x, y) => (x.fm.kind === 'Receivable') - (y.fm.kind === 'Receivable') || ((F.get(y.path) || {}).current_balance || 0) - ((F.get(x.path) || {}).current_balance || 0))) {
    const f = F.get(a.path) || {}, owed = a.fm.kind === 'Receivable';
    const r = al.createDiv({ cls: 'hq-kv-row hq-clickable' + (owed ? ' is-owed' : '') });
    r.createSpan({ cls: 'hq-kv-k', text: a.fm.account || a.file.basename });
    r.createSpan({ cls: 'hq-kv-m' + ((f.free_to_spend || 0) < -0.004 && !owed ? ' hq-bad' : ''), text: owed ? 'owed to you' : (f.in_savings_goals || 0) > 0.004 ? `${money(f.free_to_spend)} not in goals` : '' });
    r.createSpan({ cls: 'hq-kv-v' + (f.current_balance < 0 ? ' hq-bad' : ''), text: money(f.current_balance) });
    rowLink(plugin, r, a.path, () => showTxns(plugin, { account: a.path }), 'Show its transactions');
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
// What a linked account, category or goal is called now. The link keeps the name it had when it was written.
const LINKED = { category: ['categories', 'category'], account: ['accounts', 'account'], to_account: ['accounts', 'account'], pay_from: ['accounts', 'account'], savings_goal: ['goals', 'goal'] };
function linkedName(plugin, rec, key) {
  const [list, name] = LINKED[key], p = first(rec.fm[key]), r = p && plugin.records[list].find((x) => x.path === p);
  return (r && r.fm[name]) || linkLabel(((plugin.app.metadataCache.getFileCache(rec.file) || {}).frontmatter || {})[key]);
}
// One transaction, one line: [date] description · category/account · amount
function ledgerRow(plugin, res, parent, t, today, opt = {}) {
  const ty = t.fm.type || '', amt = Number(t.fm.amount) || 0;
  const flow = ty === 'Income' || ty === 'Refund' ? 'in' : ty === 'Expense' ? 'out' : 'move';
  const fix = (res.fields.get(t.path) || {}).fix_needed;
  const row = parent.createDiv({ cls: 'hq-lr is-' + flow + (fix && fix !== 'OK' ? ' is-fix' : '') + (opt.date ? ' has-date' : ''), attr: { role: 'button', tabindex: '0' } });
  if (opt.date) row.createSpan({ cls: 'hq-lr-date', text: t.fm.date ? shortDate(HQCore.parseDate(t.fm.date), today, { plain: true }) : 'No date' });
  row.createSpan({ cls: 'hq-lr-desc', text: t.fm.description || ty || 'Untitled transaction' });
  const cat = linkedName(plugin, t, 'category'), a1 = linkedName(plugin, t, 'account'), a2 = linkedName(plugin, t, 'to_account');
  // What it was, then where the money sat. Side by side on Transactions, one line elsewhere.
  const meta = row.createSpan({ cls: 'hq-lr-meta' + (fix && fix !== 'OK' ? ' hq-bad' : '') });
  if (fix && fix !== 'OK') meta.setText(txnProblem(t, fix));
  else {
    const [what, where] = ty === 'Transfer' ? (isOwed(plugin, t.fm.to_account) ? ['Lent', `from ${a1}`] : isOwed(plugin, t.fm.account) ? ['Paid back', `to ${a2}`] : ['Transfer', `${a1} → ${a2}`]) : ty.startsWith('Savings') ? [`${ty === 'Savings Deposit' ? 'To' : 'From'} ${linkedName(plugin, t, 'savings_goal') || 'savings'}`, a1] : [ty === 'Refund' ? ['Refund', cat].filter(Boolean).join(', ') : cat, a1];
    meta.createSpan({ cls: 'hq-lr-what', text: what || '' }); if (what && where) meta.createSpan({ cls: 'hq-lr-dot', text: ' · ' }); meta.createSpan({ cls: 'hq-lr-where', text: where || '' });
  }
  row.createSpan({ cls: 'hq-lr-amt hq-num', text: flow === 'in' ? money(amt, { signed: true }) : flow === 'out' ? MINUS + fmtMoney(amt) : fmtMoney(amt) });
  rowMenu(row, (m) => txnMenu(plugin, t, m));
  rowLink(plugin, row, t.path, () => new TxnEditModal(plugin, t).open(), t.fm.notes ? `${t.fm.notes}. Edit` : 'Edit');
  const more = row.createDiv({ cls: 'hq-lr-more' }); moreButton(more, `More for ${t.fm.description || 'transaction'}`, (m) => txnMenu(plugin, t, m));
  return row;
}
// The order that helps: over the limit, then the fullest, then what is used up exactly (rent, paid), which needs nothing from you
const usedUp = (spent, lim) => lim > 0 && Math.abs(spent - lim) < 0.005;
const byNeed = (a, b) => usedUp(a.f.month_spent || 0, a.lim) - usedUp(b.f.month_spent || 0, b.lim) || (b.f.month_spent || 0) / b.lim - (a.f.month_spent || 0) / a.lim || b.lim - a.lim;
const leftText = (spent, lim) => (usedUp(spent, lim) ? 'All used' : spent > lim ? `${money(spent - lim)} over` : `${money(lim - spent)} left`);
const spentTone = (spent, lim) => (usedUp(spent, lim) ? '' : spent > lim ? 'bad' : spent >= lim * 0.8 ? 'warn' : '');
function limitBar(parent, spent, lim, label) {
  const tone = spentTone(spent, lim), v = Math.max(0, Math.min(100, (spent / lim) * 100));
  const b = parent.createDiv({ cls: 'hq-bar', attr: { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(v)), 'aria-label': label } });
  b.createDiv({ cls: 'hq-bar-fill' + (tone ? ` hq-${tone}` : ''), attr: { style: `width:${v}%` } });
}
// Budget rows on the Overview: the few that need watching, then a way to the rest
function budgetRows(plugin, res, parent, max) {
  const R = plugin.records, F = res.fields;
  const cats = R.categories.filter((c) => c.fm.kind === 'Expense' && Number(c.fm.monthly_limit) > 0).map((c) => ({ c, f: F.get(c.path) || {}, lim: Number(c.fm.monthly_limit) })).sort(byNeed);
  if (!cats.length) { emptyState(parent, plugin.records.categories.some((c) => c.fm.kind === 'Expense') ? 'No monthly limits yet. Type one next to a category on Budget.' : 'No spending categories yet.', plugin.records.categories.some((c) => c.fm.kind === 'Expense') ? ['Open Budget', () => plugin.open('Finance/Budget.md')] : ['Add category', () => new CategoryModal(plugin).open()]); return; }
  const box = parent.createDiv({ cls: 'hq-bl' });
  for (const { c, f, lim } of cats.slice(0, max)) {
    const spent = f.month_spent || 0, tone = spentTone(spent, lim), r = box.createDiv({ cls: 'hq-bl-row' });
    r.createSpan({ cls: 'hq-bl-name', text: c.fm.category });
    limitBar(r, spent, lim, `${c.fm.category}, share of the limit used`);
    r.createSpan({ cls: 'hq-bl-left hq-num' + (tone ? ` hq-${tone}` : usedUp(spent, lim) ? ' hq-muted' : ''), text: leftText(spent, lim) });
    r.createSpan({ cls: 'hq-bl-of hq-num', text: `of ${money(lim)}` });
    rowLink(plugin, r, c.path, () => showTxns(plugin, { category: c.path, month: res.dashboard.month_key }), 'Show these transactions');
  }
  const rest = cats.slice(max); if (!rest.length) return;
  // Sorted by need, so the ones left out are never over; saying what they have left settles it
  const over = rest.filter((x) => spentTone(x.f.month_spent || 0, x.lim) === 'bad').length;
  goLink(plugin, parent.createDiv({ cls: 'hq-cap' }), `${rest.length} more in Budget${over ? `, ${over} over the limit` : ''}`, 'Finance/Budget.md');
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
  bigFigure(answerBox(el), money(have), 'in your accounts', `${money(d.set_aside)} of it is set aside in goals, ${money(d.free_to_spend)} is not.${Math.abs(d.receivables) > 0.004 ? ` ${money(d.receivables)} owed to you is not counted.` : ''}`, have < 0);
  const box = el.createDiv({ cls: 'hq-mlist is-accounts' });
  for (const { a, f } of list) {
    const owed = a.fm.kind === 'Receivable', name = a.fm.account || a.file.basename, goals = f.in_savings_goals || 0;
    const r = moneyRow(box, owed ? 'is-owed' : '');
    rowName(r.main, name, 'Show its transactions', () => showTxnsFor(plugin, a.path), owed ? 'Owed to you' : goals > 0.004 ? `${money(goals)} of it in goals` : '');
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
  const daily = d.is_current_month && lim > 0 && d.budget_remaining > 0 ? `To stay within your limits: ${money(Math.floor(d.budget_remaining / left * 100 + 1e-6) / 100)} a day for the rest of ${fmtDate(now, { month: 'long' })}. ` : '';
  // Spending without a limit still comes out of the total, so the figure says how much of it there is
  const free = Math.round(rows.filter((x) => !(x.lim > 0)).reduce((s, x) => s + (x.f.month_spent || 0), 0) * 100) / 100, loose = free > 0.004 ? `, including ${money(free)} in categories without a limit` : '';
  if (lim > 0) bigFigure(answerBox(el), money(Math.abs(d.budget_remaining)), d.budget_remaining < 0 ? 'over budget' : `left of ${money(lim)}`, `${daily}${money(d.expenses)} spent${d.budget_remaining < 0 ? ` of ${money(lim)}` : d.is_current_month ? ' so far' : ''}${loose}.`, d.budget_remaining < 0);
  else bigFigure(answerBox(el), money(d.expenses), 'spent', `Type a monthly limit next to a category to see what is left.`);
  // While limits are being typed the rows stay where they are, so the next one down is the one you saw there
  const held = limitOpen && limitOpen.page === el ? limitOpen.order : [], place = (x) => { const n = held.indexOf('limit:' + x.c.path); return n < 0 ? held.length : n; }, still = (a, b) => place(a) - place(b);
  const some = rows.filter((x) => x.lim > 0).sort((a, b) => still(a, b) || byNeed(a, b)), none = rows.filter((x) => !(x.lim > 0)).sort((a, b) => still(a, b) || (b.f.month_spent || 0) - (a.f.month_spent || 0) || String(a.c.fm.category).localeCompare(String(b.c.fm.category)));
  const draw = (box, { c, f, lim: l }) => {
    const spent = f.month_spent || 0, tone = l > 0 ? spentTone(spent, l) : '', name = c.fm.category || baseName(c.path);
    const r = moneyRow(box, !spent && !l ? 'is-idle' : '');
    rowName(r.main, name, 'Show these transactions', () => showTxns(plugin, { category: c.path, month: d.month_key }), l > 0 ? `${money(spent)} spent` : '');
    if (l > 0) limitBar(r.note, spent, l, `${name}, share of the limit used`);
    r.amt.setText(l > 0 ? leftText(spent, l) : spent ? `${money(spent)} spent` : 'Nothing spent'); if (tone) r.amt.addClass(`hq-${tone}`); if (usedUp(spent, l)) r.amt.addClass('hq-muted');
    limitCell(plugin, el, r.acts, c, name, l);
    const menu = (m) => { menuItem(m, 'Show transactions', 'list', () => showTxns(plugin, { category: c.path, month: d.month_key })); menuItem(m, 'Edit category…', 'pencil', () => new CategoryModal(plugin, c).open()); menuItem(m, 'Open note', 'file-text', () => plugin.open(c.path)); };
    moreButton(r.acts, `More for ${name}`, menu); rowMenu(r.row, menu);
  };
  if (some.length) { const box = el.createDiv({ cls: 'hq-mlist is-budget' }); some.forEach((x) => draw(box, x)); }
  if (none.length) {
    const sec = el.createEl('section', { cls: 'hq-group' }); if (some.length) head(sec, 'No limit set');
    const box = sec.createDiv({ cls: 'hq-mlist is-budget is-loose' }); none.forEach((x) => draw(box, x));
  }
};
// The limit reads as part of the row until you press it, then it is a field. Enter saves and opens the next one down,
// so a whole budget can still be typed in one go.
// Which one is open, and on which page: coming back later starts with all of them closed.
let limitOpen = null;
function limitCell(plugin, page, parent, c, name, l) {
  const key = 'limit:' + c.path, box = parent.createDiv({ cls: 'hq-limit', attr: { 'data-limit': key } });
  const boxes = () => Array.from(page.querySelectorAll('.hq-limit')), drop = () => { if (limitOpen && limitOpen.key === key) limitOpen = null; };
  const closed = () => {
    box.empty();
    const b = box.createEl('button', { cls: 'hq-limit-btn', text: l > 0 ? `of ${money(l)}` : 'Set limit', attr: { 'data-hq-key': key, title: 'Change the monthly limit', 'aria-label': l > 0 ? `Monthly limit for ${name}, ${money(l)}. Change` : `Set a monthly limit for ${name}` } });
    b.addEventListener('click', () => { limitOpen = { key, page, order: limitOpen && limitOpen.page === page ? limitOpen.order : boxes().map((x) => x.getAttribute('data-limit')) }; field(true); });
    return b;
  };
  const field = (now) => {
    box.empty(); let bad = false;
    const i = cell(box, { key, value: l || '', type: 'number', label: `Monthly limit for ${name}. Empty means none`, placeholder: 'none', cls: 'num', commit: (s) => {
      const v = numOrNull(s); bad = s.trim() !== '' && (v === null || v < 0); if (bad) { new Notice('A limit is an amount of zero or more'); return false; }
      return setFmUndoable(plugin, c.path, { monthly_limit: v }, v ? `${name}: ${money(v)} a month` : `${name}: no limit`);
    }, onEnter: () => {
      if (bad) return;
      const order = (limitOpen && limitOpen.order) || [], to = order[order.indexOf(key) + 1], next = to && boxes().find((x) => x.getAttribute('data-limit') === to), b = next && next.querySelector('.hq-limit-btn');
      if (b) { i.blur(); b.click(); return; }
      // The last one: the row takes the cursor back, now or when the page redraws with the new limit
      drop(); if (i.value === String(l || '')) closed().focus();
    } });
    i.addEventListener('keydown', (e) => { if (e.key === 'Escape') { drop(); closed().focus(); } });
    // Leaving it as it was closes it, and so does leaving something that is not a limit. A changed value stays in view until the page redraws with it.
    i.addEventListener('blur', () => window.setTimeout(() => { if (!i.isConnected || (i.ownerDocument || activeDocument).activeElement === i ) return; drop(); if (bad || i.value === String(l || '')) closed(); }, 0));
    if (now) { i.focus(); i.select(); }
  };
  if (limitOpen && limitOpen.key === key && limitOpen.page === page) field(false); else closed();
}

// ---------- Reports ----------
// Every month from the first to the last with money in it. An empty month in between is still a month,
// but a gap of more than two years is a mistyped date or a fresh start, and is not filled in.
function monthSpan(X) {
  const have = [...new Set(X.map((x) => x.month))].sort(), out = []; if (!have.length) return out;
  const at = (k) => { const [y, m] = k.split('-').map(Number); return y * 12 + m - 1; }, key = (n) => `${String(Math.floor(n / 12)).padStart(4, '0')}-${String(n % 12 + 1).padStart(2, '0')}`;
  have.forEach((k, i) => { const n = at(k), prev = i ? at(have[i - 1]) : n; if (n - prev <= 24) for (let j = prev + 1; j < n; j++) out.push(key(j)); out.push(k); });
  return out;
}
// One lead figure (what was kept), then the three that explain it
RENDER['report-summary'] = function (el, plugin, res) {
  const X = plugin.records.transactions.map(HQCore.txnDerived).filter((x) => x.month);
  const months = monthSpan(X);
  if (!months.length) { emptyState(el, 'Reports fill in once you log transactions.', ['Add transaction', () => new TransactionModal(plugin).open()]); return; }
  const s = (f) => X.reduce((a, x) => a + f(x), 0);
  const inc = s((x) => x.income), exp = s((x) => x.expense), ref = s((x) => x.refund), net = inc - exp + ref;
  const [y0, m0] = months[0].split('-'), [y1, m1] = months[months.length - 1].split('-');
  const span = `${monthName(+m0 - 1, 'short')}${y0 !== y1 ? ' ' + y0 : ''} to ${monthName(+m1 - 1, 'short')} ${y1}`;
  const w = el.createDiv({ cls: 'hq-figs hq-answer' });
  figure(w, `Kept over ${months.length} month${months.length === 1 ? '' : 's'}`, money(net), { lead: true, tone: net < 0 ? 'bad' : null, sub: months.length > 1 ? span : 'So far', define: 'Income minus expenses plus refunds. Transfers and savings moves are excluded.' });
  // Monthly averages use finished months only; the current month is not over
  const nowKey = HQCore.ym(HQCore.parseDate(todayStr()));
  const full = months.filter((m) => m < nowKey), F2 = X.filter((x) => full.includes(x.month));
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
  const all = monthSpan(R.transactions.map(HQCore.txnDerived).filter((x) => x.month));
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
  const full = months.filter((m) => m < nowKey);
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
    const a = td.createSpan({ text: r.name }); if (r.path) rowLink(plugin, a, r.path, () => showTxns(plugin, { category: r.path }), 'Show these transactions');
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
  const months = monthSpan(X); // oldest first, like the chart and the category table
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
  const months = monthSpan(X).slice(-12);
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
  constructor(plugin) { super(plugin.app); this.plugin = plugin; this.guess = {}; this.usual = store.get('last-account') || null; this.v = { type: 'Expense', date: todayStr(), amount: '', description: '', account: store.get('last-account') || null, to_account: null, category: null, savings_goal: null, notes: '' }; }
  // Money needs an account to come from. Without one, that form opens first and this one follows.
  open() {
    const P = this.plugin, R = P.records; if (this.rec || !R || R.accounts.length) { super.open(); return; }
    const m = new AccountModal(P); m.hint = 'Money comes from an account, so add one first, such as your wallet.';
    m.then = async () => {
      let a = []; for (let i = 0; i < 30 && !(a = P.collect().accounts).length; i++) await new Promise((r) => window.setTimeout(r, 100));
      if (a.length) this.v.account = this.usual = a[0].path; super.open();
    };
    m.open();
  }
  onOpen() { this.guess = { category: !this.v.category, account: !this.given }; this.titleEl.setText('Add transaction'); this.kinds = !['Expense', 'Income'].includes(this.v.type); this.modalEl.addClass('hq-modal'); this.modalEl.addClass('hq-modal-txn'); this.scope.register(['Mod'], 'Enter', (e) => { e.preventDefault(); if (!this.saving) this.save(false); return false; }); this.draw(); }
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
    // A category that does not belong to this type would be saved without being seen, so it goes when the type changes
    const kind = v.type === 'Income' ? 'Income' : v.type === 'Expense' || v.type === 'Refund' ? 'Expense' : null;
    // A refund lowers spending, which a balance adjustment never does. One already saved that way keeps its category in view.
    const own = this.rec && this.rec.fm.type === 'Refund' ? first(this.rec.fm.category) : null;
    const cats = kind ? R.categories.filter((k) => k.fm.kind === kind || (k.fm.kind === 'Adjustment' && (v.type !== 'Refund' || k.path === own))) : R.categories;
    if (v.category && !cats.some((k) => k.path === v.category)) { v.category = null; this.guess.category = true; }
    this.at = {}; const drops = {};
    // The order you think of it in: how much, on what, from where. The date is today unless you say otherwise, so it comes last.
    new Setting(c).setName(amountLabel('Amount')).addText((x) => { this.at.amount = x.inputEl; x.inputEl.type = 'number'; x.inputEl.step = '0.01'; x.setValue(String(v.amount)).onChange((s) => (v.amount = s)); window.setTimeout(() => x.inputEl.focus(), 30); });
    new Setting(c).setName('Description').addText((x) => { this.at.description = x.inputEl; this.suggest(c, x.inputEl, R); x.setValue(v.description).onChange((s) => { v.description = s; this.recall(R, cats, drops); }); });
    const pick = (name, key, list, label) => new Setting(c).setName(name).addDropdown((dd) => { this.at[key] = dd.selectEl; drops[key] = dd; dd.addOption('', 'Choose'); for (const [r, l] of list) dd.addOption(r.path, l); dd.setValue(v[key] || '').onChange((s) => { v[key] = s || null; this.guess[key] = false; }); });
    const accts = options(R.accounts, 'account');
    if (v.type === 'Savings Deposit' || v.type === 'Savings Withdrawal') pick('Savings goal', 'savings_goal', options(R.goals.filter((g) => g.fm.goal), 'goal'));
    const adding = !!kind && v.newCat !== undefined; // one or the other, never both
    if (kind && !adding) pick('Category', 'category', options(cats, 'category'));
    if (kind) { // the right category may not exist yet
      if (!adding) c.createEl('button', { cls: 'hq-link-btn hq-new-cat', text: 'New category' }).addEventListener('click', () => { v.newCat = ''; v.category = null; this.draw(); });
      else { new Setting(c).setName('New category').setDesc('Saved with this transaction').addText((x) => { this.at.category = x.inputEl; x.setPlaceholder('e.g. Phone').setValue(v.newCat).onChange((t) => (v.newCat = t)); window.setTimeout(() => x.inputEl.focus(), 60); });
        c.createEl('button', { cls: 'hq-link-btn hq-new-cat', text: 'Choose an existing one' }).addEventListener('click', () => { delete v.newCat; this.draw(); }); }
    }
    pick(v.type === 'Transfer' ? 'From account' : 'Account', 'account', accts);
    if (v.type === 'Transfer') pick('To account', 'to_account', accts);
    new Setting(c).setName('Date').addText((x) => { this.at.date = x.inputEl; x.inputEl.type = 'date'; x.setValue(v.date).onChange((s) => (v.date = s)); });
    const more = c.createEl('details', { cls: 'hq-form-sec' }); more.createEl('summary', { text: kind ? 'Notes' : 'Notes and category' }); more.open = !!v.notes || (!kind && !!v.category);
    if (!kind) new Setting(more).setName('Category').setDesc('Optional').addDropdown((dd) => { dd.addOption('', 'None'); for (const [r, l] of options(cats, 'category')) dd.addOption(r.path, l); dd.setValue(v.category || '').onChange((s) => (v.category = s || null)); });
    new Setting(more).setName('Notes').addText((x) => x.setValue(v.notes).onChange((s) => (v.notes = s)));
    labelFields(c);
    const foot = c.createDiv({ cls: 'hq-form-foot' }); formMsg(this, foot);
    foot.createSpan({ cls: 'hq-faint hq-kbd', text: SAVE_KEYS });
    const save = foot.createEl('button', { text: 'Save transaction', cls: 'mod-cta' }); save.addEventListener('click', () => this.save(false));
    const again = foot.createEl('button', { text: 'Save and add another' }); again.addEventListener('click', () => this.save(true));
    this.enterMoves(c);
  }
  // Names used before, so a usual one takes two letters instead of ten
  suggest(c, input, R) {
    if (this.rec || !input.setAttribute) return;
    const seen = new Map(); for (const t of R.transactions.slice().sort((a, b) => String(b.fm.date || '').localeCompare(String(a.fm.date || '')))) { const n = String(t.fm.description || '').trim(); if (n && t.fm.type === this.v.type && !seen.has(n.toLowerCase())) seen.set(n.toLowerCase(), n); if (seen.size >= 60) break; }
    if (!seen.size) return;
    const id = 'hq-desc-' + Math.random().toString(36).slice(2), l = c.createEl('datalist', { attr: { id } }); for (const n of seen.values()) l.createEl('option', { value: n });
    input.setAttribute('list', id); input.setAttribute('autocomplete', 'off');
  }
  // The same description as before: fill in the category and account it had. Only fields nobody has chosen by hand,
  // always in view before saving, and taken out again if the description changes to something else.
  recall(R, cats, drops) {
    const v = this.v, name = v.description.trim().toLowerCase(); if (this.rec || !['Expense', 'Income', 'Refund'].includes(v.type) || v.newCat !== undefined) return;
    const was = name ? R.transactions.filter((t) => t.fm.type === v.type && String(t.fm.description || '').trim().toLowerCase() === name).sort((a, b) => String(b.fm.date || '').localeCompare(String(a.fm.date || '')))[0] : null;
    const put = (key, to) => { if (!this.guess[key] || v[key] === to) return; v[key] = to; if (drops[key]) drops[key].setValue(to || ''); };
    const cat = was && first(was.fm.category), acct = was && first(was.fm.account);
    put('category', cat && cats.some((k) => k.path === cat) ? cat : cats.some((k) => k.path === this.kept) ? this.kept : null);
    put('account', acct && R.accounts.some((a) => a.path === acct) ? acct : this.usual && R.accounts.some((a) => a.path === this.usual) ? this.usual : null);
  }
  // Enter goes to the next thing missing, or to Save. It never saves by itself, so picking a suggested name is safe.
  enterMoves(c) {
    if (!c.addEventListener || this.enterOn) return; this.enterOn = true;
    c.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.metaKey || e.ctrlKey || e.isComposing || !e.target.matches('input:not([type=checkbox])')) return;
      e.preventDefault(); if (e.target === this.at.amount && Number(this.v.amount) > 0 && !this.v.description.trim()) { this.at.description.focus(); return; }
      const p = this.problem(this.plugin.records), to = p && this.at[p[0]];
      if (to && to !== e.target) to.focus(); else if (p) this.refuse(p); else { const b = c.querySelector('.hq-form-foot .mod-cta'); if (b) b.focus(); }
    });
  }
  // The first thing still wrong: [field, what to do], or null
  problem(R) {
    const v = this.v, goal = v.type.startsWith('Savings');
    if (!(Number(v.amount) > 0)) return ['amount', 'Enter an amount greater than zero.'];
    if (goal && !v.savings_goal) return ['savings_goal', 'Choose a savings goal.'];
    if (['Expense', 'Income', 'Refund'].includes(v.type) && !this.cat().length) return ['category', v.newCat !== undefined ? 'Name the new category.' : 'Choose a category.'];
    if (v.type === 'Refund' && !v.category && R.categories.some((k) => k.fm.kind === 'Adjustment' && String(k.fm.category || '').toLowerCase() === v.newCat.trim().toLowerCase())) return ['category', 'That name is a balance adjustment. Choose a spending category.'];
    if (!v.account) return ['account', v.type === 'Transfer' ? 'Choose the account it leaves.' : 'Choose an account.'];
    if (v.type === 'Transfer' && !v.to_account) return ['to_account', 'Choose the account it goes to.'];
    if (v.type === 'Transfer' && v.to_account === v.account) return ['to_account', 'From and To are the same account.'];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.date || '')) return ['date', 'Pick a date.'];
    // An entry already saved can still be corrected, as long as it does not take out more than it did
    const was = this.rec && this.rec.fm, same = was && was.type === v.type && first(was.savings_goal) === v.savings_goal && Number(v.amount) <= Number(was.amount);
    if (v.type === 'Savings Withdrawal' && !same) {
      const has = R.transactions.filter((t) => first(t.fm.savings_goal) === v.savings_goal && !(this.rec && t.path === this.rec.path)).map(HQCore.txnDerived).reduce((a, x) => a + x.savingsNet, 0);
      if (Number(v.amount) > has + 0.004) return ['amount', `Only ${money(Math.max(0, has))} is in this goal.`];
    }
    // Money already taken out of a goal needs the deposits it came from, so an edit cannot leave the goal below zero
    const g = was && first(was.savings_goal);
    if (g) {
      const net = (l) => l.map(HQCore.txnDerived).reduce((a, x) => a + x.savingsNet, 0), all = R.transactions.filter((t) => first(t.fm.savings_goal) === g);
      const rest = net(all.filter((t) => t.path !== this.rec.path)), stays = goal && v.savings_goal === g, left = rest + (stays ? (v.type === 'Savings Deposit' ? 1 : -1) * Number(v.amount) : 0);
      if (left < -0.004 && left < net(all) - 0.004) return stays ? ['amount', `This goal has had ${money(-rest)} more taken out than its other deposits cover, so enter at least ${money(-rest)}.`] : [goal ? 'savings_goal' : 'amount', `This deposit has to stay in its goal: ${money(-rest)} of it was already taken out.`];
    }
    return null;
  }
  refuse([key, text]) {
    this.msg.setText(text); for (const x of Object.values(this.at || {})) if (x && x.removeAttribute) x.removeAttribute('aria-invalid');
    const x = this.at && this.at[key]; if (x && x.setAttribute) { x.setAttribute('aria-invalid', 'true'); x.focus(); }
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
    try { await this._save(again); } catch (e) { console.error(e); if (this.msg) this.msg.setText('Could not save: ' + e.message); } finally { this.saving = false; }
  }
  async _save(again) {
    const v = this.v, R = this.plugin.collect(), bad = this.problem(R);
    if (bad) { this.refuse(bad); return; }
    // Only what this type uses: a goal or second account picked before the type changed is not saved
    if (v.type !== 'Transfer') v.to_account = null; if (!v.type.startsWith('Savings')) v.savings_goal = null;
    const fm = { date: v.date, type: v.type, amount: v.amount === '' ? null : Number(v.amount), account: v.account ? [v.account] : [], to_account: v.to_account ? [v.to_account] : [], category: this.cat(), savings_goal: v.savings_goal ? [v.savings_goal] : [] };
    const chk = HQCore.txnDerived({ fm }).fix;
    if (chk !== 'OK') { this.msg.setText(chk); return; }
    await this.makeCat(R);
    const find = (list, p) => list.find((r) => r.path === p);
    const L = (list, p, key) => { const r = p && find(list, p); return r ? this.plugin.linkTo(r, r.fm[key] || r.path.split('/').pop().replace(/\.md$/, '')) : null; };
    const desc = v.description.trim() || v.type;
    const f = await this.plugin.createRecord(DB.transactions, `${v.date} ${desc}`, [
      ['description', desc], ['date', v.date], ['type', v.type], ['amount', fm.amount],
      ['category', L(R.categories, v.category, 'category')], ['account', L(R.accounts, v.account, 'account')],
      ['to_account', L(R.accounts, v.to_account, 'account')], ['savings_goal', L(R.goals, v.savings_goal, 'goal')], ['notes', v.notes.trim() || null],
    ]);
    // A bill has its own account; paying one says nothing about where the next expense comes from
    if (v.account && !this.bill) store.set('last-account', v.account);
    toast(`Logged ${desc}, ${money(fm.amount)}.${v.type === 'Expense' ? limitLeft(this.plugin, v.category, fm.amount, v.date) : ''}`, async () => {
      if (this.plugin.app.vault.getAbstractFileByPath(f.path) !== f) throw new Error('that note is no longer there');
      await trash(this.plugin, [f.path]);
    });
    // A category chosen by hand is kept for the next one, until its description is one you have used before
    if (again) { if (!this.guess.category) this.kept = v.category; else if (v.category !== this.kept) this.kept = null; this.guess.category = true; this.v = Object.assign({}, v, { amount: '', description: '', notes: '', category: this.kept || null }); this.usual = v.account; this.draw(); } else this.close();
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
    del.addEventListener('click', () => { if (askDeleteTxn(this.plugin, this.rec)) this.close(); });
    foot.createSpan({ cls: 'hq-faint hq-kbd', text: SAVE_KEYS });
    foot.createEl('button', { text: 'Log again' , attr: { title: 'The same transaction, dated today' } }).addEventListener('click', () => { this.close(); copyTxn(this.plugin, this.rec); });
    foot.createEl('button', { text: 'Save changes', cls: 'mod-cta' }).addEventListener('click', () => this.save(false));
  }
  async _save() {
    const v = this.v, R = this.plugin.collect();
    const fm = { date: v.date, type: v.type, amount: v.amount === '' ? null : Number(v.amount), account: v.account ? [v.account] : [], to_account: v.type === 'Transfer' && v.to_account ? [v.to_account] : [], category: this.cat(), savings_goal: v.type.startsWith('Savings') && v.savings_goal ? [v.savings_goal] : [] };
    const bad = this.problem(R); if (bad) { this.refuse(bad); return; }
    const chk = HQCore.txnDerived({ fm }).fix; if (chk !== 'OK') { this.msg.setText(chk); return; }
    await this.makeCat(R);
    const L = (list, p, key) => { const r = p && list.find((x) => x.path === p); return r ? lk(r.path, r.fm[key] || baseName(r.path)) : null; };
    await saveForm(this.plugin, this.rec, {
      description: v.description.trim() || v.type, date: v.date, type: v.type, amount: fm.amount,
      category: L(R.categories, v.category, 'category'), account: L(R.accounts, v.account, 'account'),
      to_account: v.type === 'Transfer' ? L(R.accounts, v.to_account, 'account') : null, savings_goal: v.type.startsWith('Savings') ? L(R.goals, v.savings_goal, 'goal') : null, notes: v.notes.trim() || null,
    });
    new Notice(`Saved ${v.description.trim() || v.type}, ${money(fm.amount)}`); this.close();
  }
}

const TXN_FILTERS = [['All', null, 'All types'], ['Spending', ['Expense']], ['Income', ['Income', 'Refund'], 'Income and refunds'], ['Transfers', ['Transfer']], ['Savings', ['Savings Deposit', 'Savings Withdrawal']]];
RENDER['txn-history'] = function (el, plugin, res) {
  const R = plugin.records, F = res.fields, today = HQCore.parseDate(todayStr());
  const st = plugin.txnState || (plugin.txnState = { q: '', filter: 'All', account: '', category: '', month: '', limit: 60 });
  const all = R.transactions.slice().sort((a, b) => String(b.fm.date || '').localeCompare(String(a.fm.date || '')) || b.path.localeCompare(a.path));
  if (!all.length) { emptyState(el, R.accounts.length ? 'No transactions yet. Log the first one.' : 'No accounts yet. Add an account first, then log transactions from it.', R.accounts.length ? ['Add transaction', () => new TransactionModal(plugin).open()] : ['Add account', () => new AccountModal(plugin).open()]); return; }
  // A filter for something since deleted would hide everything without saying why
  if (st.account && !R.accounts.some((a) => a.path === st.account)) st.account = ''; if (st.category && !R.categories.some((c) => c.path === st.category)) st.category = '';
  const mkey = (t) => { const m = String(t.fm.date || '').slice(0, 7); return /^\d{4}-\d{2}$/.test(m) ? m : ''; };
  const mname = (m) => fmtDate(HQCore.parseDate(m + '-01'), { month: 'long', year: 'numeric' });
  // Search, then three choices. On a phone the choices wait behind one Filter button.
  const bar = el.createDiv({ cls: 'hq-txn-bar' + (st.open ? ' is-open' : '') });
  const sw = bar.createDiv({ cls: 'hq-search' }); const si = sw.createSpan({ cls: 'hq-search-icon' }); setIcon(si, 'search');
  const q = sw.createEl('input', { type: 'search', attr: { placeholder: 'Search by name, amount or date', 'aria-label': 'Search transactions', 'data-hq-key': 'txn-q' } }); q.value = st.q;
  const fb = bar.createEl('button', { cls: 'hq-textbtn hq-filter-btn', attr: { 'aria-expanded': String(!!st.open) } });
  fb.addEventListener('click', () => { st.open = !st.open; bar.toggleClass('is-open', st.open); fb.setAttr('aria-expanded', String(st.open)); });
  const picks = bar.createDiv({ cls: 'hq-filters' });
  const pick = (label, key, list) => {
    const s = picks.createEl('select', { cls: 'dropdown', attr: { 'aria-label': label } });
    for (const [v, l] of list) s.createEl('option', { value: v, text: l });
    s.value = st[key] || ''; s.addEventListener('change', () => { st[key] = s.value; st.drill = false; st.limit = 60; draw(); }); return s;
  };
  const inputs = [pick('Type', 'filter', TXN_FILTERS.map((x) => [x[0], x[2] || x[0]])), pick('Category', 'category', [['', 'All categories'], ...options(R.categories, 'category').map(([r, l]) => [r.path, l])]), pick('Account', 'account', [['', 'All accounts'], ...options(R.accounts, 'account').map(([r, l]) => [r.path, l])]),
    pick('Month', 'month', [['', 'All months'], ...[...new Set([st.month, ...all.map(mkey)].filter(Boolean))].sort().reverse().map((m) => [m, mname(m)])])];
  const sum = el.createDiv({ cls: 'hq-txn-sum2' }), listEl = el.createDiv({ cls: 'hq-ledger2 hq-txn-list2' }), foot = el.createDiv({ cls: 'hq-txn-foot' });
  // The same sums as Overview and Reports: a refund lowers spending, and balance corrections are neither
  const flows = (rows) => { let inn = 0, out = 0; for (const x of rows.map(HQCore.txnDerived)) { inn += x.income; out += x.expense - x.refund; } return [Math.abs(inn) > 0.004 ? `${money(inn)} in` : null, out > 0.004 ? `${money(out)} out` : out < -0.004 ? `${money(-out)} refunded` : null]; };
  // What each row can be found by: every word on it, the amount with or without its commas, and the date as written
  const plain = (s) => String(s).toLowerCase().replace(/(\d),(?=\d{3})/g, '$1').replace(/[^\p{L}\p{N}./-]+/gu, ' ').trim();
  const words = (t) => { const raw = (plugin.app.metadataCache.getFileCache(t.file) || {}).frontmatter || {}, d = t.fm.date && HQCore.parseDate(t.fm.date), a = Number(raw.amount) || 0; return plain([raw.description, raw.notes, raw.type, ...['category', 'account', 'to_account', 'savings_goal'].map((k) => linkedName(plugin, t, k)), raw.amount, a.toFixed(2), t.fm.date, d ? fmtDate(d, { month: 'long', day: 'numeric', year: 'numeric', weekday: 'long' }) : ''].join(' ')); };

  const draw = () => {
    const types = (TXN_FILTERS.find((x) => x[0] === st.filter) || [])[1], needle = plain(st.q).split(' ').filter(Boolean);
    const n = (st.filter !== 'All') + !!st.account + !!st.category + !!st.month, on = n > 0 || needle.length > 0;
    fb.setText(n ? `Filter (${n})` : 'Filter');
    const rows = all.filter((t) => {
      if (types && !types.includes(t.fm.type)) return false;
      if (st.account && first(t.fm.account) !== st.account && first(t.fm.to_account) !== st.account) return false;
      if (st.category && first(t.fm.category) !== st.category) return false;
      if (st.month && !String(t.fm.date || '').startsWith(st.month)) return false;
      if (needle.length) { const hay = words(t); if (!needle.every((w) => hay.includes(w))) return false; }
      return true;
    });
    // Say what was found only while something is being looked for; each month carries its own totals
    sum.empty(); sum.toggleClass('is-on', on);
    if (on) {
      lede(sum, [plural(rows.length, 'transaction'), ...flows(rows)]);
      const c = sum.createEl('button', { cls: 'hq-link-btn', text: 'Show all' });
      c.addEventListener('click', () => { Object.assign(st, { q: '', filter: 'All', account: '', category: '', month: '', limit: 60, drill: false }); q.value = ''; inputs.forEach((x, i) => (x.value = i ? '' : 'All')); draw(); q.focus(); });
    }
    listEl.empty(); foot.empty();
    if (!rows.length) { listEl.createDiv({ cls: 'hq-quiet', text: needle.length ? 'No transactions match. Try fewer words, or show all.' : 'No transactions here.' }); return; }
    const row = (box, t, o) => ledgerRow(plugin, res, box, t, today, o);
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
        head(sec, m ? mname(m) : 'No date', { note: f.filter(Boolean).join(', ') });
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
const showTxnsFor = (plugin, acctPath) => showTxns(plugin, { account: acctPath });
// Transactions, narrowed to an account, a category or a month. The filters show there, with a way to clear them,
// and are gone the next time you come to Transactions some other way.
function showTxns(plugin, want) {
  plugin.txnState = Object.assign({ q: '', filter: 'All', account: '', category: '', month: '', limit: 60, drill: true, fresh: true }, want);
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
  constructor(plugin, v, title) { super(plugin); Object.assign(this.v, v); this.title = title; this.given = !!v.account; }
  onOpen() { super.onOpen(); if (this.title) this.titleEl.setText(this.title); }
}
// The same transaction again, dated today, to look over before saving
function copyTxn(plugin, t) {
  new PrefilledTxnModal(plugin, { type: t.fm.type || 'Expense', amount: blank(t.fm.amount) ? '' : String(t.fm.amount), description: t.fm.description || '', account: first(t.fm.account), to_account: first(t.fm.to_account), category: first(t.fm.category), savings_goal: first(t.fm.savings_goal), notes: '' }, 'Log again').open();
}
// Deleting a deposit whose money was already taken out would leave the goal below zero
function goalShort(plugin, t) {
  const g = first(t.fm.savings_goal); if (!g || !plugin.records.goals.some((x) => x.path === g)) return null;
  const net = (l) => l.map(HQCore.txnDerived).reduce((a, x) => a + x.savingsNet, 0), all = plugin.records.transactions.filter((x) => first(x.fm.savings_goal) === g), left = net(all.filter((x) => x.path !== t.path));
  return left < -0.004 && left < net(all) - 0.004 ? { name: linkedName(plugin, t, 'savings_goal') || 'its goal', by: -left } : null;
}
function askDeleteTxn(plugin, t) {
  const s = goalShort(plugin, t), what = t.fm.description || 'transaction';
  if (s) { new Notice(`${what} has to stay for now: ${money(s.by)} of it was already taken out of ${s.name}. Delete or lower that withdrawal first.`, 9000); return false; }
  new ConfirmModal(plugin, { title: 'Delete this transaction?', danger: true, confirm: 'Delete', body: `${t.fm.type || ''} ${fmtMoney(Number(t.fm.amount) || 0)} on ${t.fm.date || 'no date'}: ${t.fm.description || ''}. Balances recalculate without it.`, note: 'Recoverable from the trash', run: async () => { await trash(plugin, [t.path]); toast(`Deleted ${what}; balances recalculated`); } }).open();
  return true;
}
function txnMenu(plugin, t, m) {
  menuItem(m, 'Edit…', 'pencil', () => new TxnEditModal(plugin, t).open());
  menuItem(m, 'Log again today…', 'copy', () => copyTxn(plugin, t));
  menuItem(m, 'Open note', 'file-text', () => plugin.open(t.path));
  m.addSeparator();
  menuItem(m, 'Delete…', 'trash-2', () => askDeleteTxn(plugin, t), { warning: true });
}

// ---------- bills ----------
const FREQS = ['Weekly', 'Every 2 weeks', 'Monthly', 'Every 3 months', 'Every 6 months', 'Yearly', 'One-time'];
const billName = (b) => b.fm.bill || b.fm.title || baseName(b.path);
// "Phone" is paid by "Phone" and "Phone, December". "Phone case" is not a payment when it sits in another category,
// and "Phonebook" never is.
function isPayment(t, b, name) {
  const d = String(t.fm.description || '').trim().toLowerCase(); if (!name || !d.startsWith(name)) return false;
  const rest = d.slice(name.length); if (!rest) return true;
  if (/^[\p{L}\p{N}]/u.test(rest)) return false;
  const want = first(b.fm.budget_category), got = first(t.fm.category);
  return !want || !got || want === got;
}
// "Apple Music" pays the bill of that name, not the one called "Apple"
const closer = (plugin, t, b, name) => plugin.records.bills.some((o) => { const n = billName(o).trim().toLowerCase(); return o.path !== b.path && n.length > name.length && n.startsWith(name) && isPayment(t, o, n); });
// Paid this cycle = a complete Expense with the bill's name dated after the previous due date, up to the next one.
// Read from transactions (the source of truth); nothing is stored on the bill.
const billPays = (plugin, b) => { const name = billName(b).trim().toLowerCase(); return plugin.records.transactions.filter((t) => t.fm.type === 'Expense' && t.fm.date && isPayment(t, b, name) && !closer(plugin, t, b, name) && HQCore.txnDerived(t).fix === 'OK'); };
// Whether each payment covers the bill, give or take a small change in price
const fullPays = (b, pays) => pays.map((t) => blank(b.fm.amount) || Number(t.fm.amount) >= Number(b.fm.amount) * 0.9);
// The due date a repeating bill has just missed, or null
const billMissed = (plugin, b) => (b.fm.active === true ? HQCore.missedDue(b.fm.first_due, b.fm.frequency, billPays(plugin, b).map((t) => t.fm.date), new Date(), fullPays(b, billPays(plugin, b))) : null);
function billPayment(plugin, res, b) {
  const nd = (res.fields.get(b.path) || {}).next_due; if (!nd) return null;
  const next = HQCore.parseDate(nd), f = b.fm.frequency;
  const pays = billPays(plugin, b), repeats = FREQS.includes(f) && f !== 'One-time';
  const dues = repeats ? HQCore.paymentDues(b.fm.first_due, f, pays.map((t) => t.fm.date), fullPays(b, pays)) : [];
  // A one-time bill has no next cycle, so paying it late still pays it. Long before it was due, it was another bill of that name.
  const from = new Date(next.getFullYear(), next.getMonth(), next.getDate() - 60);
  const hits = pays
    .filter((t, i) => { const d = HQCore.parseDate(t.fm.date); return d && (d <= next || f === 'One-time') && (repeats ? dues[i] === nd : d >= from); })
    .sort((a, c) => String(c.fm.date).localeCompare(String(a.fm.date)));
  return hits[0] || null;
}
function payBill(plugin, b) {
  const f = new PrefilledTxnModal(plugin, { type: 'Expense', amount: blank(b.fm.amount) ? '' : String(b.fm.amount), description: billName(b), account: first(b.fm.pay_from) || null, category: first(b.fm.budget_category) || null, date: todayStr(), notes: '' }, `Log payment: ${billName(b)}`);
  f.bill = true; f.open();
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
      await saveForm(P, this.rec, patch);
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
const overdueText = (n) => `${plural(n, 'day')} overdue`;
// A bill's state in words: paid, due, overdue, paused
function billState(plugin, res, b, today) {
  const f = res.fields.get(b.path) || {};
  if (b.fm.active !== true) return { text: 'Paused', cls: 'is-paused' };
  const missed = HQCore.parseDate(billMissed(plugin, b));
  if (missed) return { text: overdueText(Math.round((today - missed) / DAY_MS)), cls: 'is-late', due: missed, missed };
  const paid = billPayment(plugin, res, b);
  if (paid) return { text: `Paid ${shortDate(HQCore.parseDate(paid.fm.date), today, { plain: true })}`, cls: 'is-paid', paid };
  if (!f.next_due) return { text: 'No due date', cls: 'is-none' };
  const d = HQCore.parseDate(f.next_due), n = Math.round((d - today) / DAY_MS);
  return { text: n < 0 ? overdueText(-n) : n === 0 ? 'Due today' : n === 1 ? 'Due tomorrow' : `Due ${shortDate(d, today, { plain: true })}`, cls: n < 0 ? 'is-late' : n <= 1 ? 'is-soon' : '', due: d };
}

RENDER.bills = function (el, plugin, res) {
  const R = plugin.records, F = res.fields, today = HQCore.parseDate(todayStr());
  if (!R.bills.length) { emptyState(el, 'No bills yet. Add the ones that repeat: rent, a phone plan, subscriptions. Marking one paid logs a normal expense.', ['Add bill', () => new BillModal(plugin).open()]); return; }
  // What is owed first: a missed due date counts from that date, not from the next one
  const state = new Map(R.bills.map((b) => [b, billState(plugin, res, b, today)])), due = (b) => { const s = state.get(b); return s.due ? HQCore.ymd(s.due) : String((F.get(b.path) || {}).next_due || '9999'); };
  const bills = R.bills.slice().sort((a, b) => (a.fm.active !== true) - (b.fm.active !== true) || due(a).localeCompare(due(b)));
  const monthly = R.bills.reduce((s, b) => s + (Number((F.get(b.path) || {}).monthly_equivalent) || 0), 0);
  const total = (l) => money(l.reduce((s, b) => s + (Number(b.fm.amount) || 0), 0)), open = bills.filter((b) => state.get(b).due), late = open.filter((b) => state.get(b).due < today), soon = open.filter((b) => state.get(b).due >= today && daysTo(state.get(b).due, today) <= 7);
  const ans = answerBox(el); bigFigure(ans, money(monthly), 'a month', `${plural(bills.filter((b) => b.fm.active === true).length, 'active bill')}. ${soon.length ? `${total(soon)} due in the next 7 days.` : `Nothing ${late.length ? 'else ' : ''}due in the next 7 days.`}`);
  if (late.length) ans.createDiv({ cls: 'hq-cap hq-bad', text: `${total(late)} overdue.` });
  const list = el.createDiv({ cls: 'hq-mlist is-bills' });
  for (const b of bills) {
    const st = state.get(b), name = billName(b), r = moneyRow(list, st.cls);
    rowName(r.main, name, 'Edit bill', () => new BillModal(plugin, b).open(), [b.fm.frequency, linkedName(plugin, b, 'pay_from')].filter(Boolean).join(', from '));
    r.note.setText(st.text); r.amt.setText(money(Number(b.fm.amount) || 0));
    if (b.fm.active === true && !st.paid) payButton(plugin, r.acts, b);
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
    if (this.rec) { await saveForm(P, this.rec, patch); toast(`Saved ${name}`); this.close(); return; }
    if (P.records.goals.some((g) => String(g.fm.goal || '').toLowerCase() === name.toLowerCase())) { this.msg.setText(`There is already a goal called ${name}.`); return; }
    await P.createRecord(DB.goals, name, Object.entries(patch)); toast(`Added ${name}`); this.close();
  }
}
function deleteGoal(P, g) {
  const used = P.records.transactions.filter((t) => first(t.fm.savings_goal) === g.path);
  if (used.length) { new ConfirmModal(P, { title: `${g.fm.goal || baseName(g.path)} has ${used.length} savings ${used.length === 1 ? 'transaction' : 'transactions'}`, body: ['Deleting it would leave those transactions pointing at nothing, and the money set aside would no longer add up. To delete the goal, delete those transactions first. Otherwise keep it.'], confirm: 'OK', run: async () => {} }).open(); return; }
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
  bigFigure(answerBox(el), money(goals.reduce((s, g) => s + (of(g).current_saved || 0), 0)), 'set aside', 'It is still in your accounts, but kept out of what you can spend.');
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
