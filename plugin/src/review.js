
// =====================================================================
// Review: things that need a decision wait here, out of the way.
// Home shows a quiet count; only urgent money problems
// (over budget, negative free to spend, goals holding more than an account)
// get one line on Home and Finance. "Hide until it changes" stores the
// item's signature in the plugin's own data; a changed item comes back.
// =====================================================================
// Exact items come back when anything about them changes. A running list (work awaiting a score)
// is one standing item: hiding it holds until the list grows to twice its size.
const reviewSig = (it) => it.kind ? `${it.scope}|${it.kind}` : [it.scope, it.title, (it.links || []).map((l) => l[1]).join(',')].join('|');
const reviewN = (it) => (it.links ? it.links.length : 1);
function isHidden(dis, it) {
  const d = dis[it.sig]; if (!d) return false;
  if (!it.kind) return true;
  return reviewN(it) <= Math.max(2 * (Number(d.n) || 1), (Number(d.n) || 1) + 3);
}
function reviewState(plugin, res) {
  const dis = (plugin.hqData && plugin.hqData.dismissed) || {};
  const all = decisions(plugin, res).map((it) => Object.assign(it, { sig: reviewSig(it) }));
  return { all, shown: all.filter((it) => !isHidden(dis, it)), hidden: all.filter((it) => isHidden(dis, it)) };
}
async function reviewHide(plugin, it, on) {
  plugin.hqData = plugin.hqData || {}; plugin.hqData.dismissed = plugin.hqData.dismissed || {};
  if (on) plugin.hqData.dismissed[it.sig] = { at: todayStr(), n: reviewN(it) }; else delete plugin.hqData.dismissed[it.sig];
  await plugin.saveData(plugin.hqData);
  rerender(plugin);
}
// Forget hidden signatures that no longer match anything (the item changed or was resolved)
function reviewPrune(plugin, st) {
  const dis = (plugin.hqData && plugin.hqData.dismissed) || {};
  const live = new Set(st.all.map((x) => x.sig));
  const stale = Object.keys(dis).filter((k) => !live.has(k));
  if (!stale.length) return;
  for (const k of stale) delete dis[k];
  window.clearTimeout(plugin.hqPruneT); plugin.hqPruneT = window.setTimeout(() => plugin.saveData(plugin.hqData), 1500);
}
const reviewCount = (plugin, res) => { try { return reviewState(plugin, res).shown.length; } catch (e) { return 0; } };

// One line per urgent item, no panel. Urgent = money problems marked error.
function urgentLines(plugin, parent, res, scope, keep, opt = {}) {
  const st = reviewState(plugin, res);
  const urgent = st.shown.filter((x) => x.urgent && (!scope || x.scope === scope) && (!keep || keep(x)));
  if (!urgent.length) return;
  const box = parent.createDiv({ cls: 'hq-urgent' });
  for (const it of urgent) {
    const r = box.createDiv({ cls: 'hq-urgent-line' });
    setIcon(r.createSpan({ cls: 'hq-urgent-icon', attr: { 'aria-hidden': 'true' } }), 'alert-triangle');
    const a = r.createEl('a', { cls: 'hq-urgent-text', text: it.title, href: '#' });
    openLink(plugin, a, it.path || 'Review.md');
    // Where there is room, say what to do and offer it
    if (opt.detail && (it.note || it.fixes)) {
      const d = box.createDiv({ cls: 'hq-urgent-detail' });
      if (it.note) d.createSpan({ cls: 'hq-urgent-note', text: it.note });
      for (const [label, run] of it.fixes || []) { const b = d.createEl('button', { cls: 'hq-textbtn', text: label }); b.addEventListener('click', run); }
    }
  }
}
// A quiet pointer for pages that used to list problems inline
function reviewPointer(plugin, parent, res, scope) {
  const shown = reviewState(plugin, res).shown.filter((x) => !scope || x.scope === scope);
  // Scores to enter are the usual case and have one place to go, so they are named and linked straight there
  const wait = shown.find((x) => x.kind === 'awaiting');
  const n = shown.filter((x) => !x.urgent && x !== wait).length, more = wait || shown.some((x) => x.urgent) ? 'more ' : '';
  if (!n && !wait) return false;
  const p = parent.createDiv({ cls: 'hq-reviewptr' });
  if (wait) { const s = p.createEl('a', { href: '#', cls: 'hq-clickable', text: wait.title }); s.addEventListener('click', (e) => { e.preventDefault(); goScores(plugin); }); }
  if (!n) return true;
  if (wait) p.appendText(', and ');
  const a = p.createEl('a', { href: '#', text: `${n} ${more}${n === 1 ? 'thing' : 'things'} to check` });
  openLink(plugin, a, 'Review.md');
  return true;
}

