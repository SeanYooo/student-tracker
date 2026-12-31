// =====================================================================
// Home: the next deadline, the whole term on one line, what is due,
// and beside it today's classes, money and grades.
// =====================================================================
// Everything dated in the next 7 days (and anything overdue), shared by the status heading and the list
function homeWeek(plugin, res, today) {
  const R = plugin.records, F = res.fields;
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 7); // calendar days: one of them may have 25 hours
  const items = [];
  for (const x of R.tasks) {
    if (x.fm.done || !x.fm.date || !taskInActiveTerm(plugin, x)) continue; const v = taskDate(x); if (!v || v > end) continue;
    items.push({ d: v, task: x });
  }
  for (const b of R.bills) {
    const nd = (F.get(b.path) || {}).next_due; if (!nd || b.fm.active === false) continue;
    // A bill that was missed is listed on the day it was due, like late class work
    const st = billState(plugin, res, b, today), v = st.due || HQCore.parseDate(nd); if ((v < today && st.paid) || v > end) continue; items.push({ d: v, bill: b });
  }
  for (const p of personalItems(plugin)) { const v = HQCore.parseDate(p.date); if (v <= end) items.push({ d: v, todo: p }); }
  for (const e of externalEvents(plugin, today, end)) items.push({ d: e.date, ev: e });
  return items.sort((a, b) => a.d - b.d);
}
// The heading: the next class deadline, by name. The line under it says what follows, and the date.
function homeHeadline(plugin, res) {
  const R = plugin.records, today = HQCore.parseDate(todayStr());
  const date = `Today is ${fmtDate(today, { weekday: 'long', month: 'long', day: 'numeric' })}.`;
  if (!R.terms.length && !R.courses.length && !R.accounts.length) return { title: 'Welcome to Launo', sub: '' };
  const open = R.tasks.filter((t) => !t.fm.done && t.fm.date && taskInActiveTerm(plugin, t)).map((t) => ({ t, d: taskDate(t) })).filter((o) => o.d).sort((a, b) => a.d - b.d);
  const late = open.filter((o) => o.d < today), next = open.filter((o) => o.d >= today);
  const days = (d) => Math.round((d - today) / DAY_MS);
  const when = (d) => { const n = days(d); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n < 7 ? `on ${fmtDate(d, { weekday: 'long' })}` : `on ${fmtDate(d, { month: 'long', day: 'numeric' })}`; };
  const due = (o) => `${titleOf(o.t)} is ${taskKind(plugin, o.t) === 'exam' ? '' : 'due '}${when(o.d)}`;
  if (late.length) return { title: late.length === 1 ? `${titleOf(late[0].t)} is overdue` : `${plural(late.length, 'class task')} are overdue`, sub: `${next.length ? due(next[0]) + '. ' : ''}${date}` };
  if (!next.length) return { title: 'No class deadlines ahead', sub: date };
  if (days(next[0].d) > 7) return { title: 'No class deadlines this week', sub: `${due(next[0])}. ${date}` };
  const more = next.slice(1).filter((o) => days(o.d) <= 7), last = more.length && more[more.length - 1].d;
  const count = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'][more.length] || more.length;
  const by = more.length && (days(last) === 0 ? 'today' : days(last) === 1 ? 'by tomorrow' : days(last) === 7 ? `by next ${fmtDate(last, { weekday: 'long' })}` : `by ${fmtDate(last, { weekday: 'long' })}`);
  return { title: due(next[0]), sub: more.length ? `${count} more ${by}. ${date}` : date };
}
// Where the term stands: the term, how far through it, and how long is left
function termClock(plugin, today) {
  const rec = activeTermRec(plugin); if (!rec) return null;
  const fm = rec.rec.fm, start = fm.start ? HQCore.parseDate(String(fm.start)) : null, end = fm.end ? HQCore.parseDate(String(fm.end)) : null;
  const out = { code: rec.code, path: rec.path, start, end };
  if (end) out.left = Math.round((end - today) / DAY_MS);
  if (start && today >= start) out.week = Math.floor(HQCore.dayDiff(today, start) / 7) + 1;
  return out;
}
// How much of these courses' grades is settled, by units, from 0 to 1. An official grade settles all of it.
function termScored(plugin, cs) {
  const parts = (plugin.result && plugin.result.parts) || new Map(); let units = 0, set = 0;
  for (const c of cs) { const u = Number(c.fm.units) || 0, p = parts.get(c.path); units += u; set += u * (!blank(c.fm.official_grade) ? 1 : p && p.open !== null ? Math.max(0, 1 - p.open) : 0); }
  return units ? set / units : 0;
}
// Is the term average official, calculated from finished scores, projected from the ones so far, or a mix?
function avgSource(plugin, t) {
  const cs = coursesIn(plugin, t.path).filter((c) => c.fm.status !== 'Withdrawn');
  const off = cs.filter((c) => !blank(c.fm.official_grade)).length;
  return off === cs.length ? 'Official' : off ? 'Partly official' : termScored(plugin, cs) > 0.999 ? 'Calculated' : 'So far';
}
// How much of the course grade one task carries, as a number of percent, or null when it is not known
function gradeShare(res, t) { const w = parseFloat((res.fields.get(t.path) || {}).weighting); return isFinite(w) && w > 0 ? w : null; }
const shareText = (w) => `${Math.round(w * 10) / 10}%`;

