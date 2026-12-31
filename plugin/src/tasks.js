// =====================================================================
// Tasks: one list by date, overdue first. Class work comes from the task
// notes, to-dos from the Inbox note; both can be ticked here.
// =====================================================================
const daysTo = (d, today) => Math.round((d - today) / DAY_MS);
const dayWord = (d, today) => { const n = daysTo(d, today); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n > 1 && n < 7 ? `on ${fmtDate(d, { weekday: 'long' })}` : `on ${fmtDate(d, { month: 'long', day: 'numeric' })}`; };

RENDER.taskboard = function (el, plugin, res) {
  const R = plugin.records, today = HQCore.parseDate(todayStr());
  const by = (a, b) => (a.d || 0) - (b.d || 0) || (a.x ? 0 : 1) - (b.x ? 0 : 1) || (a.x && b.x ? isHigh(b.x) - isHigh(a.x) : 0), byNew = (a, b) => (b.d || 0) - (a.d || 0);
  const all = R.tasks.map((x) => ({ x, d: taskDate(x) }));
  // Open work from past terms or withdrawn courses is set apart (below) instead of staying overdue forever
  const mine = all.filter((o) => !o.x.fm.done && taskInActiveTerm(plugin, o.x));
  const open = mine.concat(personalItems(plugin).map((p) => ({ p, d: HQCore.parseDate(p.date) })).filter((o) => o.d)).sort(by);
  const late = open.filter((o) => o.d && daysTo(o.d, today) < 0), week = open.filter((o) => o.d && daysTo(o.d, today) >= 0 && daysTo(o.d, today) <= 7);
  const later = open.filter((o) => o.d && daysTo(o.d, today) > 7), undated = open.filter((o) => !o.d);
  const waiting = all.filter((o) => needsScore(plugin, o.x)), wait = waiting.filter((o) => taskInActiveTerm(plugin, o.x)), waitOld = waiting.filter((o) => !wait.includes(o)), optional = all.filter((o) => awaitingScore(o.x) && hasOfficialGrade(plugin, o.x));
  const say = whatNext(plugin, res, mine, today);
  if (say) el.createDiv({ cls: 'hq-say hq-answer', text: say });
  const cols = el.createDiv({ cls: 'hq-cols hq-tk' }), main = cols.createDiv({ cls: 'hq-col-main' }), side = cols.createDiv({ cls: 'hq-col-side' });
  const group = (title, items, opt = {}) => {
    if (!items.length) return;
    const s = main.createEl('section', { cls: 'hq-group' });
    head(s, title, { count: opt.count || items.length, tone: opt.tone });
    dayList(plugin, res, s, items, today);
  };
  group('Overdue', late, { tone: 'late' });
  group('Next 7 days', week);
  const byCourse = (parent, items) => {
    const m = new Map();
    for (const o of [...items].sort(byNew)) { const k = courseCode(o.x) || 'No course'; if (!m.has(k)) m.set(k, []); m.get(k).push(o); }
    for (const [code, its] of m) {
      const g = parent.createDiv({ cls: 'hq-waitcourse' });
      courseDot(g.createDiv({ cls: 'hq-waitcourse-h' }), code, first(its[0].x.fm.course));
      const list = g.createDiv({ cls: 'hq-wlist' }); for (const { x } of its) workRow(plugin, list, x, today, { hideCourse: true });
    }
  };
  // Finished work without a score, newest first, one run per course. It is a job for now, so it comes before what is weeks away.
  if (wait.length) {
    const s = main.createEl('section', { cls: 'hq-group hq-scores' }); head(s, 'Waiting for a score', { count: wait.length }); byCourse(s, wait);
    if (plugin.scoresWanted > Date.now()) { 
      // Obsidian focuses the page itself once it has opened, so the score is asked for again after that
      const show = () => { if (!s.isConnected || !plugin.scoresWanted || s.contains((s.ownerDocument || activeDocument).activeElement)) return; s.scrollIntoView({ block: 'start' }); const i = s.querySelector('.hq-score-cell'); if (i && !plugin.app.isMobile) i.focus({ preventScroll: true }); };
      window.setTimeout(show, 60); window.setTimeout(() => { show(); if (s.isConnected) plugin.scoresWanted = 0; }, 400);
    }
  }
  // A long tail is kept short: the next few, then the rest on request
  const NEAR = 8; group('Later', later.length > NEAR + 2 ? later.slice(0, NEAR) : later, { count: later.length });
  if (later.length > NEAR + 2) { const det = main.lastElementChild.createEl('details', { cls: 'hq-disclose hq-rest' }); det.createEl('summary', { text: `${later.length - NEAR} more, from ${fmtDate(later[NEAR].d, { month: 'long', day: 'numeric' })}` }); dayList(plugin, res, det, later.slice(NEAR), today); }
  group('No date', undated);
  if (!R.tasks.length) {
    const s = main.createEl('section', { cls: 'hq-group' });
    if (!R.courses.length) emptyState(s, 'No class work yet. Add your courses first, then their tasks.', ['Add course', () => addCourse(plugin)]);
    else emptyState(s, 'No class work yet. Add a deadline, quiz or exam.', ['Add task', () => new TaskModal(plugin).open()]);
  } else if (!open.length) main.createEl('section', { cls: 'hq-group' }).createDiv({ cls: 'hq-quiet', text: 'Nothing left to do. New tasks appear here.' });

  const folds = main.createDiv({ cls: 'hq-folds' });
  const fold = (title, n) => { const det = folds.createEl('details', { cls: 'hq-disclose' }); det.createEl('summary', { text: `${title} (${n})` }); return det; };
  if (optional.length) byCourse(fold('Official grade in, scores optional', optional.length), optional);
  const elsewhere = all.filter((o) => !o.x.fm.done && !taskInActiveTerm(plugin, o.x)).sort(byNew);
  if (elsewhere.length) {
    const det = fold('Still open from earlier terms or withdrawn courses', elsewhere.length);
    det.createDiv({ cls: 'hq-quiet', text: 'Not counted as overdue. Tick them done or delete them to clear this list.' });
    dayList(plugin, res, det, elsewhere, today, { calm: true });
  }
  if (waitOld.length) { const det = fold('No score yet, from earlier terms or withdrawn courses', waitOld.length); byCourse(det, waitOld); }
  const done = all.filter((o) => o.x.fm.done && !awaitingScore(o.x) && taskInActiveTerm(plugin, o.x))
    .concat((plugin.personal || []).filter((p) => p.done).map((p) => ({ p, d: p.date ? HQCore.parseDate(p.date) : null }))).sort(byNew);
  if (done.length) {
    const det = fold('Finished', done.length);
    dayList(plugin, res, det, done.slice(0, 40), today, { calm: true });
    if (done.length > 40) det.createDiv({ cls: 'hq-quiet hq-cap', text: `The newest 40 of ${done.length}.` });
  }

  const td = side.createEl('section', { cls: 'hq-group' });
  todoSection(plugin, res, td, (plugin.personal || []).filter((p) => !p.done && !(p.date && HQCore.parseDate(p.date))), today);
};

