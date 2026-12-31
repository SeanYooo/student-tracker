// =====================================================================
// Shared interface pieces: links, headings, rows, inline cells, dialogs.
// Used by every page file; nothing here belongs to one page.
// =====================================================================

function linkLabel(v) {
  const x = Array.isArray(v) ? v[0] : v; if (typeof x !== 'string') return '';
  const m = /\|([^\]]+)\]\]/.exec(x); if (m) return m[1];
  const t = linkTarget(x); return t ? t.split('/').pop().replace(/\.md$/, '') : '';
}

// ---------- small DOM helpers ----------
function openLink(plugin, el, path) {
  el.addClass('hq-clickable');
  // Rows and spans that open a note are reachable by Tab and open with Enter, like a link
  if (!/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) {
    if (!el.hasAttribute('tabindex')) el.setAttr('tabindex', '0');
    if (!el.hasAttribute('role')) el.setAttr('role', 'link');
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target === el) { e.preventDefault(); openPath(plugin, path, !!(e.metaKey || e.ctrlKey)); } });
  }
  // Cmd/Ctrl-click or middle-click opens a new tab, as everywhere else in Obsidian
  el.addEventListener('click', (e) => { e.preventDefault(); openPath(plugin, path, !!(e.metaKey || e.ctrlKey)); });
  el.addEventListener('auxclick', (e) => { if (e.button === 1) { e.preventDefault(); openPath(plugin, path, true); } });
}
function noteLink(plugin, parent, text, path) {
  const a = parent.createEl('a', { text, href: '#', cls: 'hq-item-text' });
  openLink(plugin, a, path);
  return a;
}
function actionButton(parent, label, icon, cb, primary) {
  const b = parent.createEl('button', { cls: 'hq-action' + (primary ? ' is-primary' : '') });
  if (icon) setIcon(b.createSpan({ cls: 'hq-btn-icon', attr: { 'aria-hidden': 'true' } }), icon);
  b.createSpan({ text: label });
  b.addEventListener('click', cb);
  return b;
}
function taskKind(plugin, t) {
  const comp = (t.fm.component || [])[0];
  const c = comp && plugin.records.components.find((r) => r.path === comp);
  const name = (c && c.fm.component) || '';
  const title = t.fm.title || '';
  // The title decides first; the component only when the title says nothing.
  if (/quiz/i.test(title)) return 'quiz';
  if (/\b(exams?|finals|midterms?|prelims?|long test|LT ?\d+)\b/i.test(title)) return 'exam';
  if (/\b(exams?|finals|midterms?|long exams?|long tests?)\b/i.test(name) && !/quiz/i.test(name)) return 'exam';
  if (/quiz/i.test(name)) return 'quiz';
  return 'task';
}
// "CS 101 CS 101 FINALS" -> "CS 101 FINALS"
function taskLabel(t) {
  const c = courseCode(t), ti = String(t.fm.title || '').trim();
  return c && !ti.toUpperCase().startsWith(c.toUpperCase()) ? `${c} ${ti}` : ti || c;
}
function courseCode(t) { return t.fm.category || ''; }
const DAY_MS = 86400000;

