
// =====================================================================
// Page sections: Home, Tasks, Academics, Finance, Reports.
// Display only. Reads engine results and input properties; writes only
// input properties through the shared helpers.
// =====================================================================

// ---------- shared vocabulary ----------
const MINUS = '−';
function money(v, opt = {}) {
  const n = Number(v) || 0;
  const s = fmtMoney(Math.abs(n));
  if (opt.signed) return (n > 0 ? '+' : n < 0 ? MINUS : '') + s;
  return (n < 0 ? MINUS : '') + s;
}
function shortDate(d, today, opt = {}) {
  if (!d) return 'No date';
  const n = Math.round((d - today) / DAY_MS);
  if (!opt.plain) { if (n === 0) return 'Today'; if (n === 1) return 'Tomorrow'; if (n === -1) return 'Yesterday'; }
  return fmtDate(d, { month: 'short', day: 'numeric', year: d.getFullYear() !== today.getFullYear() ? 'numeric' : undefined });
}
function weekdayDate(d, today) {
  const n = Math.round((d - today) / DAY_MS);
  if (n === 0) return 'Today'; if (n === 1) return 'Tomorrow'; if (n === -1) return 'Yesterday';
  return fmtDate(d, { weekday: 'short', month: 'short', day: 'numeric' });
}
const hasScore = (t) => t.fm.raw_score !== null && t.fm.raw_score !== undefined && t.fm.raw_score !== '';
const isGradedWork = (t) => !!(t.fm.component && t.fm.component.length);
// Finished, counts toward a grade, but no score recorded yet: not complete, not overdue either
const awaitingScore = (t) => !!t.fm.done && isGradedWork(t) && !hasScore(t);
// Once the school has recorded the official grade, a missing score changes nothing: optional, not a demand
function hasOfficialGrade(plugin, t) { const cp = Array.isArray(t.fm.course) ? t.fm.course[0] : t.fm.course; const c = cp && plugin.records.courses.find((x) => x.path === cp); return !!(c && !blank(c.fm.official_grade)); }
const needsScore = (plugin, t) => awaitingScore(t) && !hasOfficialGrade(plugin, t);
const taskDate = (t) => (t.fm.date ? HQCore.parseDate(t.fm.date) : null);
function titleOf(t) {
  let tt = String(t.fm.title || t.path.split('/').pop().replace(/\.md$/, '')).trim();
  const c = courseCode(t);
  if (c && tt.toUpperCase().startsWith(c.toUpperCase() + ' ')) tt = tt.slice(c.length + 1);
  return tt;
}
// Section heading in sentence case, with an optional quiet count and trailing link
function head(parent, title, opt = {}) {
  const h = parent.createDiv({ cls: 'hq-h' + (opt.tone ? ' is-' + opt.tone : '') });
  h.createEl(opt.level || 'h2', { cls: 'hq-h-title', text: title });
  if (opt.count !== undefined && opt.count !== null) h.createSpan({ cls: 'hq-h-count', text: String(opt.count) });
  if (opt.note) h.createSpan({ cls: 'hq-h-note', text: opt.note });
  if (opt.link) { const a = h.createEl('a', { cls: 'hq-h-link', text: opt.link[0], href: '#' }); openLink(opt.plugin, a, opt.link[1]); }
  return h;
}
// A quiet figure: label above, value below. `lead` is the one figure a page exists to show.
function figure(parent, label, value, opt = {}) {
  const f = parent.createDiv({ cls: 'hq-f' + (opt.lead ? ' is-lead' : '') + (opt.cls ? ' ' + opt.cls : '') });
  const l = f.createDiv({ cls: 'hq-f-label', text: label });
  if (opt.define) l.setAttr('title', opt.define);
  const v = f.createDiv({ cls: 'hq-f-value' + (opt.tone ? ' hq-' + opt.tone : ''), text: value });
  if (opt.define) v.setAttr('title', opt.define);
  if (opt.sub) f.createDiv({ cls: 'hq-f-sub', text: opt.sub });
  if (opt.path) { f.setAttr('role', 'link'); f.setAttr('tabindex', '0'); openLink(opt.plugin, f, opt.path); f.addEventListener('keydown', (e) => { if (e.key === 'Enter') f.click(); }); }
  return f;
}
// One line of text with figures emphasised: parts are strings or [text, cls]
function lede(parent, parts, cls) {
  const p = parent.createDiv({ cls: 'hq-lede' + (cls ? ' ' + cls : '') });
  parts.filter(Boolean).forEach((x, i) => { if (i) p.createSpan({ cls: 'hq-sep', text: ' · ' }); if (Array.isArray(x)) p.createSpan({ cls: x[1], text: x[0] }); else p.appendText(x); });
  return p;
}
function courseDot(parent, code) {
  const tone = courseTone(code);
  const s = parent.createSpan({ cls: 'hq-code', text: code || '' });
  if (tone) s.style.setProperty('--hq-ident', tone);
  return s;
}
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

