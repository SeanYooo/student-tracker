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

class TaskModal extends Modal {
  constructor(plugin) { super(plugin.app); this.plugin = plugin; this.v = { title: '', course: null, component: null, date: '', submission: '', raw: '', total: '', done: false }; }
  onOpen() { this.titleEl.setText('Add academic task'); this.modalEl.addClass('hq-modal'); this.modalEl.addClass('hq-modal-task'); this.scope.register(['Mod'], 'Enter', (e) => { e.preventDefault(); if (!this.saving) this.save(false); return false; }); this.draw(); }
  draw() {
    const { contentEl: c } = this; c.empty();
    const R = this.plugin.collect(); const v = this.v;
    new Setting(c).setName('Task').addText((x) => { x.setValue(v.title).onChange((s) => (v.title = s)); window.setTimeout(() => x.inputEl.focus(), 30); });
    new Setting(c).setName('Course').addDropdown((dd) => { dd.addOption('', '—'); for (const [r, l] of options(R.courses.filter((x) => inActiveTerm(this.plugin, x)), 'course_code')) dd.addOption(r.path, l); dd.setValue(v.course || '').onChange((s) => { v.course = s || null; v.component = null; this.draw(); }); });
    const comps = R.components.filter((g) => v.course && (g.fm.course || []).includes(v.course));
    new Setting(c).setName('Grade component').setDesc(v.course ? '' : 'Pick a course first').addDropdown((dd) => { dd.addOption('', '—'); for (const [r, l] of options(comps, 'component')) dd.addOption(r.path, `${l}${r.fm.weight ? ' (' + Math.round(r.fm.weight * 1000) / 10 + '%)' : ''}`); dd.setValue(v.component || '').onChange((s) => (v.component = s || null)); });
    new Setting(c).setName('Due date').addText((x) => { x.inputEl.type = 'date'; x.setValue(v.date).onChange((s) => (v.date = s)); });
    if (CFG.submissionTypes.length) new Setting(c).setName('Submission').addDropdown((dd) => { dd.addOption('', '—'); for (const s of CFG.submissionTypes) dd.addOption(s, s); dd.setValue(v.submission).onChange((s) => (v.submission = s)); });
    new Setting(c).setName('Score').setDesc('Optional: raw / total').addText((x) => { x.inputEl.type = 'number'; x.setPlaceholder('raw').setValue(v.raw).onChange((s) => (v.raw = s)); }).addText((x) => { x.inputEl.type = 'number'; x.setPlaceholder('total').setValue(v.total).onChange((s) => (v.total = s)); });
    new Setting(c).setName('Done').addToggle((t) => t.setValue(v.done).onChange((b) => (v.done = b)));
    this.msg = c.createDiv({ cls: 'hq-form-msg' });
    const foot = c.createDiv({ cls: 'hq-form-foot' });
    foot.createSpan({ cls: 'hq-faint hq-kbd', text: '⌘↵ to save' });
    const save = foot.createEl('button', { text: 'Save task', cls: 'mod-cta' }); save.addEventListener('click', () => this.save(false));
    const again = foot.createEl('button', { text: 'Save and add another' }); again.addEventListener('click', () => this.save(true));
  }
  async save(again) {
    if (this.saving) return; this.saving = true;
    try { await this._save(again); } finally { this.saving = false; }
  }
  async _save(again) {
    const v = this.v, R = this.plugin.collect();
    if (!v.title.trim()) { this.msg.setText('Give the task a name.'); return; }
    if (!v.course) { this.msg.setText('Pick a course so the task counts toward its grade.'); return; }
    const course = R.courses.find((r) => r.path === v.course), comp = R.components.find((r) => r.path === v.component);
    await this.plugin.createRecord(DB.tasks, `${v.date ? v.date + ' ' : ''}${v.title.trim()}`, [
      ['title', v.title.trim()], ['date', v.date || null],
      ['course', this.plugin.linkTo(course, course.fm.course_code)], ['component', comp ? this.plugin.linkTo(comp, comp.fm.component) : null],
      ['submission', v.submission || null], ['done', v.done], ['raw_score', v.raw === '' ? null : Number(v.raw)], ['total_score', v.total === '' ? null : Number(v.total)], ['allDay', true],
    ]);
    new Notice('Task added');
    if (again) { this.v = Object.assign({}, v, { title: '', date: '', raw: '', total: '', done: false }); this.draw(); } else this.close();
  }
}

