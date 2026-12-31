// =====================================================================
// Courses page: course list and week on the left, one course on the right
// =====================================================================
// The page heading: the term shown and its average, then how much of it is graded
function coursesHeadline(plugin, res) {
  const terms = sortedTerms(plugin), view = terms.find((t) => t.path === viewedTermPath(plugin));
  if (!view) return { title: 'Courses', sub: '' };
  const vt = res.terms.find((t) => t.path === view.path), cs = coursesIn(plugin, view.path).filter((c) => c.fm.status !== 'Withdrawn');
  // The average belongs in the title once it speaks for at least half the units. Before that it is a detail.
  const name = view.period || view.code, some = vt && vt.average !== null, share = cs.length ? termScored(plugin, cs) : 0, enough = some && vt.graded_units * 2 >= vt.total_units && share >= 0.25, avg = enough ? `, ${avgName()} ${fmtAvg(vt.average)}` : '';
  if (!cs.length || !vt) return { title: name + avg, sub: '' };
  const off = cs.filter((c) => !blank(c.fm.official_grade)).length, all = vt.graded_units >= vt.total_units;
  const part = share < 0.999 ? `${enough ? 'Based on' : `${avgName()} ${fmtAvg(vt.average)} so far, from`} the ${Math.max(1, Math.round(share * 100))}% of the term’s work that is scored.` : '';
  const lead = !vt.graded_units ? (cs.some((c) => !blank((res.fields.get(c.path) || {}).final_grade) && !(Number(c.fm.units) > 0)) ? 'No average yet.' : cs.some((c) => (res.fields.get(c.path) || {}).live_grade) ? `No ${avgName()} yet. It needs the grade minimums from your syllabus.` : 'No course has a grade yet.') : (all ? part || `All ${units(vt.total_units)} have ${off === cs.length ? 'an official' : off ? 'a' : 'a calculated'} grade.` : `${enough ? '' : `${avgName()} ${fmtAvg(vt.average)}, from `}${vt.graded_units} of ${units(vt.total_units)}${enough ? ' have a grade' : ''} so far.`);
  const official = !vt.graded_units || off === cs.length ? '' : cs.length === 1 ? ' It is not official yet.' : off ? ` ${off} of ${cs.length} are official.` : ' None are official yet.';
  const honors = honorsOn() && vt.honors ? ` ${vt.honors}.` : '';
  const bare = cs.filter((c) => blank(c.fm.units)), none = bare.length ? ` ${bare.length === 1 ? `${bare[0].fm.course_code} has` : `${bare.length} courses have`} no ${unitWord()}s yet, so ${bare.length === 1 ? 'it is' : 'they are'} left out.` : '';
  return { title: name + avg, sub: lead + official + honors + none };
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
    emptyState(cc.createDiv({ cls: 'hq-cc-main' }), `No courses in ${view.code} yet. Add each one, with what makes up its grade.`, ['Add course', () => new CourseModal(plugin, { term: view.path }).open()]);
    return;
  }
  let sel = store.get('view-course');
  if (!courses.some((c) => c.path === sel)) sel = courses[0].path;
  if (active && view.path !== active.path) {
    const p = side.createDiv({ cls: 'hq-past' }); p.createSpan({ text: view.code });
    p.createEl('button', { cls: 'hq-link-btn', text: 'Back to this term' }).addEventListener('click', () => { store.set('view-term', null); store.set('view-course', null); rerender(plugin); });
  }
  const list = side.createDiv({ cls: 'hq-cswitch', attr: { role: 'tablist', 'aria-label': 'Courses' } });
  for (const c of courses) {
    const f = res.fields.get(c.path) || {}, on = c.path === sel, wait = c.fm.status === 'Withdrawn' ? 0 : tasksOf(plugin, c.path).filter((t) => needsScore(plugin, t)).length;
    const b = list.createEl('button', { cls: 'hq-ci' + (on ? ' is-on' : '') + (c.fm.status === 'Withdrawn' ? ' is-off' : ''), attr: { role: 'tab', 'aria-selected': String(on), 'data-hq-key': 'course:' + c.path } });
    tint(b, c.fm.course_code || baseName(c.path), c.path);
    courseDot(b.createSpan({ cls: 'hq-ci-code' }), c.fm.course_code || baseName(c.path), c.path);
    b.createEl('b', { cls: [isFail(f.final_grade) ? 'hq-bad' : '', fmtGrade(f.final_grade) ? '' : 'is-pct'].filter(Boolean).join(' '), text: gradeNow(f) });
    if (wait) b.createSpan({ cls: 'hq-ci-wait', text: `${wait} waiting`, attr: { 'aria-hidden': 'true' } });
    b.createSpan({ cls: 'hq-ci-title', text: [c.fm.course_title, c.fm.status === 'Withdrawn' ? 'withdrawn' : wait ? `waiting for ${plural(wait, 'score')}` : null].filter(Boolean).join(', ') });
    b.addEventListener('click', () => { store.set('view-course', c.path); rerender(plugin); });
    if (on && b.scrollIntoView) window.requestAnimationFrame(() => { if (list.scrollWidth > list.clientWidth) list.scrollLeft = Math.max(0, b.offsetLeft - list.offsetLeft - 24); });
  }
  // Phone: the week and the term tools come after the course, so offer a way down
  side.createEl('button', { cls: 'hq-link-btn hq-cc-jump', text: 'Week and term' }).addEventListener('click', () => { const u = side.querySelector('.hq-cc-under'); if (u) u.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
  const main = cc.createDiv({ cls: 'hq-cc-main' });
  courseWorkspace(main, plugin, res, courses.find((c) => c.path === sel));
  const under = side.createDiv({ cls: 'hq-cc-under' });
  if (courses.length > 1 || degreeState(plugin, res).recorded || CFG.degree.required) goLink(plugin, under, 'Progress: every course and your degree', 'Academics/Academics.md', 'hq-cmp-link');
  weekTable(plugin, under, courses, view, active);
  termTools(plugin, res, under, terms, view, active);
};

// Which term is shown, and what can be done with it
function termTools(plugin, res, parent, terms, view, active) {
  const sec = parent.createEl('section', { cls: 'hq-group hq-term' }), status = statusOf(plugin, view), vt = res.terms.find((t) => t.path === view.path);
  head(sec, 'Term', { note: status === 'Active' ? null : String(status).toLowerCase() });
  if (terms.length > 1) {
    const pick = sec.createEl('select', { cls: 'dropdown hq-term-pick', attr: { 'aria-label': 'Term shown', 'data-hq-key': 'sem-select' } });
    for (const y of [...new Set(terms.map((t) => t.year))].reverse()) {
      const og = pick.createEl('optgroup', { attr: { label: String(y) } });
      for (const t of terms.filter((x) => x.year === y).reverse()) { const s = statusOf(plugin, t); og.createEl('option', { value: t.path, text: `${t.code}${s === 'Active' ? '' : `, ${String(s).toLowerCase()}`}` }); }
    }
    pick.value = view.path;
    pick.addEventListener('change', () => { store.set('view-term', pick.value); store.set('view-course', null); rerender(plugin); });
  }
  const say = [];
  if (vt && estimatesInTerm(plugin, vt.path).length) { const st = simulate(plugin, res).terms.find((x) => x.path === vt.path); if (st && st.average !== null) say.push(`${avgName()} ${fmtAvg(st.average)} with your estimates.`); }
  const D = degreeState(plugin, res); if (D.average !== null && D.trend.length) say.push(`Overall ${avgName()} ${fmtAvg(D.average)}.`);
  if (say.length) sec.createDiv({ cls: 'hq-quiet', text: say.join(' ') });
  const acts = sec.createDiv({ cls: 'hq-links' }), link = (t, fn) => acts.createEl('button', { cls: 'hq-link-btn', text: t }).addEventListener('click', fn);
  if (view.path !== (active && active.path)) link('Make current', async () => { await setActiveTerm(plugin, view.path); new Notice(`${view.code} is now your current term`); });
  if (status === 'Completed') link('Archive', async () => { await setFm(plugin, view.path, { status: 'Archived' }); new Notice(`Archived ${view.code}. Its records and grades are kept.`); });
  if (status === 'Archived') link('Unarchive', async () => { await setFm(plugin, view.path, { status: 'Completed' }); });
  const ungraded = coursesIn(plugin, view.path).filter((c) => c.fm.status !== 'Withdrawn' && blank(c.fm.official_grade));
  if (ungraded.length && (status !== 'Active' || termOver(plugin) || termScored(plugin, coursesIn(plugin, view.path).filter((c) => c.fm.status !== 'Withdrawn')) > 0.9)) link('Enter final grades', () => new FinalGradesModal(plugin, view).open());
  link('Edit term', () => new TermModal(plugin, view.rec).open());
  link('New term', () => new TermModal(plugin).open());
}

// ---------- class times ----------
// The shortest name that still tells these courses apart: "101" for SAMPLE 101 when no other course ends in 101
function shortCodes(courses) {
  const last = (c) => { const m = /\s(\S*\d\S+|\S+\d)$/.exec(String(c.fm.course_code || '').trim()); return m ? m[1] : null; };
  const n = new Map(); for (const c of courses) n.set(last(c), (n.get(last(c)) || 0) + 1);
  return new Map(courses.map((c) => [c.path, String(c.fm.course_code || '').length > 5 && last(c) && n.get(last(c)) === 1 ? last(c) : c.fm.course_code || baseName(c.path)]));
}
const dayName = (d, weekday) => fmtDate(new Date(2023, 0, 1 + d), { weekday }); // January 1, 2023 was a Sunday
// A weekday when that is enough to go by, the date when it is a week or more away
const dayOrDate = (d, w = 'long') => fmtDate(d, HQCore.dayDiff(d, new Date()) < 7 ? { weekday: w } : { month: w, day: 'numeric' });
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
  const sync = () => { const old = view.path === (active && active.path) && fileIsOld(classSeries(plugin).list); sec.createEl('button', { cls: 'hq-link-btn hq-week-sync', text: old ? 'Update your calendar’s copy' : 'Reminders and sync' }).addEventListener('click', () => new ScheduleModal(plugin).open()); };
  if (next) h.createSpan({ cls: 'hq-h-note hq-h-end', text: `next: ${(courses.find((x) => x.path === next.path) || { fm: {} }).fm.course_code || names.get(next.path)}, ${HQCore.ymd(next.date) === todayStr() ? '' : dayOrDate(next.date, 'short') + ' '}${clockShort(next.start)}` });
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
  sync();
}