// ---------- what needs a decision (shared by Home, Academics, Finance) ----------
// Dated work lives in agendas; this list is for things that need a decision and have no slot in time.
function decisions(plugin, res, scope) {
  const R = plugin.records, F = res.fields, d = res.dashboard;
  const out = [];
  if (scope !== 'fin') {
    const wait = R.tasks.filter((t) => needsScore(plugin, t) && taskInActiveTerm(plugin, t)).sort((a, b) => String(a.fm.date || '').localeCompare(String(b.fm.date || '')));
    if (wait.length) out.push({ sev: 'warning', scope: 'acad', kind: 'awaiting', affects: 'avg', short: `${wait.length} ${wait.length === 1 ? 'score' : 'scores'} not entered`, title: `${wait.length} finished ${wait.length === 1 ? 'assessment is' : 'assessments are'} awaiting a score`, note: 'Done, but no score is recorded, so the grade does not count them yet.', links: wait.map((t) => [taskLabel(t), t.path]) });
  }
  if (!scope && (plugin.conflicts || []).length) out.push({ sev: 'warning', scope: 'all', title: `${plugin.conflicts.length} synced ${plugin.conflicts.length === 1 ? 'copy is' : 'copies are'} not counted`, note: 'Your sync tool saved two versions of a note. Keep the right one and delete the other.', links: plugin.conflicts.map((p) => [p.split('/').pop().replace(/\.md$/, ''), p]) });
  if (scope !== 'acad') {
    for (const a of R.accounts) {
      const f = F.get(a.path) || {};
      const name = a.fm.account || a.file.basename;
      if (a.fm.kind !== 'Receivable' && (f.in_savings_goals || 0) > 0.004 && (f.free_to_spend || 0) < -0.004)
        out.push({ sev: 'error', urgent: true, affects: 'free', short: `${name}: goals exceed balance`, scope: 'fin', title: `${name}: goals hold more than the account has`, note: `${money(f.in_savings_goals)} is set aside in goals, but ${name} has ${money(f.current_balance)}. Take ${money(-f.free_to_spend)} out of a goal, or record the money that is missing from ${name}.`, path: a.path,
          fixes: [[`Take ${money(-f.free_to_spend)} out of a goal…`, () => openTxn(plugin, { type: 'Savings Withdrawal', account: a.path, amount: String(Math.round(-f.free_to_spend * 100) / 100) })], [`Show ${name}’s transactions`, () => showTxnsFor(plugin, a.path)]] });
    }
    const gaps = R.accounts.filter((a) => !blank(a.fm.actual_balance) && Math.abs((F.get(a.path) || {}).difference_vs_actual || 0) >= 0.01);
    if (gaps.length) out.push({ sev: 'warning', affects: 'free', short: `${gaps.length} ${gaps.length === 1 ? 'account doesn’t' : 'accounts don’t'} match`, scope: 'fin', title: `${gaps.length} ${gaps.length === 1 ? 'account does' : 'accounts do'} not match what the app shows`, note: 'A transaction may be missing. Gap = what you typed as the app balance − the recorded balance.', links: gaps.map((a) => { const g = (F.get(a.path) || {}).difference_vs_actual || 0; return [`${a.fm.account || a.file.basename} ${money(g, { signed: true })}`, a.path]; }), path: 'Finance/Accounts.md' });
    for (const ck of d.checks.filter((x) => !x.ok && x.id !== 'over_budget')) out.push({ sev: 'warning', scope: 'fin', title: ck.text, path: 'Finance/Finance Overview.md' });
    const fixes = R.transactions.filter((t) => (F.get(t.path) || {}).fix_needed !== 'OK');
    if (fixes.length) out.push({ sev: 'warning', affects: 'budget', short: `${fixes.length} ${fixes.length === 1 ? 'transaction is' : 'transactions are'} incomplete`, scope: 'fin', title: `${fixes.length} ${fixes.length === 1 ? 'transaction needs' : 'transactions need'} a fix`, links: fixes.map((t) => [`${t.fm.description || 'Untitled'}: ${txnProblem(t, F.get(t.path).fix_needed).toLowerCase()}`, t.path]), path: 'Finance/Transactions.md' });
    const over = R.categories.filter((c) => (F.get(c.path) || {}).status === HQCore.BUDGET.OVER);
    if (over.length) out.push({ sev: 'error', urgent: true, scope: 'fin', title: `Over budget: ${over.map((c) => c.fm.category).join(', ')}`, path: 'Finance/Budget.md' });
    const near = R.categories.filter((c) => (F.get(c.path) || {}).status === HQCore.BUDGET.NEAR);
    if (near.length) out.push({ sev: 'warning', scope: 'fin', title: `Near the limit: ${near.map((c) => `${c.fm.category} ${F.get(c.path).pct_used}`).join(', ')}`, path: 'Finance/Budget.md' });
    if (d.free_to_spend < 0) out.push({ sev: 'error', urgent: true, scope: 'fin', title: `Free to spend is negative (${money(d.free_to_spend)})`, path: 'Finance/Accounts.md' });
  }
  const rank = { error: 0, warning: 1, info: 2 };
  return out.sort((a, b) => rank[a.sev] - rank[b.sev]);
}

