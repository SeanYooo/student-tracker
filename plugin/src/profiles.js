// =====================================================================
// School profiles: how a school grades, as text a classmate can paste.
//
// The ones below come from pages the schools publish (see `source`). To add
// one, use "Copy my school's setup" in Settings, link where the grades are
// published, and leave out anything the page does not say: a blank minimum
// is safe, a guessed one is not. test_ui.js reads every profile here.
// =====================================================================
const profileOf = (school, grading, terms) => ({ format: HQCore.PROFILE_FORMAT, version: 1, school, grading, retakes: 'all', terms });
const steps = (list) => list.map((l) => ({ label: l, points: Number(l) }));
const SCHOOL_PROFILES = [
  {
    id: 'up-diliman', label: 'University of the Philippines Diliman', source: 'https://our.upd.edu.ph/files/acadinfo/GRADES.pdf',
    note: '1.00 to 5.00, with 4.00 as conditional and INC as not graded yet. Percent minimums are left blank because each course sets its own.',
    profile: profileOf('UP Diliman', {
      kind: 'letter', averageName: 'GWA', higherIsBetter: false, decimals: 2,
      scale: steps(['1.00', '1.25', '1.50', '1.75', '2.00', '2.25', '2.50', '2.75', '3.00', '5.00']),
      dropped: ['W', 'DRP'], marks: ['4.00 conditional', 'INC pending', 'P credit', 'F no credit', 'S credit', 'U no credit'], honors: [],
    }, { structure: 'semesters', periods: TERM_PRESETS.semesters.periods, name: '{period} {year}', yearSpans: true }),
  },
  {
    id: 'ateneo', label: 'Ateneo de Manila University (college)', source: 'https://www.ateneo.edu/sites/default/files/2024-08/Ateneo%20de%20Manila%20College%20Student%20Handbook%202024%20Vol%201%2022082024.pdf',
    note: 'A to F by QPI, with no D+. A W counts as 0 and a WP is left out. For a W, type it as the official grade and do not set the course to Withdrawn, which leaves it out. NSTP is not part of the QPI, so give it 0 units to leave it out. Percent minimums are left blank, so add them from each syllabus. Check the term names against your calendar.',
    profile: profileOf('Ateneo de Manila', {
      kind: 'letter', averageName: 'QPI', higherIsBetter: true, decimals: 2,
      scale: [['A', 4], ['B+', 3.5], ['B', 3], ['C+', 2.5], ['C', 2], ['D', 1], ['F', 0]].map(([label, points]) => ({ label, points })),
      dropped: ['WP'], marks: ['W conditional 0'], honors: [],
    }, { structure: 'custom', periods: ['First Semester', 'Second Semester', 'Intersession'], name: '{period} {year}', yearSpans: true }),
  },
  {
    id: 'ust', label: 'University of Santo Tomas (undergraduate)', source: 'https://www.ust.edu.ph/wp-content/uploads/2026/08/UST-Student-Handbook-Revised-2026.pdf',
    note: '1.00 to 5.00, with the usual percent minimums from page 52 of the 2026 handbook. INC is not graded yet. FA, WP and WF are not set, so they are left out of your average until you add them in Settings. Check the average and term names too. The Graduate School and Graduate School of Law use another scale.',
    profile: profileOf('UST', {
      kind: 'letter', averageName: 'GWA', higherIsBetter: false, decimals: 2,
      scale: [['1.00', 96], ['1.25', 94], ['1.50', 92], ['1.75', 89], ['2.00', 87], ['2.25', 84], ['2.50', 82], ['2.75', 79], ['3.00', 75], ['5.00']].map(([label, min]) => Object.assign({ label, points: Number(label) }, min ? { min } : {})),
      dropped: [], marks: ['INC pending'], honors: [],
    }, { structure: 'custom', periods: ['First Term', 'Second Term', 'Special Term'], name: '{period} {year}', yearSpans: true }),
  },
  {
    id: 'uk-honours', label: 'United Kingdom, honours degree (first, 2:1, 2:2, third)', source: 'https://www.ucl.ac.uk/study/current-students/certificates-and-results/uk-honours-degree-system-undergraduates',
    note: 'Percentage marks with 40 to pass, and degree classes at 70, 60, 50 and 40. Universities weigh years differently, so treat the class as a guide.',
    profile: profileOf('', {
      kind: 'percentage', averageName: 'Average', decimals: 1, passMark: 40, dropped: ['W'], marks: [],
      honors: [['First', 70], ['Upper second (2:1)', 60], ['Lower second (2:2)', 50], ['Third', 40]].map(([name, threshold]) => ({ name, threshold, scope: 'degree' })),
    }, { structure: 'trimesters', periods: TERM_PRESETS.trimesters.periods, name: '{period} {year}', yearSpans: true }),
  },
  {
    id: 'germany', label: 'Germany (1.0 to 5.0)', source: 'https://www.bcp.fu-berlin.de/studium-lehre/verwaltung/pruefungsausschuesse/chemie_beschluesse/pruefungen/notenskala.html',
    note: '1.0 is best and 4.0 passes. Percent minimums are left blank because they differ by exam.',
    profile: profileOf('', {
      kind: 'letter', averageName: 'Average', higherIsBetter: false, decimals: 1,
      scale: steps(['1.0', '1.3', '1.7', '2.0', '2.3', '2.7', '3.0', '3.3', '3.7', '4.0', '5.0']), dropped: ['W'], marks: [], honors: [],
    }, { structure: 'custom', periods: ['Winter Semester', 'Summer Semester'], name: '{period} {year}', yearSpans: true }),
  },
];
const profileText = (p) => JSON.stringify(p, null, 2);

