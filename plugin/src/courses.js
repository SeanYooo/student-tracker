// =====================================================================
// Courses page: term bar, course picker, course workspace
// =====================================================================
RENDER['acad-manager'] = function (el, plugin, res) {
  const R = plugin.records, F = res.fields;
  const terms = sortedTerms(plugin);
  if (!terms.length) {
    emptyState(el, 'No terms yet. Create the current term, then add its courses.', ['New term', () => new TermModal(plugin).open()]); return;
  }
  const active = activeTermRec(plugin);
  const viewPath = viewedTermPath(plugin);
  const view = terms.find((t) => t.path === viewPath) || active;
  const vt = res.terms.find((t) => t.path === view.path);
  const vStatus = statusOf(plugin, view);

  // ---- term bar ----
  const bar = el.createDiv({ cls: 'hq-sem-bar' });
  const pick = bar.createDiv({ cls: 'hq-sem-pick' });
  const sel = pick.createEl('select', { cls: 'dropdown hq-sem-select', attr: { 'aria-label': 'Term shown', 'data-hq-key': 'sem-select' } });
  const years = [...new Set(terms.map((t) => t.year))].reverse();
  for (const y of years) {
    const og = sel.createEl('optgroup', { attr: { label: String(y) } });
    for (const t of terms.filter((x) => x.year === y).reverse()) { const s = statusOf(plugin, t); og.createEl('option', { value: t.path, text: `${t.code}${s === 'Active' ? '' : ' · ' + s}` }); }
  }
  sel.value = view.path;
  sel.addEventListener('change', () => { store.set('view-term', sel.value); store.set('view-course', null); rerender(plugin); });
  chip(pick, vStatus, statusTone(vStatus));
  const acts = bar.createDiv({ cls: 'hq-actions' });
  if (view.path !== (active && active.path)) actionButton(acts, 'Make active', 'check-circle', async () => { await setActiveTerm(plugin, view.path); new Notice(`${view.code} is now the active term`); });
  if (vStatus === 'Completed') actionButton(acts, 'Archive', 'archive', async () => { await setFm(plugin, view.path, { status: 'Archived' }); new Notice(`Archived ${view.code}. Its records and grades are kept.`); });
  if (vStatus === 'Archived') actionButton(acts, 'Unarchive', 'archive-restore', async () => { await setFm(plugin, view.path, { status: 'Completed' }); });
  actionButton(acts, 'Edit term', 'settings-2', () => new TermModal(plugin, view.rec).open());
  actionButton(acts, 'New term', 'calendar-plus', () => new TermModal(plugin).open());

  // ---- standing for the term shown, in one line (Academics has the full figures) ----
  const graded = res.terms.filter((t) => t.graded_units > 0);
  const cum = graded.length > 1 ? (() => { const u = graded.reduce((a, t) => a + t.graded_units, 0), q = graded.reduce((a, t) => a + t.total_points, 0); return `Overall ${avgName()} ${fmtAvg(q / u)} over ${graded.length} terms`; })() : null;
  let withEst = null;
  if (vt && estimatesInTerm(plugin, vt.path).length) { const st = simulate(plugin, res).terms.find((x) => x.path === vt.path); if (st && st.average !== null) withEst = [`${fmtAvg(st.average)} with your estimates`, 'hq-est-text']; }
  if (vt) lede(el, [vt.average !== null ? [`Term ${avgName()} ${fmtAvg(vt.average)}`, 'hq-strong'] : 'No graded units yet', withEst, vt.average !== null && honorsOn() ? vt.honors || null : null, `${vt.graded_units} of ${vt.total_units} units graded`, cum], 'hq-sem-lede');

  // ---- courses in the term: a tab row, not a card grid ----
  const courses = coursesIn(plugin, view.path);
  if (!courses.length) {
    emptyState(el, `No courses in ${view.code} yet. Add each one with its grade components from the syllabus.`, ['Add course', () => new CourseModal(plugin, { term: view.path }).open()]);
    return;
  }
  let selPath = store.get('view-course');
  if (!courses.some((c) => c.path === selPath)) selPath = courses[0].path;
  const grid = el.createDiv({ cls: 'hq-ctabs', attr: { role: 'tablist', 'aria-label': 'Courses' } });
  for (const c of courses) {
    const f = F.get(c.path) || {};
    const sel = c.path === selPath;
    const b = grid.createEl('button', { cls: 'hq-ctab' + (sel ? ' is-selected' : '') + (c.fm.status === 'Withdrawn' ? ' is-withdrawn' : ''), attr: { role: 'tab', 'aria-selected': String(sel), title: (c.fm.course_title || '') + (f.live_grade ? ` · projected ${f.live_grade}` : '') } });
    courseDot(b, c.fm.course_code || baseName(c.path));
    b.createSpan({ cls: 'hq-ctab-grade' + (isFail(f.final_grade) ? ' hq-bad' : ''), text: fmtGrade(f.final_grade) || '–' });
    if (tasksOf(plugin, c.path).some(awaitingScore)) b.createSpan({ cls: 'hq-ctab-flag', attr: { title: 'Has work awaiting a score', 'aria-label': 'Has work awaiting a score' } });
    b.addEventListener('click', () => { store.set('view-course', c.path); rerender(plugin); });
  }
  const course = courses.find((c) => c.path === selPath);
  courseWorkspace(el, plugin, res, course);
};