// ---------- shared page primitives (same language as Home) ----------
async function setTaskDone(plugin, path, done) {
  const f = plugin.app.vault.getAbstractFileByPath(path);
  if (!(f instanceof TFile)) return;
  await plugin.app.fileManager.processFrontMatter(f, (fm) => { fm.done = done; });
}
function componentName(plugin, t) {
  const comp = (t.fm.component || [])[0];
  const c = comp && plugin.records.components.find((r) => r.path === comp);
  return c ? String(c.fm.component || '').replace(/^.*·\s*/, '') : '';
}
// Course colours. A course keeps the colour its code hashes to; if two courses in one term land on
// the same colour, the one added later takes the next free one, so adding a course never recolours the others. Nine colours (--hq-c1 to --hq-c9), so up
// to nine courses in a term are all different. Nothing is stored in the notes.
const COURSE_COLOURS = 9;
const TONES = { rec: null, path: new Map(), code: new Map() };
const codeKey = (c) => String(c || '').trim().toUpperCase();
function codeHash(c) { let h = 0; for (const ch of c) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return (h + 6) % COURSE_COLOURS; }
function refreshTones(plugin) {
  const R = plugin.records; if (!R || TONES.rec === R) return;
  TONES.rec = R; TONES.path = new Map(); TONES.code = new Map();
  const terms = new Map();
  for (const c of R.courses) { const k = courseTerm(c) || ''; if (!terms.has(k)) terms.set(k, []); terms.get(k).push(c); }
  const active = (activeTermRec(plugin) || {}).path || '', made = (c) => (c.file && c.file.stat && c.file.stat.ctime) || 0;
  for (const [term, list] of terms) {
    const used = new Set();
    for (const c of list.sort((a, b) => made(a) - made(b) || a.path.localeCompare(b.path))) {
      let n = codeHash(codeKey(c.fm.course_code || baseName(c.path)));
      if (used.size < COURSE_COLOURS) while (used.has(n)) n = (n + 1) % COURSE_COLOURS;
      used.add(n);
      const tone = `var(--hq-c${n + 1})`, k = codeKey(c.fm.course_code || baseName(c.path));
      TONES.path.set(c.path, tone);
      if (!TONES.code.has(k) || term === active) TONES.code.set(k, tone); // the same code in an older term follows this term
    }
  }
}
// The colour for a course code, or for one exact course when its note path is known
function courseTone(code, path) {
  if (path && TONES.path.has(path)) return TONES.path.get(path);
  const k = codeKey(code); if (!k) return null;
  return TONES.code.get(k) || `var(--hq-c${codeHash(k) + 1})`;
}
// Give any element a course's colour: its CSS can then use var(--hq-course), which is safe for text
function tint(el, code, path) {
  const tone = courseTone(code, path);
  if (tone) { el.addClass('hq-c'); el.style.setProperty('--hq-ident', tone); }
  return el;
}
function taskCourseCode(plugin, path) {
  const t = plugin.records && plugin.records.tasks.find((x) => x.path === path); if (!t) return null;
  const c = t.fm.course && t.fm.course[0]; return c ? c.split('/').pop().replace(/\.md$/, '') : null;
}
// Zero values (0.00 in any currency, 0%, 0) step back to a dimmer text colour
const ZERO_RE = /^[+\u2212-]?[^\d]{0,4}?\s*0+(?:[.,]0+)?\s*[^\d]{0,4}$/;
function dimZeros(root) {
  for (const n of root.querySelectorAll('.hq-stat-value, .hq-fig-value, .hq-acct-bal, .hq-split-val, .hq-io-val, .hq-act-amt, .hq-row-trail, .hq-meter-val, .hq-bud-left, .hq-ws-fig-v, .hq-ledger-v, .hq-lrow-val, .hq-txn-sum span, .hq-cgrid-cell.num, .hq-arow-pct, .hq-count, .hq-wallet-total, .hq-insp-value.is-num, table.hq-table td.num, table.hq-table td, table.hq-t td.num, .hq-kv-v, .hq-m-val, .hq-lr-amt')) {
    if (n.children.length) continue;
    const z = ZERO_RE.test((n.textContent || '').trim());
    if (n.classList.contains('hq-zero') !== z) n.classList.toggle('hq-zero', z);
    const words = !/\d/.test(n.textContent || '');   // "Official", "Paused": words, not figures
    if (n.classList.contains('is-text') !== words) n.classList.toggle('is-text', words);
  }
}

function personalItems(plugin) { return (plugin.personal || []).filter((p) => !p.done && p.date); }

function openTxn(plugin, preset) {
  const m = new TransactionModal(plugin);
  Object.assign(m.v, preset || {});
  m.open();
}