// ---------- what needs a decision (shared by Home, Academics, Finance) ----------
// Dated work lives in agendas; this list is for things that need a decision and have no slot in time.
function decisions(plugin, res, scope) {
  const R = plugin.records, F = res.fields, d = res.dashboard;
  const out = [];
  if (scope !== 'fin') {
    const odd = R.tasks.filter((t) => !blank(t.fm.raw_score) && !HQCore.isScored(t.fm));
    if (odd.length) out.push({ sev: 'warning', scope: 'acad', affects: 'avg', short: `${plural(odd.length, 'score')} not counted`, title: `${plural(odd.length, 'score')} can’t be read`, note: 'A score needs a plain number, and a number for what it is out of. Until then it is left out of the grade.', links: odd.map((t) => [taskLabel(t), t.path]) });
    out.push(...gradeSetupIssues(plugin, res));
    const wait = R.tasks.filter((t) => blank(t.fm.raw_score) && needsScore(plugin, t) && taskInActiveTerm(plugin, t)).sort((a, b) => String(a.fm.date || '').localeCompare(String(b.fm.date || '')));
    if (wait.length) out.push({ sev: 'warning', scope: 'acad', kind: 'awaiting', affects: 'avg', short: `waiting for ${plural(wait.length, 'score')}`, title: `Waiting for ${plural(wait.length, 'score')}`, note: 'Work you finished. It is left out of the grade until you type the score.', links: wait.map((t) => [taskLabel(t), t.path]) });
  }
  if (!scope && (plugin.conflicts || []).length) out.push({ sev: 'warning', scope: 'all', title: `${plugin.conflicts.length} synced ${plugin.conflicts.length === 1 ? 'copy is' : 'copies are'} not counted`, note: 'Your sync tool saved two versions of a note. Keep the right one and delete the other.', links: plugin.conflicts.map((p) => [p.split('/').pop().replace(/\.md$/, ''), p]) });
  if (scope !== 'acad') {
    const odd = [[R.accounts, 'account', 'starting_balance', 'starting balance'], [R.accounts, 'account', 'actual_balance', 'balance in the app'], [R.categories, 'category', 'monthly_limit', 'monthly limit'], [R.bills, 'bill', 'amount', 'amount'], [R.goals, 'goal', 'target', 'target']]
      .flatMap(([list, name, k, what]) => list.filter((r) => !blank(r.fm[k]) && !isFinite(Number(r.fm[k]))).map((r) => [`${r.fm[name] || baseName(r.path)}: ${what} “${r.fm[k]}”`, r.path]));
    if (odd.length) out.push({ sev: 'warning', affects: 'free', short: `${plural(odd.length, 'amount')} not counted`, scope: 'fin', title: `${plural(odd.length, 'amount')} can’t be read`, note: 'Use a plain number, such as 1000 instead of 1,000. Until then it counts as zero.', links: odd });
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
    // This month's spending, even while another month is on show
    const nowIs = (s) => R.categories.filter((c) => c.fm.kind === 'Expense' && HQCore.budgetStatus((F.get(c.path) || {}).spent_this_month || 0, c.fm.monthly_limit) === s);
    const over = nowIs(HQCore.BUDGET.OVER);
    if (over.length) out.push({ sev: 'error', urgent: true, scope: 'fin', title: `Over budget: ${over.map((c) => c.fm.category).join(', ')}`, path: 'Finance/Budget.md' });
    // Used up exactly (rent, paid) needs nothing from you, and Budget says so
    const near = nowIs(HQCore.BUDGET.NEAR).filter((c) => !usedUp((F.get(c.path) || {}).spent_this_month || 0, Number(c.fm.monthly_limit)));
    if (near.length) out.push({ sev: 'warning', scope: 'fin', title: `Near the limit: ${near.map((c) => `${c.fm.category} ${Math.round(F.get(c.path).spent_this_month / Number(c.fm.monthly_limit) * 100)}%`).join(', ')}`, path: 'Finance/Budget.md' });
    if (d.free_to_spend < 0) out.push({ sev: 'error', urgent: true, scope: 'fin', title: d.set_aside > 0.004 ? `Goals hold ${money(-d.free_to_spend)} more than you have` : `Your accounts are ${money(-d.free_to_spend)} below zero`, path: 'Finance/Accounts.md' });
  }
  const rank = { error: 0, warning: 1, info: 2 };
  return out.sort((a, b) => rank[a.sev] - rank[b.sev]);
}

