
// =====================================================================
// Everyday actions from the interface: row menus, a date picker, bills,
// savings goals and quiet feedback. Every action writes the same input
// properties the forms write; nothing here keeps state of its own.
// =====================================================================

// ---------- feedback: a short notice, with Undo when the change can be reversed ----------
function toast(msg, undo) {
  const frag = createFragment((f) => {
    f.createSpan({ text: msg });
    if (undo) {
      const b = f.createEl('button', { cls: 'hq-toast-undo', text: 'Undo' });
      b.addEventListener('click', async (e) => { e.stopPropagation(); b.disabled = true; try { await undo(); n.hide(); new Notice('Undone', 1500); } catch (err) { new Notice('Could not undo: ' + err.message); } });
    }
  });
  const n = new Notice(frag, undo ? 8000 : 2500);
  if (n.noticeEl) { n.noticeEl.setAttr('role', 'status'); n.noticeEl.setAttr('aria-live', 'polite'); }
  for (const x of [n.noticeEl, n.containerEl]) if (x && x.addClass) x.addClass('hq-toast');
  return n;
}
// Set input properties and say so; Undo restores the previous values
async function setFmUndoable(plugin, path, patch, msg) {
  const before = {}; const rec = Object.values(plugin.records).flat().find((r) => r.path === path);
  const raw = rec ? (plugin.app.metadataCache.getFileCache(rec.file) || {}).frontmatter || {} : {};
  for (const k of Object.keys(patch)) before[k] = raw[k] === undefined ? null : raw[k];
  try { await setFm(plugin, path, patch); } catch (e) { new Notice('Could not save: ' + e.message); return; }
  if (msg) toast(msg, () => setFm(plugin, path, before));
}
function menuItem(m, title, icon, fn, o = {}) {
  m.addItem((i) => { i.setTitle(title).setIcon(icon).onClick(fn); if (o.checked !== undefined && i.setChecked) i.setChecked(o.checked); if (o.warning && i.setWarning) i.setWarning(true); if (o.disabled && i.setDisabled) i.setDisabled(true); });
}
// Click opens the in-app editor; Cmd/Ctrl-click or middle-click still opens the note
function editLink(plugin, el, path, edit) {
  el.addClass('hq-clickable');
  el.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); if (e.metaKey || e.ctrlKey) plugin.app.workspace.openLinkText(path, '', true); else edit(); });
  el.addEventListener('auxclick', (e) => { if (e.button === 1) { e.preventDefault(); plugin.app.workspace.openLinkText(path, '', true); } });
}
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
// A "⋯" button that opens a menu; the row also opens it on right-click
function moreButton(parent, label, build) {
  const b = parent.createEl('button', { cls: 'hq-icon-btn hq-more-btn', attr: { 'aria-label': label, title: label, 'aria-haspopup': 'menu' } });
  setIcon(b, 'more-horizontal');
  b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); const m = new Menu(); build(m); const r = b.getBoundingClientRect(); m.showAtPosition({ x: r.right - 4, y: r.bottom + 4 }); });
  return b;
}
function rowMenu(row, build) {
  // Touch: a long press opens the same menu (iOS never sends contextmenu)
  let lp = null;
  row.addEventListener('touchstart', (e) => { if (e.target.closest('button, input, textarea, select')) return; const t = e.touches[0]; lp = window.setTimeout(() => { lp = null; row.addEventListener('click', (c) => { c.preventDefault(); c.stopPropagation(); }, { capture: true, once: true }); const m = new Menu(); build(m); m.showAtPosition({ x: t.clientX, y: t.clientY }); }, 550); }, { passive: true });
  for (const ev of ['touchend', 'touchmove', 'touchcancel']) row.addEventListener(ev, () => { if (lp) { window.clearTimeout(lp); lp = null; } }, { passive: true });
  row.addEventListener('contextmenu', (e) => { if (e.target.closest('input, textarea, select')) return; e.preventDefault(); e.stopPropagation(); const m = new Menu(); build(m); m.showAtMouseEvent(e); });
}