// ---------- shared vocabulary ----------
const MINUS = '−';
function money(v, opt = {}) {
  const n = Number(v) || 0;
  const s = fmtMoney(Math.abs(n));
  if (opt.signed) return (n > 0 ? '+' : n < 0 ? MINUS : '') + s;
  return (n < 0 ? MINUS : '') + s;
}
function shortDate(d, today, opt = {}) {
  if (!d) return 'No date';
  const n = Math.round((d - today) / DAY_MS);
  if (!opt.plain) { if (n === 0) return 'Today'; if (n === 1) return 'Tomorrow'; if (n === -1) return 'Yesterday'; }
  return fmtDate(d, { month: 'short', day: 'numeric', year: d.getFullYear() !== today.getFullYear() ? 'numeric' : undefined });
}
function weekdayDate(d, today) {
  const n = Math.round((d - today) / DAY_MS);
  if (n === 0) return 'Today'; if (n === 1) return 'Tomorrow'; if (n === -1) return 'Yesterday';
  return fmtDate(d, { weekday: 'short', month: 'short', day: 'numeric' });
}
// Class times the way this region writes them: "1:00 PM" or "13:00". clockShort leaves out AM and PM.
function use12h() { try { return new Intl.DateTimeFormat(CFG.locale || undefined, { hour: 'numeric' }).resolvedOptions().hour12 === true; } catch (e) { return false; } }
const clock = (m) => HQCore.clockText(m, use12h());
const clockShort = (m) => clock(m).replace(/ [AP]M$/, '');
const roomText = (r) => (!r ? '' : /^[a-z]*\d+[a-z]?$/i.test(r) ? `Room ${r}` : r);
const hasScore = (t) => HQCore.isScored({ raw_score: t.fm.raw_score, total_score: 1 });
const isGradedWork = (t) => !!(t.fm.component && t.fm.component.length);
// Finished, counts toward a grade, but no score recorded yet: not complete, not overdue either
// A score without "out of" does not count yet, so it still waits
const awaitingScore = (t) => !!t.fm.done && isGradedWork(t) && !HQCore.isScored(t.fm);
// Once the school has recorded the official grade, a missing score changes nothing: optional, not a demand
function hasOfficialGrade(plugin, t) { const cp = Array.isArray(t.fm.course) ? t.fm.course[0] : t.fm.course; const c = cp && plugin.records.courses.find((x) => x.path === cp); return !!(c && !blank(c.fm.official_grade)); }
const needsScore = (plugin, t) => awaitingScore(t) && !hasOfficialGrade(plugin, t);
const taskDate = (t) => (t.fm.date ? HQCore.parseDate(t.fm.date) : null);
function titleOf(t) {
  let tt = String(t.fm.title || t.path.split('/').pop().replace(/\.md$/, '')).trim();
  const c = courseCode(t);
  if (c && tt.toUpperCase().startsWith(c.toUpperCase() + ' ')) tt = tt.slice(c.length + 1);
  return tt;
}
// A course's standing in a list: its grade, or the percentage behind it when the minimums cannot name one yet
const gradeNow = (f) => fmtGrade(f.final_grade) || (f.live_grade ? `${Math.round(parseFloat(f.live_grade) * 10) / 10}%` : '–');
// A way to another page: the text, then an arrow. Underlined text acts here instead.
function goLink(plugin, parent, text, path, cls) {
  const a = parent.createEl('a', { cls: 'hq-go' + (cls ? ' ' + cls : ''), text, href: '#' });
  setIcon(a.createSpan({ attr: { 'aria-hidden': 'true' } }), 'chevron-right'); openLink(plugin, a, path);
  return a;
}
// The one tinted panel a page opens with
const answerBox = (parent, cls) => parent.createDiv({ cls: 'hq-answer' + (cls ? ' ' + cls : '') });
// Section heading in sentence case, with an optional quiet count and trailing link
function head(parent, title, opt = {}) {
  const h = parent.createDiv({ cls: 'hq-h' + (opt.tone ? ' is-' + opt.tone : '') });
  h.createEl(opt.level || 'h2', { cls: 'hq-h-title', text: title });
  if (opt.count !== undefined && opt.count !== null) h.createSpan({ cls: 'hq-h-count', text: String(opt.count) });
  if (opt.note) h.createSpan({ cls: 'hq-h-note', text: opt.note });
  if (opt.link) goLink(opt.plugin, h, opt.link[0], opt.link[1], 'hq-h-link');
  return h;
}
// A quiet figure: label above, value below. `lead` is the one figure a page exists to show.
function figure(parent, label, value, opt = {}) {
  const f = parent.createDiv({ cls: 'hq-f' + (opt.lead ? ' is-lead' : '') + (opt.cls ? ' ' + opt.cls : '') });
  const l = f.createDiv({ cls: 'hq-f-label', text: label });
  if (opt.define) l.setAttr('title', opt.define);
  const v = f.createDiv({ cls: 'hq-f-value' + (opt.tone ? ' hq-' + opt.tone : ''), text: value });
  if (opt.define) v.setAttr('title', opt.define);
  if (opt.sub) f.createDiv({ cls: 'hq-f-sub', text: opt.sub });
  if (opt.path) { f.setAttr('role', 'link'); f.setAttr('tabindex', '0'); openLink(opt.plugin, f, opt.path); f.addEventListener('keydown', (e) => { if (e.key === 'Enter') f.click(); }); }
  return f;
}
// One line of text with figures emphasised: parts are strings or [text, cls]
function lede(parent, parts, cls) {
  const p = parent.createDiv({ cls: 'hq-lede' + (cls ? ' ' + cls : '') });
  parts.filter(Boolean).forEach((x, i) => { if (i) p.createSpan({ cls: 'hq-sep', text: ' · ' }); if (Array.isArray(x)) p.createSpan({ cls: x[1], text: x[0] }); else p.appendText(x); });
  return p;
}
// The course tag, used everywhere a course is named
function courseDot(parent, code, path) { return tint(parent.createSpan({ cls: 'hq-code', text: code || '' }), code, path); }