// ---------- one academic task, one line ----------
function workRow(plugin, parent, t, today, opt = {}) {
  const d = taskDate(t), wait = awaitingScore(t), done = !!t.fm.done;
  const row = parent.createDiv({ cls: 'hq-wr' + (done && !wait ? ' is-done' + (opt.fade === false ? '' : ' is-completed') : '') + (wait ? ' is-waiting' : '') });
  // Finished work waiting for a score gets a static check: one stray click must not reopen it (Reopen stays in the menu)
  if (wait) { const ck = row.createSpan({ cls: 'hq-donemark', attr: { role: 'img', 'aria-label': 'Done' } }); setIcon(ck, 'check'); }
  else {
    const box = row.createEl('button', { cls: 'hq-check', attr: { role: 'checkbox', 'aria-checked': String(done), 'aria-label': (done ? 'Mark not done: ' : 'Mark done: ') + (t.fm.title || '') } });
    box.addEventListener('click', async (e) => { e.stopPropagation(); box.disabled = true; row.addClass('is-saving'); await toggleDone(plugin, t); });
  }
  const late = !done && d && d < today, soon = !done && d && !late && d - today <= DAY_MS;
  row.createSpan({ cls: 'hq-wr-when' + (late ? ' is-late' : soon ? ' is-soon' : ''), text: late ? (Math.round((today - d) / DAY_MS) === 1 ? 'Yesterday' : `${Math.round((today - d) / DAY_MS)}d late`) : opt.weekday && d ? weekdayDate(d, today) : shortDate(d, today) });
  const main = row.createDiv({ cls: 'hq-wr-main' });
  if (courseCode(t) && !opt.hideCourse) courseDot(main, courseCode(t));
  const a = main.createEl('a', { cls: 'hq-wr-title hq-title-text', text: titleOf(t), href: '#', attr: { title: 'Edit (⌘-click opens the note)' } }); editLink(plugin, a, t.path, () => new AssessmentModal(plugin, { rec: t }).open());
  if (taskKind(plugin, t) === 'exam') main.createSpan({ cls: 'hq-wr-kind', text: 'Exam' });
  if (isHigh(t) && !done) { row.addClass('is-high'); main.createSpan({ cls: 'hq-wr-prio', text: 'High', attr: { title: 'High priority' } }); }
  const trail = row.createDiv({ cls: 'hq-wr-trail' });
  if (wait) {
    const tot = Number(t.fm.total_score) > 0 ? Number(t.fm.total_score) : null;
    const box = trail.createDiv({ cls: 'hq-score-in' });
    const inp = cell(box, { key: 'score:' + t.path, value: '', label: `Score for ${t.fm.title || 'task'}${tot ? ` out of ${tot}` : ''}`, placeholder: tot ? 'score' : 'score/total', col: 'score', cls: 'hq-score-cell',
      commit: (v) => {
        const m = /^\s*(\d+(?:\.\d+)?)\s*(?:\/\s*(\d+(?:\.\d+)?))?\s*$/.exec(v);
        if (!v.trim()) return;
        if (!m || (!m[2] && !tot)) { inp.setAttr('aria-invalid', 'true'); inp.setAttr('title', tot ? 'Type a number, like 18' : 'Type score/total, like 18/20'); inp.removeClass('is-saving'); return; }
        const patch = { raw_score: Number(m[1]) }; if (m[2]) patch.total_score = Number(m[2]);
        return setFmUndoable(plugin, t.path, patch, `Scored ${t.fm.title || 'task'}: ${m[1]}/${m[2] || tot}`);
      } });
    inp.addEventListener('click', (e) => e.stopPropagation());
    if (tot) box.createSpan({ cls: 'hq-score-tot', text: `/ ${tot}` });
  }
  else if (hasScore(t) && t.fm.total_score) trail.createSpan({ cls: 'hq-num', text: `${t.fm.raw_score}/${t.fm.total_score}` });
  else if (!opt.hideComponent) trail.createSpan({ cls: 'hq-wr-comp', text: isGradedWork(t) ? componentName(plugin, t) || '' : 'Ungraded' });
  moreButton(trail, `More for ${t.fm.title || 'task'}`, (m) => taskMenu(plugin, t, m));
  rowMenu(row, (m) => taskMenu(plugin, t, m));
  return row;
}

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
const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;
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

