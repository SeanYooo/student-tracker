
// =====================================================================
// Shared settings and tracker pages.
//
// Grading, currency and region live in one note in the vault, so every device
// that syncs it agrees. The last settings that worked are also kept in this
// device's plugin data. Calculated values are written into notes only while
// the shared settings are certain (state "ok"). Every other state shows a
// banner, keeps the stored grades as they are, and offers a way out:
//   new       no records and no settings yet: setup
//   unknown   records exist, but this device was never told the settings
//   missing   the note was here before and is gone (deleted, or not synced yet)
//   broken    the note cannot be read, or a value in it makes no sense
//   newer     a newer version of the plugin saved the note: this device must update, and never writes it
//   edited    the grading part was changed by hand: confirm before using it
//   clash     the note does not match the grades stored in the vault
// =====================================================================
const SHARED_PATH = 'Student Tracker settings.md';
const SHARED_BODY = `
Student Tracker keeps the settings that all your devices share in this note. Change them in **Settings → Student Tracker**, not here.

If this note is deleted or edited by mistake, your grades stay as they are. Open any tracker page and choose what to do.
`;
const shareReady = (P) => P.share.state === 'ok';
const shareHeld = (P) => ['unknown', 'missing', 'broken', 'newer', 'edited', 'clash'].includes(P.share.state);
// Nothing on this device says how grades work here, so no figure can be trusted
const shareBlind = (P) => shareHeld(P) && !P.hqData.noteSeen;
const hasRecords = (R) => Object.entries(R).some(([k, l]) => k !== 'dashboard' && l.length);
const systemRegion = () => { try { return new Intl.NumberFormat().resolvedOptions().locale; } catch (e) { return ''; } };