// ---------- date picker: a small modal with the common choices one click away ----------
class DateModal extends Modal {
  constructor(plugin, o) { super(plugin.app); this.plugin = plugin; this.o = o; }
  onOpen() {
    const o = this.o, c = this.contentEl;
    this.titleEl.setText(o.title || 'Change date'); this.modalEl.addClass('hq-modal'); this.modalEl.addClass('hq-modal-date');
    const today = HQCore.parseDate(todayStr());
    const plus = (n) => HQCore.ymd(new Date(today.getTime() + n * DAY_MS));
    const quick = c.createDiv({ cls: 'hq-date-quick' });
    const pick = (v) => { this.close(); o.onPick(v); };
    // The first day of next week, by the week start chosen in Settings
    const nextWeek = (() => { const d = today.getDay(); return plus(((7 + (CFG.weekStart || 0) - d) % 7) || 7); })();
    const seen = new Set();
    for (const [l, v] of [['Today', todayStr()], ['Tomorrow', plus(1)], [`Next ${fmtDate(HQCore.parseDate(nextWeek), { weekday: 'long' })}`, nextWeek], ['In a week', plus(7)]]) {
      if (seen.has(v)) continue; seen.add(v);
      const b = quick.createEl('button', { cls: 'hq-textbtn hq-date-chip' }); b.createSpan({ text: l });
      b.createSpan({ cls: 'hq-date-sub', text: fmtDate(HQCore.parseDate(v), { weekday: 'short', month: 'short', day: 'numeric' }) });
      b.addEventListener('click', () => pick(v));
    }
    const row = c.createDiv({ cls: 'hq-date-row' });
    const i = row.createEl('input', { type: 'date', cls: 'hq-date-in', attr: { 'aria-label': 'Date' } }); i.value = o.value || '';
    const foot = c.createDiv({ cls: 'hq-form-foot' });
    if (o.allowClear !== false && o.value) foot.createEl('button', { cls: 'hq-danger-link', text: 'Remove date' }).addEventListener('click', () => pick(null));
    foot.createSpan({ cls: 'hq-faint', text: '↵ to save' });
    foot.createEl('button', { text: 'Cancel' }).addEventListener('click', () => this.close());
    const ok = foot.createEl('button', { text: 'Set date', cls: 'mod-cta' });
    const go = () => { if (!/^\d{4}-\d{2}-\d{2}$/.test(i.value)) { i.focus(); return; } pick(i.value); };
    ok.addEventListener('click', go);
    this.scope.register([], 'Enter', (e) => { if (e.target && e.target.tagName === 'BUTTON') return true; e.preventDefault(); go(); return false; });
    window.setTimeout(() => i.focus(), 30);
  }
  onClose() { this.contentEl.empty(); }
}

// ---------- tasks and assessments ----------
const isHigh = (t) => String(t.fm.priority || '').toLowerCase() === 'high';
function changeTaskDate(plugin, t) {
  new DateModal(plugin, { title: `Date for ${t.fm.title || 'this task'}`, value: t.fm.date || '', onPick: (v) => setFmUndoable(plugin, t.path, { date: v }, v ? `Moved to ${fmtDate(HQCore.parseDate(v), { weekday: 'short', month: 'short', day: 'numeric' })}` : 'Date removed') }).open();
}
async function toggleDone(plugin, t) {
  const to = !t.fm.done;
  try { await setTaskDone(plugin, t.path, to); } catch (e) { new Notice('Could not save: ' + e.message); rerender(plugin); return; }
  toast(to ? `Done: ${t.fm.title || 'task'}` : `Reopened: ${t.fm.title || 'task'}`, () => setTaskDone(plugin, t.path, !to));
}
function taskMenu(plugin, t, m, o = {}) {
  const graded = isGradedWork(t), scored = hasScore(t) && Number(t.fm.total_score) > 0;
  menuItem(m, t.fm.done ? 'Reopen' : 'Mark done', t.fm.done ? 'rotate-ccw' : 'check', () => toggleDone(plugin, t));
  menuItem(m, t.fm.date ? 'Change date…' : 'Add a date…', 'calendar', () => changeTaskDate(plugin, t));
  menuItem(m, isHigh(t) ? 'Remove high priority' : 'Mark high priority', 'flag', () => setFmUndoable(plugin, t.path, { priority: isHigh(t) ? null : 'High' }, isHigh(t) ? 'Priority cleared' : 'Marked high priority'));
  m.addSeparator();
  if (graded && !scored && !o.inCourse) menuItem(m, estimateOf(t) ? 'Change estimate on Courses' : 'Estimate on Courses', 'sigma', () => { store.set('view-course', first(t.fm.course)); plugin.open('Academics/Courses.md'); });
  menuItem(m, graded && !scored ? 'Edit or enter score…' : 'Edit…', 'pencil', () => new AssessmentModal(plugin, { rec: t }).open());
  if (!o.inCourse && first(t.fm.course)) menuItem(m, 'Open course', 'graduation-cap', () => { store.set('view-course', first(t.fm.course)); plugin.open('Academics/Courses.md'); });
  menuItem(m, 'Open note', 'file-text', () => plugin.open(t.path));
  m.addSeparator();
  menuItem(m, 'Delete…', 'trash-2', () => deleteAssessments(plugin, [t]), { warning: true });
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

// ---------- calendar: right-click an event that is an HQ task or bill ----------
function calendarMenus(plugin) {
  plugin.registerDomEvent(document, 'contextmenu', (e) => {
    const ev = e.target.closest && e.target.closest('.fc-event[data-event-id]'); if (!ev || !plugin.records || !plugin.result) return;
    let path = null;
    plugin.app.workspace.iterateAllLeaves((leaf) => { const c = leaf.view && leaf.view.fullCalendarView; if (path || !c || typeof c.getEventById !== 'function') return; try { const x = c.getEventById(ev.getAttribute('data-event-id')); const uid = x && x.extendedProps && x.extendedProps.uid; if (uid) path = String(uid); } catch (err) { /* ignore */ } });
    if (!path) return; // not one of ours: Full Calendar's own menu stays
    const t = plugin.records.tasks.find((x) => x.path === path), b = plugin.records.bills.find((x) => x.path === path);
    if (!t && !b) return;
    e.preventDefault(); e.stopPropagation();
    const m = new Menu();
    if (t) taskMenu(plugin, t, m); else billMenu(plugin, plugin.result, b, m);
    m.showAtMouseEvent(e);
  }, { capture: true });
}
