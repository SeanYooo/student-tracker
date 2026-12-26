// =====================================================================
// Everyday actions from the interface: row menus, a date picker, bills,
// savings goals and quiet feedback. Every action writes the same input
// properties the forms write; nothing here keeps state of its own.
// =====================================================================

// ---------- feedback: a short notice, with Undo when the change can be reversed ----------
function toast(msg, undo) {
  const frag = createFragment((f) => {
    f.createSpan({ text: msg });
    if (undo) {
      const b = f.createEl('button', { cls: 'hq-toast-undo', text: 'Undo' });
      b.addEventListener('click', async (e) => { e.stopPropagation(); b.disabled = true; try { await undo(); n.hide(); new Notice('Undone', 1500); } catch (err) { new Notice('Could not undo: ' + err.message); } });
    }
  });
  const n = new Notice(frag, undo ? 8000 : 2500);
  if (n.noticeEl) { n.noticeEl.setAttr('role', 'status'); n.noticeEl.setAttr('aria-live', 'polite'); }
  for (const x of [n.noticeEl, n.containerEl]) if (x && x.addClass) x.addClass('hq-toast');
  return n;
}
// Set input properties and say so; Undo restores the previous values. Gives false when it could not save.
async function setFmUndoable(plugin, path, patch, msg) {
  const before = {}; const rec = Object.values(plugin.records).flat().find((r) => r.path === path);
  const raw = rec ? (plugin.app.metadataCache.getFileCache(rec.file) || {}).frontmatter || {} : {};
  for (const k of Object.keys(patch)) before[k] = raw[k] === undefined ? null : raw[k];
  try { await setFm(plugin, path, patch); } catch (e) { new Notice('Could not save: ' + e.message); return false; }
  if (msg) toast(msg, () => setFm(plugin, path, before));
  return true;
}
// Record a score. Work that has a score is finished, so it stops showing as due; one Undo puts both back.
function saveScore(plugin, t, patch) {
  const raw = patch.raw_score, total = patch.total_score === undefined ? t.fm.total_score : patch.total_score, name = titleOf(t) || 'task';
  if (raw !== null && !hasScore(t) && !t.fm.done) patch = Object.assign({ done: true }, patch);
  return setFmUndoable(plugin, t.path, patch, raw === null ? `Score removed: ${name}` : `Scored ${name}: ${raw}${Number(total) > 0 ? `/${total}${raw > Number(total) ? '. That is more than the total' : ''}` : ''}`);
}
function menuItem(m, title, icon, fn, o = {}) {
  m.addItem((i) => { i.setTitle(title).setIcon(icon).onClick(fn); if (o.checked !== undefined && i.setChecked) i.setChecked(o.checked); if (o.warning && i.setWarning) i.setWarning(true); if (o.disabled && i.setDisabled) i.setDisabled(true); });
}
// Click opens the in-app editor; Cmd/Ctrl-click or middle-click still opens the note
function editLink(plugin, el, path, edit) {
  el.addClass('hq-clickable');
  el.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); if (e.metaKey || e.ctrlKey) openPath(plugin, path, true); else edit(); });
  el.addEventListener('auxclick', (e) => { if (e.button === 1) { e.preventDefault(); openPath(plugin, path, true); } });
}
// The same for a whole row, which also has to work from the keyboard
function rowLink(plugin, el, path, run, title) {
  editLink(plugin, el, path, run);
  for (const [k, v] of [['role', 'button'], ['tabindex', '0'], ['title', `${title} (⌘-click opens the note)`]]) el.setAttr(k, v);
  el.addEventListener('keydown', (e) => { if (e.target !== el || (e.key !== 'Enter' && e.key !== ' ')) return; e.preventDefault(); if (e.metaKey || e.ctrlKey) openPath(plugin, path, true); else run(); });
}
// A "⋯" button that opens a menu; the row also opens it on right-click
function moreButton(parent, label, build) {
  const b = parent.createEl('button', { cls: 'hq-icon-btn hq-more-btn', attr: { 'aria-label': label, title: label, 'aria-haspopup': 'menu' } });
  setIcon(b, 'more-horizontal');
  b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); const m = new Menu(); build(m); const r = b.getBoundingClientRect(); m.showAtPosition({ x: r.right - 4, y: r.bottom + 4 }); });
  return b;
}
function rowMenu(row, build) {
  // Touch: a long press opens the same menu (iOS never sends contextmenu)
  let lp = null;
  row.addEventListener('touchstart', (e) => { if (e.target.closest('button, input, textarea, select')) return; const t = e.touches[0]; lp = window.setTimeout(() => { lp = null; row.addEventListener('click', (c) => { c.preventDefault(); c.stopPropagation(); }, { capture: true, once: true }); const m = new Menu(); build(m); m.showAtPosition({ x: t.clientX, y: t.clientY }); }, 550); }, { passive: true });
  for (const ev of ['touchend', 'touchmove', 'touchcancel']) row.addEventListener(ev, () => { if (lp) { window.clearTimeout(lp); lp = null; } }, { passive: true });
  row.addEventListener('contextmenu', (e) => { if (e.target.closest('input, textarea, select')) return; e.preventDefault(); e.stopPropagation(); const m = new Menu(); build(m); m.showAtMouseEvent(e); });
}