// =====================================================================
// Tasks: the list first; urgency decides the order
// =====================================================================
RENDER.taskboard = function (el, plugin, res) {
  const R = plugin.records;
  const today = HQCore.parseDate(todayStr());
  const all = R.tasks.map((x) => ({ x, d: taskDate(x) }));
  // Open work from past terms or withdrawn courses is set apart (below) instead of staying overdue forever
  const open = all.filter((o) => !o.x.fm.done && taskInActiveTerm(plugin, o.x)), by = (a, b) => (a.d || 0) - (b.d || 0) || isHigh(b.x) - isHigh(a.x);
  const late = open.filter((o) => o.d && o.d < today).sort(by);
  const now = open.filter((o) => o.d && o.d >= today && o.d - today <= DAY_MS).sort(by);
  const week = open.filter((o) => o.d && o.d - today > DAY_MS && o.d - today <= 7 * DAY_MS).sort(by);
  const later = open.filter((o) => o.d && o.d - today > 7 * DAY_MS).sort(by);
  const undated = open.filter((o) => !o.d);
  const wait = all.filter((o) => needsScore(plugin, o.x)).sort(by);
  const optional = all.filter((o) => awaitingScore(o.x) && hasOfficialGrade(plugin, o.x)).sort(by);
  const done = all.filter((o) => o.x.fm.done && !awaitingScore(o.x));
  const recent = done.filter((o) => o.d && today - o.d <= 14 * DAY_MS && o.d <= today).sort((a, b) => b.d - a.d);
  const termTasks = R.tasks.filter((x) => taskInActiveTerm(plugin, x));
  const termDone = termTasks.filter((x) => x.fm.done).length;
  // One sentence of status; zero counts stay out of it
  lede(el, [
    late.length ? [`${late.length} overdue`, 'hq-bad'] : open.length ? 'Nothing overdue' : null,
    now.length ? `${now.length} due today or tomorrow` : null,
    week.length + later.length ? `${week.length + later.length} later` : null,
    termTasks.length ? (termDone === termTasks.length ? `Every task done this term (${termTasks.length})` : `${termDone} of ${termTasks.length} done this term`) : null,
    wait.length ? `${wait.length} ${wait.length === 1 ? 'score' : 'scores'} to enter` : null,
  ]);
  const group = (title, items, opt = {}) => {
    if (!items.length) return;
    const s = el.createEl('section', { cls: 'hq-group' + (opt.cls ? ' ' + opt.cls : '') });
    head(s, title, { count: items.length, tone: opt.tone, note: opt.note });
    const list = s.createDiv({ cls: 'hq-wlist' }); for (const { x } of items) workRow(plugin, list, x, today, { weekday: opt.weekday });
  };
  group('Overdue', late, { tone: 'late' });
  group('Today and tomorrow', now, { tone: 'soon' });
  group('This week', week, { weekday: true });
  group('Later', later);
  group('No date', undated, { note: 'Add a date so it shows on the calendar' });
  const elsewhere = all.filter((o) => !o.x.fm.done && !taskInActiveTerm(plugin, o.x)).sort(by);
  if (!R.tasks.length) {
    if (!R.courses.length) emptyState(el, 'No tasks yet. Add your courses first; tasks and assessments belong to a course.', ['Add course', () => new CourseModal(plugin, { term: viewedTermPath(plugin) }).open()]);
    else emptyState(el, 'No tasks yet. Add a deadline, quiz or exam.', ['Add task', () => new TaskModal(plugin).open()]);
  } else if (!open.length && !wait.length) el.createDiv({ cls: 'hq-quiet hq-alldone', text: 'All academic work this term is done and scored. New tasks from Add task appear here.' });
  // Finished work without a score, newest first, one run per course
  const byCourse = (parent, items) => {
    const m = new Map();
    for (const o of [...items].sort((a, b) => (b.d || 0) - (a.d || 0))) { const k = courseCode(o.x) || 'No course'; if (!m.has(k)) m.set(k, []); m.get(k).push(o); }
    for (const [code, its] of [...m].sort((a, b) => (b[1][0].d || 0) - (a[1][0].d || 0))) {
      const g = parent.createDiv({ cls: 'hq-waitcourse' });
      const h = g.createDiv({ cls: 'hq-waitcourse-h' }); courseDot(h, code); h.createSpan({ cls: 'hq-h-count', text: String(its.length) });
      const list = g.createDiv({ cls: 'hq-wlist' }); for (const { x } of its) workRow(plugin, list, x, today, { hideCourse: true });
    }
  };
  // The scores that still change a grade are the job: an open section, not a fold
  if (wait.length) {
    const s = el.createEl('section', { cls: 'hq-group hq-scores' });
    head(s, 'Scores to enter', { count: wait.length });
    byCourse(s, wait);
  }
  if (optional.length) {
    const det = el.createEl('details', { cls: 'hq-disclose' });
    det.createEl('summary', { text: `Official grade in · scores optional (${optional.length})` });
    byCourse(det, optional);
  }
  if (elsewhere.length) {
    const det = el.createEl('details', { cls: 'hq-disclose' });
    det.createEl('summary', { text: `Still open from earlier terms or withdrawn courses (${elsewhere.length})` });
    det.createDiv({ cls: 'hq-quiet', text: 'Not counted as overdue. Tick them done, or delete them, to clear this list.' });
    const list = det.createDiv({ cls: 'hq-wlist' }); for (const { x } of elsewhere) workRow(plugin, list, x, today);
  }
  if (recent.length) {
    const det = el.createEl('details', { cls: 'hq-disclose' });
    det.createEl('summary', { text: `Completed in the last 14 days (${recent.length})` });
    const list = det.createDiv({ cls: 'hq-wlist' }); for (const { x } of recent) workRow(plugin, list, x, today);
  }
};