// Numbers typed into a note that the grade cannot use. Left alone they would quietly give a wrong grade or none.
function gradeSetupIssues(plugin, res) {
  const R = plugin.records, out = [], g = grading(), nm = (c) => c.fm.course_code || baseName(c.path), live = (c) => c.fm.status !== 'Withdrawn', bad = (v) => !blank(v) && !(isFinite(Number(v)) && Number(v) >= 0);
  const push = (title, note, links, extra) => out.push(Object.assign({ sev: 'warning', scope: 'acad', affects: 'avg', short: title, title, note, links }, extra));
  const scale = HQCore.scaleProblems(g);
  if (scale.length) push('Your grading scale contradicts itself', `${scale[0]} Fix it in Settings, Launo Grade Tracker.`, []);
  const cuts = R.courses.filter((c) => live(c) && blank(c.fm.official_grade) && HQCore.cutoffProblems(c.fm.cutoffs, g).length);
  if (cuts.length) push(`${plural(cuts.length, 'course has', 'courses have')} grade minimums that don’t work`, HQCore.cutoffProblems(cuts[0].fm.cutoffs, g)[0], cuts.map((c) => [nm(c), c.path]));
  const us = R.courses.filter((c) => bad(c.fm.units));
  if (us.length) push(`${unitWord() === 'unit' ? 'Units' : 'Credits'} that can’t be read`, 'Type a plain number, such as 3. Until then the course is left out of the average.', us.map((c) => [`${nm(c)}: ${c.fm.units}`, c.path]));
  const ws = R.components.filter((x) => bad(x.fm.weight));
  if (ws.length) push('Weights that can’t be read', 'In the note a weight is a share of 1, so 20% is 0.2. It is easier to type it with Edit weights on the course.', ws.map((x) => [`${baseName(x.path)}: ${x.fm.weight}`, first(x.fm.course) || x.path]));
  // More than the whole course: a weight typed as 20 instead of 0.2, or a part listed twice
  const heavy = R.courses.filter((c) => live(c) && blank(c.fm.official_grade) && compsOf(plugin, c.path).reduce((a, x) => a + (Number(x.fm.weight) || 0), 0) > 1 + 1e-6);
  if (heavy.length) push(`Weights add up to more than 100%`, 'The grade is wrong until they add up to 100%.', heavy.map((c) => [nm(c), c.path]));
  const neg = R.tasks.filter((t) => Number(t.fm.raw_score) < 0);
  if (neg.length) push(`${plural(neg.length, 'score is', 'scores are')} below zero`, 'It lowers the average. Type the points earned.', neg.map((t) => [taskLabel(t), t.path]));
  const odd = R.courses.filter((c) => { const o = c.fm.official_grade; if (blank(o)) return false; const v = HQCore.gradeValue(o, g); return !v.counts && !v.dropped && !knownMark(o); });
  if (odd.length) push(`${plural(odd.length, 'official grade is', 'official grades are')} not on your scale`, `Not counted in your ${avgName()}. Fix the grade, or add it to Other marks in Settings.`, odd.map((c) => [`${nm(c)}: ${c.fm.official_grade}`, c.path]));
  return out;
}