// ---------- absences: dates on the course, against the limit you typed ----------
// Read from the note itself and only this date changed, so two quick ones never undo each other and other words in the list stay
async function setAbsence(plugin, c, day, on, msg) {
  let taken = [day]; // what the note said, so Undo gives back "2026-09-01 (flu)" and not only the date
  const put = async (add) => {
    const f = fileOf(plugin, c.path); if (!f) throw new Error('that note is no longer there');
    await plugin.app.fileManager.processFrontMatter(f, (fm) => {
      const list = [].concat(blank(fm.absences) ? [] : fm.absences), is = (x) => String(x).trim().slice(0, 10) === day, hit = list.filter(is); let now = list;
      if (add) { if (!hit.length) now = [...list, ...taken].sort(); else if (on) taken = null; } // already there, perhaps from another device: Undo leaves it
      else if (!taken) return;
      // "2026-09-08, 2026-09-15" on one line: only the first date goes
      else { const more = (x) => /^[,;]\s*(\d{4}-\d{2}-\d{2}.*)$/.exec(String(x).trim().slice(10)); if (hit.length) taken = hit.map((x) => (more(x) ? day : x)); now = list.flatMap((x) => (!is(x) ? [x] : more(x) ? [more(x)[1]] : [])); }
      fm.absences = now.length ? now : null;
    });
  };
  try { await put(on); } catch (e) { new Notice('Could not save: ' + e.message); return; }
  toast(msg, () => put(!on));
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
  const add = (d) => setAbsence(plugin, c, d, true, `Absent from ${name} on ${fmtDate(HQCore.parseDate(d), { month: 'short', day: 'numeric' })}`);
  acts.createEl('button', { cls: 'hq-link-btn', text: 'Another date' }).addEventListener('click', () => new DateModal(plugin, { title: `Absent from ${name}`, value: '', allowClear: false, past: true, onPick: (d) => { if (!d) return; if (a.dates.includes(d)) new Notice('That date is already marked'); else add(d); } }).open());
  const b = acts.createEl('button', { cls: 'hq-action', text: a.dates.includes(today) ? 'Absent today' : 'Mark absent', attr: { title: 'Adds today', 'data-hq-key': 'absent' } });
  let sent = a.dates.includes(today); if (sent) b.setAttr('aria-disabled', 'true'); // stays focusable, so the keyboard keeps its place
  b.addEventListener('click', () => { if (sent) return; sent = true; add(today); });
  if (a.used) {
    const d = sec.createEl('details', { cls: 'hq-abs-dates' }); d.createEl('summary', { text: 'Dates' });
    for (const x of a.dates) {
      const r = d.createDiv({ cls: 'hq-kv-row' }), nice = fmtDate(HQCore.parseDate(x), { weekday: 'long', month: 'long', day: 'numeric' }); r.createSpan({ text: nice });
      r.createEl('button', { cls: 'hq-link-btn hq-h-link', text: 'Remove', attr: { 'aria-label': `Remove ${nice}` } }).addEventListener('click', () => setAbsence(plugin, c, x, false, `Removed ${fmtDate(HQCore.parseDate(x), { month: 'short', day: 'numeric' })}`));
    }
  }
}

