// =====================================================================
// Calendar: a month of deadlines, and the day you pick beside it with
// everything on it: overdue work, what is due, and classes. Classes come
// after deadlines and in a quieter style, so they never bury one.
// The picked day (plugin.calDay, "2030-03-10") also decides the month shown.
// =====================================================================
const KIND_WORD = { exam: 'exam', bill: 'bill', todo: 'to-do', event: 'event' };
// Everything dated between two days, by day: exams first, then other work, bills, to-dos, events; finished last
function monthItems(plugin, res, start, end, today) {
  const R = plugin.records, map = new Map(), rank = { exam: 0, work: 1, bill: 2, todo: 3, event: 4 };
  const add = (v, it) => { const d = v instanceof Date ? v : HQCore.parseDate(v); if (!d || d < start || d > end) return; const k = HQCore.ymd(d); if (!map.has(k)) map.set(k, []); map.get(k).push(it); };
  const tasks = R.tasks.filter((t) => t.fm.date), used = new Set(tasks.map((t) => first(t.fm.course)));
  const short = shortCodes(R.courses.filter((c) => used.has(c.path) || inActiveTerm(plugin, c)));
  for (const t of tasks) {
    const d = taskDate(t); if (!d) continue;
    const cp = first(t.fm.course), done = !!t.fm.done;
    add(d, { kind: taskKind(plugin, t) === 'exam' ? 'exam' : 'work', task: t, title: titleOf(t), code: short.get(cp) || courseCode(t), full: courseCode(t), course: cp, done, late: !done && daysTo(d, today) < 0 && taskInActiveTerm(plugin, t) });
  }
  for (const b of R.bills) { const nd = (res.fields.get(b.path) || {}).next_due; if (!nd || b.fm.active === false) continue; add(nd, { kind: 'bill', bill: b, title: billName(b) }); }
  for (const p of plugin.personal || []) if (p.date) { const d = HQCore.parseDate(p.date); add(d, { kind: 'todo', todo: p, title: p.text, done: p.done, late: !p.done && d && daysTo(d, today) < 0 }); }
  for (const e of externalEvents(plugin, start, end)) add(e.date, { kind: 'event', ev: e, title: e.title, code: e.time });
  for (const l of map.values()) l.sort((a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0) || rank[a.kind] - rank[b.kind]);
  return map;
}
// Work out which word a month entry needs, so its kind never rests on colour alone
const kindWord = (it) => (it.late ? 'late' : it.kind === 'exam' && /exam|midterm|finals?\b|test|prelim/i.test(it.title) ? '' : it.kind === 'event' ? '' : KIND_WORD[it.kind] || '');