const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;

// ---------- one academic task, one line ----------
function workRow(plugin, parent, t, today, opt = {}) {
  const d = taskDate(t), wait = awaitingScore(t), done = !!t.fm.done;
  const row = parent.createDiv({ cls: 'hq-wr' + (done && !wait ? ' is-done' + (opt.fade === false ? '' : ' is-completed') : '') + (wait ? ' is-waiting' : '') });
  // Finished work waiting for a score gets a static check: one stray click must not reopen it (Reopen stays in the menu)
  if (wait) { const ck = row.createSpan({ cls: 'hq-donemark', attr: { role: 'img', 'aria-label': 'Done' } }); setIcon(ck, 'check'); }
  else {
    const box = row.createEl('button', { cls: 'hq-check', attr: { role: 'checkbox', 'aria-checked': String(done), 'aria-label': (done ? 'Mark not done: ' : 'Mark done: ') + (t.fm.title || '') } });
    box.addEventListener('click', async (e) => { e.stopPropagation(); if (row.hasClass('is-saving')) return; row.addClass('is-saving'); await toggleDone(plugin, t); });
  }
  const late = !done && d && d < today, soon = !done && d && !late && daysTo(d, today) <= 1;
  row.createSpan({ cls: 'hq-wr-when' + (late ? ' is-late' : soon ? ' is-soon' : ''), text: late ? (Math.round((today - d) / DAY_MS) === 1 ? 'Yesterday' : `${Math.round((today - d) / DAY_MS)}d late`) : opt.weekday && d ? weekdayDate(d, today) : shortDate(d, today, { plain: wait }) });
  const main = row.createDiv({ cls: 'hq-wr-main' });
  if (courseCode(t) && !opt.hideCourse) courseDot(main, courseCode(t));
  const a = main.createEl('a', { cls: 'hq-wr-title hq-title-text', text: titleOf(t), href: '#', attr: { title: `Edit (${MOD}-click opens the note)` } }); editLink(plugin, a, t.path, () => new AssessmentModal(plugin, { rec: t }).open());
  if (taskKind(plugin, t) === 'exam') main.createSpan({ cls: 'hq-wr-kind', text: 'Exam' });
  if (isHigh(t) && !done) { row.addClass('is-high'); main.createSpan({ cls: 'hq-wr-prio', text: 'High', attr: { title: 'High priority' } }); }
  const trail = row.createDiv({ cls: 'hq-wr-trail' });
  if (wait) {
    const tot = Number(t.fm.total_score) > 0 ? Number(t.fm.total_score) : null;
    const box = trail.createDiv({ cls: 'hq-score-in' });
    const inp = cell(box, { key: 'score:' + t.path, value: '', label: `Score for ${t.fm.title || 'task'}${tot ? ` out of ${tot}` : ''}`, placeholder: tot ? 'score' : 'score/total', col: 'score', cls: 'hq-score-cell', stay: () => inp.getAttribute('aria-invalid') === 'true',
      commit: (v) => {
        const m = /^\s*(\d+(?:\.\d+)?)\s*(?:\/\s*(\d+(?:\.\d+)?))?\s*$/.exec(v);
        if (!v.trim()) return;
        if (!m || (!m[2] && !tot)) { inp.setAttr('aria-invalid', 'true'); inp.setAttr('title', tot ? 'Type a number, like 18' : 'Type score/total, like 18/20'); new Notice(inp.getAttribute('title')); return false; }
        inp.removeAttribute('aria-invalid'); inp.removeAttribute('title');
        const patch = { raw_score: Number(m[1]) }; if (m[2]) patch.total_score = Number(m[2]);
        return saveScore(plugin, t, patch);
      } });
    inp.addEventListener('click', (e) => e.stopPropagation());
    if (tot) box.createSpan({ cls: 'hq-score-tot', text: `/ ${tot}` });
  }
  else if (hasScore(t) && t.fm.total_score) trail.createSpan({ cls: 'hq-num', text: `${t.fm.raw_score}/${t.fm.total_score}` });
  else if (!opt.hideComponent) trail.createSpan({ cls: 'hq-wr-comp', text: isGradedWork(t) ? componentName(plugin, t) || '' : 'Ungraded' });
  moreButton(trail, `More for ${t.fm.title || 'task'}`, (m) => taskMenu(plugin, t, m));
  rowMenu(row, (m) => taskMenu(plugin, t, m));
  return row;
}