// ---------- one course ----------
// The whole grade as one bar: points earned, points still open, points missed, and where each grade starts
function gradeBar(ws, plugin, res, c, aim, now) {
  const p = res.parts && res.parts.get(c.path); if (!p) return;
  if (p.locked === null) { ws.createDiv({ cls: 'hq-quiet', text: p.note }); return; }
  const w = (x) => `${Math.max(0, x * 100).toFixed(2)}%`;
  const bar = ws.createDiv({ cls: 'hq-gb', attr: { role: 'img', 'aria-label': `${pct(p.locked)} earned, ${pct(p.open)} still open, ${pct(p.lost)} missed` } });
  for (const [k, x] of [['is-locked', p.locked], ['is-open', p.open], ['is-lost', p.lost]]) if (x > 0.0005) bar.createSpan({ cls: 'hq-gb-part ' + k }).style.width = w(x);
  if (!isPctGrading()) {
    // Grade names that fit: the one aimed for and the one projected now always show, then from the top down
    const cuts = HQCore.cutoffsFor(c.fm, grading()), ticks = grading().scale.slice(0, -1).map((r, i) => ({ l: r.label, at: cuts[i] })).filter((x) => x.at !== null && x.at > 0 && x.at <= 100), shown = [];
    const rank = (x) => (x.l === aim ? 2 : x.l === now ? 1 : 0), near = (x) => shown.find((y) => Math.abs(y.at - x.at) < 7.5);
    for (const x of ticks.sort((a, b) => rank(b) - rank(a) || b.at - a.at)) {
      const y = near(x);
      // These two are often neighbours: each name then leans away from the other
      if (y && rank(x)) { x.side = x.at < y.at ? ' is-under' : ' is-over'; y.side = x.at < y.at ? ' is-over' : ' is-under'; }
      if (!y || rank(x)) { if (shown.length < 6) shown.push(x); }
    }
    // On a phone there is room for fewer names: these two first, then what stands clear of them
    const clear = []; for (const x of shown.slice().sort((a, b) => rank(b) - rank(a))) { if (rank(x) || clear.every((y) => Math.abs(y.at - x.at) >= 17)) clear.push(x); }
    for (const x of shown) { const e = bar.createSpan({ cls: 'hq-gb-cut' + (x.l === aim ? ' is-aim' : x.l === now ? ' is-now' : '') + (x.side || '') + (clear.includes(x) ? '' : ' is-tight'), text: x.l, attr: { title: `${x.l} starts at ${x.at}%` } }); e.style.left = `${x.at}%`; }
  }
  const key = ws.createDiv({ cls: 'hq-gb-key' });
  for (const [x, t] of [[p.locked, 'earned'], [p.open, 'still open'], [p.lost, 'missed']]) { const s = key.createSpan(); s.createEl('b', { text: pct(x) }); s.appendText(' ' + t); }
  if (p.note) ws.createDiv({ cls: 'hq-cap', text: p.note });
}