RENDER.month = function (el, plugin, res) {
  const today = HQCore.parseDate(todayStr()), sel = HQCore.parseDate(plugin.calDay) || today, first1 = new Date(sel.getFullYear(), sel.getMonth(), 1), last = new Date(sel.getFullYear(), sel.getMonth() + 1, 0);
  const ws = CFG.weekStart || 0, day = (y, n) => new Date(y.getFullYear(), y.getMonth(), y.getDate() + n);
  const start = day(first1, -((first1.getDay() - ws + 7) % 7)), end = day(last, (ws + 6 - last.getDay() + 7) % 7), selKey = HQCore.ymd(sel);
  const map = monthItems(plugin, res, start, end, today), hide = store.get('cal-hide-done') === 'yes';
  // Registered classes repeat here by themselves, from class times and the term's dates
  const taught = runningCourses(plugin), shown = store.get('cal-hide-classes') !== 'yes', codes = shortCodes(taught), classesAt = (d) => (shown && taught.length ? HQCore.classesOn(taught, d, plugin.records.terms) : []);
  if (hide) for (const [k, l] of map) map.set(k, l.filter((x) => !x.done));
  // Pick a day and redraw; `focus` puts the keyboard back on the control that was used
  const go = (d, focus) => { plugin.calDay = HQCore.ymd(d) === todayStr() ? null : HQCore.ymd(d); el.empty(); RENDER.month(el, plugin, res); const f = focus && el.querySelector(focus); if (f) f.focus(); };
  // Another month opens on today, or on its first day with something due
  const goMonth = (n, focus) => {
    const a = new Date(sel.getFullYear(), sel.getMonth() + n, 1), b = new Date(a.getFullYear(), a.getMonth() + 1, 0);
    if (today >= a && today <= b) { go(today, focus); return; }
    const busy = [...monthItems(plugin, res, a, b, today)].filter(([, l]) => l.some((i) => !i.done)).map(([k]) => k).sort()[0];
    go(busy ? HQCore.parseDate(busy) : a, focus);
  };

  const wrap = el.createDiv({ cls: 'hq-mo' }), left = wrap.createDiv({ cls: 'hq-mo-main' });
  const bar = left.createDiv({ cls: 'hq-mo-bar' }), name = fmtDate(first1, { month: 'long', year: 'numeric' });
  bar.createEl('h2', { cls: 'hq-h-title', text: name, attr: { 'aria-live': 'polite' } });
  const nav = bar.createDiv({ cls: 'hq-mo-nav' });
  iconBtn(nav, 'chevron-left', 'Previous month', () => goMonth(-1, '.hq-mo-prev'), 'hq-mo-prev');
  const bt = nav.createEl('button', { cls: 'hq-textbtn hq-mo-now', text: 'Today' }); bt.disabled = selKey === todayStr(); bt.addEventListener('click', () => go(today, '.hq-mo-day.is-on'));
  iconBtn(nav, 'chevron-right', 'Next month', () => goMonth(1, '.hq-mo-next'), 'hq-mo-next');

  const hd = nav.createEl('button', { cls: 'hq-link-btn hq-mo-hide', text: hide ? 'Show finished' : 'Hide finished' });
  hd.addEventListener('click', () => { store.set('cal-hide-done', hide ? null : 'yes'); go(sel, '.hq-mo-hide'); });
  if (taught.length) nav.createEl('button', { cls: 'hq-link-btn hq-mo-classes', text: shown ? 'Hide classes' : 'Show classes' }).addEventListener('click', () => { store.set('cal-hide-classes', shown ? 'yes' : null); go(sel, '.hq-mo-classes'); });

  // One Tab stop for the month; arrow keys move between days, Page Up and Page Down between months
  const grid = left.createDiv({ cls: 'hq-mo-grid', attr: { role: 'grid', 'aria-label': `${name}. Arrow keys move between days.` } });
  const long = weekdayNames('long'), narrow = weekdayNames('narrow'), hr = grid.createDiv({ cls: 'hq-mo-row is-head', attr: { role: 'row' } });
  weekdayNames('short').forEach((n, i) => { const h = hr.createDiv({ cls: 'hq-mo-dow', attr: { role: 'columnheader', 'aria-label': long[i] } }); h.createSpan({ cls: 'hq-mo-wide', text: n }); h.createSpan({ cls: 'hq-mo-slim', text: narrow[i] }); });
  let row = null; const marks = new Set();
  for (let i = 0, d = start; d <= end; i++, d = day(start, i)) {
    if (i % 7 === 0) row = grid.createDiv({ cls: 'hq-mo-row', attr: { role: 'row' } });
    const at = d, k = HQCore.ymd(d), items = map.get(k) || [], on = k === selKey, isToday = k === todayStr(), open = items.filter((x) => !x.done), cls = classesAt(d);
    const label = `${fmtDate(d, { weekday: 'long', month: 'long', day: 'numeric' })}${isToday ? ', today' : ''}. ${items.length ? items.slice(0, 6).map((x) => [x.title, x.full, x.late ? 'overdue' : KIND_WORD[x.kind], x.done ? 'done' : ''].filter(Boolean).join(', ')).join('; ') + (items.length > 6 ? `; ${items.length - 6} more` : '') : 'Nothing due'}`;
    const c = row.createDiv({ cls: 'hq-mo-day' + (d.getMonth() !== sel.getMonth() ? ' is-out' : '') + (isToday ? ' is-today' : '') + (on ? ' is-on' : ''), attr: { role: 'gridcell', tabindex: on ? '0' : '-1', 'aria-selected': String(on), 'aria-current': isToday ? 'date' : null, 'aria-label': label } });
    c.addEventListener('click', () => go(at, '.hq-mo-day.is-on'));
    const nb = c.createDiv({ cls: 'hq-mo-num' }); nb.createEl('b', { text: String(d.getDate()) }); if (isToday) nb.createSpan({ cls: 'hq-mo-wide', text: 'Today' });
    // Wide: names, on up to two lines each
    const list = c.createDiv({ cls: 'hq-mo-items' }), max = items.length > 3 ? 2 : 3;
    for (const it of items.slice(0, max)) {
      const e = list.createDiv({ cls: `hq-mo-it k-${it.kind}` + (it.done ? ' is-done' : '') + (it.late ? ' is-late' : ''), attr: { title: [it.full, it.title].filter(Boolean).join(' ') } });
      if (it.full) tint(e, it.full, it.course);
      const w = [it.code, kindWord(it)].filter(Boolean).join(' '); if (w) { e.createEl('b', { text: w }); e.appendText(' '); }
      e.createSpan({ text: it.title });
    }
    if (items.length > max) list.createDiv({ cls: 'hq-mo-more', text: `${items.length - max} more` });
    // Narrow: one mark each, whose shape is the kind
    if (cls.length) {
      const box = c.createDiv({ cls: 'hq-mo-cls' }), few = cls.length + Math.min(items.length, max) <= 4;
      if (few) for (const x of cls) { const l = tint(box.createDiv({ attr: { title: `${x.code}, ${clockShort(x.start)} to ${clockShort(x.end)}` } }), x.code, x.path); l.createSpan({ text: clockShort(x.start) }); l.appendText(' '); l.createEl('b', { text: codes.get(x.path) || x.code }); }
      else box.createDiv({ text: plural(cls.length, 'class', 'classes') });
    }
    const mk = c.createDiv({ cls: 'hq-mo-marks' }), show = open.length ? open : items, fit = show.length > 3 ? 2 : 3;
    for (const it of show.slice(0, fit)) { markOf(mk, it); marks.add(it.late ? 'late' : it.done ? 'done' : it.kind); }
    if (show.length > fit) mk.createSpan({ text: `+${show.length - fit}` });
    if (cls.length && show.length < 3) { markOf(mk, { kind: 'class' }); marks.add('class'); }
  }
  grid.addEventListener('keydown', (e) => {
    const wd = (sel.getDay() - ws + 7) % 7, step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -wd, End: 6 - wd }[e.key];
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (step !== undefined) { e.preventDefault(); go(day(sel, step), '.hq-mo-day.is-on'); }
    else if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault(); const n = e.key === 'PageUp' ? -1 : 1, days = new Date(sel.getFullYear(), sel.getMonth() + n + 1, 0).getDate();
      go(new Date(sel.getFullYear(), sel.getMonth() + n, Math.min(sel.getDate(), days)), '.hq-mo-day.is-on');
    } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); const f = el.querySelector('.hq-mo-side a, .hq-mo-side button'); if (f) f.focus(); }
  });
  dayPanel(plugin, res, wrap.createEl('section', { cls: 'hq-mo-side', attr: { 'aria-label': 'The day you picked' } }), sel, map.get(selKey) || [], today, go);
  // Phones show marks instead of names; what they mean comes last, so the day's list stays in view
  if (marks.size) {
    const key = wrap.createDiv({ cls: 'hq-mo-key', attr: { 'aria-hidden': 'true' } });
    for (const [k, l] of [['late', 'Overdue'], ['exam', 'Exam'], ['work', 'Class work'], ['bill', 'Bill'], ['todo', 'To-do'], ['event', 'Event'], ['class', 'Classes'], ['done', 'Done']]) if (marks.has(k)) { const s = key.createSpan(); markOf(s, { kind: k, late: k === 'late', done: k === 'done' }); s.appendText(l); }
  }
};
function markOf(parent, it) { const m = parent.createSpan({ cls: 'hq-mark k-' + (it.late ? 'late' : it.done ? 'done' : it.kind) }); if (it.late) m.setText('!'); if (it.full) tint(m, it.full, it.course); return m; }

