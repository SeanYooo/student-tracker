// =====================================================================
// Home: one live sentence, honest figures,
// the week, then what has no date. Semester-aware through the term clock.
// =====================================================================
// Everything dated in the next 7 days (and anything overdue), shared by the status heading and the list
function homeWeek(plugin, res, today) {
  const R = plugin.records, F = res.fields;
  const end = new Date(today.getTime() + 7 * DAY_MS);
  const items = [];
  for (const x of R.tasks) {
    if (x.fm.done || !x.fm.date || !taskInActiveTerm(plugin, x)) continue; const v = HQCore.parseDate(x.fm.date); if (v > end) continue;
    items.push({ d: v, task: x });
  }
  for (const b of R.bills) { const nd = (F.get(b.path) || {}).next_due; if (!nd || b.fm.active === false) continue; const v = HQCore.parseDate(nd); if (v < today || v > end) continue; items.push({ d: v, bill: b }); }
  for (const p of personalItems(plugin)) { const v = HQCore.parseDate(p.date); if (v <= end) items.push({ d: v, todo: p }); }
  for (const e of externalEvents(plugin, today, end)) items.push({ d: e.date, ev: e });
  return items.sort((a, b) => a.d - b.d);
}
// The heading: what the week asks of you, in one line
function homeStatus(plugin, res) {
  const today = HQCore.parseDate(todayStr());
  const items = homeWeek(plugin, res, today);
  const rel = (d) => { const n = Math.round((d - today) / DAY_MS); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : 'this week'; };
  const work = items.filter((i) => i.task), late = work.filter((i) => i.d < today), due = work.filter((i) => i.d >= today);
  const parts = [];
  if (late.length) parts.push(`${plural(late.length, 'class task')} overdue`);
  if (due.length) { const w = due.every((i) => rel(i.d) === rel(due[0].d)) ? rel(due[0].d) : 'this week'; parts.push(`${plural(due.length, 'class deadline')} ${w}`); }
  else if (!late.length) parts.push('Nothing due in class this week');
  const bills = items.filter((i) => i.bill && !billState(plugin, res, i.bill, today).paid);
  if (bills.length) { const w = bills.every((i) => rel(i.d) === rel(bills[0].d)) ? rel(bills[0].d) : 'this week'; parts.push(`${plural(bills.length, 'bill')} ${w}`); }
  const todos = items.filter((i) => i.todo);
  if (todos.length) parts.push(plural(todos.length, 'to-do'));
  const s = parts.join(', ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}
// Where the term stands: the term, how far through it, and how long is left
function termClock(plugin, today) {
  const rec = activeTermRec(plugin); if (!rec) return null;
  const fm = rec.rec.fm, start = fm.start ? HQCore.parseDate(String(fm.start)) : null, end = fm.end ? HQCore.parseDate(String(fm.end)) : null;
  const out = { code: rec.code, path: rec.path, start, end };
  if (end) out.left = Math.round((end - today) / DAY_MS);
  if (start && today >= start) out.week = Math.floor((today - start) / (7 * DAY_MS)) + 1;
  return out;
}
// Is the term average official, calculated from scores, or a mix of both?
function avgSource(plugin, t) {
  const cs = coursesIn(plugin, t.path).filter((c) => c.fm.status !== 'Withdrawn');
  const off = cs.filter((c) => !blank(c.fm.official_grade)).length;
  return off === 0 ? 'Calculated' : off === cs.length ? 'Official' : 'Partly official';
}
// Open Review items that undercut a figure, by figure
function figureFlags(plugin, res) {
  const out = { avg: [], free: [], budget: [] };
  for (const it of reviewState(plugin, res).shown) if (it.affects && out[it.affects]) out[it.affects].push(it);
  return out;
}
function flagFigure(plugin, w, items) {
  if (!items.length) return;
  const shorts = items.map((x) => x.short || x.title);
  const a = w.createEl('a', { cls: 'hq-f-flag' + (items.some((x) => x.sev === 'error') ? ' is-error' : ''), href: '#', attr: { title: 'This figure may be off until these are fixed. Opens Review.' } });
  a.createSpan({ cls: 'hq-f-flag-dot', attr: { 'aria-hidden': 'true' } });
  a.appendText(shorts.slice(0, 2).join(' · ') + (shorts.length > 2 ? ` · +${shorts.length - 2} more` : ''));
  openLink(plugin, a, 'Review.md');
}

RENDER.home = function (el, plugin, res) {
  const d = res.dashboard, t = activeTerm(plugin, res), R = plugin.records;
  const today = HQCore.parseDate(todayStr());
  el.addClass('hq-home2');
  // A new, empty vault: one way forward instead of a page of zeros
  if (!R.terms.length && !R.courses.length && !R.accounts.length) {
    emptyState(el, 'Nothing here yet. Setup picks your grading system and currency, then creates your first term, course and account.', ['Open setup', () => new SetupModal(plugin).open()]);
    const alt = el.createDiv({ cls: 'hq-setup-alt' }); alt.appendText('Or look around first: ');
    const b = alt.createEl('button', { cls: 'hq-link-btn', text: 'load sample data' }); b.addEventListener('click', () => loadSample(plugin));
    return;
  }
  const clock = termClock(plugin, today);
  const crunch = clock && clock.left !== undefined && clock.left >= 0 && clock.left <= 14;
  if (crunch) el.addClass('is-crunch');

  // Date and term, under the status heading
  const c = el.createDiv({ cls: 'hq-clock' });
  c.createSpan({ text: fmtDate(today, { weekday: 'long', month: 'long', day: 'numeric' }) });
  if (CFG.schoolName) { c.createSpan({ cls: 'hq-sep', text: ' · ' }); c.createSpan({ text: CFG.schoolName }); }
  if (clock) {
    c.createSpan({ cls: 'hq-sep', text: ' · ' });
    const tl = c.createEl('a', { cls: 'hq-clock-term', text: clock.code, href: '#' }); openLink(plugin, tl, clock.path);
    if (clock.week) c.appendText(`, week ${clock.week}`);
    if (clock.left !== undefined) {
      c.createSpan({ cls: 'hq-sep', text: ' · ' });
      c.createSpan({ cls: crunch ? 'hq-clock-left is-crunch' : 'hq-clock-left', text: clock.left > 1 ? `${clock.left} days left in the term` : clock.left === 1 ? 'Last day of term tomorrow' : clock.left === 0 ? 'Last day of term' : 'Term has ended' });
    } else {
      c.createSpan({ cls: 'hq-sep', text: ' · ' });
      const a = c.createEl('a', { cls: 'hq-clock-set', text: 'Set the term’s end date', href: '#', attr: { title: 'Add start and end dates to the term so Home can count down to finals' } });
      openLink(plugin, a, clock.path);
    }
  }

  // Standing: three figures, each a link to its page; open problems that undercut one sit under it
  const flags = figureFlags(plugin, res);
  const s = el.createDiv({ cls: 'hq-figs' });
  const slot = () => s.createDiv({ cls: 'hq-fw' });
  if (t) {
    const w = slot();
    if (t.average === null) figure(w, `Term ${avgName()}`, '–', { sub: 'No graded courses yet', plugin, path: 'Academics/Academics.md' });
    else figure(w, `Term ${avgName()}`, fmtAvg(t.average), { sub: [avgSource(plugin, t), honorsOn() ? t.honors || null : null, honorsOn() && t.next_name ? `${t.gap} to ${t.next_name}` : null].filter(Boolean).join(' · '), plugin, path: 'Academics/Academics.md' });
    flagFigure(plugin, w, flags.avg);
  }
  { const w = slot();
    figure(w, 'Free to spend', money(d.free_to_spend), { tone: d.free_to_spend < 0 ? 'bad' : null, sub: `${money(d.total_position - d.receivables)} in accounts`, plugin, path: 'Finance/Finance Overview.md' });
    flagFigure(plugin, w, flags.free); }
  if (d.budget_limit > 0) { const w = slot();
    figure(w, 'Budget left', d.budget_remaining < 0 ? `${money(-d.budget_remaining)} over` : money(d.budget_remaining), { tone: d.budget_remaining < 0 ? 'bad' : null, sub: `of ${money(d.budget_limit)} this month`, plugin, path: 'Finance/Budget.md' });
    flagFigure(plugin, w, flags.budget); }
  const defs = el.createEl('details', { cls: 'hq-defs' });
  defs.createEl('summary', { text: 'How these are counted' });
  const dl = defs.createEl('dl');
  const def = (k, v) => { dl.createEl('dt', { text: k }); dl.createEl('dd', { text: v }); };
  if (t) def(`Term ${avgName()}`, `Grade points × units, divided by graded units, for ${t.term || 'this term'}. Each course uses its official grade if you have entered one, otherwise the grade calculated from the scores so far.`);
  def('Free to spend', 'Money in your accounts minus what is set aside in savings goals. Money owed to you is not included.');
  if (d.budget_limit > 0) def('Budget left', 'Your monthly category limits added together, minus what you have spent this month. Transfers between your own accounts are not spending.');

  // Urgent money problems not already shown under a figure get one line
  urgentLines(plugin, el, res, null, (x) => !x.affects);

  // The week, overdue first, one line per item
  const wk = el.createEl('section', { cls: 'hq-col-main hq-solo hq-week' });
  head(wk, crunch ? 'This week · end of term' : 'This week', { link: ['Calendar', 'Academics/Calendar.md'], plugin });
  const items = homeWeek(plugin, res, today);
  if (!items.some((i) => i.task)) {
    const open = R.tasks.filter((x) => !x.fm.done && taskInActiveTerm(plugin, x)).length;
    const q = wk.createDiv({ cls: 'hq-quiet hq-week-note' });
    q.appendText('No class deadlines in the next 7 days');
    if (!open && clock) q.appendText(`, and no open work is recorded for ${clock.code}`);
    q.appendText('.');
  }
  let key = null, list = null;
  const group = (k, name, cls) => {
    if (k === key) return; key = k;
    const g = wk.createDiv({ cls: 'hq-day2' + (cls ? ' ' + cls : '') });
    g.createDiv({ cls: 'hq-day2-name', text: name });
    list = g.createDiv({ cls: 'hq-day2-items' });
  };
  for (const it of items) {
    const late = it.d < today;
    group(late ? 'late' : String(it.d.getTime()), late ? 'Overdue' : weekdayDate(it.d, today), late ? 'is-late' : it.d.getTime() === today.getTime() ? 'is-today' : '');
    if (it.task) workRow(plugin, list, it.task, today, { hideComponent: false });
    else if (it.bill) billRow(plugin, res, list, it.bill, today);
    else if (it.todo) todoRow(plugin, list, it.todo);
    else {
      const r = list.createDiv({ cls: 'hq-wr is-event' }); r.createSpan({ cls: 'hq-wr-mark', text: '' }); r.createSpan({ cls: 'hq-wr-when', text: it.ev.time || '' });
      const m = r.createDiv({ cls: 'hq-wr-main' }); m.createSpan({ cls: 'hq-wr-title', text: it.ev.title }); m.createSpan({ cls: 'hq-wr-kind', text: it.ev.cal });
    }
  }
  // Inbox to-dos with no date: shown after the week, hidden when there are none
  const undated = (plugin.personal || []).filter((p) => !p.done && !p.date);
  if (undated.length) {
    group('nodate', 'No date', 'is-nodate');
    for (const p of undated.slice(0, 8)) todoRow(plugin, list, p);
    if (undated.length > 8) { const m = list.createDiv({ cls: 'hq-quiet' }); noteLink(plugin, m, `${undated.length - 8} more in Inbox`, 'Inbox.md'); }
  }

  // Phone: logging money stays one thumb-tap away
  const lb = el.createDiv({ cls: 'hq-logbar' });
  const tb = lb.createEl('button', { cls: 'hq-logbar-task', text: 'Add task' }); tb.addEventListener('click', () => ACTIONS.task[2](plugin));
  const b = lb.createEl('button', { cls: 'hq-logbar-btn mod-cta', attr: { 'aria-label': 'Add expense' } });
  const ic = b.createSpan({ cls: 'hq-logbar-icon' }); setIcon(ic, 'plus'); b.createSpan({ text: 'Add expense' });
  b.addEventListener('click', () => ACTIONS.expense[2](plugin));
};
function billRow(plugin, res, list, b, today) {
  const r = list.createDiv({ cls: 'hq-wr is-bill' });
  r.createSpan({ cls: 'hq-wr-mark', attr: { 'aria-hidden': 'true' } });
  r.createSpan({ cls: 'hq-wr-when', text: '' });
  const m = r.createDiv({ cls: 'hq-wr-main' });
  const a = m.createEl('a', { cls: 'hq-wr-title', text: billName(b), href: '#', attr: { title: 'Edit bill (⌘-click opens the note)' } }); editLink(plugin, a, b.path, () => new BillModal(plugin, b).open());
  m.createSpan({ cls: 'hq-wr-kind', text: 'Bill' });
  const st = billState(plugin, res, b, today), tr = r.createDiv({ cls: 'hq-wr-trail' });
  if (st.paid) { r.addClass('is-paid'); tr.createSpan({ cls: 'hq-wr-comp', text: st.text }); }
  else { const pb = tr.createEl('button', { cls: 'hq-textbtn hq-pay' + (st.cls ? ' ' + st.cls : ''), text: 'Pay', attr: { title: `Log a ${money(b.fm.amount)} expense for ${billName(b)}` } }); pb.addEventListener('click', (e) => { e.stopPropagation(); payBill(plugin, b); }); }
  tr.createSpan({ cls: 'hq-num hq-wr-amt', text: money(b.fm.amount) });
  moreButton(tr, `More for ${billName(b)}`, (mm) => billMenu(plugin, res, b, mm));
  rowMenu(r, (mm) => billMenu(plugin, res, b, mm));
}
function todoRow(plugin, list, p) {
  const r = list.createDiv({ cls: 'hq-wr is-todo' });
  r.createSpan({ cls: 'hq-wr-mark', attr: { 'aria-hidden': 'true' } });
  r.createSpan({ cls: 'hq-wr-when', text: '' });
  const m = r.createDiv({ cls: 'hq-wr-main' }); noteLink(plugin, m, p.text, 'Inbox.md').addClass('hq-wr-title'); m.createSpan({ cls: 'hq-wr-kind', text: 'To-do' });
}