function courseWorkspace(el, plugin, res, c) {
  const F = res.fields, f = F.get(c.path) || {}, today = HQCore.parseDate(todayStr());
  const ws = tint(el.createEl('section', { cls: 'hq-ws2' }), c.fm.course_code, c.path);
  const top = ws.createDiv({ cls: 'hq-ws2-head' }), tt = top.createDiv();
  tt.createEl('h2', { cls: 'hq-ws2-title', text: c.fm.course_title || c.fm.course_code || baseName(c.path) });
  const times = HQCore.parseMeetings(c.fm.class_times).meetings;
  const meta = [blank(c.fm.units) ? `No ${unitWord()}s yet` : units(Number(c.fm.units)), c.fm.section && `Section ${c.fm.section}`, times.length ? meetingText(times) : c.fm.schedule, times.some((m) => m.room) ? null : roomText(String(c.fm.room || '')), c.fm.instructor, c.fm.status && c.fm.status !== 'In progress' ? c.fm.status : null].filter(Boolean);
  tt.createDiv({ cls: 'hq-ws2-meta', text: meta.join(', ') });
  const acts = top.createDiv({ cls: 'hq-actions' });
  actionButton(acts, 'Edit course', null, () => new CourseModal(plugin, { rec: c }).open());
  iconBtn(acts, 'file-text', 'Open course note', () => plugin.app.workspace.openLinkText(c.path, '', false));

  // ---- the grade, then what it is made of, then what the rest needs ----
  const comps = compsOf(plugin, c.path), has = !!f.live_grade, official = !blank(c.fm.official_grade);
  const wsum = comps.reduce((a, g) => a + (Number(g.fm.weight) || 0), 0);
  const T = targetMath(plugin, res, c, comps);
  const stand = answerBox(ws, 'hq-stand'), gr = stand.createDiv({ cls: 'hq-gr' }), letter = fmtGrade(f.final_grade);
  // With no grade to name, the percentage is the figure. A dash only when nothing is scored.
  const lead = letter || (has ? f.live_grade : '–'), over = !!(res.parts && res.parts.get(c.path) && res.parts.get(c.path).open !== null && res.parts.get(c.path).open < 1e-6);
  // A grade from a small part of the course can still move a long way, and the line beside it says so
  const parts = res.parts && res.parts.get(c.path), share = parts && parts.scored !== undefined && parts.scored !== null ? parts.scored : 1, early = !official && !over && share < 0.25;
  gr.createSpan({ cls: 'hq-gr-letter' + (isFail(f.final_grade) ? ' is-fail' : '') + (letter || has ? '' : ' is-none') + ((letter || has) && !official && c.fm.status !== 'Withdrawn' ? ' is-about' : '') + (lead.length > 4 ? ' is-long' : ''), text: lead });
  const say = gr.createDiv({ cls: 'hq-gr-say' });
  const line = (b, t) => { say.createEl('b', { text: b }); say.createDiv({ text: t }); };
  if (official) line('Official grade', has ? `Your scores came to ${f.live_grade}` : 'Recorded by your school');
  else if (!has) line('No scores yet', comps.length ? 'Add your first score below to see where you stand' : 'Add what makes up the grade below, then your first score');
  else if (!letter) {
    // Name what is missing: one gap in the minimums is a smaller job than all of them
    const cuts = HQCore.cutoffsFor(c.fm, grading()), gaps = grading().scale.slice(0, -1).map((r, i) => (cuts[i] === null || cuts[i] === undefined ? r.label : null)).filter(Boolean), few = gaps.length && gaps.length <= 3 && gaps.length < cuts.length;
    say.createEl('b', { text: over ? 'Everything is scored' : `${f.live_grade} so far, from ${sharePct(share)} of the grade` });
    say.createEl('button', { cls: 'hq-link-btn', text: few ? `Add the minimum${gaps.length > 1 ? 's' : ''} for ${joinAnd(gaps)} to see the ${gradeWord()}` : `Add this course’s grade minimums to see the ${gradeWord()}` }).addEventListener('click', () => new CourseModal(plugin, { rec: c, focus: 'cutoffs' }).open());
  }
  else if (over) line(isPctGrading() ? 'Calculated' : `${f.live_grade}, calculated`, 'Everything is scored');
  else line(isPctGrading() ? `So far, from ${sharePct(share)} of the grade` : `${f.live_grade} so far, from ${sharePct(share)} of the grade`, early ? 'Early days: this can still change a lot' : 'Your grade if the rest goes the same way');
  estimateFigure(say, plugin, res, c);
  if (comps.length) gradeBar(stand, plugin, res, c, T && T.pick && !official ? T.pick.l : null, official ? null : f.calc_grade);
  // Minimums nobody typed for this course: say so once, under the bar that uses them
  if (letter && !official && !isPctGrading() && blank(c.fm.cutoffs)) { const d = stand.createDiv({ cls: 'hq-gr-usual' }); d.appendText('Uses the usual minimums from Settings, which may differ from your syllabus. '); d.createEl('button', { cls: 'hq-link-btn', text: 'Enter this course’s' }).addEventListener('click', () => new CourseModal(plugin, { rec: c, focus: 'cutoffs' }).open()); }
  targetSection(stand, plugin, res, c, comps, T);

  // ---- scores, with the weights folded behind "Edit weights" ----
  const asec = ws.createEl('section', { cls: 'hq-ws-sec' }), tasks = tasksOf(plugin, c.path);
  const waiting = official ? 0 : tasks.filter(awaitingScore).length, wkey = 'weights:' + c.path, showW = openRows.has(wkey) || !comps.length;
  const ah = head(asec, 'Scores');
  if (comps.length) {
    const wb = ah.createEl('button', { cls: 'hq-h-link', text: showW ? 'Done with weights' : 'Edit weights', attr: { 'aria-expanded': String(showW), 'data-hq-key': wkey } });
    wb.addEventListener('click', () => { if (showW) openRows.delete(wkey); else openRows.add(wkey); rerender(plugin); });
  }
  if (showW) weightsTable(plugin, res, asec, c, comps, wsum);
  else if (Math.abs(wsum - 1) > 1e-6) asec.createDiv({ cls: 'hq-form-hint hq-warn-text', text: `Weights add up to ${Math.round(wsum * 100000) / 1000}%, not 100%.` });
  const groups = comps.map((g) => ({ g, items: tasks.filter((t) => first(t.fm.component) === g.path) }));
  // "Quizzes" with every score in reads as finished, until someone says how many there will be
  const open = !official && !over && !showW ? groups.filter(({ g, items }) => /s$/i.test(compShort(g)) && Number(g.fm.weight) > 0 && !(Number(g.fm.expected_items) > 0) && items.length && items.every((t) => HQCore.isScored(t.fm))).map(({ g }) => compShort(g)) : [];
  if (open.length) { const d = asec.createDiv({ cls: 'hq-form-hint' }); d.appendText(`The grade counts ${joinAnd(open)} as finished. More to come? `); d.createEl('button', { cls: 'hq-link-btn', text: 'Say how many' }).addEventListener('click', () => { openRows.add(wkey); rerender(plugin); }); }
  const loose = tasks.filter((t) => !first(t.fm.component) || !comps.some((g) => g.path === first(t.fm.component)));
  if (loose.length) groups.push({ g: null, items: loose });
  // Waiting scores first, wherever they belong: typing them in is the most common reason to be here
  const todo = official ? [] : tasks.filter(awaitingScore).sort((a, b) => String(a.fm.date || '9999').localeCompare(String(b.fm.date || '9999')));
  if (todo.length) {
    const box = asec.createDiv({ cls: 'hq-agroup is-todo' }), gh = box.createDiv({ cls: 'hq-agroup-head' });
    gh.createSpan({ cls: 'hq-agroup-name', text: 'Waiting for a score' }); gh.createSpan({ cls: 'hq-agroup-meta', text: plural(todo.length, 'score') });
    const list = box.createDiv({ cls: 'hq-alist' }); for (const t of todo) asmtRow(plugin, list, t, F.get(t.path) || {}, today, { comp: comps.find((g) => g.path === first(t.fm.component)) });
  }
  if (comps.length) quickAdd(plugin, asec.createDiv({ cls: 'hq-alist hq-qa-wrap' }), c, comps);
  if (!groups.length) { courseNotes(plugin, ws, c); absenceSection(plugin, ws, c); return; }
  for (const { g, items } of groups) {
    const cf = g ? F.get(g.path) || {} : {};
    const box = asec.createDiv({ cls: 'hq-agroup' + (g ? '' : ' is-loose') });
    const gh = box.createDiv({ cls: 'hq-agroup-head' });
    gh.createSpan({ cls: 'hq-agroup-name', text: g ? compShort(g) : 'Not part of the grade' });
    gh.createSpan({ cls: 'hq-agroup-meta', text: g ? [blank(g.fm.weight) ? 'No weight' : `${pctText(g.fm.weight)}%`, items.length > 1 && cf.avg_score ? `average ${cf.avg_score}` : null, items.length ? null : 'nothing added yet', moreToCome(g, items), items.some((t) => todo.includes(t)) ? `${items.filter((t) => todo.includes(t)).length} waiting` : null].filter(Boolean).join(', ') : 'Edit one to choose which part it counts in.' });
    if (g) { const ga = gh.createDiv({ cls: 'hq-agroup-acts' }); iconBtn(ga, 'clipboard-paste', `Paste rows into ${compShort(g)}`, () => new PasteModal(plugin, c, g).open()); }
    const list = box.createDiv({ cls: 'hq-alist' });
    const sorted = items.filter((t) => !todo.includes(t)).sort((a, b) => String(a.fm.date || '9999').localeCompare(String(b.fm.date || '9999')) || String(a.fm.title).localeCompare(String(b.fm.title)));
    for (const t of sorted) asmtRow(plugin, list, t, F.get(t.path) || {}, today);
  }
  courseNotes(plugin, ws, c);
  absenceSection(plugin, ws, c);
}
const sharePct = (x) => `${Math.max(1, Math.round(x * 100))}%`;
// "2 more to come, lowest dropped", from what the syllabus says about a part
function moreToCome(g, items) {
  const n = Math.floor(Number(g.fm.expected_items) || 0) - items.length, d = Math.floor(Number(g.fm.drop_lowest) || 0);
  return [n > 0 ? `${n} more to come` : null, d > 0 ? (d === 1 ? 'lowest dropped' : `lowest ${d} dropped`) : null].filter(Boolean).join(', ') || null;
}
// Components and their weights, editable in place
function weightsTable(plugin, res, parent, c, comps, wsum) {
  const F = res.fields, gsec = parent.createDiv({ cls: 'hq-weights' });
  // A new course: one line from the syllabus is quicker than one row at a time
  if (!comps.length) {
    const box = gsec.createDiv({ cls: 'hq-syl' }), why = gsec.createDiv({ cls: 'hq-form-hint', text: 'From your syllabus, on one line. You can change it later.', attr: { role: 'status' } });
    const x = cell(box, { key: 'syl:' + c.path, value: '', label: 'What makes up the grade', placeholder: 'Quizzes 20, Midterm 30, Finals 50', cls: 'hq-syl-in', commit: null }); pasteLines(x);
    const go = async () => {
      const w = HQCore.parseWeights(x.value); if (!x.value.trim()) { x.focus(); return; }
      if (w.problems.length) { why.setText(w.problems[0]); why.addClass('hq-warn-text'); x.focus(); return; }
      if (box.hasClass('is-saving')) return; box.addClass('is-saving'); const line = x.value; x.value = ''; x.dataset.hqDirty = '';
      try { for (const p of w.parts) await createComponent(plugin, c.path, c.fm.course_code, p.name, p.weight / 100); }
      catch (e) { console.error(e); box.removeClass('is-saving'); putBack([[x, line]]); why.setText('Could not save: ' + e.message); why.addClass('hq-warn-text'); }
    };
    x.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); go(); } }, { capture: true });
    box.createEl('button', { cls: 'hq-action is-primary', text: 'Add' }).addEventListener('click', go);
    return;
  }
  gsec.createDiv({ cls: 'hq-form-hint', text: 'Items in the same part count equally. If your syllabus weighs them differently, give each its own part. "Total items" is how many there will be in all: without it, only the ones added here are counted.' });
  const wrap = gsec.createDiv({ cls: 'hq-cgrid-wrap' });
  const tbl = wrap.createDiv({ cls: 'hq-cgrid', attr: { role: 'table' } });
  const row = (cls) => tbl.createDiv({ cls: 'hq-cgrid-row' + (cls ? ' ' + cls : ''), attr: { role: 'row' } });
  const td = (r, cls, text, attr) => r.createDiv({ cls: 'hq-cgrid-cell' + (cls ? ' ' + cls : ''), text, attr: Object.assign({ role: 'cell' }, attr || {}) });
  const hr = row('is-head');
  [['Part', '', ''], ['Weight', 'num', 'Share of the final grade'], ['Total items', 'num', 'How many there will be in all, from the syllabus. Optional.'], ['Drop lowest', 'num', 'How many of the lowest scores your teacher leaves out. Optional.'], ['Scored', 'num', 'Scored items / items added'], ['Average', 'num', 'Average of the scored items that count'], ['', 'act', '']].forEach(([t, k, tip]) => td(hr, k, t, { role: 'columnheader', title: tip || null }));
  for (const g of comps) {
    const cf = F.get(g.path) || {};
    const tr = row();
    cell(td(tr, 'is-name'), { key: 'cname:' + g.path, value: compShort(g), label: 'Part of the grade', commit: (s2) => renameComponent(plugin, g, s2) });
    const wbox = td(tr, 'num hq-cell-unit');
    cell(wbox, { key: 'cweight:' + g.path, value: pctText(g.fm.weight), type: 'number', label: `Weight of ${compShort(g)} in percent`, col: 'cweight', cls: 'num', commit: (s2) => { const n = numOrNull(s2); if (s2.trim() !== '' && (n === null || n < 0)) { new Notice('Weight must be a number of percent, e.g. 25'); rerender(plugin); return; } return setFm(plugin, g.path, { weight: n === null ? null : Math.round((n / 100) * 1e6) / 1e6 }); } });
    wbox.createSpan({ cls: 'hq-unit', text: '%' });
    for (const [prop, label, max] of [['expected_items', 'Total items in', 200], ['drop_lowest', 'Lowest scores dropped in', 50]])
      cell(td(tr, 'num'), { key: `c${prop}:` + g.path, value: blank(g.fm[prop]) ? '' : String(g.fm[prop]), type: 'number', label: `${label} ${compShort(g)}, optional`, placeholder: prop === 'expected_items' ? String(cf.task_count || '–') : '0', col: prop, cls: 'num', commit: (s2) => { const n = numOrNull(s2); if (s2.trim() !== '' && !(Number.isInteger(n) && n >= 0 && n <= max)) { new Notice(`Type a whole number from 0 to ${max}`); rerender(plugin); return; } return setFm(plugin, g.path, { [prop]: n || null }); } });
    td(tr, 'num', `${cf.graded_count || 0}/${cf.task_count || 0}`);
    td(tr, 'num', cf.avg_score || '–');
    iconBtn(td(tr, 'act'), 'trash-2', `Delete ${compShort(g)}`, () => deleteComponent(plugin, g));
  }
  const ar = row('hq-cgrid-add');
  const nIn = cell(td(ar, 'is-name'), { key: 'newcomp-name:' + c.path, value: '', label: 'New part of the grade', placeholder: 'New part', commit: null });
  const wb = td(ar, 'num hq-cell-unit');
  const wIn = cell(wb, { key: 'newcomp-w:' + c.path, value: '', type: 'number', label: 'Weight of the new part', placeholder: '%', cls: 'num', commit: null });
  wb.createSpan({ cls: 'hq-unit', text: '%' });
  td(ar, 'hq-cgrid-span');
  const doAdd = async () => {
    const name = nIn.value.trim().replace(/\s+/g, ' '); if (!name) { nIn.focus(); return; }
    if (comps.some((x) => compShort(x).toUpperCase() === name.toUpperCase())) { new Notice(`${c.fm.course_code} already has ${name}`); return; }
    const w = numOrNull(wIn.value), typed = [[nIn, nIn.value], [wIn, wIn.value]];
    nIn.value = ''; wIn.value = ''; nIn.dataset.hqOrig = ''; wIn.dataset.hqOrig = ''; nIn.focus();
    try { await createComponent(plugin, c.path, c.fm.course_code, name, w === null ? null : w / 100); } catch (e) { console.error(e); new Notice('Could not save: ' + e.message); putBack(typed); }
  };
  iconBtn(td(ar, 'act'), 'plus', 'Add this part', doAdd);
  for (const i of [nIn, wIn]) i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); doAdd(); } }, { capture: true });
  const ft = row('is-foot');
  td(ft, '', 'Total');
  const off = comps.length && Math.abs(wsum - 1) > 1e-6;
  td(ft, 'num' + (off ? ' hq-warn-text' : ''), comps.length ? `${Math.round(wsum * 100000) / 1000}%` : '–', off ? { title: 'Weights do not add up to 100%' } : {});
  td(ft, 'hq-cgrid-span');
  td(ft, 'act');
  if (off) gsec.createDiv({ cls: 'hq-form-hint hq-warn-text', text: `Weights add up to ${Math.round(wsum * 100000) / 1000}%, not 100%.` });
  if (!comps.length) gsec.createDiv({ cls: 'hq-form-hint', text: 'Nothing here yet. Add each part from the syllabus, for example Quizzes 20.' });
}
const pct = (x) => `${Math.round((Number(x) || 0) * 10000) / 100}%`;