RENDER.review = function (el, plugin, res) {
  const st = reviewState(plugin, res);
  reviewPrune(plugin, st);
  el.addClass('hq-review');
  if (!st.shown.length) el.createDiv({ cls: 'hq-say', text: st.hidden.length ? 'Nothing else needs you. Hidden items come back if they change.' : 'Nothing needs you right now. Missing scores and money that does not add up will show here.' });
  if (!st.shown.length) noteLink(plugin, el.createDiv({ cls: 'hq-quiet' }), 'Back to Home', 'Home.md');
  for (const [label, scope] of [['Courses', 'acad'], ['Money', 'fin'], ['Files', 'all']]) {
    const items = st.shown.filter((x) => x.scope === scope);
    if (!items.length) continue;
    const s = el.createEl('section', { cls: 'hq-group' });
    head(s, label);
    for (const it of items) reviewRow(plugin, s, it, false);
  }
  if (st.hidden.length) {
    const det = el.createEl('details', { cls: 'hq-disclose' });
    det.createEl('summary', { text: `Hidden (${st.hidden.length})` });
    for (const it of st.hidden) reviewRow(plugin, det, it, true);
  }
};
// Straight to the form that fixes it, not to the note's raw properties. ⌘-click still opens the note.
function fixLink(plugin, parent, text, path) {
  const R = plugin.records, t = R.tasks.find((x) => x.path === path), crs = !t && R.courses.find((r) => r.path === path), x = !t && R.transactions.find((r) => r.path === path), a = !t && !x && R.accounts.find((r) => r.path === path);
  if (!t && !x && !a && !crs) return noteLink(plugin, parent, text, path);
  const l = parent.createEl('a', { text, href: '#', cls: 'hq-item-text' });
  editLink(plugin, l, path, () => (t ? new AssessmentModal(plugin, { rec: t }).open() : crs ? openCourse(plugin, path) : x ? new TxnEditModal(plugin, x).open() : showTxnsFor(plugin, path)));
  return l;
}
function reviewRow(plugin, list, it, hidden) {
  const row = list.createDiv({ cls: 'hq-ritem' + (it.urgent ? ' is-urgent' : '') });
  const main = row.createDiv({ cls: 'hq-ritem-main' }), t = main.createDiv({ cls: 'hq-ritem-title' });
  if (it.urgent) setIcon(t.createSpan({ cls: 'hq-urgent-icon', attr: { role: 'img', 'aria-label': 'Urgent', title: 'Urgent' } }), 'alert-triangle');
  if (it.path) openLink(plugin, t.createEl('a', { href: '#', text: it.title }), it.path); else t.createSpan({ text: it.title });
  if (it.note) main.createDiv({ cls: 'hq-ritem-note', text: it.note });
  if (it.links && it.links.length) {
    const l = main.createDiv({ cls: 'hq-ritem-links' });
    it.links.slice(0, 8).forEach(([x, p]) => fixLink(plugin, l, x, p));
    if (it.links.length > 8) l.createSpan({ text: `and ${it.links.length - 8} more` });
  }
  const acts = row.createDiv({ cls: 'hq-ritem-acts' });
  if (!hidden) {
    if (it.kind === 'awaiting') actionButton(acts, 'Add scores', null, () => goScores(plugin));
    for (const [label, run] of (it.fixes || []).slice(0, 1)) actionButton(acts, label, null, run);
  }
  const b = acts.createEl('button', { cls: 'hq-link-btn', text: hidden ? 'Show again' : 'Hide', attr: { 'aria-label': `${hidden ? 'Show again' : 'Hide'}: ${it.title}`, title: hidden ? 'Put it back in the list' : it.kind ? 'Comes back if the list grows to about twice its size' : 'Comes back if anything about it changes' } });
  b.addEventListener('click', () => reviewHide(plugin, it, !hidden));
}