// The term on one line: every graded item where it falls, taller when it is worth more, and today.
function termRuler(plugin, res, parent, today) {
  const c = termClock(plugin, today); if (!c) return;
  if (!c.start || !c.end || !(c.end > c.start)) {
    const q = parent.createDiv({ cls: 'hq-quiet hq-ruler-none' });
    const b = q.createEl('button', { cls: 'hq-link-btn', text: 'Add the term’s start and end dates' });
    b.addEventListener('click', () => new TermModal(plugin, activeTermRec(plugin).rec).open());
    q.appendText(' to see your whole term here.'); return;
  }
  const span = (c.end - c.start) / DAY_MS + 1, at = (d) => (Math.round((d - c.start) / DAY_MS) + 0.5) / span * 100;
  const items = plugin.records.tasks.filter((t) => t.fm.date && isGradedWork(t) && taskInActiveTerm(plugin, t)).map((t) => ({ t, d: taskDate(t), w: gradeShare(res, t) }))
    .filter((o) => o.d && o.d >= c.start && o.d <= c.end).sort((a, b) => a.d - b.d);
  const ahead = items.filter((o) => o.d >= today && !o.t.fm.done);
  const max = Math.max(40, ...items.map((o) => o.w || 0)), weeks = Math.ceil(span / 7);
  const el = answerBox(parent, 'hq-ruler');
  const plot = el.createDiv({ cls: 'hq-ruler-plot', attr: { role: 'img', 'aria-label': `Your term: ${plural(items.length, 'graded item')} over ${plural(weeks, 'week')}, ${ahead.length} still ahead${ahead.length ? `. Next: ${ahead.slice(0, 3).map((o) => `${titleOf(o.t)}, ${fmtDate(o.d, { month: 'short', day: 'numeric' })}`).join('; ')}` : ''}` } });
  // Work due the same day stands side by side, centred on that day and never past the end of the term
  const onDay = new Map(), dayCount = new Map(); for (const o of items) dayCount.set(+o.d, (dayCount.get(+o.d) || 0) + 1);
  for (const o of items) {
    o.x = at(o.d); o.h = o.w === null ? 5 : Math.max(6, o.w / max * 68);
    const n = onDay.get(+o.d) || 0; onDay.set(+o.d, n + 1);
    const b = plot.createSpan({ cls: 'hq-ruler-bar' + (o.d < today || o.t.fm.done ? ' is-past' : ''), attr: { title: `${taskLabel(o.t)}, ${fmtDate(o.d, { month: 'short', day: 'numeric' })}${o.w === null ? '' : `, ${shareText(o.w)} of the grade`}` } });
    tint(b, courseCode(o.t), first(o.t.fm.course));
    const k = dayCount.get(+o.d); b.style.left = `min(${o.x.toFixed(2)}% + ${n - (k - 1) / 2} * var(--hq-ruler-step), 100% - ${k - 1 - n} * var(--hq-ruler-step) - 5px)`; b.style.height = `${o.h.toFixed(1)}%`;
  }
  const now = today >= c.start && today <= c.end ? at(today) : null;
  // Names for the biggest work ahead, where there is room for them
  const placed = [];
  for (const o of ahead.filter((x) => x.w !== null && x.w >= 15).sort((a, b) => b.w - a.w)) {
    const name = titleOf(o.t), half = Math.min(name.length, 18) * 0.36 + 1;
    if (placed.length >= 4 || placed.some((q) => Math.abs(q.x - o.x) < q.half + half) || o.x + half > 101 || (now !== null && o.x - half < now + 0.5)) continue;
    placed.push({ x: o.x, half });
    const l = plot.createSpan({ cls: 'hq-ruler-label' + (placed.length > 1 ? ' is-extra' : ''), text: name.length > 18 ? name.slice(0, 17) + '…' : name });
    l.style.left = `${o.x.toFixed(2)}%`; l.style.bottom = `calc(${o.h.toFixed(1)}% + 4px)`;
  }
  if (now !== null) { const n = plot.createDiv({ cls: 'hq-ruler-now' + (now < 14 ? ' is-early' : '') }); n.style.left = `${now.toFixed(2)}%`; n.createEl('b', { text: `Week ${c.week}` }); }
  const wk = el.createDiv({ cls: 'hq-ruler-weeks', attr: { 'aria-hidden': 'true' } });
  const step = Math.ceil(weeks / 20);
  for (let w = 1; w <= weeks; w += step) { const mid = ((w - 0.5) * 7) / span * 100; if (mid > 100) break; wk.createSpan({ cls: Math.floor((w - 1) / step) % 2 ? 'is-odd' : '', text: String(w) }).style.left = `${mid.toFixed(2)}%`; }
  const left = c.left > 1 ? `${c.left} days left.` : c.left === 1 ? 'The last day of term is tomorrow.' : c.left === 0 ? 'Last day of term.' : 'The term has ended.';
  const wait = Math.round((c.start - today) / DAY_MS);
  if (c.left < 0) { const e = el.createDiv({ cls: 'hq-cap' }); e.appendText('The term has ended. '); e.createEl('button', { cls: 'hq-link-btn', text: 'Enter final grades' }).addEventListener('click', () => new FinalGradesModal(plugin, activeTermRec(plugin)).open()); e.appendText(' or '); e.createEl('button', { cls: 'hq-link-btn', text: 'start your next term' }).addEventListener('click', () => new TermModal(plugin).open()); return; }
  el.createDiv({ cls: 'hq-cap', text: `${items.length ? 'Taller is worth more of the grade. ' : 'Dated class work will appear here. '}${wait > 0 ? `Classes start in ${plural(wait, 'day')}.` : left}` });
}