function asmtRow(plugin, list, t, tf, today, opt = {}) {
  const graded = HQCore.isScored(t.fm);
  const wait = awaitingScore(t);
  // A gradebook is not a to-do list: scored work stays at full contrast; the check carries "done"
  const row = list.createDiv({ cls: 'hq-arow' + (t.fm.done ? ' is-done' : '') + (wait ? ' is-waiting' : '') });
  const box = row.createEl('button', { cls: 'hq-check', attr: { role: 'checkbox', 'aria-checked': String(!!t.fm.done), 'aria-label': (t.fm.done ? 'Mark not done: ' : 'Mark done: ') + (t.fm.title || '') } });
  box.addEventListener('click', async () => { if (row.hasClass('is-saving')) return; row.addClass('is-saving'); await toggleDone(plugin, t); });
  const name = row.createEl('button', { cls: 'hq-arow-name', attr: { title: 'Show details' } });
  chevron(name); name.createSpan({ cls: 'hq-title-text', text: t.fm.title || baseName(t.path) }); if (opt.comp) name.createSpan({ cls: 'hq-arow-comp', text: compShort(opt.comp) });
  const d = t.fm.date ? HQCore.parseDate(t.fm.date) : null;
  const late = !t.fm.done && !graded && d && d < today, soon = !t.fm.done && !graded && d && !late && daysTo(d, today) <= 2;
  const whenB = row.createEl('button', { cls: 'hq-arow-when' + (late ? ' is-late' : soon ? ' is-soon' : '') + (d ? '' : ' is-none'), text: !d ? 'No date' : late ? `${Math.round((today - d) / DAY_MS)}d late` : soon ? shortDate(d, today) : fmtDate(d, { month: 'short', day: 'numeric' }), attr: { title: d ? 'Change date' : 'Add a date', 'aria-label': `${d ? 'Change' : 'Add'} date for ${t.fm.title || ''}` } });
  whenB.addEventListener('click', (e) => { e.stopPropagation(); changeTaskDate(plugin, t); });
  if (isHigh(t)) row.addClass('is-high');
  const sc = row.createDiv({ cls: 'hq-arow-score' });
  const rawIn = cell(sc, { key: 'raw:' + t.path, value: t.fm.raw_score, type: 'number', label: `Score for ${t.fm.title}`, placeholder: wait ? 'score' : '–', col: opt.comp ? 'wait' : 'raw', cls: 'num', commit: (s) => { const n = numOrNull(s); if (s.trim() !== '' && n === null) return rerender(plugin); return saveScore(plugin, t, { raw_score: n }); } });
  sc.createSpan({ cls: 'hq-unit', text: '/' });
  const totIn = cell(sc, { key: 'tot:' + t.path, value: t.fm.total_score, type: 'number', label: `Out of, for ${t.fm.title}`, placeholder: '–', col: 'tot', cls: 'num', commit: (s) => { const n = numOrNull(s); if (s.trim() !== '' && !(n > 0)) { new Notice('"Out of" must be greater than zero'); return rerender(plugin); } return setFm(plugin, t.path, { total_score: n }); } });
  slashMoves(rawIn, totIn);
  // Score, or your estimate (marked ≈ and "est"), or a quiet way to add one; estimates never touch the note
  const est = graded ? null : estimateOf(t);
  if (est) row.addClass('has-est');
  const pc = row.createDiv({ cls: 'hq-arow-pct' + (graded ? '' : est ? ' is-est' : wait ? ' is-wait' : ' is-empty') });
  if (graded) pc.setText(tf.percentage); else estimateCell(plugin, row, pc, t, est, wait);
  const estAdds = est && tf.weighting ? Math.round(est.frac * (parseFloat(tf.weighting) || 0) * 100) / 100 : null;
  const adds = graded && tf.actual ? `${tf.actual} to the grade` : estAdds !== null ? `about ${estAdds.toFixed(2)}% if your estimate holds` : null;
  const rem = row.createDiv({ cls: 'hq-arow-acts' });
  if (t.fm.remarks) { const r = rem.createSpan({ cls: 'hq-arow-remark', attr: { title: t.fm.remarks, 'aria-label': 'Has remarks' } }); setIcon(r, 'message-square'); }
  moreButton(rem, `More for ${t.fm.title || 'this'}`, (m) => taskMenu(plugin, t, m, { inCourse: true }));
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
    actions: [['Edit', 'pencil', () => new AssessmentModal(plugin, { rec: t }).open()]].concat(plugin.app.isMobile ? [[d ? 'Change date' : 'Add a date', 'calendar', () => changeTaskDate(plugin, t)], ['Delete', 'trash-2', () => deleteAssessments(plugin, [t])]] : []).concat([['Open note', 'file-text', () => plugin.open(t.path)]]).concat(est ? [['Remove estimate', 'x', () => setEstimate(plugin, t, null)]] : []),
  }), name);
}

