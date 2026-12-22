
// =====================================================================
// Review: things that need a decision wait here, out of the way.
// Pages show a quiet count in the nav; only urgent money problems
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
    r.createSpan({ cls: 'hq-urgent-dot', attr: { 'aria-hidden': 'true' } });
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
  const shown = reviewState(plugin, res).shown.filter((x) => x.scope === scope);
  const n = shown.filter((x) => !x.urgent).length, more = shown.some((x) => x.urgent) ? 'more ' : '';
  if (!n) return false;
  const p = parent.createDiv({ cls: 'hq-reviewptr' });
  const a = p.createEl('a', { href: '#', text: `${n} ${more}${n === 1 ? 'thing' : 'things'} to review` });
  openLink(plugin, a, 'Review.md');
  p.appendText(' when you have a moment');
  return true;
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

RENDER.review = function (el, plugin, res) {
  const st = reviewState(plugin, res);
  reviewPrune(plugin, st);
  el.addClass('hq-review');
  if (!st.shown.length) el.createDiv({ cls: 'hq-quiet', text: st.hidden.length ? 'Nothing else to review. Hidden items come back here if they change.' : 'Nothing to review. Items appear here when something needs a decision.' });
  const areas = [['Academics', 'acad'], ['Finance', 'fin']];
  for (const [label, scope] of areas) {
    const items = st.shown.filter((x) => x.scope === scope);
    if (!items.length) continue;
    const s = el.createEl('section', { cls: 'hq-group' });
    head(s, label, { count: items.length });
    const list = s.createDiv({ cls: 'hq-rlist' });
    for (const it of items) reviewRow(plugin, list, it, false);
  }
  if (st.hidden.length) {
    const det = el.createEl('details', { cls: 'hq-disclose' });
    det.createEl('summary', { text: `Hidden (${st.hidden.length})` });
    const list = det.createDiv({ cls: 'hq-rlist' });
    for (const it of st.hidden) reviewRow(plugin, list, it, true);
  }
};
function reviewRow(plugin, list, it, hidden) {
  const row = list.createDiv({ cls: 'hq-ritem' + (it.urgent ? ' is-urgent' : '') + (hidden ? ' is-hidden' : '') });
  const main = row.createDiv({ cls: 'hq-ritem-main' });
  const t = main.createDiv({ cls: 'hq-ritem-title' });
  if (it.urgent) t.createSpan({ cls: 'hq-urgent-dot', attr: { 'aria-label': 'Urgent', title: 'Urgent' } });
  if (it.path) { const a = t.createEl('a', { href: '#', text: it.title }); openLink(plugin, a, it.path); } else t.appendText(it.title);
  if (it.note) main.createDiv({ cls: 'hq-ritem-note', text: it.note });
  if (it.links) {
    const l = main.createDiv({ cls: 'hq-ritem-links' });
    it.links.slice(0, 8).forEach(([x, p], i) => { if (i) l.appendText(' · '); noteLink(plugin, l, x, p); });
    if (it.links.length > 8) l.appendText(` · +${it.links.length - 8} more`);
  }
  const acts = row.createDiv({ cls: 'hq-ritem-acts' });
  const b = acts.createEl('button', { cls: 'hq-textbtn', text: hidden ? 'Show again' : it.kind ? 'Hide for now' : 'Hide until it changes', attr: { title: hidden ? 'Put it back in the list' : it.kind ? 'Comes back if the list grows to about twice its size' : 'Hide this exact item. If it changes (another item, a different amount), it comes back.' } });
  b.addEventListener('click', () => reviewHide(plugin, it, !hidden));
}
