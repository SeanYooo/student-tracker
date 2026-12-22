// =====================================================================
// Courses page: course list and week on the left, one course on the right
// =====================================================================
// The page heading: the term shown and its average, then how much of it is graded
function coursesHeadline(plugin, res) {
  const terms = sortedTerms(plugin), view = terms.find((t) => t.path === viewedTermPath(plugin));
  if (!view) return { title: 'Courses', sub: '' };
  const vt = res.terms.find((t) => t.path === view.path), cs = coursesIn(plugin, view.path).filter((c) => c.fm.status !== 'Withdrawn');
  const name = view.period || view.code, avg = vt && vt.average !== null ? `, ${avgName()} ${fmtAvg(vt.average)}` : '';
  if (!cs.length || !vt) return { title: name + avg, sub: '' };
  const off = cs.filter((c) => !blank(c.fm.official_grade)).length, all = vt.graded_units >= vt.total_units;
  const units = !vt.graded_units ? 'No course has a grade yet.' : all ? `All ${plural(vt.total_units, 'unit')} have ${off === cs.length ? 'an official' : off ? 'a' : 'a calculated'} grade.` : `${vt.graded_units} of ${plural(vt.total_units, 'unit')} have a grade so far.`;
  const official = !vt.graded_units || off === cs.length ? '' : off ? ` ${off} of ${cs.length} are official.` : ' None are official yet.';
  const honors = honorsOn() && vt.honors ? ` ${vt.honors}.` : '';
  return { title: name + avg, sub: units + official + honors };
}

RENDER['acad-manager'] = function (el, plugin, res) {
  const terms = sortedTerms(plugin);
  if (!terms.length) {
    emptyState(el, 'No terms yet. Create the current term, then add its courses.', ['New term', () => new TermModal(plugin).open()]); return;
  }
  const active = activeTermRec(plugin), view = terms.find((t) => t.path === viewedTermPath(plugin)) || active;
  const courses = coursesIn(plugin, view.path);
  const cc = el.createDiv({ cls: 'hq-cc' }), side = cc.createEl('aside', { cls: 'hq-cc-side' });
  if (!courses.length) {
    termTools(plugin, res, side, terms, view, active);
    emptyState(cc.createDiv({ cls: 'hq-cc-main' }), `No courses in ${view.code} yet. Add each one with its grade components from the syllabus.`, ['Add course', () => new CourseModal(plugin, { term: view.path }).open()]);
    return;
  }
  let sel = store.get('view-course');
  if (!courses.some((c) => c.path === sel)) sel = courses[0].path;
  const list = side.createDiv({ cls: 'hq-cswitch', attr: { role: 'tablist', 'aria-label': 'Courses' } });
  for (const c of courses) {
    const f = res.fields.get(c.path) || {}, on = c.path === sel, wait = tasksOf(plugin, c.path).filter((t) => needsScore(plugin, t)).length;
    const b = list.createEl('button', { cls: 'hq-ci' + (on ? ' is-on' : '') + (c.fm.status === 'Withdrawn' ? ' is-off' : ''), attr: { role: 'tab', 'aria-selected': String(on), 'data-hq-key': 'course:' + c.path } });
    courseDot(b.createSpan({ cls: 'hq-ci-code' }), c.fm.course_code || baseName(c.path), c.path);
    b.createEl('b', { cls: isFail(f.final_grade) ? 'hq-bad' : '', text: fmtGrade(f.final_grade) || '–' });
    b.createSpan({ cls: 'hq-ci-title', text: [c.fm.course_title, c.fm.status === 'Withdrawn' ? 'withdrawn' : wait ? `${plural(wait, 'score')} to enter` : null].filter(Boolean).join(', ') });
    b.addEventListener('click', () => { store.set('view-course', c.path); rerender(plugin); });
    if (on && b.scrollIntoView) window.requestAnimationFrame(() => { if (list.scrollWidth > list.clientWidth) list.scrollLeft = Math.max(0, b.offsetLeft - list.offsetLeft - 24); });
  }
  const main = cc.createDiv({ cls: 'hq-cc-main' });
  courseWorkspace(main, plugin, res, courses.find((c) => c.path === sel));
  const under = side.createDiv({ cls: 'hq-cc-under' });
  weekTable(plugin, under, courses, view, active);
  termTools(plugin, res, under, terms, view, active);
};