function courseWorkspace(el, plugin, res, c) {
  const R = plugin.records, F = res.fields, f = F.get(c.path) || {};
  const today = HQCore.parseDate(todayStr());
  const ws = el.createEl('section', { cls: 'hq-ws2' });
  const head2 = ws.createDiv({ cls: 'hq-ws2-head' });
  const tt = head2.createDiv({ cls: 'hq-ws2-titles' });
  const h = tt.createEl('h2', { cls: 'hq-ws2-title' }); h.appendText(c.fm.course_code || baseName(c.path));
  if (c.fm.course_title) h.createSpan({ cls: 'hq-ws2-name', text: c.fm.course_title });
  const meta = [blank(c.fm.units) ? 'No units' : `${c.fm.units} ${Number(c.fm.units) === 1 ? 'unit' : 'units'}`, c.fm.section && `Section ${c.fm.section}`, c.fm.room, c.fm.schedule, c.fm.instructor].filter(Boolean);
  const m = tt.createDiv({ cls: 'hq-ws2-meta', text: meta.join(' · ') });
  if (c.fm.status && c.fm.status !== 'In progress') m.createSpan({ cls: 'hq-grade-tag', text: c.fm.status });
  const acts = head2.createDiv({ cls: 'hq-actions' });
  actionButton(acts, 'Edit course', 'pencil', () => new CourseModal(plugin, { rec: c }).open());
  iconBtn(acts, 'file-text', 'Open course note', () => plugin.app.workspace.openLinkText(c.path, '', false), 'hq-action');
  actionButton(acts, 'Add assessment', 'plus', () => new AssessmentModal(plugin, { course: c.path }).open(), true);

  // ---- grade: projected, locked in, letter, and what the rest needs (kept distinct) ----
  const comps = compsOf(plugin, c.path);
  const has = !!f.live_grade;
  const locked = Number(f.grade_pct) || 0;
  let remaining = 0, wsum = 0;
  for (const g of comps) { const cf = F.get(g.path) || {}, w = Number(g.fm.weight) || 0; wsum += w; remaining += cf.task_count ? w * Math.max(0, cf.task_count - cf.graded_count) / cf.task_count : w; }
  const figs = ws.createDiv({ cls: 'hq-figs hq-ws2-figs' });
  const graded = has ? (f.weighted_so_far || '').split(' of ')[1] : null;
  figure(figs, 'Projected', has ? f.live_grade : '–', { lead: true, sub: has ? `from the ${graded} of the grade scored so far` : 'Nothing scored yet', define: 'Average of scored work, weighted by component, scaled to 100%. A projection: it assumes the rest goes the same way.' });
  figure(figs, 'Locked in', comps.length ? pct(locked) : '–', { sub: 'kept even if the rest scores zero', define: 'Points already earned out of 100. Unscored items, and components with no items yet, add nothing until they are scored.' });
  const cuts = HQCore.cutoffsFor(c.fm, grading());
  figure(figs, !blank(c.fm.official_grade) ? 'Official grade' : `Calculated ${gradeWord()}`, fmtGrade(f.final_grade) || '–', { cls: 'is-words', tone: isFail(f.final_grade) ? 'bad' : null, sub: !blank(c.fm.official_grade) ? 'Recorded by your school' : isPctGrading() ? null : cuts[0] === null ? 'Add grade cutoffs in Edit course' : grading().scale.slice(0, 3).map((r, i) => (cuts[i] === null || cuts[i] === undefined ? null : `${r.label} ${cuts[i]}`)).filter(Boolean).join(' · ') });
  // With estimates (kept apart), then what each letter needs: both projections, never saved
  estimateFigure(figs, plugin, res, c);
  targetSection(ws, plugin, res, c, comps);

  // ---- grading table: components (structured, editable) ----
  const gsec = ws.createDiv({ cls: 'hq-ws-sec' });
  head(gsec, 'Grading');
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

  // ---- assessments grouped by component, one header row for all ----
  const asec = ws.createDiv({ cls: 'hq-ws-sec' });
  const tasks = tasksOf(plugin, c.path);
  const waiting = tasks.filter(awaitingScore).length;
  head(asec, 'Assessments', { count: tasks.length || null, note: waiting ? `${waiting} awaiting a score` : null });
  const groups = comps.map((g) => ({ g, items: tasks.filter((t) => first(t.fm.component) === g.path) }));
  const loose = tasks.filter((t) => !first(t.fm.component) || !comps.some((g) => g.path === first(t.fm.component)));
  if (loose.length) groups.push({ g: null, items: loose });
  if (!groups.length) { asec.createDiv({ cls: 'hq-quiet', text: 'Add a grade component first, then add assessments under it.' }); return; }
  const cols = asec.createDiv({ cls: 'hq-arow hq-arow-head', attr: { 'aria-hidden': 'true' } });
  for (const [t, k] of [['', 'hq-check-sp'], ['Assessment', 'hq-arow-name'], ['Date', 'hq-arow-when'], ['Score', 'hq-arow-score'], ['%', 'hq-arow-pct'], ['Adds', 'hq-arow-contrib'], ['', 'hq-arow-acts']]) cols.createSpan({ cls: k, text: t });
  for (const { g, items } of groups) {
    const cf = g ? F.get(g.path) || {} : {};
    const box = asec.createDiv({ cls: 'hq-agroup' + (g ? '' : ' is-loose') });
    const gh = box.createDiv({ cls: 'hq-agroup-head' });
    gh.createSpan({ cls: 'hq-agroup-name', text: g ? compShort(g) : 'Not in a component' });
    gh.createSpan({ cls: 'hq-agroup-meta', text: g ? [blank(g.fm.weight) ? 'No weight' : `${pctText(g.fm.weight)}%`, cf.avg_score ? `average ${cf.avg_score}` : null, items.length ? `${items.length} item${items.length > 1 ? 's' : ''}` : 'no items yet'].filter(Boolean).join(' · ') : 'These do not count toward the grade. Edit one to put it in a component.' });
    if (g) { const ga = gh.createDiv({ cls: 'hq-agroup-acts' }); iconBtn(ga, 'clipboard-paste', `Paste rows into ${compShort(g)}`, () => new PasteModal(plugin, c, g).open()); }
    const list = box.createDiv({ cls: 'hq-alist' });
    const sorted = items.slice().sort((a, b) => String(a.fm.date || '9999').localeCompare(String(b.fm.date || '9999')) || String(a.fm.title).localeCompare(String(b.fm.title)));
    for (const t of sorted) asmtRow(plugin, list, t, F.get(t.path) || {}, today);
  }
  if (comps.length) quickAdd(plugin, asec.createDiv({ cls: 'hq-alist hq-qa-wrap' }), c, comps);
}
const pct = (x) => `${Math.round((Number(x) || 0) * 10000) / 100}%`;