// Classes on today, kept current every minute while the page is open
function todayClasses(plugin, side) {
  const R = plugin.records, mine = R.courses.filter((c) => inActiveTerm(plugin, c) && c.fm.status !== 'Withdrawn');
  if (!mine.length) return;
  const sec = side.createEl('section', { cls: 'hq-group hq-today' });
  if (!mine.some((c) => HQCore.parseMeetings(c.fm.class_times).meetings.length)) {
    const b = sec.createEl('button', { cls: 'hq-link-btn', text: 'Add class times' });
    b.addEventListener('click', () => plugin.open('Academics/Courses.md')); return;
  }
  const draw = () => {
    sec.empty();
    head(sec, 'Today’s classes', { link: ['Week', 'Academics/Courses.md'], plugin });
    const now = new Date(), m = now.getHours() * 60 + now.getMinutes(), list = HQCore.classesOn(mine, now, R.terms);
    const next = list.find((c) => c.start > m);
    for (const c of list) {
      const over = c.end <= m, on = c.start <= m && !over;
      const r = sec.createDiv({ cls: 'hq-class' + (over ? ' is-past' : on ? ' is-now' : '') });
      r.createSpan({ cls: 'hq-class-at', text: clockShort(c.start) });
      const d = r.createDiv(), a = d.createEl('a', { href: '#' }); courseDot(a, c.code, c.path);
      a.addEventListener('click', (e) => { e.preventDefault(); openCourse(plugin, c.path); });
      const wait = c.start - m;
      if (on || c === next) d.createSpan({ cls: 'hq-class-next', text: on ? 'now' : wait < 60 ? `in ${plural(wait, 'minute')}` : wait < 120 ? 'in about an hour' : `in ${Math.round(wait / 60)} hours` });
      d.createDiv({ cls: 'hq-quiet', text: [roomText(c.room), over ? 'ended' : `until ${clockShort(c.end)}`].filter(Boolean).join(', ') });
    }
    if (!list.length) {
      const n = HQCore.nextClass(mine, now, R.terms);
      sec.createDiv({ cls: 'hq-quiet', text: `No classes today.${n ? ` Next is ${n.code}, ${dayOrDate(n.date)} at ${clock(n.start)}.` : ''}` });
    }
  };
  draw();
  plugin.onMinute = () => { if (sec.isConnected && !sec.contains(activeDocument.activeElement)) draw(); };
}