// A number box ignores "/", so 18/20 would become 1820. Typing it moves on to the "out of" box instead.
function slashMoves(raw, total) { raw.addEventListener('keydown', (e) => { if (e.key !== '/') return; e.preventDefault(); total.focus(); if (total.select) total.select(); }); }

// One quick-add row per course: pick the component, type a name, Enter
function quickAdd(plugin, list, c, comps) {
  const row = list.createDiv({ cls: 'hq-arow hq-qa' });
  const k = c.path;
  const sel = row.createEl('select', { cls: 'dropdown hq-qa-comp', attr: { 'aria-label': 'Which part it counts in', 'data-hq-key': 'qa-comp:' + k } });
  // The heaviest component is never a safe guess: the first one is chosen, then remembered
  const last = store.get('qa-comp:' + k), known = comps.length === 1 ? comps[0].path : last && comps.some((g) => g.path === last) ? last : '';
  if (!known) sel.createEl('option', { value: '', text: 'Part…' });
  for (const g of comps) sel.createEl('option', { value: g.path, text: compShort(g) });
  sel.value = known;
  sel.addEventListener('change', () => store.set('qa-comp:' + k, sel.value));
  const n = cell(row, { key: 'qa-name:' + k, value: '', label: `New graded work in ${c.fm.course_code}`, placeholder: 'Add quiz, essay, exam…', cls: 'hq-qa-name', commit: null });
  const d = cell(row, { key: 'qa-date:' + k, value: '', type: 'date', label: 'Date', cls: 'hq-qa-date', commit: null });
  const sc = row.createDiv({ cls: 'hq-arow-score' });
  const r = cell(sc, { key: 'qa-raw:' + k, value: '', type: 'number', label: 'Score', placeholder: 'score', cls: 'num', commit: null });
  sc.createSpan({ cls: 'hq-unit', text: '/' });
  const tot = cell(sc, { key: 'qa-tot:' + k, value: '', type: 'number', label: 'Out of', placeholder: 'of', cls: 'num', commit: null });
  slashMoves(r, tot);
  const go = async () => {
    const title = n.value.trim(); if (!title) { n.focus(); return; }
    const g = comps.find((x) => x.path === sel.value); if (!g) { new Notice(`Choose which part ${title} counts in`); sel.focus(); return; }
    // "Out of" defaults to the last item's in this component
    const prev = plugin.records.tasks.filter((t) => first(t.fm.component) === g.path && Number(t.fm.total_score) > 0).sort((a, b) => String(b.fm.date || '').localeCompare(String(a.fm.date || '')))[0];
    const raw = numOrNull(r.value), total = numOrNull(tot.value) !== null ? numOrNull(tot.value) : raw !== null && prev ? Number(prev.fm.total_score) : null;
    if (raw !== null && !(total > 0)) { new Notice('Enter what the score is out of'); tot.focus(); return; }
    const date = d.value || null, typed = [n, d, r, tot].map((i) => [i, i.value]);
    for (const i of [n, d, r, tot]) { i.value = ''; i.dataset.hqOrig = ''; i.dataset.hqDirty = ''; }
    n.focus();
    let f; try { f = await plugin.createRecord(DB.tasks, `${date ? date + ' ' : ''}${title}`, [['title', title], ['date', date], ['course', lk(c.path, c.fm.course_code)], ['component', lk(g.path, g.fm.component)], ['submission', null], ['done', raw !== null], ['raw_score', raw], ['total_score', total], ['allDay', true]]); } catch (e) { console.error(e); new Notice('Could not save: ' + e.message); putBack(typed); return; }
    toast(`Added ${title} to ${compShort(g)}`, async () => { if (plugin.app.vault.getAbstractFileByPath(f.path) !== f) throw new Error('that note is no longer there'); await trash(plugin, [f.path]); });
  };
  for (const i of [n, d, r, tot]) i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); go(); } }, { capture: true });
  const b = row.createDiv({ cls: 'hq-arow-acts' }); b.createEl('button', { cls: 'hq-textbtn', text: 'Add', attr: { 'aria-label': 'Add graded work' } }).addEventListener('click', go);
}