// One day in full. Its rows work like the ones on Home and Tasks: tick, edit, pay.
function dayPanel(plugin, res, box, d, items, today, go) {
  const R = plugin.records, n = daysTo(d, today), mine = (t) => !t.fm.done && t.fm.date && taskInActiveTerm(plugin, t);
  head(box, fmtDate(d, { weekday: 'long', month: 'long', day: 'numeric' }), { note: n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : n > 0 ? `in ${n} days` : `${-n} days ago` });
  const part = (title, tone) => { const s = box.createDiv({ cls: 'hq-mo-part' }); if (title) head(s, title, { tone, level: 'h3' }); return s; };
  if (n === 0) {
    const late = R.tasks.filter((t) => mine(t) && taskDate(t) && taskDate(t) < today).map((x) => ({ x, d: taskDate(x) }))
      .concat(personalItems(plugin).map((p) => ({ p, d: HQCore.parseDate(p.date) })).filter((o) => o.d && o.d < today)).sort((a, b) => a.d - b.d);
    if (late.length) { const s = part('Overdue', 'late'); for (const o of late) if (o.x) dueRow(plugin, res, s, o.x, daysTo(o.d, today)); else todoLine(plugin, s, o.p, daysTo(o.d, today)); if (items.length) part('Due today'); }
  }
  const list = box.createDiv({ cls: 'hq-mo-due' });
  for (const it of items) {
    if (it.task) { if (it.done) doneLine(plugin, list, it.task); else dueRow(plugin, res, list, it.task, it.late ? n : 0); }
    else if (it.bill) billRow(plugin, res, list, it.bill, today, d);
    else if (it.todo) todoLine(plugin, list, it.todo, it.late ? n : 0);
    else { const r = dueLine(list, 'is-event'); r.main.createSpan({ cls: 'hq-wr-title', text: it.title }); r.right.setText([it.ev.time, it.ev.cal].filter(Boolean).join(', ')); }
  }
  if (!items.length) {
    const q = list.createDiv({ cls: 'hq-quiet', text: 'Nothing due. ' }), next = R.tasks.filter((t) => mine(t) && taskDate(t) && taskDate(t) > d && taskDate(t) >= today).sort((a, b) => taskDate(a) - taskDate(b))[0];
    if (next) { const nd = taskDate(next), b = q.createEl('button', { cls: 'hq-link-btn', text: `Next is ${titleOf(next)}, ${dayWord(nd, today).replace(/^on /, '')}` }); b.addEventListener('click', () => go(nd, '.hq-mo-day.is-on')); }
  }
  const classes = HQCore.classesOn(runningCourses(plugin), d, R.terms, true), key = HQCore.ymd(d);
  if (!classes.length) return;
  const s = box.createDiv({ cls: 'hq-mo-part' }); head(s, 'Classes', { level: 'h3' });
  for (const c of classes) {
    const r = s.createDiv({ cls: 'hq-class has-more' + (c.off ? ' is-off' : '') }); r.createSpan({ cls: 'hq-class-at', text: clockShort(c.start) });
    const m = r.createDiv(), a = m.createEl('a', { href: '#' }); courseDot(a, c.code, c.path); a.addEventListener('click', (e) => { e.preventDefault(); openCourse(plugin, c.path); });
    m.createDiv({ cls: 'hq-quiet', text: c.rest && c.rest.from !== c.rest.to ? `Break until ${fmtDate(HQCore.parseDate(c.rest.to), { month: 'short', day: 'numeric' })}` : c.off ? 'No class this day' : [roomText(c.room), `until ${clockShort(c.end)}`].filter(Boolean).join(', ') });
    const rec = R.courses.find((x) => x.path === c.path), menu = (x) => {
      // A day off for the whole term is changed for the whole term
      if (c.rest) menuItem(x, 'Edit breaks and holidays…', 'pencil', () => new TermModal(plugin, R.terms.find((t) => t.path === courseTerm(rec))).open());
      else menuItem(x, c.off ? 'Class is on after all' : 'No class this day', c.off ? 'rotate-ccw' : 'calendar-x', () => setNoClass(plugin, c.path, key, !c.off));
      menuItem(x, remindsFor(rec) ? `Mute reminders for ${c.code}` : `Remind me before ${c.code}`, remindsFor(rec) ? 'bell-off' : 'bell', () => setFmUndoable(plugin, c.path, { class_reminders: remindsFor(rec) ? false : null }, remindsFor(rec) ? `No reminders for ${c.code}` : `Reminders on for ${c.code}`));
      menuItem(x, 'Edit class times…', 'pencil', () => new CourseModal(plugin, { rec, focus: 'times' }).open());
    };
    moreButton(r, `More for ${c.code}`, menu); rowMenu(r, menu);
  }
  const acts = s.createDiv({ cls: 'hq-links' }), on = classes.filter((c) => !c.off), day = classes.filter((c) => c.rest && c.rest.from === c.rest.to);
  if (new Set(on.map((c) => c.path)).size > 1) acts.createEl('button', { cls: 'hq-link-btn', text: 'No classes this day' }).addEventListener('click', () => setDayOff(plugin, key, true, on));
  else if (day.length) acts.createEl('button', { cls: 'hq-link-btn', text: 'Classes are on after all' }).addEventListener('click', () => setDayOff(plugin, key, false, day));
  acts.createEl('button', { cls: 'hq-link-btn', text: 'Reminders and sync' }).addEventListener('click', () => new ScheduleModal(plugin).open());
}