// The term average and each course's grade
function termStanding(plugin, res, side) {
  const t = activeTerm(plugin, res); if (!t) return;
  const cs = coursesIn(plugin, t.path).filter((c) => c.fm.status !== 'Withdrawn'); if (!cs.length) return;
  const sec = side.createEl('section', { cls: 'hq-group' });
  const honors = honorsOn() && t.average !== null ? t.honors || null : null;
  const h = head(sec, t.average === null ? `Term ${avgName()}` : `Term ${avgName()} ${fmtAvg(t.average)}`);
  h.createSpan({ cls: 'hq-h-note hq-h-end', text: t.average === null ? 'no grades yet' : [honors, avgSource(plugin, t).toLowerCase(), t.graded_units < t.total_units ? `${t.graded_units} of ${units(t.total_units)}` : avgSource(plugin, t) === 'So far' ? `from ${sharePct(termScored(plugin, cs))} of the work` : null].filter(Boolean).join(', ') });
  for (const c of cs) {
    const f = res.fields.get(c.path) || {}, r = sec.createEl('a', { cls: 'hq-std', href: '#' });
    courseDot(r, c.fm.course_code || baseName(c.path), c.path);
    r.createEl('b', { cls: isFail(f.final_grade) ? 'hq-bad' : '', text: gradeNow(f) });
    r.addEventListener('click', (e) => { e.preventDefault(); openCourse(plugin, c.path); });
  }
  if (cs.length > 1 || degreeState(plugin, res).recorded) goLink(plugin, sec.createDiv({ cls: 'hq-cap' }), 'Progress', 'Academics/Academics.md');
}

RENDER.home = function (el, plugin, res) {
  const R = plugin.records, today = HQCore.parseDate(todayStr());
  // A new, empty vault: one way forward instead of a page of zeros
  if (!R.terms.length && !R.courses.length && !R.accounts.length) {
    setIcon(el.createDiv({ cls: 'hq-mark-launo', attr: { 'aria-hidden': 'true' } }), 'launo');
    emptyState(el, 'Say how your school grades and add one course. You can see where you stand with your first score.', ['Start', () => new SetupModal(plugin).open()]);
    const alt = el.createDiv({ cls: 'hq-setup-alt' }); alt.appendText('Or look around first: ');
    const b = alt.createEl('button', { cls: 'hq-link-btn', text: 'load sample data' }); b.addEventListener('click', () => loadSample(plugin));
    pageEnd(plugin, el); return;
  }
  termRuler(plugin, res, el, today);
  urgentLines(plugin, el, res, null);
  const cols = el.createDiv({ cls: 'hq-cols is-home' });
  const main = cols.createDiv({ cls: 'hq-col-main' }), side = cols.createDiv({ cls: 'hq-col-side' });
  dueNext(plugin, res, main, today);
  reviewPointer(plugin, main, res);
  todayClasses(plugin, side); cols.toggleClass('has-today', !!side.querySelector('.hq-today'));
  if (R.accounts.length) { const m = side.createEl('section', { cls: 'hq-group' }); head(m, 'Money', { link: ['Details', 'Finance/Finance Overview.md'], plugin }); moneyToday(plugin, res, m); }
  termStanding(plugin, res, side);
  pageEnd(plugin, el);
};
// Phone: the pages the five tabs leave out
function pageEnd(plugin, el) {
  const n = el.createEl('nav', { cls: 'hq-end', attr: { 'aria-label': 'More' } });
  for (const [t, p] of [['Guide', 'Guide.md'], ['Inbox', 'Inbox.md']]) openLink(plugin, n.createEl('a', { cls: 'hq-plain-link', text: t, href: '#' }), p);
}