// Which term is shown, and what can be done with it
function termTools(plugin, res, parent, terms, view, active) {
  const sec = parent.createEl('section', { cls: 'hq-group hq-term' }), status = statusOf(plugin, view), vt = res.terms.find((t) => t.path === view.path);
  head(sec, 'Term', { note: status === 'Active' ? null : status.toLowerCase() });
  if (terms.length > 1) {
    const pick = sec.createEl('select', { cls: 'dropdown hq-term-pick', attr: { 'aria-label': 'Term shown', 'data-hq-key': 'sem-select' } });
    for (const y of [...new Set(terms.map((t) => t.year))].reverse()) {
      const og = pick.createEl('optgroup', { attr: { label: String(y) } });
      for (const t of terms.filter((x) => x.year === y).reverse()) { const s = statusOf(plugin, t); og.createEl('option', { value: t.path, text: `${t.code}${s === 'Active' ? '' : `, ${s.toLowerCase()}`}` }); }
    }
    pick.value = view.path;
    pick.addEventListener('change', () => { store.set('view-term', pick.value); store.set('view-course', null); rerender(plugin); });
  }
  const graded = res.terms.filter((t) => t.graded_units > 0), say = [];
  if (vt && estimatesInTerm(plugin, vt.path).length) { const st = simulate(plugin, res).terms.find((x) => x.path === vt.path); if (st && st.average !== null) say.push(`${avgName()} ${fmtAvg(st.average)} with your estimates.`); }
  if (graded.length > 1) { const u = graded.reduce((a, t) => a + t.graded_units, 0), q = graded.reduce((a, t) => a + t.total_points, 0); say.push(`Overall ${avgName()} ${fmtAvg(q / u)} over ${graded.length} terms.`); }
  if (say.length) sec.createDiv({ cls: 'hq-quiet', text: say.join(' ') });
  const acts = sec.createDiv({ cls: 'hq-links' }), link = (t, fn) => acts.createEl('button', { cls: 'hq-link-btn', text: t }).addEventListener('click', fn);
  if (view.path !== (active && active.path)) link('Make active', async () => { await setActiveTerm(plugin, view.path); new Notice(`${view.code} is now the active term`); });
  if (status === 'Completed') link('Archive', async () => { await setFm(plugin, view.path, { status: 'Archived' }); new Notice(`Archived ${view.code}. Its records and grades are kept.`); });
  if (status === 'Archived') link('Unarchive', async () => { await setFm(plugin, view.path, { status: 'Completed' }); });
  link('Edit term', () => new TermModal(plugin, view.rec).open());
  link('New term', () => new TermModal(plugin).open());
  openLink(plugin, acts.createEl('a', { cls: 'hq-plain-link', text: 'Compare courses', href: '#' }), 'Academics/Academics.md');
}