// A box to pick or paste a profile, with what it would change. `on` gets { settings } or null as the text changes.
function profilePicker(parent, on, start = '') {
  const v = { text: start }, box = parent.createDiv({ cls: 'hq-profile' });
  const pick = new Setting(box).setName('School').addDropdown((d) => { d.addOption('', 'Paste one instead'); for (const p of SCHOOL_PROFILES) d.addOption(p.id, p.label); d.setValue('').onChange((id) => { const p = SCHOOL_PROFILES.find((x) => x.id === id); v.text = p ? profileText(p.profile) : ''; ta.value = v.text; pick.setDesc(p ? createFragment((f) => { f.appendText(p.note + ' '); f.createEl('a', { text: 'Source', href: p.source }); }) : ''); ta.toggleClass('hq-gone', !!p); show(); }); });
  const ta = box.createEl('textarea', { cls: 'hq-paste', attr: { rows: '5', placeholder: 'Paste the school setup a classmate copied from their Settings', 'aria-label': 'School setup to paste' } });
  const out = box.createDiv({ cls: 'hq-form-hint', attr: { role: 'status' } });
  const show = () => {
    if (!v.text.trim()) { out.setText(''); on(null, []); return; }
    const got = HQCore.settingsFromProfile(v.text, CFG); out.empty();
    if (!got.settings) { out.createDiv({ cls: 'hq-warn-text', text: got.problems.slice(0, 3).join(' ') }); on(null, got.problems); return; }
    const s = got.settings, g = s.grading;
    out.createDiv({ text: [g.kind === 'percentage' ? `Percentage${g.passMark === null ? '' : `, ${g.passMark} to pass`}` : `${g.scale.length} grades, ${g.scale[0].label} (best) to ${g.scale[g.scale.length - 1].label}`, `average called ${g.averageName}`, (g.honors || []).length ? plural(g.honors.length, 'honors line') : null].filter(Boolean).join('; ') + '.' });
    out.createDiv({ text: `Terms: ${s.termPeriods.join(', ')}.` });
    on(got, []);
  };
  ta.addEventListener('input', () => { v.text = ta.value; show(); });
  return box;
}