function yamlBlock(o) {
  const v = (x) => (x === null ? '' : typeof x === 'string' ? ' ' + JSON.stringify(x) : ' ' + String(x));
  return ['---', ...Object.entries(o).flatMap(([k, x]) => (Array.isArray(x) ? (x.length ? [`${k}:`, ...x.map((i) => `  -${v(i)}`)] : [`${k}: []`]) : [`${k}:${v(x)}`])), '---', ''].join('\n');
}
const FM_RE = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;
// Right after a cold start Obsidian is still reading notes in. Half a vault would fit any settings, so wait for all
// of it. If a note never gets read, stop waiting after 30 seconds without progress.
const unread = (P) => P.app.vault.getMarkdownFiles().filter((f) => (f.path === DASHBOARD || Object.values(DB).some((d) => f.path.startsWith(d + '/'))) && !P.app.metadataCache.getFileCache(f)).length;
async function whenIndexed(P) {
  for (let last = -1, still = 0; still < 300;) {
    const n = unread(P); if (!n) return;
    if (n === last) still++; else { still = 0; last = n; }
    await new Promise((r) => window.setTimeout(r, 100));
  }
}
async function shareRead(P) {
  const f = P.app.vault.getAbstractFileByPath(SHARED_PATH);
  if (!(f instanceof TFile)) return null;
  const text = await P.app.vault.read(f), m = FM_RE.exec(text);
  let fm = null; try { fm = m ? parseYaml(m[1]) : null; } catch (e) { fm = null; }
  return Object.assign({ text }, HQCore.settingsFromNote(fm));
}
// Use settings on this device and remember them as the last ones that worked
async function shareAdopt(P, s) {
  Object.assign(CFG, s, { onboarded: true, noteSeen: true });
  const key = HQCore.gradingKey(CFG); if (CFG.rescale && CFG.rescale !== key) CFG.rescale = null;
  FMT_CACHE.clear(); P.share = { state: 'ok', problems: [], pending: null, text: P.share.text, key };
  keepGood(P); await P.saveData(P.hqData);
}
// The last settings that worked, to go back to when a change is refused
function keepGood(P) { const s = HQCore.settingsFromNote(HQCore.noteFromSettings(CFG)).settings; if (s) P.goodSettings = deepCopy(s); }
// Settings that could not be read back are never saved. The message says what to change.
class SettingsError extends Error { constructor(problems) { super(problems.join(' ')); this.problems = problems; } }
// Write the current settings to the note. Text you added below the settings is kept.
// `approved` means a person chose these settings knowing they do not match the stored grades. So does changing
// the grading here. Only then may stored grades be replaced (CFG.rescale, kept until every note is done).
// `approved` = 'chosen' means a person picked these settings while saving was on hold, and they fit the grades.
async function shareSave(P, approved) {
  const refuse = (why) => { if (P.goodSettings) Object.assign(CFG, deepCopy(P.goodSettings)); FMT_CACHE.clear(); throw new SettingsError([why]); };
  if (P.share.state === 'newer') refuse(SHARE_TEXT.newer[1]);
  // On hold, a change made elsewhere (a Settings window left open, say) must not settle the question by accident
  if (shareHeld(P) && !approved) refuse('Saving is paused. Open Home or Settings and choose which settings are right first.');
  // A note that arrived a moment ago has not been looked at yet, so it is not written over
  const now = await shareRead(P), top = (t) => (FM_RE.exec(t || '') || [''])[0].trim();
  if (now && shareReady(P) && P.share.text && top(now.text) !== top(P.share.text)) refuse('The settings just changed on another device. Look at them, then try again.');
  if (!CFG.locale) CFG.locale = systemRegion(); // a blank region means something different on each device
  const block = yamlBlock(HQCore.noteFromSettings(CFG)), back = HQCore.settingsFromNote(parseYaml(FM_RE.exec(block)[1]));
  if (!back.settings) throw new SettingsError(back.problems);
  // A note that reads back differently would look edited by hand on every device
  if (!back.checked) throw new SettingsError(['These settings could not be written down exactly. Check the names and numbers under Grading.']);
  const f = P.app.vault.getAbstractFileByPath(SHARED_PATH);
  const put = (old) => { const t = block + (FM_RE.test(old) ? old.replace(FM_RE, '') : old); P.share.text = t; return t; };
  if (f instanceof TFile) await P.app.vault.process(f, put);
  else await P.app.vault.create(SHARED_PATH, put(SHARED_BODY));
  CFG.noteSeen = true;
  const key = HQCore.gradingKey(CFG); if (approved === true || (P.share.key && P.share.key !== key)) CFG.rescale = key;
  P.share.key = key; P.share.state = 'ok'; P.share.problems = []; P.share.pending = null; keepGood(P);
  await P.saveData(P.hqData);
}
// Decide what a note that was just read means for this device
async function shareJudge(P, got) {
  const s = P.share, hold = (state, problems) => { s.state = state; s.problems = problems || []; s.pending = got.settings; };
  s.text = got.text;
  if (!got.settings) return hold(got.newer ? 'newer' : 'broken', got.problems);
  if (!got.checked) return hold('edited');
  await whenIndexed(P);
  const fit = HQCore.gradesFit(P.collect(), got.settings.grading);
  const mine = CFG.rescale && CFG.rescale === HQCore.gradingKey(got.settings); // chosen here, and still being applied
  // The same settings this device last used, and one grade typed over by hand: not a question about settings
  const typedOver = fit.clash.length && P.goodSettings && HQCore.gradingKey(P.goodSettings) === HQCore.gradingKey(got.settings) && CFG.noteSeen && healed(P, P.collect(), got.settings.grading);
  if (fit.clash.length && !mine && !typedOver) return hold('clash', fit.clash);
  await shareAdopt(P, got.settings);
  // Saved by an older version: write it in the new form before any grade that version could not work out
  if (got.version < HQCore.NOTE_VERSION) await shareSave(P);
}
async function shareStart(P) {
  keepGood(P);
  try { await shareDecide(P); } catch (e) { console.error('Student Tracker: settings note', e); P.share.state = 'broken'; P.share.problems = e.problems || ['The note could not be opened.']; }
}
async function shareDecide(P) {
  const got = await shareRead(P);
  if (got) return shareJudge(P, got);
  await whenIndexed(P);
  const R = (P.records = P.collect()), raw = P.savedRaw;
  if (CFG.noteSeen) { P.share.state = 'missing'; return; }
  if (!hasRecords(R)) { P.share.state = 'new'; return; }
  // Upgrading from a version without the note: start it from this device's own settings, if they
  // were really set here or already explain the stored grades, and nothing contradicts them
  const fit = HQCore.gradesFit(R, CFG.grading);
  if (raw && raw.grading && !fit.clash.length && (raw.onboarded === true || fit.agree > 0)) { await shareSave(P); return; }
  P.share.state = 'unknown'; P.share.problems = raw && raw.onboarded ? fit.clash : [];
}
// The note was created, edited, synced, renamed or deleted
function shareChanged(P) {
  P.shareQ = (P.shareQ || Promise.resolve()).then(async () => {
    const got = await shareRead(P);
    if (got && got.text === P.share.text && shareReady(P)) return; // our own save
    if (got) await shareJudge(P, got); else if (P.share.state !== 'new') { P.share.state = CFG.noteSeen ? 'missing' : 'unknown'; P.share.problems = []; P.share.pending = null; P.share.text = null; }
    await P.recompute();
  }).catch((e) => { console.error('Student Tracker: settings note', e); P.share.state = 'broken'; P.share.problems = ['The note could not be opened.']; });
  return P.shareQ;
}
// A calculated grade typed over in a note is worked out again, and the person is told where to type it instead
function healed(P, R, scale) {
  const names = HQCore.handEdits(R, scale, P.cutsEdited); if (!names || !names.length) return false;
  new Notice(`${names.join(', ')}: the final grade in the note is calculated, so it was worked out again. To set a grade yourself, use Official grade in Edit course.`, 10000);
  return true;
}
// A clash can settle itself: another device changed the scale, and its new grades have now synced too
// Stored grades that do not fit the settings in use were worked out somewhere else, such as on a device whose new
// settings have not arrived yet. Hold, and keep the settings in use ready in case the grades come back.
function shareGuard(P) {
  if (CFG.rescale) return;
  const fit = HQCore.gradesFit(P.records, CFG.grading, P.cutsEdited); if (!fit.clash.length || healed(P, P.records, CFG.grading)) return;
  Object.assign(P.share, { state: 'clash', problems: fit.clash, pending: HQCore.settingsFromNote(HQCore.noteFromSettings(CFG)).settings });
}
async function shareRecheck(P) {
  if (P.share.pending && !HQCore.gradesFit(P.records, P.share.pending.grading).clash.length) { await shareAdopt(P, P.share.pending); }
}