// =====================================================================
// Assessment modal (an assessment is a task note): add / edit
// =====================================================================
class AssessmentModal extends Modal {
  constructor(plugin, o = {}) {
    super(plugin.app); this.plugin = plugin; this.rec = o.rec || null;
    const f = this.rec ? this.rec.fm : {};
    this.v = { title: f.title || '', course: this.rec ? first(f.course) : o.course || null, component: this.rec ? first(f.component) : o.component || null, date: f.date || '', submission: f.submission || '', raw: blank(f.raw_score) ? '' : String(f.raw_score), total: blank(f.total_score) ? '' : String(f.total_score), done: f.done === true, remarks: f.remarks || '' };
  }
  onOpen() { modalBase(this, this.rec ? 'Edit assessment' : 'Add assessment'); this.draw(); }
  draw() {
    const c = this.contentEl; c.empty(); const v = this.v, P = this.plugin;
    const firstDraw = !this.drawn; this.drawn = true;
    new Setting(c).setName('Name').addText((x) => { x.setPlaceholder('Quiz 3').setValue(v.title).onChange((s) => (v.title = s)); if (firstDraw || this.refocus) { this.refocus = false; window.setTimeout(() => x.inputEl.focus(), 30); } });
    new Setting(c).setName('Course').addDropdown((d) => {
      d.addOption('', '—');
      const list = P.records.courses.filter((r) => inActiveTerm(P, r) || r.path === v.course);
      for (const [r, l] of options(list, 'course_code')) d.addOption(r.path, l);
      d.setValue(v.course || '').onChange((s) => { v.course = s || null; v.component = null; this.draw(); });
    });
    new Setting(c).setName('Grade component').setDesc(v.course ? 'Only work in a component counts toward the grade' : 'Pick a course first').addDropdown((d) => { d.addOption('', 'None (not graded)'); for (const g of v.course ? compsOf(P, v.course) : []) d.addOption(g.path, `${compShort(g)}${blank(g.fm.weight) ? '' : ' · ' + pctText(g.fm.weight) + '%'}`); d.setValue(v.component || '').onChange((s) => (v.component = s || null)); });
    new Setting(c).setName('Date').addText((x) => { x.inputEl.type = 'date'; x.setValue(v.date).onChange((s) => (v.date = s)); });
    new Setting(c).setName('Score').setDesc('Leave blank until it is graded. A blank score never counts as zero.').addText((x) => { x.inputEl.type = 'number'; x.inputEl.step = 'any'; x.setPlaceholder('–').setValue(v.raw).onChange((s) => (v.raw = s)); });
    new Setting(c).setName('Out of').addText((x) => { x.inputEl.type = 'number'; x.inputEl.step = 'any'; x.setPlaceholder('e.g. 20').setValue(v.total).onChange((s) => (v.total = s)); });
    if (CFG.submissionTypes.length || v.submission) new Setting(c).setName('Submission').addDropdown((d) => { d.addOption('', '—'); for (const s of new Set(CFG.submissionTypes.concat([v.submission]).filter(Boolean))) d.addOption(s, s); d.setValue(v.submission).onChange((s) => (v.submission = s)); });
    new Setting(c).setName('Done').addToggle((t) => t.setValue(v.done).onChange((b) => (v.done = b)));
    new Setting(c).setName('Remarks').addTextArea((x) => { x.setValue(v.remarks).onChange((s) => (v.remarks = s)); x.inputEl.rows = 2; });
    formFoot(this, c, this.rec ? 'Save' : 'Add assessment', this.rec ? { del: () => { this.close(); deleteAssessments(P, [this.rec]); } } : { again: true });
  }
  save(again) { return guardedSave(this, again); }
  async _save(again) {
    const P = this.plugin, v = this.v, R = P.records;
    if (!v.title.trim()) { this.msg.setText('Give the assessment a name.'); return; }
    if (!v.course) { this.msg.setText('Pick a course.'); return; }
    const raw = numOrNull(v.raw), tot = numOrNull(v.total);
    if (v.raw !== '' && raw === null) { this.msg.setText('The score must be a number.'); return; }
    if (v.total !== '' && !(tot > 0)) { this.msg.setText('"Out of" must be a number greater than zero.'); return; }
    if (raw !== null && tot === null) { this.msg.setText('Enter what the score is out of, too.'); return; }
    const course = R.courses.find((r) => r.path === v.course), comp = R.components.find((r) => r.path === v.component);
    const patch = { title: v.title.trim(), date: v.date || null, course: lk(course.path, course.fm.course_code), component: comp ? lk(comp.path, comp.fm.component) : null, submission: v.submission || null, done: v.done, raw_score: raw, total_score: tot, remarks: v.remarks.trim() || null };
    if (this.rec) { await setFm(P, this.rec.path, patch); new Notice('Saved'); this.close(); return; }
    await P.createRecord(DB.tasks, `${v.date ? v.date + ' ' : ''}${patch.title}`, [['title', patch.title], ['date', patch.date], ['course', patch.course], ['component', patch.component], ['submission', patch.submission], ['done', patch.done], ['raw_score', raw], ['total_score', tot], ['allDay', true], ['remarks', patch.remarks]]);
    new Notice(`Added ${patch.title}`);
    if (again) { Object.assign(v, { title: '', date: '', raw: '', done: false, remarks: '' }); this.refocus = true; this.draw(); } else this.close();
  }
}
function deleteAssessments(P, recs) {
  new ConfirmModal(P, {
    title: recs.length === 1 ? `Delete "${recs[0].fm.title || baseName(recs[0].path)}"?` : `Delete ${recs.length} assessments?`, danger: true, confirm: 'Delete',
    body: 'The note moves to the trash. Grades recalculate without it.', list: recs.length > 1 ? recs.map((t) => t.fm.title || baseName(t.path)) : [], note: 'Recoverable from the trash',
    run: async () => { const n = await trash(P, recs.map((r) => r.path)); new Notice(`Moved ${n} ${n === 1 ? 'note' : 'notes'} to the trash`); },
  }).open();
}

// Paste rows from a spreadsheet: one assessment per line.
class PasteModal extends Modal {
  constructor(plugin, course, comp) { super(plugin.app); this.plugin = plugin; this.course = course; this.comp = comp; this.text = ''; }
  onOpen() { modalBase(this, `Paste assessments into ${this.comp ? compShort(this.comp) : this.course.fm.course_code}`); this.draw(); }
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
    new Notice(`Added ${out.length} assessments`); this.close();
  }
}