// Personal to-dos from Inbox.md, dated first; ticking happens in the Inbox note itself
RENDER.todos = function (el, plugin) {
  const open = (plugin.personal || []).filter((p) => !p.done).sort((a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999')));
  head(el, 'Personal to-dos', open.length ? { count: open.length, link: ['Inbox', 'Inbox.md'], plugin } : {});
  if (!open.length) { const q = el.createDiv({ cls: 'hq-quiet' }); q.appendText('No personal to-dos. Add a line like "- [ ] Buy printer ink due 2030-03-10" to '); noteLink(plugin, q, 'Inbox', 'Inbox.md'); q.appendText('.'); return; }
  const today = HQCore.parseDate(todayStr()), list = el.createDiv({ cls: 'hq-wlist' });
  for (const p of open) {
    const d = p.date ? HQCore.parseDate(p.date) : null, r = list.createDiv({ cls: 'hq-wr is-todo' });
    r.createSpan({ cls: 'hq-wr-mark', attr: { 'aria-hidden': 'true' } });
    r.createSpan({ cls: 'hq-wr-when' + (d && d < today ? ' is-late' : ''), text: d ? shortDate(d, today) : '' });
    const m = r.createDiv({ cls: 'hq-wr-main' }); noteLink(plugin, m, p.text, 'Inbox.md').addClass('hq-wr-title');
  }
};

// =====================================================================
// Academics overview: standing in one line, then work and courses
// =====================================================================
RENDER['acad-strip'] = function (el, plugin, res) {
  const t = activeTerm(plugin, res);
  if (!t) return;
  const s = el.createDiv({ cls: 'hq-figs' });
  const nEst = estimatesInTerm(plugin, t.path).length, st = nEst ? simulate(plugin, res).terms.find((x) => x.path === t.path) : null;
  if (t.average === null) { figure(s, `Term ${avgName()} · ${t.term}`, '–', { lead: true, sub: `No graded courses yet. The ${avgName()} appears once a course has a grade.`, plugin, path: t.path }); return; }
  const hon = honorsOn() ? [t.honors || null, t.next_name ? `${t.gap} to ${t.next_name}` : null].filter(Boolean).join(', ') : '';
  figure(s, `Term ${avgName()} · ${t.term}`, fmtAvg(t.average), { lead: true, sub: `over ${t.graded_units} graded units` + (hon ? ` · ${hon}` : '') + (st && st.average !== null ? ` · ${fmtAvg(st.average)} with your ${nEst === 1 ? 'estimate' : 'estimates'}` : ''), plugin, path: t.path });
};
RENDER['acad-overview'] = function (el, plugin, res, opts) {
  const R = plugin.records;
  const today = HQCore.parseDate(todayStr());
  const days = Number(opts.days || 14);
  reviewPointer(plugin, el, res, 'acad'); // the same count the nav's Review shows, for this side
  const w = el.createEl('section', { cls: 'hq-col-main hq-solo' });
  const open = R.tasks.filter((x) => !x.fm.done && x.fm.date && taskInActiveTerm(plugin, x)).map((x) => ({ x, d: taskDate(x) }))
    .filter((o) => o.d && o.d - today <= days * DAY_MS).sort((a, b) => a.d - b.d);
  const late = open.filter((o) => o.d < today).length;
  head(w, 'Coming up', { count: open.length || null, note: late ? `${late} overdue` : `next ${days} days`, tone: late ? 'late' : null, link: ['All tasks', 'Academics/Tasks.md'], plugin });
  if (!open.length) {
    const q = w.createDiv({ cls: 'hq-quiet' }); q.appendText(`Nothing due in the next ${days} days, and nothing overdue.`);
    const n = R.tasks.filter((x) => needsScore(plugin, x) && taskInActiveTerm(plugin, x)).length;
    if (n) { q.appendText(' '); noteLink(plugin, q, `${n} ${n === 1 ? 'score' : 'scores'} to enter`, 'Academics/Tasks.md'); q.appendText('.'); }
  }
  else { const list = w.createDiv({ cls: 'hq-wlist' }); for (const { x } of open) workRow(plugin, list, x, today, { weekday: true }); }
  const cs = el.createEl('section', { cls: 'hq-group' });
  head(cs, 'Courses', { note: 'weakest first', link: ['Enter scores', 'Academics/Courses.md'], plugin });
  RENDER['course-ledger'](cs.createDiv(), plugin, res);
};
// Courses as a table: projected and letter kept apart; official grades marked
// The next grade up and the percentage it starts at, from the course's cutoffs (none invented)
function nextCutoff(fm, pct100) {
  const cuts = HQCore.cutoffsFor(fm, grading());
  const steps = grading().scale.slice(0, -1).map((r, i) => ({ letter: r.label, at: cuts[i] })).filter((x) => x.at !== null && x.at > 0);
  const above = steps.filter((x) => x.at > pct100 + 1e-9);
  return above.length ? above[above.length - 1] : null;
}
RENDER['course-ledger'] = function (el, plugin, res) {
  const R = plugin.records, F = res.fields;
  const list = R.courses.filter((c) => inActiveTerm(plugin, c)).filter((c) => !blank(c.fm.units))
    .map((c) => ({ c, f: F.get(c.path) || {} })).sort((a, b) => weakFirst(a.f.grade_points, b.f.grade_points) || a.f.live_pct - b.f.live_pct);
  if (!list.length) { emptyState(el, R.courses.length ? 'No courses in the active term have units yet. Add units in Edit course.' : 'No courses yet.', ['Open Courses', () => plugin.open('Academics/Courses.md')]); return; }
  const tbl = el.createEl('table', { cls: 'hq-t hq-t-courses' });
  const hr = tbl.createEl('thead').createEl('tr');
  for (const [h, c, tip] of [['Course', ''], ['Units', 'num'], ['Projected', 'num', 'Average of graded work, weighted by component. A projection, not a grade.'], ['', 'bar'], [GradeWord(), 'c', 'The official grade when there is one, otherwise the grade calculated from the projection and the cutoffs'], ['Unscored', 'num', 'Finished work with no score yet; the grade leaves it out until one is entered']]) hr.createEl('th', { cls: c, text: h, attr: { title: tip || null } });
  const body = tbl.createEl('tbody');
  for (const { c, f } of list) {
    const graded = !!f.live_grade, official = !blank(c.fm.official_grade);
    const tr = body.createEl('tr', { cls: 'hq-clickable', attr: { tabindex: '0' } });
    const n = tr.createEl('td', { cls: 'hq-t-name' }); courseDot(n, c.fm.course_code); if (c.fm.course_title) n.createSpan({ cls: 'hq-t-sub', text: c.fm.course_title });
    tr.createEl('td', { cls: 'num', text: String(c.fm.units) });
    // With an official grade in, the percentage is history: shown, but quiet
    const pc = tr.createEl('td', { cls: 'num' + (graded && !official ? '' : ' hq-dim'), text: graded ? f.live_grade : official ? 'Official only' : 'Not graded' });
    if (graded && official) pc.setAttr('title', 'Calculated from your scores before the official grade.');
    const b = tr.createEl('td', { cls: 'bar' }); const bar = b.createDiv({ cls: 'hq-bar' + (graded ? '' : ' is-empty') }); if (graded) bar.createDiv({ cls: 'hq-bar-fill', attr: { style: `width:${Math.min(100, f.live_pct * 100)}%` } });
    const L = tr.createEl('td', { cls: 'c' }); L.createSpan({ cls: 'hq-grade' + (isFail(f.final_grade) ? ' hq-bad' : ''), text: fmtGrade(f.final_grade) || '–' }); if (official) L.createSpan({ cls: 'hq-grade-tag', text: 'official', attr: { title: 'Official grade recorded by your school' } });
    else if (graded && !isPctGrading()) { const nx = nextCutoff(c.fm, f.live_pct * 100); if (nx && nx.at - f.live_pct * 100 <= 5) L.createSpan({ cls: 'hq-grade-tag', text: `${nx.letter} at ${nx.at}`, attr: { title: `This course's ${nx.letter} cutoff is ${nx.at}%` } }); }
    const wait = official ? 0 : tasksOf(plugin, c.path).filter(awaitingScore).length;
    tr.createEl('td', { cls: 'num hq-t-sub2', text: wait ? String(wait) : '' });
    tr.addEventListener('click', () => openCourse(plugin, c.path)); tr.setAttr('tabindex', '0'); tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target === tr) openCourse(plugin, c.path); });
    tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') openCourse(plugin, c.path); });
  }
};

// =====================================================================
// Finance overview: what you can spend leads; what is owed to you is apart
// =====================================================================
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