const SHARE_TEXT = {
  unknown: ['This device does not know your grading settings yet', 'Your grades are safe and nothing has been changed. If you use Student Tracker on another device, update it there, open it once, and let your vault sync. Otherwise choose your settings here.'],
  missing: ['The settings note is missing', 'Your grades are safe. If your vault is still syncing, wait a moment. If the note was deleted, put it back.'],
  broken: ['The settings note cannot be read', 'Your grades are safe and stay as they are until this is fixed.'],
  newer: ['Update Student Tracker on this device', 'Another device saved the settings with a newer version. Your grades are safe and stay as they are here until you update.'],
  edited: ['The grading settings were edited by hand', 'Your grades have not been recalculated. Was this change on purpose?'],
  clash: ['Your settings do not match your stored grades', 'Two devices may have used different settings, or a course lost its grade minimums. Nothing has been changed. Choose which settings are right. Grades that do not fit them will be worked out again or left blank.'],
};
// Records were added before setup was done, and no grade is stored yet: this is a new student, not a second device
const setupSkipped = (P) => P.share.state === 'unknown' && !CFG.onboarded && !P.records.courses.some((c) => !blank(c.fm.final_grade) || !blank(c.fm.calc_grade));
function shareBanner(el, P, after) {
  const s = P.share, fresh = setupSkipped(P), t = fresh ? ['Finish setup to see your courses', 'Say how your school grades, so your grades can be worked out. What you have added is saved.'] : SHARE_TEXT[s.state]; if (!t) return;
  const b = el.createDiv({ cls: 'hq-hold', attr: { role: 'alert' } });
  b.createEl('strong', { text: t[0] }); b.createEl('p', { text: t[1] });
  if (s.state === 'newer') return; // nothing here may write the note
  if (s.problems.length) b.createEl('p', { cls: 'hq-hold-why', text: s.state === 'broken' ? s.problems.slice(0, 3).join(' ') : `Grades that do not match: ${s.problems.slice(0, 5).join(', ')}${s.problems.length > 5 ? ` and ${s.problems.length - 5} more` : ''}.` });
  const bar = b.createDiv({ cls: 'hq-hold-acts' });
  const btn = (text, run, main) => { const x = bar.createEl('button', { cls: main ? 'mod-cta' : '', text }); x.addEventListener('click', async () => { x.disabled = true; try { await run(); } catch (e) { console.error(e); new Notice(e.problems ? `Not saved. ${e.message}` : 'Could not save the settings note'); } x.disabled = false; if (after) after(); }); };
  const known = CFG.noteSeen || CFG.onboarded;
  // Grades are only replaced from a banner that has already said they do not match
  const told = s.state === 'clash' || (s.state === 'unknown' && s.problems.length > 0);
  // Only the settings that were picked stay in line. Declined ones must not come back by themselves later.
  const fits = (x) => { const fit = HQCore.gradesFit(P.collect(), x.grading); if (told || !fit.clash.length) return true; Object.assign(s, { state: 'clash', problems: fit.clash, pending: x === CFG ? deepCopy(P.goodSettings) : x }); rerender(P); return false; };
  const other = s.pending && !(s.state === 'clash' && HQCore.gradingKey(s.pending) === HQCore.gradingKey(CFG)); // the note says something else
  if (other) btn(s.state === 'edited' ? 'Use the edited settings' : 'Use the settings in the note', async () => { if (!fits(s.pending)) return; await shareAdopt(P, s.pending); await P.saveSettings(told ? true : 'chosen'); }, !known);
  if (known) btn(s.state === 'missing' ? 'Put it back' : s.state === 'unknown' ? 'Use this device’s settings' : 'Keep the last working settings', async () => { if (fits(CFG)) await P.saveSettings(told ? true : 'chosen'); }, true);
  if (!known || ['unknown', 'broken'].includes(s.state) || (s.state === 'clash' && !other)) btn(fresh ? 'Finish setup' : 'Choose settings', async () => new SetupModal(P).open(), !known && !s.pending);
}