// ---------- small UI pieces ----------
function iconBtn(parent, icon, label, cb, cls) {
  const b = parent.createEl('button', { cls: 'hq-icon-btn' + (cls ? ' ' + cls : ''), attr: { 'aria-label': label, title: label } });
  setIcon(b, icon); b.addEventListener('click', (e) => { e.stopPropagation(); cb(e); });
  return b;
}
// An inline editable cell. Commits on change, blur or Enter, once per distinct value.
// data-hq-key lets HQBlock.render restore focus (and unsaved text) after a recalculation.
function cell(parent, o) {
  const i = parent.createEl('input', { cls: 'hq-cell' + (o.cls ? ' ' + o.cls : ''), type: o.type || 'text', attr: { 'data-hq-key': o.key, 'aria-label': o.label, placeholder: o.placeholder || '', 'data-hq-col': o.col || null, inputmode: o.type === 'number' ? 'decimal' : null } });
  if (o.type === 'number') i.step = 'any';
  i.value = o.value === null || o.value === undefined ? '' : String(o.value);
  i.dataset.hqOrig = i.value;
  let refused = null; // said once: leaving the field does not say it again, Enter does
  const commit = (again) => {
    const v = i.value; if (!o.commit || v === i.dataset.hqOrig || (v === refused && !again)) return;
    const was = i.dataset.hqOrig; refused = null; i.dataset.hqOrig = i.value; i.dataset.hqDirty = ''; i.addClass('is-saving');
    // Not saved: the text stays, still marked as unsaved, so pressing Enter again tries again
    const failed = () => { refused = v; i.dataset.hqOrig = was; i.dataset.hqDirty = '1'; i.removeClass('is-saving'); };
    Promise.resolve(o.commit(i.value)).then((ok) => { if (ok === false) failed(); }, (e) => { console.error(e); new Notice('Could not save: ' + e.message); failed(); });
  };
  i.addEventListener('input', () => { i.dataset.hqDirty = '1'; });
  i.addEventListener('change', () => commit());
  i.addEventListener('blur', () => commit());
  i.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { i.value = i.dataset.hqOrig; i.dataset.hqDirty = ''; if (o.onEscape) o.onEscape(i); i.blur(); }
    if (e.key !== 'Enter') return;
    e.preventDefault(); commit(true); if (o.stay && o.stay()) return; // refused: the cursor stays with it
    if (o.col) { // Enter moves down the column, like a spreadsheet
      const all = Array.from((i.closest('.hq-block') || i.ownerDocument || activeDocument).querySelectorAll(`input[data-hq-col="${o.col}"]`));
      const nx = all[all.indexOf(i) + (e.shiftKey ? -1 : 1)];
      if (nx) { nx.focus(); nx.select(); } else i.blur();
    } else if (o.onEnter) o.onEnter(); else i.blur();
  });
  return i;
}
// Several lines pasted into a one-line field become "a, b, c" instead of running together
function pasteLines(input) {
  input.addEventListener('paste', (e) => {
    const t = (e.clipboardData && e.clipboardData.getData('text/plain') || '').trim(); if (!/[\r\n]/.test(t)) return;
    e.preventDefault(); input.setRangeText(HQCore.oneLine(t), input.selectionStart, input.selectionEnd, 'end');
    const Ev = input.ownerDocument.defaultView.Event; for (const k of ['input', 'change']) input.dispatchEvent(new Ev(k, { bubbles: true }));
  });
}
// A save that failed gives back what was typed, still marked as unsaved
function putBack(fields) { for (const [i, v] of fields) if (v) { i.value = v; i.dataset.hqDirty = '1'; } }
function chip(parent, text, tone) { return parent.createSpan({ cls: 'hq-chip ' + (tone || ''), text }); }
function statusTone(s) { return s === 'Active' || s === 'In progress' ? 'acad' : s === 'Planned' ? 'event' : s === 'Withdrawn' ? 'warn' : ''; }

