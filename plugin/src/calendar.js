// =================================================================
// Calendar: month grid (academic, exams, bills, personal, connected calendars)
// =================================================================
RENDER.month = function (el, plugin, res) {
  const R = plugin.records, F = res.fields;
  const today = HQCore.parseDate(todayStr());
  const off = plugin.calOffset || 0;
  const first = new Date(today.getFullYear(), today.getMonth() + off, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
  const ws = CFG.weekStart || 0, lead = (first.getDay() - ws + 7) % 7, tail = (ws + 6 - last.getDay() + 7) % 7;
  const start = new Date(first); start.setDate(1 - lead);
  const end = new Date(last); end.setDate(last.getDate() + tail);
  const key = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const map = new Map(); const add = (d, it) => { if (!d || d < start || d > end) return; const k = key(d); if (!map.has(k)) map.set(k, []); map.get(k).push(it); };
  for (const t of R.tasks) { if (!t.fm.date) continue; const k = taskKind(plugin, t); add(HQCore.parseDate(t.fm.date), { kind: k === 'exam' ? 'exam' : 'acad', text: taskLabel(t), code: courseCode(t), course: (t.fm.course || [])[0], title: titleOf(t), path: t.path, done: !!t.fm.done }); }
  for (const b of R.bills) { const nd = F.get(b.path).next_due; if (!nd || b.fm.active === false) continue; add(HQCore.parseDate(nd), { kind: 'fin', text: `${b.fm.bill} ${fmtMoney(b.fm.amount)}`, path: b.path }); }
  for (const p of (plugin.personal || []).filter((x) => x.date)) add(HQCore.parseDate(p.date), { kind: 'personal', text: p.text, path: 'Inbox.md', done: p.done });
  for (const e of externalEvents(plugin, start, end)) add(e.date, { kind: 'event', text: (e.time ? e.time + ' ' : '') + e.title });

  const head = el.createDiv({ cls: 'hq-cal-head' });
  head.createEl('h2', { cls: 'hq-cal-title', text: fmtDate(first, { month: 'long', year: 'numeric' }) });
  const navb = head.createDiv({ cls: 'hq-cal-nav' });
  const go = (d) => { plugin.calOffset = d; el.empty(); RENDER.month(el, plugin, res); };
  const b1 = navb.createEl('button', { cls: 'hq-icon-btn', attr: { 'aria-label': 'Previous month' } }); setIcon(b1, 'chevron-left'); b1.addEventListener('click', () => go(off - 1));
  const bt = navb.createEl('button', { cls: 'hq-textbtn', text: 'Today' }); bt.disabled = off === 0; bt.addEventListener('click', () => go(0));
  const b2 = navb.createEl('button', { cls: 'hq-icon-btn', attr: { 'aria-label': 'Next month' } }); setIcon(b2, 'chevron-right'); b2.addEventListener('click', () => go(off + 1));
  // The legend names only the kinds this month actually has
  const present = new Set([...map.values()].flat().map((i) => i.kind));
  const legend = head.createDiv({ cls: 'hq-legend' });
  for (const [k, l] of [['acad', 'Academic'], ['exam', 'Exam'], ['fin', 'Bill'], ['personal', 'To-do'], ['event', 'Calendar event']]) { if (!present.has(k)) continue; const s = legend.createSpan({ cls: 'hq-legend-item' }); s.createSpan({ cls: 'hq-dot k-' + k }); s.appendText(l); }

  // A plain grid of days: each item is a link, so Tab reaches it and Enter opens it
  const grid = el.createDiv({ cls: 'hq-cal' });
  weekdayNames('short').forEach((n, i) => { const h = grid.createDiv({ cls: 'hq-cal-dow', attr: { 'aria-hidden': 'true' } }); h.createSpan({ cls: 'hq-dow-long', text: n }); h.createSpan({ cls: 'hq-dow-short', text: weekdayNames('narrow')[i] }); });
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const items = map.get(key(d)) || [];
    const out = d.getMonth() !== first.getMonth(), isToday = d.getTime() === today.getTime(), past = d < today;
    const dayName = fmtDate(d, { weekday: 'long', month: 'long', day: 'numeric' });
    const cell = grid.createDiv({ cls: 'hq-cal-cell' + (out ? ' is-out' : '') + (isToday ? ' is-today' : '') + (past ? ' is-past' : '') + (items.length ? ' has-items' : '') });
    // The day number picks the day; its full list shows under the grid (on a phone the cells only fit dots)
    const sel = (plugin.calDay || key(today)) === key(d);
    if (sel) cell.addClass('is-selected');
    const nb = cell.createEl('button', { cls: 'hq-cal-num', text: String(d.getDate()), attr: { 'aria-label': `${dayName}${isToday ? ', today' : ''}, ${items.length ? items.length + (items.length === 1 ? ' item' : ' items') : 'nothing'}`, 'aria-pressed': sel ? 'true' : 'false' } });
    const dk = key(d); nb.addEventListener('click', () => { plugin.calDay = dk; el.empty(); RENDER.month(el, plugin, res); el.querySelector('.hq-cal-day')?.scrollIntoView({ block: 'nearest' }); });
    items.sort((a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0));
    const show = items.slice(0, 3);
    for (const it of show) {
      const e = it.path ? cell.createEl('a', { href: '#', cls: 'hq-cal-ev k-' + it.kind + (it.done ? ' is-done' : ''), attr: { title: it.text, 'aria-label': `${it.text}, ${dayName}${it.done ? ', done' : ''}` } })
        : cell.createDiv({ cls: 'hq-cal-ev k-' + it.kind, attr: { title: it.text } });
      if (it.code) tint(e, it.code, it.course); // the dot's colour is the course, its shape the kind
      e.createSpan({ cls: 'hq-dot k-' + it.kind, attr: { 'aria-hidden': 'true' } });
      // A finished task strikes its title, never its course code
      const tx = e.createSpan({ cls: 'hq-cal-ev-text' });
      if (it.code && it.title) { tx.createSpan({ cls: 'hq-cal-ev-code', text: it.code + ' ' }); tx.createSpan({ cls: 'hq-cal-ev-title', text: it.title }); } else tx.createSpan({ cls: 'hq-cal-ev-title', text: it.text });
      if (it.path) openLink(plugin, e, it.path);
    }
    if (items.length > 3) {
      const rest = items.slice(3);
      const mb = cell.createEl('button', { cls: 'hq-cal-more', attr: { 'aria-label': `${rest.length} more on ${dayName}`, 'aria-haspopup': 'menu' } });
      mb.dataset.d = String(+d); mb.createSpan({ text: `+${rest.length}` }); mb.createSpan({ cls: 'hq-cal-more-word', text: ' more' });
      mb.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); if (ev.detail === 0 || el.offsetWidth < 600) { plugin.calDay = key(new Date(+mb.dataset.d)); el.empty(); RENDER.month(el, plugin, res); return; } const m = new Menu(); for (const it of rest) m.addItem((mi) => { mi.setTitle(it.text + (it.done ? ' (done)' : '')); if (it.path) mi.onClick(() => plugin.open(it.path)); else mi.setDisabled(true); }); const r = mb.getBoundingClientRect(); m.showAtPosition({ x: r.left, y: r.bottom + 4 }); });
    }
  }
  // The selected day (today by default), with anything overdue when it is today
  const dkSel = plugin.calDay || key(today);
  let selDate = null; for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) if (key(d) === dkSel) selDate = new Date(d);
  if (!selDate) { plugin.calDay = null; selDate = today; }
  const box = el.createEl('section', { cls: 'hq-cal-day', attr: { 'aria-live': 'polite' } });
  const isT = selDate.getTime() === today.getTime();
  box.createEl('h3', { cls: 'hq-cal-day-h', text: (isT ? 'Today · ' : '') + fmtDate(selDate, { weekday: 'long', month: 'long', day: 'numeric' }) });
  const listOf = (items) => { const ul = box.createDiv({ cls: 'hq-cal-daylist' }); for (const it of items) {
    const r = it.path ? ul.createEl('a', { href: '#', cls: 'hq-cal-dayrow k-' + it.kind + (it.done ? ' is-done' : '') }) : ul.createDiv({ cls: 'hq-cal-dayrow k-' + it.kind });
    if (it.code) tint(r, it.code, it.course);
    r.createSpan({ cls: 'hq-dot k-' + it.kind, attr: { 'aria-hidden': 'true' } });
    const tx = r.createSpan({ cls: 'hq-cal-ev-text' });
    if (it.code && it.title) { tx.createSpan({ cls: 'hq-cal-ev-code', text: it.code + ' ' }); tx.createSpan({ cls: 'hq-cal-ev-title', text: it.title }); } else tx.createSpan({ cls: 'hq-cal-ev-title', text: it.text });
    r.createSpan({ cls: 'hq-cal-dayrow-kind', text: { acad: 'Class work', exam: 'Exam', fin: 'Bill', personal: 'To-do', event: 'Event' }[it.kind] + (it.done ? ' · done' : '') });
    if (it.path) openLink(plugin, r, it.path); } };
  if (isT) {
    const late = R.tasks.filter((t) => !t.fm.done && t.fm.date && taskInActiveTerm(plugin, t) && HQCore.parseDate(t.fm.date) < today).map((t) => ({ kind: taskKind(plugin, t) === 'exam' ? 'exam' : 'acad', text: taskLabel(t), code: courseCode(t), course: (t.fm.course || [])[0], title: titleOf(t), path: t.path }));
    if (late.length) { box.createDiv({ cls: 'hq-cal-day-sub hq-bad', text: `Overdue (${late.length})` }); listOf(late); }
  }
  const its = (map.get(key(selDate)) || []);
  if (its.length) listOf(its); else box.createDiv({ cls: 'hq-quiet', text: 'Nothing on this day.' });
};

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
  } catch (e) { console.warn('Student Tracker: could not read calendar cache', e); return []; }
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
