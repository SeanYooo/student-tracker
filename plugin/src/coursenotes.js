// =====================================================================
// Your own notes on a course: any note that links to it, in one list, with
// the ones you have not reviewed first. The link is an ordinary Obsidian
// link and "reviewed" is a date property, so both work without the tracker.
// =====================================================================
const NOTES_DIR = 'Academics/Notes';
const isOwnNote = (path) => /\.md$/i.test(path) && !Object.values(DB).some((d) => path.startsWith(d + '/')) && !(pageOf(path) in PAGES) && path !== SHARED_PATH && path !== DASHBOARD && !path.startsWith('System/Exports/') && !HQCore.isConflictCopy(path);
// Notes that link to the course, or that the course note itself links to
function notesOf(plugin, c) {
  const mc = plugin.app.metadataCache, links = mc.resolvedLinks || {}, hit = new Set(Object.keys(links[c.path] || {}));
  for (const [from, to] of Object.entries(links)) if (to[c.path]) hit.add(from);
  const out = [];
  for (const p of hit) {
    if (!isOwnNote(p)) continue; const f = fileOf(plugin, p); if (!f) continue;
    const fm = (mc.getFileCache(f) || {}).frontmatter || {}, d = HQCore.parseDate(String(fm.reviewed || '').slice(0, 10));
    out.push({ path: p, file: f, name: f.basename, reviewed: d ? HQCore.ymd(d) : null, edited: (f.stat && f.stat.mtime) || 0 });
  }
  // Not reviewed yet first, newest first; then the longest since the last review
  return out.sort((a, b) => (a.reviewed ? 1 : 0) - (b.reviewed ? 1 : 0) || (a.reviewed ? a.reviewed.localeCompare(b.reviewed) : b.edited - a.edited) || a.name.localeCompare(b.name));
}
function courseNotes(plugin, ws, c) {
  const list = notesOf(plugin, c), sec = ws.createEl('section', { cls: 'hq-ws-sec hq-notes' }), left = list.filter((n) => !n.reviewed).length, today = HQCore.parseDate(todayStr());
  head(sec, 'Notes', { note: list.length ? (left ? `${left} not reviewed` : 'all reviewed') : null });
  if (!list.length) sec.createDiv({ cls: 'hq-quiet', text: 'Lecture notes you link to this course show here, with the ones to review first.' });
  const row = (parent, n) => {
    const r = parent.createDiv({ cls: 'hq-kv-row hq-note-row' }); noteLink(plugin, r, n.name, n.path).addClass('hq-kv-k');
    const ago = n.reviewed ? Math.round((today - HQCore.parseDate(n.reviewed)) / DAY_MS) : null;
    r.createSpan({ cls: 'hq-kv-m', text: ago === null ? '' : `reviewed ${ago <= 0 ? 'today' : ago === 1 ? 'yesterday' : `${ago} days ago`}` });
    if (ago !== 0) { const b = r.createEl('button', { cls: 'hq-link-btn hq-h-link', text: 'Mark reviewed', attr: { 'aria-label': `Mark ${n.name} reviewed today` } }); b.addEventListener('click', () => markReviewed(plugin, n)); }
  };
  for (const n of list.slice(0, 6)) row(sec, n);
  if (list.length > 6) { const d = sec.createEl('details', { cls: 'hq-disclose' }); d.createEl('summary', { text: `${list.length - 6} more` }); for (const n of list.slice(6)) row(d, n); }
  const acts = sec.createDiv({ cls: 'hq-links' }), link = (t, fn) => acts.createEl('button', { cls: 'hq-link-btn', text: t }).addEventListener('click', fn);
  link('New note', () => newCourseNote(plugin, c)); link('Link a note', () => new LinkNoteModal(plugin, c, new Set(list.map((n) => n.path))).open());
}
async function setNote(plugin, path, patch, msg) {
  const f = fileOf(plugin, path); if (!f) return; const before = {};
  const put = (vals) => plugin.app.fileManager.processFrontMatter(f, (fm) => { for (const [k, v] of Object.entries(vals)) { before[k] = before[k] === undefined ? (fm[k] === undefined ? null : fm[k]) : before[k]; if (v === null) delete fm[k]; else fm[k] = v; } });
  try { await put(patch); } catch (e) { new Notice('Could not save: ' + e.message); return; }
  const was = Object.assign({}, before); toast(msg, () => put(was));
}
const markReviewed = (plugin, n) => setNote(plugin, n.path, { reviewed: todayStr() }, `Reviewed: ${n.name}`);
async function newCourseNote(plugin, c) {
  const code = c.fm.course_code || baseName(c.path);
  const f = await plugin.createRecord(`${NOTES_DIR}/${fileSafe(code)}`, `${code} ${todayStr()}`, [['course', lk(c.path, code)], ['reviewed', null]]);
  plugin.app.workspace.getLeaf(false).openFile(f);
}
class LinkNoteModal extends FuzzySuggestModal {
  constructor(plugin, c, have) { super(plugin.app); this.plugin = plugin; this.c = c; this.have = have; this.setPlaceholder(`Link a note to ${c.fm.course_code || baseName(c.path)}`); }
  getItems() { return this.plugin.app.vault.getMarkdownFiles().filter((f) => isOwnNote(f.path) && !this.have.has(f.path)).sort((a, b) => b.stat.mtime - a.stat.mtime); }
  getItemText(f) { return f.path.replace(/\.md$/, ''); }
  onChooseItem(f) {
    const code = this.c.fm.course_code || baseName(this.c.path), l = lk(this.c.path, code), now = ((this.plugin.app.metadataCache.getFileCache(f) || {}).frontmatter || {}).course;
    setNote(this.plugin, f.path, { course: blank(now) ? l : [].concat(now, l) }, `${f.basename} linked to ${code}`); // a note can belong to more than one course
  }
}