function asmtRow(plugin, list, t, tf, today) {
  const graded = !blank(t.fm.raw_score) && Number(t.fm.total_score) > 0;
  const wait = awaitingScore(t);
  // A gradebook is not a to-do list: scored work stays at full contrast; the check carries "done"
  const row = list.createDiv({ cls: 'hq-arow' + (t.fm.done ? ' is-done' : '') + (wait ? ' is-waiting' : '') });
  const box = row.createEl('button', { cls: 'hq-check', attr: { role: 'checkbox', 'aria-checked': String(!!t.fm.done), 'aria-label': (t.fm.done ? 'Mark not done: ' : 'Mark done: ') + (t.fm.title || '') } });
  box.addEventListener('click', async () => { box.disabled = true; row.addClass('is-saving'); await toggleDone(plugin, t); });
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
  row.createSpan({ cls: 'hq-arow-contrib' + (graded ? '' : est ? ' is-est' : ' is-empty'), text: graded && tf.actual ? `+${tf.actual}` : estAdds !== null ? `≈+${estAdds.toFixed(2)}%` : tf.weighting ? `of ${tf.weighting}` : '', attr: { title: graded && tf.actual ? `Adds ${tf.actual} to the locked-in grade` : estAdds !== null ? `Would add about ${estAdds.toFixed(2)}% if your estimate holds; not counted in the calculated grade` : tf.weighting ? `Each item in this component is worth ${tf.weighting} of the grade` : null } });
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
      ['Each item worth', tf.weighting || null, { num: true }],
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