// Bring a school's setup in. Nothing changes until the last button, and the old setup is saved first.
class ProfileModal extends Modal {
  constructor(plugin, after) { super(plugin.app); this.plugin = plugin; this.after = after; this.got = null; }
  onOpen() {
    const c = this.contentEl; modalBase(this, 'Use a school setup');
    c.createDiv({ cls: 'hq-form-hint', text: 'A school setup holds a grading scale, honors lines and term names. It never holds courses, grades or money.' });
    profilePicker(c, (got) => { this.got = got; this.effect(); });
    this.fx = c.createDiv({ cls: 'hq-form-hint' });
    formFoot(this, c, 'Use this setup');
  }
  onClose() { this.contentEl.empty(); }
  effect() {
    this.fx.empty(); if (!this.got) return;
    const R = this.plugin.collect(), g = this.got.settings.grading, lost = HQCore.gradesLost(R, g), own = R.courses.filter((c) => HQCore.cutoffProblems(c.fm.cutoffs, g).length);
    this.fx.createDiv({ text: R.courses.length ? `Recalculates ${plural(R.courses.length, 'course')}. Scores and official grades you typed stay as they are.` : 'You have no courses yet, so nothing is recalculated.' });
    if (lost.length) this.fx.createDiv({ cls: 'hq-warn-text', text: `Not on this scale, so ${lost.length === 1 ? 'it stops' : 'they stop'} counting: ${lost.slice(0, 5).map((x) => `${x.name} (${x.grade})`).join(', ')}${lost.length > 5 ? ` and ${lost.length - 5} more` : ''}.` });
    if ((CFG.degree || {}).priorAverage !== undefined && !HQCore.sameMeasure(CFG.grading, g)) this.fx.createDiv({ cls: 'hq-warn-text', text: `Your earlier ${avgName()} of ${CFG.degree.priorAverage} is on the old scale, so it is cleared. Type it again on Progress.` });
    if (own.length) this.fx.createDiv({ cls: 'hq-warn-text', text: `Grade minimums that will need retyping: ${own.slice(0, 5).map((c) => c.fm.course_code || baseName(c.path)).join(', ')}${own.length > 5 ? ` and ${own.length - 5} more` : ''}.` });
  }
  save() { return guardedSave(this); }
  async _save() {
    const P = this.plugin;
    if (!this.got) { this.msg.setText('Pick a school or paste a setup first.'); return; }
    if (shareHeld(P)) { this.msg.setText('Your settings need a decision first. Open Home to see it.'); return; }
    let kept = null; if (P.records.courses.length) kept = await saveProfileFile(P);
    const was = CFG.grading; Object.assign(CFG, deepCopy(this.got.settings)); dropOldAverage(was);
    await P.saveSettings(true);
    new Notice(`School setup changed.${kept ? ` Your old one is in ${kept}.` : ''}`, 8000); this.close(); if (this.after) this.after();
  }
}
async function saveProfileFile(P) {
  const dir = 'System/Exports'; let folder = '';
  for (const part of dir.split('/')) { folder = folder ? `${folder}/${part}` : part; if (!P.app.vault.getAbstractFileByPath(folder)) await P.app.vault.createFolder(folder); }
  const base = `${dir}/School setup ${todayStr()}`; let p = `${base}.md`, i = 2;
  while (P.app.vault.getAbstractFileByPath(p)) p = `${base} (${i++}).md`;
  await P.app.vault.create(p, `To use this setup again: Settings, Launo Grade Tracker, Use a school setup, and paste the text below.\n\n\`\`\`json\n${profileText(HQCore.profileFromSettings(CFG))}\n\`\`\`\n`);
  return p;
}
async function copyProfile(P) {
  const text = profileText(HQCore.profileFromSettings(CFG));
  try { await navigator.clipboard.writeText(text); new Notice('Copied. A classmate can paste it in Settings, Use a school setup. It holds no courses, grades or money.', 6000); }
  catch (e) { new Notice(`Saved to ${await saveProfileFile(P)}`, 6000); }
}