// Tasks, at the scores waiting to be typed in
function goScores(plugin) { plugin.scoresWanted = Date.now() + 2000; plugin.open('Academics/Tasks.md'); window.setTimeout(() => { if (plugin.scoresWanted) rerender(plugin); }, 300); }
// The line under the title: what to do first, and the big one worth starting early
function whatNext(plugin, res, open, today) {
  const dated = open.filter((o) => o.d).map((o) => Object.assign({ n: daysTo(o.d, today), w: gradeShare(res, o.x) }, o)).sort((a, b) => a.d - b.d || (b.w || 0) - (a.w || 0));
  if (!dated.length) return '';
  const worth = (o) => (o.w === null ? '' : `${shareText(o.w)} of the ${courseCode(o.x) || 'course'} grade`), name = (o) => titleOf(o.x);
  const late = dated.filter((o) => o.n < 0).sort((a, b) => (b.w || 0) - (a.w || 0) || a.d - b.d)[0], ahead = dated.filter((o) => o.n >= 0), next = ahead[0];
  if (late) return `Start with ${name(late)}, ${plural(-late.n, 'day')} late${late.w === null ? '' : ` and worth ${worth(late)}`}.${next ? ` Next is ${name(next)}, ${dayWord(next.d, today).replace(/^on /, '')}.` : ''}`;
  // The first one worth 20% or more; without one, the biggest of the next three weeks
  const soon = ahead.filter((o) => o !== next && o.n > 1 && o.n <= 21 && o.w !== null && o.w >= 10 && o.w > (next.w || 0)), big = soon.find((o) => o.w >= 20) || soon.sort((a, b) => b.w - a.w)[0];
  const say = `${name(next)} is next, ${dayWord(next.d, today).replace(/^on /, '')}${!big && next.w !== null ? `, worth ${worth(next)}` : ''}.`;
  return big ? `${say} Start ${name(big)} early: it is worth ${worth(big)} and due ${dayWord(big.d, today)}.` : say;
}