// Resolves to true only when the button is pressed
const askFirst = (plugin, o) => new Promise((done) => { let yes = false; const m = new ConfirmModal(plugin, Object.assign({}, o, { run: async () => { yes = true; } })); const was = m.onClose.bind(m); m.onClose = () => { was(); done(yes); }; m.open(); });
class ConfirmModal extends Modal {
  constructor(plugin, o) { super(plugin.app); this.o = o; }
  onOpen() {
    const { o } = this; this.titleEl.setText(o.title); this.modalEl.addClass('hq-modal');
    for (const l of [].concat(o.body || [])) this.contentEl.createEl('p', { cls: 'hq-confirm-p', text: l });
    if (o.list && o.list.length) { const ul = this.contentEl.createEl('ul', { cls: 'hq-confirm-list' }); o.list.slice(0, 12).forEach((x) => ul.createEl('li', { text: x })); if (o.list.length > 12) ul.createEl('li', { cls: 'hq-faint', text: `and ${o.list.length - 12} more` }); }
    const foot = this.contentEl.createDiv({ cls: 'hq-form-foot' });
    foot.createSpan({ cls: 'hq-faint', text: o.note || '' });
    foot.createEl('button', { text: 'Cancel' }).addEventListener('click', () => this.close());
    const ok = foot.createEl('button', { text: o.confirm || 'Confirm', cls: o.danger ? 'mod-warning' : 'mod-cta' });
    ok.addEventListener('click', async () => { ok.disabled = true; try { await o.run(); } catch (e) { console.error(e); new Notice('That did not work: ' + e.message, 8000); } finally { this.close(); } });
  }
  onClose() { this.contentEl.empty(); }
}
// What is wrong sits with the buttons, which stay in view while a long form scrolls
const formMsg = (modal, foot) => { modal.msg = foot.createDiv({ cls: 'hq-form-msg', attr: { role: 'alert' } }); labelFields(modal.contentEl); careful(modal); };
// Obsidian shows a setting's name beside its field without tying the two together, so screen readers hear nothing
function labelFields(root) {
  for (const s of root.querySelectorAll('.setting-item')) {
    const name = s.querySelector('.setting-item-name'), text = name && name.textContent.trim(); if (!text) continue;
    for (const x of s.querySelectorAll('input, select, textarea, .checkbox-container')) if (!x.getAttribute('aria-label') && x.getAttribute('aria-hidden') !== 'true') x.setAttribute('aria-label', text);
  }
}
// What is wrong, with the cursor in the field it is about
function refuse(modal, text, name) {
  modal.msg.setText(text);
  for (const x of modal.contentEl.querySelectorAll('input, select, textarea')) if (x.getAttribute('aria-label') === name) { x.setAttribute('aria-invalid', 'true'); x.focus(); return; }
}
// The message goes once something is changed. A click outside does not throw away a form with typing in it; Escape and the X still do.
function careful(modal) {
  if (modal.isCareful || !modal.containerEl || !modal.containerEl.addEventListener) return; modal.isCareful = true;
  for (const ev of ['input', 'change']) modal.contentEl.addEventListener(ev, (e) => { modal.dirty = true; if (modal.msg) modal.msg.setText(''); if (e.target && e.target.removeAttribute) e.target.removeAttribute('aria-invalid'); });
  modal.containerEl.addEventListener('click', (e) => { if (!modal.dirty || !e.target.classList || !e.target.classList.contains('modal-bg')) return; e.preventDefault(); e.stopPropagation(); if (modal.msg) modal.msg.setText('Not saved yet. Save it, or press Escape to leave without saving.'); }, { capture: true });
}
const MOD = Platform.isMacOS ? '⌘' : 'Ctrl', SAVE_KEYS = `${MOD === 'Ctrl' ? 'Ctrl+Enter' : '⌘↵'} to save`;
function formFoot(modal, c, saveLabel, opt = {}) {
  const foot = c.createDiv({ cls: 'hq-form-foot' }); formMsg(modal, foot);
  if (opt.del) { const d = foot.createEl('button', { text: opt.delLabel || 'Delete', cls: 'hq-danger-link' }); d.addEventListener('click', opt.del); }
  foot.createSpan({ cls: 'hq-faint hq-kbd', text: SAVE_KEYS });
  if (opt.again) foot.createEl('button', { text: 'Save and add another' }).addEventListener('click', () => modal.save(true));
  foot.createEl('button', { text: saveLabel, cls: 'mod-cta' }).addEventListener('click', () => modal.save(false));
}
function modalBase(modal, title) {
  modal.titleEl.setText(title); modal.modalEl.addClass('hq-modal');
  modal.scope.register(['Mod'], 'Enter', (e) => { e.preventDefault(); modal.save(false); return false; });
}
async function guardedSave(modal, again) { if (modal.saving) return; modal.saving = true; try { await modal._save(again); } catch (e) { console.error(e); if (modal.msg) modal.msg.setText('Could not save: ' + e.message); } finally { modal.saving = false; } }