// ---------- pages ----------
// PAGES is filled in by build.sh from vault/: the notes and tables that make up the tracker's screens.
// If your vault already has a different note at one of these paths, ours goes in this folder instead.
const ALT_ROOT = 'Student Tracker/';
const pageOf = (path) => (path.startsWith(ALT_ROOT) && path.slice(ALT_ROOT.length) in PAGES ? path.slice(ALT_ROOT.length) : path);
function pagePath(P, path) { return path in PAGES && P.app.vault.getAbstractFileByPath(ALT_ROOT + path) ? ALT_ROOT + path : path; }
// Is the note at a page's path our page, or a note of yours that happens to have the same name?
async function isOurPage(P, page) {
  const f = P.app.vault.getAbstractFileByPath(pagePath(P, page)); if (!f) return false;
  if (f.path !== page || !page.endsWith('.md') || page === DASHBOARD) return true; // tables and the month setting are only ever ours
  const css = [].concat(((P.app.metadataCache.getFileCache(f) || {}).frontmatter || {}).cssclasses || []);
  return css.includes('hq-page') || /```tracker/.test(f instanceof TFile ? await P.app.vault.cachedRead(f) : '');
}
async function openPath(P, path, newTab) {
  if (path === 'Finance/Transactions.md') { const st = P.txnState; if (st && st.fresh) st.fresh = false; else if (st && st.drill) { P.txnState = null; window.setTimeout(() => rerender(P), 0); } }
  // Obsidian would create a blank note for a missing page; offer the real one instead
  if (path in PAGES && !(await isOurPage(P, path))) { await offerPages(P, true, path); return; }
  await P.app.workspace.openLinkText(pagePath(P, path), '', !!newTab);
}
const missingPages = (P) => Object.keys(PAGES).filter((p) => !P.app.vault.getAbstractFileByPath(pagePath(P, p)));
// What would be created, and where. A path already used by another note is never written to.
async function planPages(P) {
  const out = [];
  for (const p of Object.keys(PAGES)) {
    if (await isOurPage(P, p)) continue;
    const taken = !!P.app.vault.getAbstractFileByPath(p);
    out.push({ page: p, path: taken ? ALT_ROOT + p : p, taken });
  }
  return out;
}
async function createPages(P, plan) {
  let n = 0;
  for (const x of plan) {
    if (P.app.vault.getAbstractFileByPath(x.path)) continue;
    let folder = '';
    for (const part of x.path.split('/').slice(0, -1)) { folder = folder ? `${folder}/${part}` : part; if (!P.app.vault.getAbstractFileByPath(folder)) await P.app.vault.createFolder(folder); }
    await P.app.vault.create(x.path, PAGES[x.page]); n++;
  }
  return n;
}
async function offerPages(P, asked, then) {
  const plan = await planPages(P);
  if (!plan.length) { if (then) P.open(then); else if (asked) new Notice('Every tracker page is already in this vault.'); return; }
  const taken = plan.filter((x) => x.taken).length;
  new ConfirmModal(P, {
    title: plan.length === 1 ? 'Create 1 tracker page?' : `Create ${plan.length} tracker pages?`, confirm: plan.length === 1 ? 'Create page' : 'Create pages',
    body: ['These notes are the tracker’s screens. Nothing you already have is changed or replaced.', ...(taken ? [taken === 1 ? 'You already have a note with one of these names, so ours goes in the "Student Tracker" folder.' : `You already have notes with ${taken} of these names, so ours go in the "Student Tracker" folder.`] : [])],
    list: plan.map((x) => x.path), note: 'You can delete them any time',
    run: async () => { const n = await createPages(P, plan); new Notice(n === 1 ? 'Created 1 page' : `Created ${n} pages`); P.open(then || 'Home.md'); },
  }).open();
}