// Rows under a date gutter, the same as Home's "Due next". Items: { x: task } or { p: to-do }, with d: date or null
function dayList(plugin, res, parent, items, today, opt = {}) {
  let key = null, list = null;
  for (const o of items) {
    const n = o.d ? daysTo(o.d, today) : null, k = o.d ? String(+o.d) : '';
    if (k !== key) {
      key = k;
      const g = parent.createDiv({ cls: 'hq-day' + (!o.d ? ' is-nodate' : n < 0 && !opt.calm ? ' is-late' : n === 0 ? ' is-today' : '') }), d = g.createDiv({ cls: 'hq-day-date', attr: { title: o.d ? fmtDate(o.d, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) : null } });
      if (!o.d) { d.createSpan({ text: 'No' }); d.createEl('b', { text: 'date' }); }
      else { d.createSpan({ text: n === 0 ? 'Today' : n > 0 && n <= 7 ? fmtDate(o.d, { weekday: 'short' }) : fmtDate(o.d, { month: 'short' }) }); d.createEl('b', { text: String(o.d.getDate()) }); }
      list = g.createDiv({ cls: 'hq-day-items' });
    }
    if (o.p) todoLine(plugin, list, o.p, o.p.done || opt.calm ? 0 : n);
    else if (o.x.fm.done) doneLine(plugin, list, o.x);
    else dueRow(plugin, res, list, o.x, opt.calm ? 0 : n || 0);
  }
}
// Finished class work: ticked, struck through, with its score
function doneLine(plugin, list, t) {
  const { row, mark, main, right } = dueLine(list, 'is-done'), name = t.fm.title || 'task';
  tickBox(row, mark, true, name, () => toggleDone(plugin, t));
  if (courseCode(t)) courseDot(main, courseCode(t), first(t.fm.course));
  editLink(plugin, main.createEl('a', { cls: 'hq-wr-title', text: titleOf(t), href: '#' }), t.path, () => new AssessmentModal(plugin, { rec: t }).open());
  right.createSpan({ text: hasScore(t) && Number(t.fm.total_score) > 0 ? `${t.fm.raw_score}/${t.fm.total_score}` : needsScore(plugin, t) ? 'no score yet' : '' });
  moreButton(right, `More for ${name}`, (m) => taskMenu(plugin, t, m));
  rowMenu(row, (m) => taskMenu(plugin, t, m));
}
function tickBox(row, mark, done, name, run) {
  const ck = mark.createEl('button', { cls: 'hq-check', attr: { role: 'checkbox', 'aria-checked': String(!!done), 'aria-label': `${done ? 'Mark not done' : 'Mark done'}: ${name}` } });
  ck.addEventListener('click', async (e) => { e.stopPropagation(); if (row.hasClass('is-saving')) return; row.addClass('is-saving'); try { await run(); } finally { row.removeClass('is-saving'); } });
}