// External calendar events from Full Calendar Remastered's in-memory cache (read-only).
// Local calendars (tasks, bills) are skipped because the HQ already shows them.
function externalEvents(plugin, from, to) {
  try {
    const fc = plugin.app.plugins.plugins['full-calendar-remastered'];
    const cache = fc && (fc.cache || (fc.getCache && fc.getCache()));
    if (!cache || !cache.getAllEvents) return [];
    const sources = (fc.settings && fc.settings.calendarSources) || [];
    const out = [];
    for (const group of cache.getAllEvents()) {
      const src = sources.find((s) => s.id === group.id);
      if (!src || src.type === 'local') continue;
      for (const e of group.events || []) {
        const ev = e.event || e;
        if (ev.type && ev.type !== 'single') continue; // recurring series are shown in the calendar view itself
        const d = ev.date && HQCore.parseDate(ev.date);
        if (!d || d < from || d > to) continue;
        out.push({ date: d, title: ev.title || '(untitled)', time: ev.allDay ? '' : (ev.startTime || ''), cal: src.name || src.type });
      }
    }
    return out;
  } catch (e) { console.warn('Launo: could not read calendar cache', e); return []; }
}

// ---------- Full Calendar: show a task's own `done` on its event (display only) ----------
function markCalendarDone(plugin, root) {
  const els = root.querySelectorAll('.fc-event[data-event-id]'); if (!els.length || !plugin.records) return { events: 0, mapped: 0 };
  // Read-only: each Full Calendar view keeps a FullCalendar instance whose events carry the note path as extendedProps.uid.
  const calendars = [];
  plugin.app.workspace.iterateAllLeaves((leaf) => { const c = leaf.view && leaf.view.fullCalendarView; if (c && typeof c.getEventById === 'function') calendars.push(c); });
  if (!calendars.length) return { events: els.length, mapped: 0 };
  const pathOf = (id) => { for (const c of calendars) { try { const ev = c.getEventById(id); const uid = ev && ev.extendedProps && ev.extendedProps.uid; if (uid) return String(uid); } catch (e) { /* ignore */ } } return null; };
  const done = new Set(plugin.records.tasks.filter((t) => t.fm.done === true).map((t) => t.path));
  let mapped = 0;
  for (const el of els) {
    const p = pathOf(el.getAttribute('data-event-id'));
    if (p) mapped++;
    const isDone = !!p && done.has(p);
    if (el.classList.contains('hq-event-done') !== isDone) { el.classList.toggle('hq-event-done', isDone); el.classList.toggle('is-completed', isDone); }
    const tone = p ? courseTone(taskCourseCode(plugin, p)) : null;
    if ((el.style.getPropertyValue('--hq-ev') || null) !== tone) { if (tone) el.style.setProperty('--hq-ev', tone); else el.style.removeProperty('--hq-ev'); }
    const harness = el.closest('.fc-daygrid-event-harness, .fc-timegrid-event-harness, .fc-list-event');
    if (harness && harness.classList.contains('hq-event-done') !== isDone) { harness.classList.toggle('hq-event-done', isDone); harness.classList.toggle('is-completed', isDone); }
  }
  return { events: els.length, mapped };
}

// ---------- calendar: right-click an event that is an HQ task or bill ----------
function calendarMenus(plugin) {
  plugin.registerDomEvent(plugin.app.workspace.containerEl.ownerDocument, 'contextmenu', (e) => {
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