function deleteComponent(P, g) {
  const tasks = P.records.tasks.filter((t) => first(t.fm.component) === g.path);
  new ConfirmModal(P, {
    title: `Delete ${compShort(g)}?`, danger: true, confirm: 'Delete this part',
    body: tasks.length ? [`Its ${plural(tasks.length, 'item is', 'items are')} kept under "Not part of the grade", and ${tasks.length === 1 ? 'stops' : 'stop'} counting until you choose another part.`] : ['Its note moves to the trash.'],
    note: 'Recoverable from the trash',
    run: async () => { await trash(P, [g.path]); for (const t of tasks) await setFm(P, t.path, { component: null }); new Notice(`Deleted ${compShort(g)}`); },
  }).open();
}


// Reports: academic work by month (count, completion, average raw score)
RENDER['acad-trend'] = function (el, plugin, res) {
  const R = plugin.records;
  const by = new Map();
  for (const t of R.tasks) {
    if (!t.fm.date) continue; const m = String(t.fm.date).slice(0, 7);
    if (!by.has(m)) by.set(m, { m, total: 0, done: 0, scored: 0, pct: 0 });
    const o = by.get(m); o.total++; if (t.fm.done) o.done++;
    const raw = Number(t.fm.raw_score), tot = Number(t.fm.total_score);
    if (HQCore.isScored(t.fm)) { o.scored++; o.pct += raw / tot; }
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