// =====================================================================
// Inspector: an expanded row shows details in an inset panel, never a table.
// Open rows are remembered so a recalculation does not collapse them.
// =====================================================================
const openRows = new Set();
function buildInspector(after, o) {
  const p = createDiv({ cls: 'hq-inspector' });
  after.insertAdjacentElement('afterend', p);
  if (o.ident) p.style.setProperty('--hq-ident', o.ident);
  const g = p.createDiv({ cls: 'hq-insp-grid' });
  for (const [label, value, opt = {}] of o.items) {
    if (opt.skip) continue;
    const it = g.createDiv({ cls: 'hq-insp-item' });
    it.createDiv({ cls: 'hq-insp-label', text: label });
    const empty = blank(value);
    const v = it.createDiv({ cls: 'hq-insp-value' + (opt.num ? ' is-num' : '') + (empty ? ' is-empty' : '') + (opt.tone ? ' hq-' + opt.tone : '') });
    if (!empty && opt.href) { const a = v.createEl('a', { text: String(value), href: opt.href, attr: { target: '_blank', rel: 'noopener' } }); a.addEventListener('click', (e) => e.stopPropagation()); }
    else v.setText(empty ? '—' : String(value));
  }
  if (o.body) p.createDiv({ cls: 'hq-insp-body', text: o.body });
  const f = p.createDiv({ cls: 'hq-insp-foot' });
  for (const [label, icon, fn, primary] of o.actions || []) actionButton(f, label, icon, fn, primary);
  return p;
}
// Make `row` toggle an inspector built by `make(row)`; `trigger` is the element that toggles (defaults to the row)
function expandable(row, key, make, trigger) {
  const t = trigger || row;
  row.addClass('hq-xrow');
  let panel = null;
  const sync = () => { const on = openRows.has(key); row.toggleClass('is-open', on); t.setAttr('aria-expanded', String(on)); if (on && !panel) panel = make(row); if (!on && panel) { panel.remove(); panel = null; } };
  t.addEventListener('click', (e) => { if (e.target.closest('input, a, .hq-check, .hq-icon-btn')) return; if (openRows.has(key)) openRows.delete(key); else openRows.add(key); sync(); });
  sync();
}
function chevron(parent) { const c = parent.createSpan({ cls: 'hq-xchev', attr: { 'aria-hidden': 'true' } }); setIcon(c, 'chevron-right'); return c; }