// The next seven days with a date gutter, overdue first. A quiet week shows the next few deadlines instead.
function dueNext(plugin, res, main, today) {
  const R = plugin.records, wk = main.createEl('section', { cls: 'hq-group' });
  head(wk, 'Due next', { link: ['Calendar', 'Academics/Calendar.md'], plugin });
  const items = homeWeek(plugin, res, today);
  if (!items.some((i) => i.task)) for (const x of R.tasks.filter((t) => !t.fm.done && taskDate(t) && taskInActiveTerm(plugin, t)).sort((a, b) => String(a.fm.date).localeCompare(String(b.fm.date))).slice(0, 3)) items.push({ d: taskDate(x), task: x });
  items.sort((a, b) => a.d - b.d);
  const undated = (plugin.personal || []).filter((p) => !p.done && !p.date);
  if (!items.length && !undated.length) { wk.createDiv({ cls: 'hq-quiet', text: R.tasks.length ? 'Nothing is due. Finished work stays on Tasks.' : 'Nothing is due yet. Add a task to see it here.' }); return; }
  let key = null, list = null;
  const group = (k, small, big, cls, title) => {
    if (k === key) return; key = k;
    const g = wk.createDiv({ cls: 'hq-day' + (cls ? ' ' + cls : '') }), d = g.createDiv({ cls: 'hq-day-date', attr: { title: title || null } });
    d.createSpan({ text: small }); d.createEl('b', { text: big });
    list = g.createDiv({ cls: 'hq-day-items' });
  };
  const MAXIMUM = 14;
  for (const it of items.slice(0, MAXIMUM)) {
    const n = Math.round((it.d - today) / DAY_MS);
    group(String(+it.d), n === 0 ? 'Today' : n < 0 || n > 7 ? fmtDate(it.d, { month: 'short' }) : fmtDate(it.d, { weekday: 'short' }), String(it.d.getDate()), n < 0 ? 'is-late' : n === 0 ? 'is-today' : '', fmtDate(it.d, { weekday: 'long', month: 'long', day: 'numeric' }));
    if (it.task) dueRow(plugin, res, list, it.task, n);
    else if (it.bill) billRow(plugin, res, list, it.bill, today);
    else if (it.todo) todoLine(plugin, list, it.todo, n);
    else { const r = dueLine(list, 'is-event'); r.main.createSpan({ cls: 'hq-wr-title', text: it.ev.title }); r.right.setText([it.ev.time, it.ev.cal].filter(Boolean).join(', ')); }
  }
  if (items.length > MAXIMUM) goLink(plugin, wk.createDiv({ cls: 'hq-quiet hq-cap' }), `${items.length - MAXIMUM} more on Tasks`, 'Academics/Tasks.md');
  if (undated.length) {
    group('nodate', 'Any', 'day', 'is-nodate');
    for (const p of undated.slice(0, 5)) todoLine(plugin, list, p, 0);
    if (undated.length > 5) noteLink(plugin, list.createDiv({ cls: 'hq-quiet' }), `${undated.length - 5} more in Inbox`, 'Inbox.md');
  }
}
// One line of the list: a mark (check or space), what it is, and a short note at the right
function dueLine(list, cls) {
  const row = list.createDiv({ cls: 'hq-due' + (cls ? ' ' + cls : '') });
  const mark = row.createSpan({ cls: 'hq-due-mark' }), main = row.createDiv({ cls: 'hq-due-main' }), right = row.createDiv({ cls: 'hq-due-right' });
  return { row, mark, main, right };
}
function dueRow(plugin, res, list, t, n) {
  const { row, mark, main, right } = dueLine(list), name = t.fm.title || 'task';
  const ck = mark.createEl('button', { cls: 'hq-check', attr: { role: 'checkbox', 'aria-checked': 'false', 'aria-label': `Mark done: ${name}` } });
  ck.addEventListener('click', async () => { if (row.hasClass('is-saving')) return; row.addClass('is-saving'); await toggleDone(plugin, t); });
  if (courseCode(t)) courseDot(main, courseCode(t), first(t.fm.course));
  const a = main.createEl('a', { cls: 'hq-wr-title', text: titleOf(t), href: '#', attr: { title: `Edit (${MOD}-click opens the note)` } });
  editLink(plugin, a, t.path, () => new AssessmentModal(plugin, { rec: t }).open());
  const w = gradeShare(res, t);
  if (isHigh(t)) right.createSpan({ cls: 'hq-wr-prio', text: 'High' });
  if (n < 0) right.createSpan({ cls: 'hq-bad', text: `${plural(-n, 'day')} late` });
  else right.createSpan({ text: w !== null ? `${shareText(w)} of grade` : isGradedWork(t) ? '' : 'not graded' });
  moreButton(right, `More for ${name}`, (m) => taskMenu(plugin, t, m));
  rowMenu(row, (m) => taskMenu(plugin, t, m));
}
// `day` is the date the row stands under, when that is not the date the bill was missed on
function billRow(plugin, res, list, b, today, day) {
  const { row, main, right } = dueLine(list, 'is-bill'), st = billState(plugin, res, b, today);
  const a = main.createEl('a', { cls: 'hq-wr-title', text: billName(b), href: '#', attr: { title: `Edit bill (${MOD}-click opens the note)` } }); editLink(plugin, a, b.path, () => new BillModal(plugin, b).open());
  if (st.cls === 'is-late' && !(day && +day > +today)) { row.addClass('is-late'); main.createSpan({ cls: 'hq-due-late', text: st.text }); right.createSpan({ text: money(b.fm.amount) }); }
  else right.createSpan({ text: `${money(b.fm.amount)} ${st.paid ? 'bill, paid' : 'bill'}` });
  if (!st.paid) payButton(plugin, right, b);
  rowMenu(row, (mm) => billMenu(plugin, res, b, mm));
}