// ---------- date picker: a small modal with the common choices one click away ----------
class DateModal extends Modal {
  constructor(plugin, o) { super(plugin.app); this.plugin = plugin; this.o = o; }
  onOpen() {
    const o = this.o, c = this.contentEl;
    this.titleEl.setText(o.title || 'Change date'); this.modalEl.addClass('hq-modal'); this.modalEl.addClass('hq-modal-date');
    const today = HQCore.parseDate(todayStr());
    const plus = (n) => HQCore.ymd(new Date(today.getFullYear(), today.getMonth(), today.getDate() + n));
    const quick = c.createDiv({ cls: 'hq-date-quick' });
    const pick = (v) => { this.close(); o.onPick(v); };
    // The first day of next week, by the week start chosen in Settings
    const nextWeek = (() => { const d = today.getDay(); return plus(((7 + (CFG.weekStart || 0) - d) % 7) || 7); })();
    const seen = new Set();
    for (const [l, v] of o.past ? [['Today', todayStr()], ['Yesterday', plus(-1)], ['2 days ago', plus(-2)], ['A week ago', plus(-7)]] : [['Today', todayStr()], ['Tomorrow', plus(1)], [`Next ${fmtDate(HQCore.parseDate(nextWeek), { weekday: 'long' })}`, nextWeek], ['In a week', plus(7)]]) {
      if (seen.has(v)) continue; seen.add(v);
      const b = quick.createEl('button', { cls: 'hq-textbtn hq-date-chip' }); b.createSpan({ text: l });
      b.createSpan({ cls: 'hq-date-sub', text: fmtDate(HQCore.parseDate(v), { weekday: 'short', month: 'short', day: 'numeric' }) });
      b.addEventListener('click', () => pick(v));
    }
    const row = c.createDiv({ cls: 'hq-date-row' });
    const i = row.createEl('input', { type: 'date', cls: 'hq-date-in', attr: { 'aria-label': 'Date' } }); i.value = o.value || '';
    const foot = c.createDiv({ cls: 'hq-form-foot' });
    if (o.allowClear !== false && o.value) foot.createEl('button', { cls: 'hq-danger-link', text: 'Remove date' }).addEventListener('click', () => pick(null));
    foot.createSpan({ cls: 'hq-faint hq-kbd', text: '↵ to save' });
    foot.createEl('button', { text: 'Cancel' }).addEventListener('click', () => this.close());
    const ok = foot.createEl('button', { text: 'Set date', cls: 'mod-cta' });
    const go = () => { if (!/^\d{4}-\d{2}-\d{2}$/.test(i.value)) { i.focus(); return; } pick(i.value); };
    ok.addEventListener('click', go);
    this.scope.register([], 'Enter', (e) => { if (e.target && e.target.tagName === 'BUTTON') return true; e.preventDefault(); go(); return false; });
    window.setTimeout(() => i.focus(), 30);
  }
  onClose() { this.contentEl.empty(); }
}

// ---------- tasks and assessments ----------
const isHigh = (t) => String(t.fm.priority || '').toLowerCase() === 'high';
function changeTaskDate(plugin, t) {
  new DateModal(plugin, { title: `Date for ${t.fm.title || 'this task'}`, value: t.fm.date || '', onPick: (v) => setFmUndoable(plugin, t.path, { date: v }, v ? `Moved to ${fmtDate(HQCore.parseDate(v), { weekday: 'short', month: 'short', day: 'numeric' })}` : 'Date removed') }).open();
}
async function toggleDone(plugin, t) {
  const to = !t.fm.done;
  try { await setTaskDone(plugin, t.path, to); } catch (e) { new Notice('Could not save: ' + e.message); rerender(plugin); return; }
  toast(to ? `Done: ${t.fm.title || 'task'}` : `Reopened: ${t.fm.title || 'task'}`, () => setTaskDone(plugin, t.path, !to));
}
function taskMenu(plugin, t, m, o = {}) {
  const graded = isGradedWork(t), scored = hasScore(t) && Number(t.fm.total_score) > 0;
  menuItem(m, t.fm.done ? 'Reopen' : 'Mark done', t.fm.done ? 'rotate-ccw' : 'check', () => toggleDone(plugin, t));
  menuItem(m, t.fm.date ? 'Change date…' : 'Add a date…', 'calendar', () => changeTaskDate(plugin, t));
  menuItem(m, isHigh(t) ? 'Remove high priority' : 'Mark high priority', 'flag', () => setFmUndoable(plugin, t.path, { priority: isHigh(t) ? null : 'High' }, isHigh(t) ? 'Priority cleared' : 'Marked high priority'));
  m.addSeparator();
  if (graded && !scored && !o.inCourse) menuItem(m, estimateOf(t) ? 'Change estimate on Courses' : 'Estimate on Courses', 'sigma', () => { store.set('view-course', first(t.fm.course)); plugin.open('Academics/Courses.md'); });
  menuItem(m, graded && !scored ? 'Edit or enter score…' : 'Edit…', 'pencil', () => new AssessmentModal(plugin, { rec: t }).open());
  if (!o.inCourse && first(t.fm.course)) menuItem(m, 'Open course', 'graduation-cap', () => { store.set('view-course', first(t.fm.course)); plugin.open('Academics/Courses.md'); });
  menuItem(m, 'Open note', 'file-text', () => plugin.open(t.path));
  m.addSeparator();
  menuItem(m, 'Delete…', 'trash-2', () => deleteAssessments(plugin, [t]), { warning: true });
}