// ---------- to-dos: lines in the Inbox note ----------
const TODO_LINE = /^\s*[-*] \[(.)\] (.*?)\r?$/, TODO_DUE = /(📅\uFE0F?|\bdue:?)\s*\d{4}-\d{2}-\d{2}/iu;
const inboxFile = (plugin) => { const f = plugin.app.vault.getAbstractFileByPath(pagePath(plugin, 'Inbox.md')); return f instanceof TFile ? f : null; };
async function inboxChanged(plugin) { plugin.personal = await plugin.readInbox(); rerender(plugin); }
// Change one line of the Inbox, only if it is still the line that was shown. Returns an undo, or null.
async function editTodo(plugin, p, change) {
  const f = inboxFile(plugin), nth = (plugin.personal || []).indexOf(p);
  let was = null, now = null;
  if (f && nth >= 0) await plugin.app.vault.process(f, (text) => {
    const lines = text.split('\n'), at = lines.map((l, i) => (TODO_LINE.test(l) ? i : -1)).filter((i) => i >= 0)[nth], m = at === undefined ? null : TODO_LINE.exec(lines[at]);
    if (!m || (m[1] !== ' ') !== p.done || (p.date && !m[2].includes(p.date)) || !p.text.split(/\s+/).every((w) => m[2].includes(w))) return text;
    was = lines[at]; const cr = was.endsWith('\r') ? '\r' : ''; now = change(cr ? was.slice(0, -1) : was) + cr; lines[at] = now; return lines.join('\n');
  });
  await inboxChanged(plugin);
  if (was === null) { new Notice('The Inbox note changed in the meantime. Try again.'); return null; }
  return async () => { let hit = false; await plugin.app.vault.process(f, (text) => { const lines = text.split('\n'), i = lines.indexOf(now); if (i < 0) return text; hit = true; lines[i] = was; return lines.join('\n'); }); await inboxChanged(plugin); if (!hit) throw new Error('the line changed'); };
}
async function toggleTodo(plugin, p) {
  let repeats = false;
  const undo = await editTodo(plugin, p, (l) => { if (!p.done && l.includes('🔁')) { repeats = true; return l; } return l.replace(/^(\s*[-*] \[).(\])/, `$1${p.done ? ' ' : 'x'}$2`); });
  if (repeats) { new Notice('This to-do repeats. Tick it in the Inbox note, so its next date is kept.'); plugin.open('Inbox.md'); return; }
  if (undo) toast(`${p.done ? 'Reopened' : 'Done'}: ${p.text}`, undo);
}
function changeTodoDate(plugin, p) {
  new DateModal(plugin, { title: `Date for ${p.text}`, value: p.date || '', onPick: async (v) => {
    const undo = await editTodo(plugin, p, (l) => (TODO_DUE.test(l) ? l.replace(TODO_DUE, (m, tag) => (v ? `${tag} ${v}` : '')).trimEnd() : v ? `${l.trimEnd()} due ${v}` : l));
    if (undo) toast(v ? `Moved to ${fmtDate(HQCore.parseDate(v), { weekday: 'short', month: 'short', day: 'numeric' })}` : 'Date removed', undo);
  } }).open();
}
// Adds a line at the end of the Inbox. False when there is no Inbox to add to.
async function addTodo(plugin, text, date) {
  const f = inboxFile(plugin), clean = text.replace(/\s+/g, ' ').replace(/^[-*] \[.\] /, '').trim();
  // Never into a note of your own that is only called Inbox
  if (!f || !(await isOurPage(plugin, 'Inbox.md'))) { offerPages(plugin, true); return false; }
  await plugin.app.vault.process(f, (s) => {
    const body = s.replace(/\s+$/, ''), last = body.split('\n').pop();
    return `${body}\n${TODO_LINE.test(last) ? '' : '\n'}- [ ] ${clean}${date && !TODO_DUE.test(clean) ? ` due ${date}` : ''}\n`;
  });
  await inboxChanged(plugin);
  return true;
}
function todoMenu(plugin, p, m) {
  menuItem(m, p.done ? 'Reopen' : 'Mark done', p.done ? 'rotate-ccw' : 'check', () => toggleTodo(plugin, p));
  menuItem(m, p.date ? 'Change date…' : 'Add a date…', 'calendar', () => changeTodoDate(plugin, p));
  menuItem(m, 'Open Inbox', 'file-text', () => plugin.open('Inbox.md'));
}
function todoLine(plugin, list, p, n) {
  const { row, mark, main, right } = dueLine(list, 'is-todo' + (p.done ? ' is-done' : ''));
  tickBox(row, mark, p.done, p.text, () => toggleTodo(plugin, p));
  noteLink(plugin, main, p.text, 'Inbox.md').addClass('hq-wr-title');
  right.createSpan({ cls: n < 0 ? 'hq-bad' : '', text: n < 0 ? `${plural(-n, 'day')} late` : p.date ? 'to-do' : '' });
  moreButton(right, `More for ${p.text}`, (m) => todoMenu(plugin, p, m));
  rowMenu(row, (m) => todoMenu(plugin, p, m));
}
// Heading, a field to add one, then the ones given
function todoSection(plugin, res, sec, items, today) {
  head(sec, 'To-dos', { link: ['Inbox', 'Inbox.md'], plugin });
  const draft = plugin.todoDraft = plugin.todoDraft || { text: '', date: '' }, form = sec.createDiv({ cls: 'hq-todo-add' });
  const add = async () => { if (!draft.text.trim()) { t.focus(); return; } const { text, date } = draft; Object.assign(draft, { text: '', date: '' }); for (const x of [t, d]) { x.value = ''; x.dataset.hqOrig = ''; x.dataset.hqDirty = ''; } t.focus(); let ok = false; try { ok = await addTodo(plugin, text, date); } catch (e) { console.error(e); new Notice('Could not save: ' + e.message); } if (!ok) { Object.assign(draft, { text, date }); putBack([[t, text], [d, date]]); } };
  const t = cell(form, { key: 'todo-text', value: draft.text, label: 'New to-do', placeholder: 'Add a to-do', cls: 'hq-todo-text', onEnter: add, onEscape: (i) => { i.value = draft.text = ''; i.dataset.hqOrig = ''; } });
  const d = cell(form, { key: 'todo-date', value: draft.date, type: 'date', label: 'Due date, optional', cls: 'hq-todo-date', onEnter: add, onEscape: (i) => { i.value = draft.date = ''; i.dataset.hqOrig = ''; } });
  t.addEventListener('input', () => { draft.text = t.value; }); for (const ev of ['input', 'change']) d.addEventListener(ev, () => { draft.date = d.value; });
  form.createEl('button', { cls: 'hq-textbtn', text: 'Add', attr: { 'aria-label': 'Add to-do' } }).addEventListener('click', add);
  if (items.some((p) => p.date)) dayList(plugin, res, sec, items.map((p) => ({ p, d: p.date ? HQCore.parseDate(p.date) : null })), today);
  else { const list = sec.createDiv({ cls: 'hq-todo-list' }); for (const p of items) todoLine(plugin, list, p, 0); }
}
// On Tasks the list above already has the to-dos; anywhere else this section shows them all
RENDER.todos = function (el, plugin, res, opts, ctx) {
  if (pageOf((ctx && ctx.sourcePath) || '') === 'Academics/Tasks.md') {
    const q = el.createDiv({ cls: 'hq-quiet' }); q.appendText('To-dos are lines in your '); noteLink(plugin, q, 'Inbox note', 'Inbox.md'); q.appendText('. Ones with a date are in the list by date.'); return;
  }
  const open = (plugin.personal || []).filter((p) => !p.done).sort((a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999')));
  todoSection(plugin, res, el, open, HQCore.parseDate(todayStr()));
};

// A score needs both numbers, or it would never count and nothing would say so
function badScore(modal, v) {
  const raw = numOrNull(v.raw), tot = numOrNull(v.total);
  const why = v.raw !== '' && raw === null ? 'The score must be a number.' : v.total !== '' && !(tot > 0) ? '"Out of" must be a number greater than zero.' : raw !== null && tot === null ? 'Enter what the score is out of, too.' : '';
  if (why) refuse(modal, why, v.raw !== '' && raw === null ? 'Score' : 'Out of');
  return !!why;
}
// Class work, or a to-do when it has no course. The rest of the form follows from that choice.
class TaskModal extends Modal {
  constructor(plugin) { super(plugin.app); this.plugin = plugin; this.v = { title: '', course: null, component: null, date: '', submission: '', raw: '', total: '', done: false }; }
  onOpen() { modalBase(this, 'Add task'); this.modalEl.addClass('hq-modal-task'); this.draw(); }
  draw(focus = 'title') {
    const { contentEl: c } = this; c.empty();
    const R = this.plugin.collect(), v = this.v, todo = v.course === 'todo';
    const at = (input, k) => { if (k === focus) window.setTimeout(() => input.focus(), 30); };
    new Setting(c).setName('Task').addText((x) => { x.setValue(v.title).onChange((s) => (v.title = s)); at(x.inputEl, 'title'); });
    new Setting(c).setName('Course').setDesc(todo ? 'Saved in your Inbox note' : '').addDropdown((dd) => {
      dd.addOption('', 'Choose…'); for (const [r, l] of options(R.courses.filter((x) => inActiveTerm(this.plugin, x)), 'course_code')) dd.addOption(r.path, l); dd.addOption('todo', 'None, a personal to-do');
      dd.setValue(v.course || '').onChange((s) => { v.course = s || null; v.component = null; v.ungraded = false; this.draw('course'); }); if (dd.selectEl) at(dd.selectEl, 'course');
    });
    new Setting(c).setName('Due date').addText((x) => { x.inputEl.type = 'date'; x.setValue(v.date).onChange((s) => (v.date = s)); });
    if (v.course && !todo) {
      const comps = R.components.filter((g) => (g.fm.course || []).includes(v.course));
      new Setting(c).setName('Counts in').setDesc('Which part of the grade').addDropdown((dd) => { if (comps.length) dd.addOption('?', 'Choose'); dd.addOption('', 'Nothing, it is not graded'); for (const [r, l] of options(comps, 'component')) dd.addOption(r.path, `${l}${r.fm.weight ? ' (' + Math.round(r.fm.weight * 1000) / 10 + '%)' : ''}`); dd.setValue(v.component || (comps.length && !v.ungraded ? '?' : '')).onChange((s) => { v.component = s && s !== '?' ? s : null; v.ungraded = s === ''; }); });
      if (CFG.submissionTypes.length) new Setting(c).setName('Submission').addDropdown((dd) => { dd.addOption('', '–'); for (const s of CFG.submissionTypes) dd.addOption(s, s); dd.setValue(v.submission).onChange((s) => (v.submission = s)); });
      new Setting(c).setName('Score').setDesc('Leave blank until it is graded').addText((x) => { x.inputEl.type = 'number'; x.inputEl.step = 'any'; x.inputEl.setAttr('aria-label', 'Score'); x.setPlaceholder('score').setValue(v.raw).onChange((s) => (v.raw = s)); }).addText((x) => { x.inputEl.type = 'number'; x.inputEl.step = 'any'; x.inputEl.setAttr('aria-label', 'Out of'); x.setPlaceholder('out of').setValue(v.total).onChange((s) => (v.total = s)); });
      new Setting(c).setName('Done').addToggle((t) => t.setValue(v.done).onChange((b) => { v.done = b; v.setDone = true; }));
    }
    formFoot(this, c, 'Save task', { again: true });
  }
  save(again) { return guardedSave(this, again); }
  async _save(again) {
    const v = this.v, R = this.plugin.collect();
    if (!v.title.trim()) { refuse(this, 'Give the task a name.', 'Task'); return; }
    if (!v.course) { refuse(this, 'Pick a course, or "None, a personal to-do".', 'Course'); return; }
    if (v.course === 'todo') { if (!(await addTodo(this.plugin, v.title, v.date))) return; new Notice('To-do added'); }
    else {
      const course = R.courses.find((r) => r.path === v.course), comp = R.components.find((r) => r.path === v.component);
      // Left out of the grade only when that was chosen, never because the field was missed
      if (!comp && !v.ungraded && compsOf(this.plugin, v.course).length) { refuse(this, 'Choose which part of the grade it counts in, or that it is not graded.', 'Counts in'); return; }
      if (badScore(this, v)) return;
      if (v.raw !== '' && !v.setDone) v.done = true;
      await this.plugin.createRecord(DB.tasks, `${v.date ? v.date + ' ' : ''}${v.title.trim()}`, [
        ['title', v.title.trim()], ['date', v.date || null],
        ['course', this.plugin.linkTo(course, course.fm.course_code)], ['component', comp ? this.plugin.linkTo(comp, comp.fm.component) : null],
        ['submission', v.submission || null], ['done', v.done], ['raw_score', v.raw === '' ? null : Number(v.raw)], ['total_score', v.total === '' ? null : Number(v.total)], ['allDay', true],
      ]);
      new Notice(`Added ${v.title.trim()}, ${v.date ? `due ${fmtDate(HQCore.parseDate(v.date), { weekday: 'short', month: 'short', day: 'numeric' })}` : 'with no date'}`);
    }
    if (again) { this.v = Object.assign({}, v, { title: '', date: '', raw: '', total: '', done: false, setDone: false }); this.draw(); } else this.close();
  }
}

// =====================================================================
// Assessment modal (an assessment is a task note): add / edit
// =====================================================================
// Courses you can add an assessment to: this term's, and those of the term on show in Courses
const onOffer = (plugin, c) => inActiveTerm(plugin, c) || courseTerm(c) === viewedTermPath(plugin);
class AssessmentModal extends Modal {
  constructor(plugin, o = {}) {
    super(plugin.app); this.plugin = plugin; this.rec = o.rec || null;
    const f = this.rec ? this.rec.fm : {};
    this.v = { title: f.title || '', course: this.rec ? first(f.course) : o.course && plugin.records.courses.some((r) => r.path === o.course && onOffer(plugin, r)) ? o.course : null, component: this.rec ? first(f.component) : o.component || null, date: f.date || '', submission: f.submission || '', raw: blank(f.raw_score) ? '' : String(f.raw_score), total: blank(f.total_score) ? '' : String(f.total_score), done: f.done === true, remarks: f.remarks || '' };
  }
  onOpen() { modalBase(this, this.rec ? 'Edit task' : 'Add graded work'); this.draw(); }
  draw() {
    const c = this.contentEl; c.empty(); const v = this.v, P = this.plugin;
    const firstDraw = !this.drawn; this.drawn = true;
    new Setting(c).setName('Name').addText((x) => { x.setPlaceholder('Quiz 3').setValue(v.title).onChange((s) => (v.title = s)); if (firstDraw || this.refocus) { this.refocus = false; window.setTimeout(() => x.inputEl.focus(), 30); } });
    new Setting(c).setName('Course').addDropdown((d) => {
      d.addOption('', 'Choose');
      const list = P.records.courses.filter((r) => onOffer(P, r) || r.path === v.course);
      for (const [r, l] of options(list, 'course_code')) d.addOption(r.path, l);
      d.setValue(v.course || '').onChange((s) => { v.course = s || null; v.component = null; v.ungraded = false; this.draw(); });
    });
    new Setting(c).setName('Counts in').setDesc('Which part of the grade').addDropdown((d) => { const cs = v.course ? compsOf(P, v.course) : [], ask = !this.rec && cs.length > 0; if (!v.course) { d.addOption('', 'Pick a course first'); d.setDisabled(true); return; } if (ask) d.addOption('?', 'Choose'); d.addOption('', 'Nothing, it is not graded'); for (const g of cs) d.addOption(g.path, `${compShort(g)}${blank(g.fm.weight) ? '' : ' · ' + pctText(g.fm.weight) + '%'}`); d.setValue(v.component || (ask && !v.ungraded ? '?' : '')).onChange((s) => { v.component = s && s !== '?' ? s : null; v.ungraded = s === ''; }); });
    new Setting(c).setName('Date').addText((x) => { x.inputEl.type = 'date'; x.setValue(v.date).onChange((s) => (v.date = s)); });
    new Setting(c).setName('Score').setDesc('Leave blank until it is graded. A blank score never counts as zero.').addText((x) => { x.inputEl.type = 'number'; x.inputEl.step = 'any'; x.setPlaceholder('–').setValue(v.raw).onChange((s) => (v.raw = s)); });
    new Setting(c).setName('Out of').addText((x) => { x.inputEl.type = 'number'; x.inputEl.step = 'any'; x.setPlaceholder('e.g. 20').setValue(v.total).onChange((s) => (v.total = s)); });
    if (CFG.submissionTypes.length || v.submission) new Setting(c).setName('Submission').addDropdown((d) => { d.addOption('', '–'); for (const s of new Set(CFG.submissionTypes.concat([v.submission]).filter(Boolean))) d.addOption(s, s); d.setValue(v.submission).onChange((s) => (v.submission = s)); });
    new Setting(c).setName('Done').addToggle((t) => t.setValue(v.done).onChange((b) => { v.done = b; v.setDone = true; }));
    new Setting(c).setName('Remarks').addTextArea((x) => { x.setValue(v.remarks).onChange((s) => (v.remarks = s)); x.inputEl.rows = 2; });
    formFoot(this, c, this.rec ? 'Save' : 'Add', this.rec ? { del: () => { this.close(); deleteAssessments(P, [this.rec]); } } : { again: true });
  }
  // A new assessment never drops out of the grade unnoticed: with components to choose from, one has to be picked
  mustPick() { return !this.rec && !this.v.component && !this.v.ungraded && compsOf(this.plugin, this.v.course).length > 0; }
  save(again) { return guardedSave(this, again); }
  async _save(again) {
    const P = this.plugin, v = this.v, R = P.records;
    if (!v.title.trim()) { refuse(this, 'Give it a name.', 'Name'); return; }
    if (!v.course) { refuse(this, 'Pick a course.', 'Course'); return; }
    if (this.mustPick()) { refuse(this, 'Choose which part of the grade it counts in, or that it is not graded.', 'Counts in'); return; }
    const raw = numOrNull(v.raw), tot = numOrNull(v.total);
    if (badScore(this, v)) return;
    // A first score means the work is finished, unless Done was set by hand here
    if (raw !== null && !v.setDone && !(this.rec && hasScore(this.rec))) v.done = true;
    const course = R.courses.find((r) => r.path === v.course), comp = R.components.find((r) => r.path === v.component);
    const patch = { title: v.title.trim(), date: v.date || null, course: lk(course.path, course.fm.course_code), component: comp ? lk(comp.path, comp.fm.component) : null, submission: v.submission || null, done: v.done, raw_score: raw, total_score: tot, remarks: v.remarks.trim() || null };
    if (this.rec) { await saveForm(P, this.rec, patch); new Notice('Saved'); this.close(); return; }
    await P.createRecord(DB.tasks, `${v.date ? v.date + ' ' : ''}${patch.title}`, [['title', patch.title], ['date', patch.date], ['course', patch.course], ['component', patch.component], ['submission', patch.submission], ['done', patch.done], ['raw_score', raw], ['total_score', tot], ['allDay', true], ['remarks', patch.remarks]]);
    new Notice(`Added ${patch.title}`);
    if (again) { Object.assign(v, { title: '', date: '', raw: '', done: false, setDone: false, remarks: '' }); this.refocus = true; this.draw(); } else this.close();
  }
}
function deleteAssessments(P, recs) {
  new ConfirmModal(P, {
    title: recs.length === 1 ? `Delete "${recs[0].fm.title || baseName(recs[0].path)}"?` : `Delete ${recs.length} items?`, danger: true, confirm: 'Delete',
    body: 'The note moves to the trash. Grades recalculate without it.', list: recs.length > 1 ? recs.map((t) => t.fm.title || baseName(t.path)) : [], note: 'Recoverable from the trash',
    run: async () => { const n = await trash(P, recs.map((r) => r.path)); new Notice(`Moved ${n} ${n === 1 ? 'note' : 'notes'} to the trash`); },
  }).open();
}

// Paste rows from a spreadsheet: one assessment per line.
class PasteModal extends Modal {
  constructor(plugin, course, comp) { super(plugin.app); this.plugin = plugin; this.course = course; this.comp = comp; this.text = ''; }
  onOpen() { modalBase(this, `Paste scores into ${this.comp ? compShort(this.comp) : this.course.fm.course_code}`); this.draw(); }
  parse() {
    const out = [], bad = [];
    for (const line of this.text.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const parts = (line.includes('\t') ? line.split('\t') : line.split(/\s*[|;]\s*|,\s*/)).map((s) => s.trim());
      const [name, d, raw, tot] = parts;
      let date = null;
      if (d) { date = parsePastedDate(d); if (!date) { bad.push(line); continue; } }
      const r = numOrNull(raw), t = numOrNull(tot);
      if (!name || (raw && r === null) || (tot && !(t > 0)) || (r !== null && t === null)) { bad.push(line); continue; }
      out.push({ name, date, raw: r, total: t });
    }
    return { out, bad };
  }
  draw() {
    const c = this.contentEl; c.empty();
    c.createDiv({ cls: 'hq-form-hint', text: `One per line: name, date, score, out of. Copy cells from a spreadsheet, or separate with commas. Dates read as ${CFG.datePaste === 'DMY' ? 'day/month/year' : 'month/day/year'} or year-month-day.` });
    const ta = c.createEl('textarea', { cls: 'hq-paste', attr: { rows: '8', placeholder: 'Quiz 1\t2030-08-20\t18\t20\nQuiz 2\t2030-08-27\t\t20', 'aria-label': 'Rows to paste' } });
    ta.value = this.text; window.setTimeout(() => ta.focus(), 30);
    const pv = c.createDiv({ cls: 'hq-form-hint hq-preview' });
    const upd = () => { this.text = ta.value; const { out, bad } = this.parse(); pv.setText(!out.length && !bad.length ? 'Nothing pasted yet.' : `${out.length} ready${bad.length ? ` · ${bad.length} line${bad.length > 1 ? 's' : ''} not understood: ${bad.slice(0, 2).join(' / ')}` : ''}`); };
    ta.addEventListener('input', upd); upd();
    formFoot(this, c, 'Add all');
  }
  save() { return guardedSave(this); }
  async _save() {
    const P = this.plugin, { out, bad } = this.parse();
    if (!out.length) { this.msg.setText('No rows to add.'); return; }
    if (bad.length) { this.msg.setText('Fix or remove the lines that were not understood first.'); return; }
    for (const r of out) await P.createRecord(DB.tasks, `${r.date ? r.date + ' ' : ''}${r.name}`, [['title', r.name], ['date', r.date], ['course', lk(this.course.path, this.course.fm.course_code)], ['component', this.comp ? lk(this.comp.path, this.comp.fm.component) : null], ['submission', null], ['done', r.raw !== null], ['raw_score', r.raw], ['total_score', r.total], ['allDay', true]]);
    new Notice(`Added ${plural(out.length, 'item')}`); this.close();
  }
}