// =====================================================================
// Academics ("Progress"): the term average, then every course on
// one scale. These replace the older versions of the same sections.
// =====================================================================
RENDER['acad-strip'] = function (el, plugin, res) {
  degreeSection(plugin, res, el);
  const t = activeTerm(plugin, res); if (!t) return;
  el = el.createEl('section', { cls: 'hq-group' }); head(el, 'This term');
  const nEst = estimatesInTerm(plugin, t.path).length, st = nEst ? simulate(plugin, res).terms.find((x) => x.path === t.path) : null;
  if (t.average === null) { el.createDiv({ cls: 'hq-say', text: `No course has a grade yet. The term ${avgName()} appears after your first score.` }); return; }
  const p = el.createDiv({ cls: 'hq-big', text: `${fmtAvg(t.average)} ` }); p.createSpan({ cls: 'hq-big-unit', text: `term ${avgName()}` });
  const say = [`${avgSource(plugin, t)}, from ${plural(t.graded_units, `graded ${unitWord()}`)}.`];
  if (honorsOn() && t.honors) say.push(`${t.honors}.`);
  if (honorsOn() && t.next_name) say.push(`${t.gap} away from ${t.next_name}.`);
  if (st && st.average !== null) say.push(`${fmtAvg(st.average)} with your ${nEst === 1 ? 'estimate' : 'estimates'}.`);
  el.createDiv({ cls: 'hq-quiet', text: say.join(' ') });
};
RENDER['acad-overview'] = function (el, plugin, res) {
  RENDER['course-ledger'](el, plugin, res);
  reviewPointer(plugin, el, res, 'acad');
};
// Courses side by side, the weakest first: the grade, where it stands from 0 to 100, and what the next grade takes
RENDER['course-ledger'] = function (el, plugin, res) {
  const R = plugin.records, F = res.fields, off = (c) => c.fm.status === 'Withdrawn';
  const list = R.courses.filter((c) => inActiveTerm(plugin, c)).map((c) => ({ c, f: F.get(c.path) || {} }))
    ;
  // Weakest first by grade. If one scored course has no grade letter, they are only comparable by percentage.
  const lacks = list.some(({ c, f }) => !off(c) && f.live_grade && blank(f.final_grade)), scored = (x) => (x.f.live_grade || !blank(x.f.final_grade) ? 0 : 1);
  list.sort((a, b) => off(a.c) - off(b.c) || scored(a) - scored(b) || (lacks ? 0 : weakFirst(a.f.grade_points, b.f.grade_points)) || (Number(a.f.live_pct) || 0) - (Number(b.f.live_pct) || 0));
  if (!list.length) { emptyState(el, R.courses.length ? 'No courses in the current term yet.' : 'No courses yet.', ['Open Courses', () => plugin.open('Academics/Courses.md')]); return; }
  const sec = el.createEl('section', { cls: 'hq-group hq-cmp' });
  head(sec, 'Courses', { note: list.length > 1 ? 'weakest first' : null });
  for (const { c, f } of list) {
    const code = c.fm.course_code || baseName(c.path), official = !blank(c.fm.official_grade), graded = !!f.live_grade, letter = fmtGrade(f.final_grade), p = res.parts && res.parts.get(c.path);
    const r = tint(sec.createDiv({ cls: 'hq-cmp-row' + (off(c) ? ' is-off' : '') + (isPctGrading() ? ' is-pct' : '') }), code, c.path);
    r.createEl('b', { cls: 'hq-cmp-grade' + (isFail(f.final_grade) ? ' hq-bad' : ''), text: gradeNow(f) });
    const who = r.createDiv({ cls: 'hq-cmp-who' }), a = who.createEl('a', { href: '#', cls: 'hq-cmp-name', attr: { 'aria-label': `Open ${code}` } }); courseDot(a, code, c.path);
    if (c.fm.course_title) a.createSpan({ text: c.fm.course_title });
    a.addEventListener('click', (e) => { e.preventDefault(); openCourse(plugin, c.path); });
    who.createDiv({ cls: 'hq-quiet', text: [off(c) ? 'Withdrawn' : null, blank(c.fm.units) ? `No ${unitWord()}s yet` : units(Number(c.fm.units)), official ? 'official grade' : graded && !isPctGrading() ? `${f.live_grade} so far` : graded ? (p && p.locked !== null ? `from ${pct(p.locked + p.lost)} of the grade` : 'so far') : 'no scores yet'].filter(Boolean).join(', ') });
    const st = r.createDiv({ cls: 'hq-cmp-stand' });
    if (off(c)) continue;
    if (p && p.locked !== null) {
      const b = st.createDiv({ cls: 'hq-cmp-bar', attr: { role: 'img', 'aria-label': `${pct(p.locked)} earned, ${pct(p.open)} still open, ${pct(p.lost)} missed` } });
      for (const [k, x] of [['is-locked', p.locked], ['is-open', p.open]]) if (x > 0.0005) b.createSpan({ cls: 'hq-gb-part ' + k }).style.width = `${Math.min(100, x * 100).toFixed(2)}%`;
    }
    st.createDiv({ cls: 'hq-quiet', text: official ? 'Final' : (p && p.locked === null && p.note) || nextGradeText(plugin, res, c) });
  }
  sec.createDiv({ cls: 'hq-cap', text: 'Each bar is the whole grade. Solid is earned, striped is still open, empty is missed.' });
};
// "B needs an average of 87.3% on the rest", from the same target the Courses page shows
function nextGradeText(plugin, res, c) {
  const T = targetMath(plugin, res, c, compsOf(plugin, c.path)), x = T && T.pick, est = T && T.useEst ? ', counting your estimates' : '';
  if (!T) return '';
  if (!x) return isPctGrading() ? '' : 'Add grade minimums to see what each grade needs';
  if (T.done) return 'Everything is scored';
  const what = isPctGrading() ? 'Passing' : x.l;
  if (x.r <= 0) return `${what} is already yours${est}`;
  if (x.r > 1 + 1e-9) return `${what} is out of reach${est}`;
  return `${what} needs an average of ${needPct(x.r)} on the rest${est}`;
}