// ---------- class times ----------
// The shortest name that still tells these courses apart: "101" for SAMPLE 101 when no other course ends in 101
function shortCodes(courses) {
  const last = (c) => { const m = /\s(\S*\d\S*)$/.exec(String(c.fm.course_code || '').trim()); return m ? m[1] : null; };
  const n = new Map(); for (const c of courses) n.set(last(c), (n.get(last(c)) || 0) + 1);
  return new Map(courses.map((c) => [c.path, last(c) && n.get(last(c)) === 1 ? last(c) : c.fm.course_code || baseName(c.path)]));
}
const dayName = (d, weekday) => fmtDate(new Date(2023, 0, 1 + d), { weekday }); // January 1, 2023 was a Sunday
const joinAnd = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`);
// "Tue and Thu 9:30 to 11:00, Room A102"
function meetingText(meetings) {
  const by = new Map();
  for (const m of meetings) { const k = [m.start, m.end, m.room].join('|'); if (!by.has(k)) by.set(k, { m, days: [] }); by.get(k).days.push(m.day); }
  return [...by.values()].map(({ m, days }) => `${joinAnd(days.map((d) => dayName(d, 'short')))} ${clockShort(m.start)} to ${clockShort(m.end)}${m.room ? `, ${roomText(m.room)}` : ''}`).join('; ');
}
function weekTable(plugin, parent, courses, view, active) {
  const running = courses.filter((c) => c.fm.status !== 'Withdrawn');
  const all = running.flatMap((c) => HQCore.parseMeetings(c.fm.class_times).meetings.map((m) => ({ ...m, c })));
  if (!all.length) {
    if (!running.length || view.path !== (active && active.path)) return;
    const b = parent.createEl('button', { cls: 'hq-link-btn hq-week-add', text: 'Add class times' });
    b.addEventListener('click', () => new CourseModal(plugin, { rec: running.find((c) => c.path === store.get('view-course')) || running[0], focus: 'times' }).open()); return;
  }
  const sec = parent.createEl('section', { cls: 'hq-group hq-week' }), names = shortCodes(courses), now = new Date();
  const next = view.path === (active && active.path) ? HQCore.nextClass(running, now, plugin.records.terms) : null;
  const h = head(sec, 'Week');
  if (next) h.createSpan({ cls: 'hq-h-note hq-h-end', text: `next: ${names.get(next.path)}, ${HQCore.ymd(next.date) === todayStr() ? '' : fmtDate(next.date, { weekday: 'short' }) + ' '}${clockShort(next.start)}` });
  const days = [1, 2, 3, 4, 5]; if (all.some((m) => m.day === 6 || m.day === 0)) days.push(6); if (all.some((m) => m.day === 0)) { if ((CFG.weekStart || 0) === 0) days.unshift(0); else days.push(0); }
  const from = Math.floor(Math.min(...all.map((m) => m.start)) / 60), to = Math.ceil(Math.max(...all.map((m) => m.end)) / 60), hours = to - from;
  const tt = sec.createDiv({ cls: 'hq-tt' }); tt.style.setProperty('--hq-hours', String(hours));
  const hr = tt.createDiv({ cls: 'hq-tt-hours', attr: { 'aria-hidden': 'true' } });
  for (let i = 0; i < hours; i++) { const x = hr.createSpan({ text: clock((from + i) * 60).replace(/:00.*$/, '') }); x.style.top = `${i / hours * 100}%`; }
  for (const d of days) {
    const col = tt.createDiv({ cls: 'hq-tt-day' + (d === now.getDay() ? ' is-today' : '') });
    col.createDiv({ cls: 'hq-tt-name', text: dayName(d, 'short') });
    const box = col.createDiv({ cls: 'hq-tt-col' }), lanes = [];
    const list = all.filter((m) => m.day === d).sort((a, b) => a.start - b.start);
    for (const m of list) { let l = lanes.findIndex((end) => end <= m.start); if (l < 0) l = lanes.push(0) - 1; lanes[l] = m.end; m.lane = l; }
    for (const m of list) {
      const text = `${m.c.fm.course_code}, ${dayName(d, 'long')} ${clock(m.start)} to ${clock(m.end)}${m.room ? `, ${roomText(m.room)}` : ''}`;
      const b = box.createEl('button', { cls: 'hq-tt-class', text: names.get(m.c.path), attr: { title: text, 'aria-label': text } });
      tint(b, m.c.fm.course_code, m.c.path);
      b.style.top = `${(m.start - from * 60) / (hours * 60) * 100}%`; b.style.height = `${(m.end - m.start) / (hours * 60) * 100}%`;
      b.style.left = `${m.lane / lanes.length * 100}%`; b.style.width = `${100 / lanes.length}%`;
      b.addEventListener('click', () => openCourse(plugin, m.c.path));
    }
  }
}

// ---------- absences: dates on the course, against the limit you typed ----------
async function setAbsences(plugin, c, dates, msg) {
  const before = HQCore.absenceInfo(c.fm).dates;
  try { await setFm(plugin, c.path, { absences: dates.length ? [...new Set(dates)].sort() : null }); } catch (e) { new Notice('Could not save: ' + e.message); return; }
  toast(msg, () => setFm(plugin, c.path, { absences: before.length ? before : null }));
}
function absenceSection(plugin, ws, c) {
  const a = HQCore.absenceInfo(c.fm), name = c.fm.course_code || baseName(c.path);
  if (!a.used && a.limit === null && !HQCore.parseMeetings(c.fm.class_times).meetings.length) return;
  const sec = ws.createEl('section', { cls: 'hq-ws-sec' }), h = head(sec, 'Absences');
  if (a.limit === null) { const b = h.createEl('button', { cls: 'hq-h-link', text: 'Set a limit' }); b.addEventListener('click', () => new CourseModal(plugin, { rec: c, focus: 'limit' }).open()); }
  else h.createSpan({ cls: 'hq-h-note hq-h-end', text: 'limit set by you' });
  const row = sec.createDiv({ cls: 'hq-abs' });
  if (a.limit !== null && a.limit > 0 && a.limit <= 15) { const p = row.createSpan({ cls: 'hq-pips' + (a.state === 'over' ? ' is-over' : ''), attr: { 'aria-hidden': 'true' } }); for (let i = 0; i < Math.max(a.limit, Math.min(a.used, 15)); i++) p.createSpan({ cls: i < a.used ? 'is-used' : '' }); }
  const t = row.createSpan({ cls: a.state === 'over' ? 'hq-bad' : '' });
  if (a.limit === null) t.setText(a.used ? plural(a.used, 'absence') : 'None so far');
  else { t.createEl('b', { text: `${a.used} of ${a.limit}` }); t.appendText(` used${a.state === 'over' ? `, ${a.used - a.limit} over the limit` : a.state === 'near' ? (a.left ? `, ${a.left} left` : ', none left') : ''}`); }
  const acts = row.createDiv({ cls: 'hq-abs-acts' }), today = todayStr();
  const add = (d) => setAbsences(plugin, c, [...a.dates, d], `Absent from ${name} on ${fmtDate(HQCore.parseDate(d), { month: 'short', day: 'numeric' })}`);
  acts.createEl('button', { cls: 'hq-link-btn', text: 'Another date' }).addEventListener('click', () => new DateModal(plugin, { title: `Absent from ${name}`, value: '', allowClear: false, past: true, onPick: (d) => { if (!d) return; if (a.dates.includes(d)) new Notice('That date is already marked'); else add(d); } }).open());
  const b = acts.createEl('button', { cls: 'hq-action', text: a.dates.includes(today) ? 'Absent today' : 'Mark absent', attr: { title: 'Adds today', 'data-hq-key': 'absent' } });
  let sent = a.dates.includes(today); if (sent) b.setAttr('aria-disabled', 'true'); // stays focusable, so the keyboard keeps its place
  b.addEventListener('click', () => { if (sent) return; sent = true; add(today); });
  if (a.used) {
    const d = sec.createEl('details', { cls: 'hq-abs-dates' }); d.createEl('summary', { text: 'Dates' });
    for (const x of a.dates) {
      const r = d.createDiv({ cls: 'hq-kv-row' }), nice = fmtDate(HQCore.parseDate(x), { weekday: 'long', month: 'long', day: 'numeric' }); r.createSpan({ text: nice });
      r.createEl('button', { cls: 'hq-link-btn hq-h-link', text: 'Remove', attr: { 'aria-label': `Remove ${nice}` } }).addEventListener('click', () => setAbsences(plugin, c, a.dates.filter((y) => y !== x), `Removed ${fmtDate(HQCore.parseDate(x), { month: 'short', day: 'numeric' })}`));
    }
  }
}

// ---------- one course ----------
// The whole grade as one bar: points locked in, points still open, points lost, and where each grade starts
function gradeBar(ws, plugin, res, c, aim) {
  const p = res.parts && res.parts.get(c.path); if (!p) return;
  if (p.locked === null) { ws.createDiv({ cls: 'hq-quiet', text: p.note }); return; }
  const w = (x) => `${Math.max(0, x * 100).toFixed(2)}%`;
  const bar = ws.createDiv({ cls: 'hq-gb', attr: { role: 'img', 'aria-label': `${pct(p.locked)} locked in, ${pct(p.open)} still open, ${pct(p.lost)} lost` } });
  for (const [k, x] of [['is-locked', p.locked], ['is-open', p.open], ['is-lost', p.lost]]) if (x > 0.0005) bar.createSpan({ cls: 'hq-gb-part ' + k }).style.width = w(x);
  if (!isPctGrading()) {
    // Grade names that fit: the one aimed for first, then from the top down
    const cuts = HQCore.cutoffsFor(c.fm, grading()), ticks = grading().scale.slice(0, -1).map((r, i) => ({ l: r.label, at: cuts[i] })).filter((x) => x.at !== null && x.at > 0 && x.at <= 100), shown = [];
    for (const x of ticks.sort((a, b) => (b.l === aim) - (a.l === aim) || b.at - a.at)) if (shown.length < 6 && !shown.some((y) => Math.abs(y.at - x.at) < 7.5)) shown.push(x);
    for (const x of shown) { const e = bar.createSpan({ cls: 'hq-gb-cut' + (x.l === aim ? ' is-aim' : ''), text: x.l, attr: { title: `${x.l} starts at ${x.at}%` } }); e.style.left = `${x.at}%`; }
  }
  const key = ws.createDiv({ cls: 'hq-gb-key' });
  for (const [x, t] of [[p.locked, 'locked in'], [p.open, 'still open'], [p.lost, 'lost']]) { const s = key.createSpan(); s.createEl('b', { text: pct(x) }); s.appendText(' ' + t); }
  if (p.note) ws.createDiv({ cls: 'hq-cap', text: p.note });
}

function courseWorkspace(el, plugin, res, c) {
  const F = res.fields, f = F.get(c.path) || {}, today = HQCore.parseDate(todayStr());
  const ws = tint(el.createEl('section', { cls: 'hq-ws2' }), c.fm.course_code, c.path);
  const top = ws.createDiv({ cls: 'hq-ws2-head' }), tt = top.createDiv();
  tt.createEl('h2', { cls: 'hq-ws2-title', text: c.fm.course_title || c.fm.course_code || baseName(c.path) });
  const times = HQCore.parseMeetings(c.fm.class_times).meetings;
  const meta = [blank(c.fm.units) ? 'No units' : plural(Number(c.fm.units), 'unit'), c.fm.section && `Section ${c.fm.section}`, times.length ? meetingText(times) : c.fm.schedule, times.some((m) => m.room) ? null : roomText(String(c.fm.room || '')), c.fm.instructor, c.fm.status && c.fm.status !== 'In progress' ? c.fm.status : null].filter(Boolean);
  tt.createDiv({ cls: 'hq-ws2-meta', text: meta.join(', ') });
  const acts = top.createDiv({ cls: 'hq-actions' });
  actionButton(acts, 'Edit course', null, () => new CourseModal(plugin, { rec: c }).open());
  iconBtn(acts, 'file-text', 'Open course note', () => plugin.app.workspace.openLinkText(c.path, '', false));

  // ---- the grade, then what it is made of, then what the rest needs ----
  const comps = compsOf(plugin, c.path), has = !!f.live_grade, official = !blank(c.fm.official_grade);
  const wsum = comps.reduce((a, g) => a + (Number(g.fm.weight) || 0), 0), locked = Number(f.grade_pct) || 0;
  const T = targetMath(plugin, res, c, comps);
  const gr = ws.createDiv({ cls: 'hq-gr' }), letter = fmtGrade(f.final_grade);
  gr.createSpan({ cls: 'hq-gr-letter' + (isFail(f.final_grade) ? ' is-fail' : '') + (letter ? '' : ' is-none') + (String(letter || '').length > 4 ? ' is-long' : ''), text: letter || '–' });
  const say = gr.createDiv({ cls: 'hq-gr-say' });
  const line = (b, t) => { say.createEl('b', { text: b }); say.createDiv({ text: t }); };
  if (official) line('Official grade', has ? `Your scores came to ${f.live_grade}` : 'Recorded by your school');
  else if (!has) line('Nothing scored yet', 'The grade appears after your first score');
  else if (!letter) line(`${f.live_grade} projected`, 'Add this course’s grade cutoffs to see the grade');
  else line(isPctGrading() ? 'Projected' : `${f.live_grade} projected`, 'if the rest goes like your scores so far');
  estimateFigure(say, plugin, res, c);
  if (comps.length) gradeBar(ws, plugin, res, c, T && T.pick && !official ? T.pick.l : null);
  targetSection(ws, plugin, res, c, comps, T);

  // ---- scores, with the weights folded behind "Edit weights" ----
  const asec = ws.createEl('section', { cls: 'hq-ws-sec' }), tasks = tasksOf(plugin, c.path);
  const waiting = official ? 0 : tasks.filter(awaitingScore).length, wkey = 'weights:' + c.path, showW = openRows.has(wkey) || !comps.length;
  const ah = head(asec, 'Scores', { note: waiting ? `${plural(waiting, 'score')} to enter` : null });
  if (comps.length) {
    const wb = ah.createEl('button', { cls: 'hq-h-link', text: showW ? 'Done with weights' : 'Edit weights', attr: { 'aria-expanded': String(showW), 'data-hq-key': wkey } });
    wb.addEventListener('click', () => { if (showW) openRows.delete(wkey); else openRows.add(wkey); rerender(plugin); });
  }
  if (showW) weightsTable(plugin, res, asec, c, comps, wsum, locked);
  else if (Math.abs(wsum - 1) > 1e-6) asec.createDiv({ cls: 'hq-form-hint hq-warn-text', text: `Weights add up to ${Math.round(wsum * 100000) / 1000}%, not 100%.` });
  const groups = comps.map((g) => ({ g, items: tasks.filter((t) => first(t.fm.component) === g.path) }));
  const loose = tasks.filter((t) => !first(t.fm.component) || !comps.some((g) => g.path === first(t.fm.component)));
  if (loose.length) groups.push({ g: null, items: loose });
  if (!groups.length) { absenceSection(plugin, ws, c); return; }
  for (const { g, items } of groups) {
    const cf = g ? F.get(g.path) || {} : {};
    const box = asec.createDiv({ cls: 'hq-agroup' + (g ? '' : ' is-loose') });
    const gh = box.createDiv({ cls: 'hq-agroup-head' });
    gh.createSpan({ cls: 'hq-agroup-name', text: g ? compShort(g) : 'Not in a component' });
    gh.createSpan({ cls: 'hq-agroup-meta', text: g ? [blank(g.fm.weight) ? 'No weight' : `${pctText(g.fm.weight)}%`, items.length > 1 && cf.avg_score ? `average ${cf.avg_score}` : null, items.length ? null : 'no items yet'].filter(Boolean).join(', ') : 'These do not count toward the grade. Edit one to put it in a component.' });
    if (g) { const ga = gh.createDiv({ cls: 'hq-agroup-acts' }); iconBtn(ga, 'clipboard-paste', `Paste rows into ${compShort(g)}`, () => new PasteModal(plugin, c, g).open()); }
    const list = box.createDiv({ cls: 'hq-alist' });
    const sorted = items.slice().sort((a, b) => String(a.fm.date || '9999').localeCompare(String(b.fm.date || '9999')) || String(a.fm.title).localeCompare(String(b.fm.title)));
    for (const t of sorted) asmtRow(plugin, list, t, F.get(t.path) || {}, today);
  }
  if (comps.length) quickAdd(plugin, asec.createDiv({ cls: 'hq-alist hq-qa-wrap' }), c, comps);
  absenceSection(plugin, ws, c);
}
// Components and their weights, editable in place
function weightsTable(plugin, res, parent, c, comps, wsum, locked) {
  const F = res.fields, gsec = parent.createDiv({ cls: 'hq-weights' });
  gsec.createDiv({ cls: 'hq-form-hint', text: 'Each item in a component counts equally. If your syllabus weighs items differently, give each one its own component.' });
  const wrap = gsec.createDiv({ cls: 'hq-cgrid-wrap' });
  const tbl = wrap.createDiv({ cls: 'hq-cgrid', attr: { role: 'table' } });
  const row = (cls) => tbl.createDiv({ cls: 'hq-cgrid-row' + (cls ? ' ' + cls : ''), attr: { role: 'row' } });
  const td = (r, cls, text, attr) => r.createDiv({ cls: 'hq-cgrid-cell' + (cls ? ' ' + cls : ''), text, attr: Object.assign({ role: 'cell' }, attr || {}) });
  const hr = row('is-head');
  [['Component', '', ''], ['Weight', 'num', 'Share of the final grade'], ['Scored', 'num', 'Scored items / all items'], ['Average', 'num', 'Average score of scored items'], ['Projected', 'num', 'Average × weight: what this component adds to the projected grade'], ['Locked in', 'num', 'Points already earned: unscored items add nothing yet'], ['', 'act', '']].forEach(([t, k, tip]) => td(hr, k, t, { role: 'columnheader', title: tip || null }));
  for (const g of comps) {
    const cf = F.get(g.path) || {};
    const tr = row();
    cell(td(tr, 'is-name'), { key: 'cname:' + g.path, value: compShort(g), label: 'Component name', commit: (s2) => renameComponent(plugin, g, s2) });
    const wbox = td(tr, 'num hq-cell-unit');
    cell(wbox, { key: 'cweight:' + g.path, value: pctText(g.fm.weight), type: 'number', label: `Weight of ${compShort(g)} in percent`, col: 'cweight', cls: 'num', commit: (s2) => { const n = numOrNull(s2); if (s2.trim() !== '' && (n === null || n < 0)) { new Notice('Weight must be a number of percent, e.g. 25'); rerender(plugin); return; } return setFm(plugin, g.path, { weight: n === null ? null : Math.round((n / 100) * 1e6) / 1e6 }); } });
    wbox.createSpan({ cls: 'hq-unit', text: '%' });
    td(tr, 'num', `${cf.graded_count || 0}/${cf.task_count || 0}`);
    td(tr, 'num', cf.avg_score || '–');
    td(tr, 'num', cf.graded_count ? cf.weighted_pts : '–');
    td(tr, 'num', cf.task_count ? cf.actual_pts : '–');
    iconBtn(td(tr, 'act'), 'trash-2', `Delete ${compShort(g)}`, () => deleteComponent(plugin, g));
  }
  const ar = row('hq-cgrid-add');
  const nIn = cell(td(ar, 'is-name'), { key: 'newcomp-name:' + c.path, value: '', label: 'New component name', placeholder: 'Add a component…', commit: null });
  const wb = td(ar, 'num hq-cell-unit');
  const wIn = cell(wb, { key: 'newcomp-w:' + c.path, value: '', type: 'number', label: 'New component weight', placeholder: '%', cls: 'num', commit: null });
  wb.createSpan({ cls: 'hq-unit', text: '%' });
  td(ar, 'hq-cgrid-span');
  const doAdd = async () => {
    const name = nIn.value.trim().replace(/\s+/g, ' '); if (!name) { nIn.focus(); return; }
    if (comps.some((x) => compShort(x).toUpperCase() === name.toUpperCase())) { new Notice(`${c.fm.course_code} already has ${name}`); return; }
    const w = numOrNull(wIn.value);
    nIn.value = ''; wIn.value = ''; nIn.dataset.hqOrig = ''; wIn.dataset.hqOrig = ''; nIn.focus();
    await createComponent(plugin, c.path, c.fm.course_code, name, w === null ? null : w / 100);
  };
  iconBtn(td(ar, 'act'), 'plus', 'Add component', doAdd);
  for (const i of [nIn, wIn]) i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); doAdd(); } }, { capture: true });
  const ft = row('is-foot');
  td(ft, '', 'Total');
  const off = comps.length && Math.abs(wsum - 1) > 1e-6;
  td(ft, 'num' + (off ? ' hq-warn-text' : ''), comps.length ? `${Math.round(wsum * 100000) / 1000}%` : '–', off ? { title: 'Weights do not add up to 100%' } : {});
  td(ft, 'hq-cgrid-span3');
  td(ft, 'num', comps.length ? pct(locked) : '–');
  td(ft, 'act');
  if (off) gsec.createDiv({ cls: 'hq-form-hint hq-warn-text', text: `Weights add up to ${Math.round(wsum * 100000) / 1000}%, not 100%.` });
  if (!comps.length) gsec.createDiv({ cls: 'hq-form-hint', text: 'No grade components yet. Add them from the syllabus in the last row (for example Quizzes 20).' });
}
const pct = (x) => `${Math.round((Number(x) || 0) * 10000) / 100}%`;

function asmtRow(plugin, list, t, tf, today) {
  const graded = !blank(t.fm.raw_score) && Number(t.fm.total_score) > 0;
  const wait = awaitingScore(t);
  // A gradebook is not a to-do list: scored work stays at full contrast; the check carries "done"
  const row = list.createDiv({ cls: 'hq-arow' + (t.fm.done ? ' is-done' : '') + (wait ? ' is-waiting' : '') });
  const box = row.createEl('button', { cls: 'hq-check', attr: { role: 'checkbox', 'aria-checked': String(!!t.fm.done), 'aria-label': (t.fm.done ? 'Mark not done: ' : 'Mark done: ') + (t.fm.title || '') } });
  box.addEventListener('click', async () => { if (row.hasClass('is-saving')) return; row.addClass('is-saving'); await toggleDone(plugin, t); });
  const name = row.createEl('button', { cls: 'hq-arow-name', attr: { title: 'Show details' } });
  chevron(name); name.createSpan({ cls: 'hq-title-text', text: t.fm.title || baseName(t.path) });
  const d = t.fm.date ? HQCore.parseDate(t.fm.date) : null;
  const late = !t.fm.done && !graded && d && d < today, soon = !t.fm.done && !graded && d && !late && d - today <= 2 * DAY_MS;
  const whenB = row.createEl('button', { cls: 'hq-arow-when' + (late ? ' is-late' : soon ? ' is-soon' : '') + (d ? '' : ' is-none'), text: !d ? 'No date' : late ? `${Math.round((today - d) / DAY_MS)}d late` : soon ? shortDate(d, today) : fmtDate(d, { month: 'short', day: 'numeric' }), attr: { title: d ? 'Change date' : 'Add a date', 'aria-label': `${d ? 'Change' : 'Add'} date for ${t.fm.title || ''}` } });
  whenB.addEventListener('click', (e) => { e.stopPropagation(); changeTaskDate(plugin, t); });
  if (isHigh(t)) row.addClass('is-high');
  const sc = row.createDiv({ cls: 'hq-arow-score' });
  cell(sc, { key: 'raw:' + t.path, value: t.fm.raw_score, type: 'number', label: `Score for ${t.fm.title}`, placeholder: wait ? 'score' : '–', col: 'raw', cls: 'num', commit: (s) => { const n = numOrNull(s); if (s.trim() !== '' && n === null) return rerender(plugin); return setFm(plugin, t.path, { raw_score: n }); } });
  sc.createSpan({ cls: 'hq-unit', text: '/' });
  cell(sc, { key: 'tot:' + t.path, value: t.fm.total_score, type: 'number', label: `Out of, for ${t.fm.title}`, placeholder: '–', col: 'tot', cls: 'num', commit: (s) => { const n = numOrNull(s); if (s.trim() !== '' && !(n > 0)) { new Notice('"Out of" must be greater than zero'); return rerender(plugin); } return setFm(plugin, t.path, { total_score: n }); } });
  // Score, or your estimate (marked ≈ and "est"), or a quiet way to add one; estimates never touch the note
  const est = graded ? null : estimateOf(t);
  if (est) row.addClass('has-est');
  const pc = row.createDiv({ cls: 'hq-arow-pct' + (graded ? '' : est ? ' is-est' : wait ? ' is-wait' : ' is-empty') });
  if (graded) pc.setText(tf.percentage); else estimateCell(plugin, row, pc, t, est, wait);
  const estAdds = est && tf.weighting ? Math.round(est.frac * (parseFloat(tf.weighting) || 0) * 100) / 100 : null;
  const adds = graded && tf.actual ? `${tf.actual} of the grade, locked in` : estAdds !== null ? `about ${estAdds.toFixed(2)}% if your estimate holds` : null;
  const rem = row.createDiv({ cls: 'hq-arow-acts' });
  if (t.fm.remarks) { const r = rem.createSpan({ cls: 'hq-arow-remark', attr: { title: t.fm.remarks, 'aria-label': 'Has remarks' } }); setIcon(r, 'message-square'); }
  moreButton(rem, `More for ${t.fm.title || 'assessment'}`, (m) => taskMenu(plugin, t, m, { inCourse: true }));
  rowMenu(row, (m) => taskMenu(plugin, t, m, { inCourse: true }));
  const isUrl = /^https?:\/\//i.test(String(t.fm.submission || ''));
  // The panel shows only what the row does not: full date, letter, item worth, submission, remarks
  expandable(row, 'a:' + t.path, (r) => buildInspector(r, {
    items: [
      ['Date', d ? fmtDate(d, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) : null],
      [`${GradeWord()} for this item`, graded ? tf.task_grade || null : null, { skip: isPctGrading() }],
      ['Worth', tf.weighting ? `${tf.weighting} of the grade` : null, { num: true }],
      ['Adds', adds, { skip: !adds }],
      ['Submission', t.fm.submission || null, { href: isUrl ? t.fm.submission : null }],
      ['Your estimate', est ? `${estText(est)} (${fracPct(est.frac)}), not recorded` : null, { skip: !est }],
    ],
    body: t.fm.remarks || '',
    actions: [['Edit', 'pencil', () => new AssessmentModal(plugin, { rec: t }).open()], ['Open note', 'file-text', () => plugin.open(t.path)]].concat(est ? [['Remove estimate', 'x', () => setEstimate(plugin, t, null)]] : []),
  }), name);
}

// One quick-add row per course: pick the component, type a name, Enter
function quickAdd(plugin, list, c, comps) {
  const row = list.createDiv({ cls: 'hq-arow hq-qa' });
  const k = c.path;
  const sel = row.createEl('select', { cls: 'dropdown hq-qa-comp', attr: { 'aria-label': 'Component for the new assessment', 'data-hq-key': 'qa-comp:' + k } });
  for (const g of comps) sel.createEl('option', { value: g.path, text: compShort(g) });
  const last = store.get('qa-comp:' + k); if (last && comps.some((g) => g.path === last)) sel.value = last;
  sel.addEventListener('change', () => store.set('qa-comp:' + k, sel.value));
  const n = cell(row, { key: 'qa-name:' + k, value: '', label: `New assessment in ${c.fm.course_code}`, placeholder: 'Add an assessment…', cls: 'hq-qa-name', commit: null });
  const d = cell(row, { key: 'qa-date:' + k, value: '', type: 'date', label: 'Date', cls: 'hq-qa-date', commit: null });
  const sc = row.createDiv({ cls: 'hq-arow-score' });
  const r = cell(sc, { key: 'qa-raw:' + k, value: '', type: 'number', label: 'Score', placeholder: 'score', cls: 'num', commit: null });
  sc.createSpan({ cls: 'hq-unit', text: '/' });
  const tot = cell(sc, { key: 'qa-tot:' + k, value: '', type: 'number', label: 'Out of', placeholder: 'of', cls: 'num', commit: null });
  const go = async () => {
    const g = comps.find((x) => x.path === sel.value) || comps[0];
    const title = n.value.trim(); if (!title) { n.focus(); return; }
    // "Out of" defaults to the last item's in this component
    const prev = plugin.records.tasks.filter((t) => first(t.fm.component) === g.path && Number(t.fm.total_score) > 0).sort((a, b) => String(b.fm.date || '').localeCompare(String(a.fm.date || '')))[0];
    const raw = numOrNull(r.value), total = numOrNull(tot.value) !== null ? numOrNull(tot.value) : raw !== null && prev ? Number(prev.fm.total_score) : null;
    if (raw !== null && !(total > 0)) { new Notice('Enter what the score is out of'); tot.focus(); return; }
    const date = d.value || null;
    for (const i of [n, d, r, tot]) { i.value = ''; i.dataset.hqOrig = ''; i.dataset.hqDirty = ''; }
    n.focus();
    await plugin.createRecord(DB.tasks, `${date ? date + ' ' : ''}${title}`, [['title', title], ['date', date], ['course', lk(c.path, c.fm.course_code)], ['component', lk(g.path, g.fm.component)], ['submission', null], ['done', raw !== null], ['raw_score', raw], ['total_score', total], ['allDay', true]]);
  };
  for (const i of [n, d, r, tot]) i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); go(); } }, { capture: true });
  const b = row.createDiv({ cls: 'hq-arow-acts' }); iconBtn(b, 'corner-down-left', 'Add assessment', go);
}

function deleteComponent(P, g) {
  const tasks = P.records.tasks.filter((t) => first(t.fm.component) === g.path);
  new ConfirmModal(P, {
    title: `Delete ${compShort(g)}?`, danger: true, confirm: 'Delete component',
    body: tasks.length ? [`Its ${tasks.length} assessments are kept, moved to "Not in a component", and stop counting toward the grade until you put them in another component.`] : ['The component note moves to the trash.'],
    note: 'Recoverable from the trash',
    run: async () => { for (const t of tasks) await setFm(P, t.path, { component: null }); await trash(P, [g.path]); new Notice(`Deleted ${compShort(g)}`); },
  }).open();
}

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
  const tbl = el.createDiv({ cls: 'hq-scroll' }).createEl('table', { cls: 'hq-t hq-t-courses' });
  const hr = tbl.createEl('thead').createEl('tr');
  for (const [h, c, tip] of [['Course', ''], ['Units', 'num'], ['Projected', 'num', 'Average of graded work, weighted by component. A projection, not a grade.'], ['', 'bar'], [GradeWord(), 'c', 'The official grade when there is one, otherwise the grade calculated from the projection and the cutoffs'], ['Unscored', 'num', 'Finished work with no score yet; the grade leaves it out until one is entered']]) hr.createEl('th', { cls: c, text: h, attr: { title: tip || null } });
  const body = tbl.createEl('tbody');
  for (const { c, f } of list) {
    const graded = !!f.live_grade, official = !blank(c.fm.official_grade);
    const tr = body.createEl('tr', { cls: 'hq-clickable', attr: { tabindex: '0' } });
    const n = tr.createEl('td', { cls: 'hq-t-name' }); courseDot(n, c.fm.course_code, c.path); if (c.fm.course_title) n.createSpan({ cls: 'hq-t-sub', text: c.fm.course_title });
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

// Reports: academic work by month (count, completion, average raw score)
RENDER['acad-trend'] = function (el, plugin, res) {
  const R = plugin.records;
  const by = new Map();
  for (const t of R.tasks) {
    if (!t.fm.date) continue; const m = String(t.fm.date).slice(0, 7);
    if (!by.has(m)) by.set(m, { m, total: 0, done: 0, scored: 0, pct: 0 });
    const o = by.get(m); o.total++; if (t.fm.done) o.done++;
    const raw = Number(t.fm.raw_score), tot = Number(t.fm.total_score);
    if (t.fm.raw_score !== null && t.fm.raw_score !== undefined && t.fm.raw_score !== '' && tot > 0) { o.scored++; o.pct += raw / tot; }
  }
  const rows = [...by.values()].sort((a, b) => a.m.localeCompare(b.m));
  if (!rows.length) { el.createDiv({ cls: 'hq-empty', text: 'No dated academic work yet.' }); return; }
  const max = Math.max(...rows.map((r) => r.total));
  const table = el.createDiv({ cls: 'hq-scroll' }).createEl('table', { cls: 'hq-table hq-table-compact' });
  const h = table.createEl('thead').createEl('tr'); for (const c of ['Month', 'Work due', 'Completed', 'Scored items', 'Average score']) h.createEl('th', { text: c });
  const body = table.createEl('tbody');
  for (const r of rows) {
    const [yy, mm] = r.m.split('-'); const tr = body.createEl('tr');
    tr.createEl('td', { text: `${monthName(+mm - 1)} ${yy}` });
    const c = tr.createEl('td'); const bw = c.createSpan({ cls: 'hq-inbar' }); bw.createSpan({ cls: 'hq-inbar-fill', attr: { style: `width:${(r.total / max) * 100}%` } }); c.appendText(String(r.total));
    tr.createEl('td', { text: `${r.done} of ${r.total}` });
    tr.createEl('td', { text: String(r.scored) });
    tr.createEl('td', { text: r.scored ? `${Math.round((r.pct / r.scored) * 1000) / 10}%` : '–', cls: r.scored ? '' : 'hq-faint' });
  }
};
