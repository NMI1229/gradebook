import {
  createAssessment, createCategory, createCourse, createSemester, DEFAULT_GPA_SCALE, GPA_SCALES,
  getCourseGrade, getCumulativeStats, getScaleLetters, getSemesterStats, MARKS_TOTAL, PERCENT_TOLERANCE,
} from './grading.js';
import { icon } from './icons.js';
import { exampleSemesters, standardParts } from './demo.js';
import { convertCourseToMarks } from './marks-storage.js';
import { parseWorkspace, sameRecords, serializeBackup } from './workspace.js';

const STORAGE_KEY = 'gradebook-semesters-v1';
const UNREADABLE_KEY = `${STORAGE_KEY}-unreadable`;
const app = document.querySelector('#app');
const editor = document.querySelector('#editor');
const toast = document.querySelector('#toast');

const methods = {
  marks: 'Marks out of 100',
  points: 'Total points',
  weighted: 'Weighted categories',
  letter: 'Final letter grade',
};

const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);
const formatNumber = (value, digits = 1) => Number(value).toLocaleString('en', { maximumFractionDigits: digits });
const formatGpa = (value) => value == null ? '—' : Number(value).toFixed(2);
const formatPercent = (value) => `${formatNumber(value, 2)}%`;
const plural = (count, noun) => `${formatNumber(count)} ${noun}${count === 1 ? '' : 's'}`;

let storageAvailable = true;
let unreadableCopy = null;
let ownWorkspace = loadWorkspace();
let demoWorkspace = null;
const scoreEditStart = new WeakMap();
let dialogState = null;
let returnFocus = null;
let toastTimer;

function loadWorkspace() {
  let saved = null;
  try {
    saved = localStorage.getItem(STORAGE_KEY);
    unreadableCopy = localStorage.getItem(UNREADABLE_KEY);
  } catch {
    storageAvailable = false;
  }

  if (saved) {
    try {
      return parseWorkspace(saved);
    } catch {
      keepUnreadableCopy(saved);
    }
  }

  const semester = createSemester('Semester 1');
  return { semesters: [semester], activeId: semester.id, scale: DEFAULT_GPA_SCALE, marksUpgrade: 1 };
}

/** Sets data the app can't read aside, because the next save replaces it. */
function keepUnreadableCopy(saved) {
  unreadableCopy = saved;
  try {
    localStorage.setItem(UNREADABLE_KEY, saved);
  } catch {
    storageAvailable = false;
  }
}

function deleteUnreadableCopy() {
  unreadableCopy = null;
  try {
    localStorage.removeItem(UNREADABLE_KEY);
  } catch {
    storageAvailable = false;
  }
}

/** Takes in edits from another tab, so saving here doesn't undo them. */
function syncFromStorage() {
  let incoming;
  try {
    incoming = parseWorkspace(localStorage.getItem(STORAGE_KEY));
  } catch {
    return;
  }
  if (sameRecords(incoming, ownWorkspace)) return;

  const { activeId } = ownWorkspace;
  if (incoming.semesters.some(({ id }) => id === activeId)) incoming.activeId = activeId;
  ownWorkspace = incoming;
  if (demoWorkspace) return;
  if (editor.open) editor.close();
  render();
  notify('Updated from another tab');
}

function save() {
  if (demoWorkspace) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ownWorkspace));
    storageAvailable = true;
  } catch {
    storageAvailable = false;
  }
  refreshStorageStatus();
}

function refreshStorageStatus() {
  const status = document.querySelector('#storage-label');
  if (status) {
    status.textContent = storageLabel();
    status.closest('.sidebar-footer').classList.toggle('storage-unavailable', !storageAvailable);
  }
}

function workspace() {
  return demoWorkspace ?? ownWorkspace;
}

function activeSemester() {
  const { semesters, activeId } = workspace();
  return semesters.find(({ id }) => id === activeId) ?? semesters[0];
}

function storageLabel() {
  if (demoWorkspace) return 'Example data';
  return storageAvailable ? 'Saved on this device' : 'Browser storage unavailable';
}

function scaleName(scale) {
  return scale === '5.0' ? 'KSU · 5.0 scale' : '4.0 scale';
}

function progressLabel({ gpa, gradedCount, completeCount, projectedMarksCount }) {
  if (gpa == null) return 'No graded credits yet';
  if (projectedMarksCount) return 'Includes best-case grades';
  return completeCount < gradedCount ? 'Estimate from grades entered' : `${plural(completeCount, 'final grade')} included`;
}

function actionButton(action, label, glyph, className = 'icon-button') {
  return `<button type="button" class="${className}" data-action="${action}" aria-label="${label}" title="${label}">${icon(glyph)}</button>`;
}

function semesterLink(semester, activeId, scale) {
  const active = semester.id === activeId;
  return `<button type="button" class="semester-link${active ? ' is-active' : ''}" data-action="select-semester" data-id="${escape(semester.id)}" ${active ? 'aria-current="true"' : ''}>
    <strong>${escape(semester.name)}</strong><small>${plural(semester.courses.length, 'subject')}</small>
    <span class="semester-gpa">${semesterGpa(semester, scale)}</span>
  </button>`;
}

function semesterGpa(semester, scale) {
  const { gpa } = getSemesterStats(semester, scale);
  return gpa == null ? '' : `<span class="sr-only">GPA </span>${formatGpa(gpa)}`;
}

function sidebar(semesters, semester, scale) {
  const activeId = semester?.id;
  return `<aside class="sidebar" aria-label="Gradebook">
    <div class="brand">${icon('logo')} Gradebook</div>
    <div class="sidebar-section">
      ${semesters.length ? `<div class="semester-picker">
        <label for="semester-select" class="sr-only">Semester</label>
        <select class="semester-select" id="semester-select">${semesters.map(({ id, name }) => option(id, name, activeId)).join('')}</select>
      </div>` : ''}
      <nav class="semester-nav" aria-label="Semesters">${semesters.map((semester) => semesterLink(semester, activeId, scale)).join('')}</nav>
      <button type="button" class="new-semester" data-action="new-semester">${icon('plus')} New semester</button>
    </div>
    <div class="sidebar-footer${!storageAvailable && !demoWorkspace ? ' storage-unavailable' : ''}">
      <button type="button" class="settings-button" data-action="settings">${icon('settings')} <span>Settings <small>${scaleName(scale)}</small></span></button>
      <p class="storage-status" role="status"><span id="storage-label">${storageLabel()}</span></p>
    </div>
  </aside>`;
}

function stat(label, value, unit, note) {
  return `<div class="stat">
    <h2 class="stat-label">${label}</h2>
    <p class="stat-value">${value === '—' ? '<span class="stat-empty">—</span>' : value}${unit ? `<span class="stat-unit"> ${unit}</span>` : ''}</p>
    <p class="stat-note">${note}</p>
  </div>`;
}

function gradeState({ graded, complete, letter }) {
  if (!graded) return 'pending';
  if (['F', 'DN'].includes(letter)) return 'failing';
  return complete ? 'final' : 'open';
}

function gradeColumn(course, scale) {
  const grade = getCourseGrade(course, scale);
  const credits = Number(course.credits);
  const height = grade.graded ? 100 * (grade.points / GPA_SCALES[scale].max) : 0;
  const summary = `${course.name}: ${grade.graded ? `${grade.letter}, ${gradeStatus(course, grade)}` : gradeStatus(course, grade)}, ${plural(credits, 'credit')}`;
  return `<li class="grade-column" style="flex-grow:${credits}">
    <button type="button" class="grade-column-button" data-action="jump-to-subject" data-id="${escape(course.id)}" aria-label="${escape(summary)}" title="${escape(summary)}">
      <span class="grade-column-track"><span class="grade-column-fill" data-state="${gradeState(grade)}" style="height:${height}%">${grade.graded ? escape(grade.letter) : '—'}</span></span>
      <span class="grade-column-name" dir="auto">${escape(course.name)}</span>
    </button>
  </li>`;
}

/** Each column's area is credits × grade points, so the chart shows what the GPA averages. */
function gradeChart(courses, scale) {
  const counted = courses.filter(({ credits }) => Number(credits) > 0);
  if (!counted.length) return '';
  return `<div class="grade-chart">
    <h2 class="stat-label">How your GPA adds up</h2>
    <ul class="grade-columns">${counted.map((course) => gradeColumn(course, scale)).join('')}</ul>
    <p class="stat-note">Wider means more credits. Taller means more GPA points.</p>
  </div>`;
}

function statsMarkup(semester, scale) {
  const term = getSemesterStats(semester, scale);
  const cumulative = getCumulativeStats(workspace().semesters, scale);
  const unit = `/ ${GPA_SCALES[scale].max.toFixed(1)}`;
  return `<div class="figures">
    ${stat('Semester GPA', formatGpa(term.gpa), unit, progressLabel(term))}
    ${stat('Cumulative GPA', formatGpa(cumulative.gpa), unit, progressLabel(cumulative))}
    ${stat('Semester credits', formatNumber(term.totalCredits), '', `${formatNumber(term.gradedCredits)} counted in GPA`)}
  </div>
  ${gradeChart(semester.courses, scale)}`;
}

function marksBreakdown({ earnedMarks, lostMarks, remainingMarks }) {
  const shares = [['earned', earnedMarks, 'earned'], ['lost', lostMarks, 'lost'], ['open', remainingMarks, 'left']]
    .filter(([, marks]) => marks > 0);
  return `<div class="marks-bar" aria-hidden="true">${shares.map(([kind, marks]) => `<span data-kind="${kind}" style="flex-grow:${marks}"></span>`).join('')}</div>
    <ul class="marks-legend">${shares.map(([kind, marks, label]) => `<li data-kind="${kind}"><strong>${formatNumber(marks, 2)}</strong> ${label}</li>`).join('')}</ul>`;
}

function gradeStatus(course, grade) {
  if (!grade.graded) return 'Awaiting grades';
  if (course.method === 'marks' && !grade.complete) return 'Best possible grade';
  return `${grade.complete ? 'Final' : 'In progress'} · ${grade.points.toFixed(2)} GPA points`;
}

function subjectGrade(course, grade) {
  const score = course.method === 'marks' ? `${formatNumber(grade.percent, 2)} <span class="grade-total">/ 100</span>` : formatPercent(grade.percent);
  return `<span class="grade-letter" data-state="${gradeState(grade)}">${grade.graded ? escape(grade.letter) : '<span aria-hidden="true">—</span>'}</span>
    ${course.method === 'letter' ? '' : `<div class="grade-detail">
      <p class="grade-line">${grade.graded ? `<strong class="grade-percent">${score}</strong> ` : ''}<span class="grade-status">${gradeStatus(course, grade)}</span></p>
      ${course.method === 'marks' && grade.graded ? marksBreakdown(grade) : ''}
    </div>`}`;
}

function categoryStatus(category, grade, weighted) {
  const weight = weighted ? `${formatPercent(category.weight)} of grade` : 'Total points';
  return [weight, grade?.percent == null ? 'Awaiting scores' : formatPercent(grade.percent)].join(' · ');
}

function scoreTile(course, category, assessment) {
  const id = escape(assessment.id);
  const name = escape(assessment.name);
  const unit = course.method === 'marks' ? 'marks' : 'points';
  const possible = formatNumber(assessment.possible, 2);
  return `<div class="score-tile" data-category="${escape(category.id)}">
    <label class="score-name" for="score-${id}"><bdi>${name}</bdi><span class="sr-only">, ${unit} earned</span></label>
    <div class="score-fields">
      <input id="score-${id}" class="score-input" type="number" enterkeyhint="next" min="0" max="${escape(assessment.possible)}" step="any" inputmode="decimal" placeholder="—" value="${escape(assessment.earned)}" data-course-id="${escape(course.id)}" data-category-id="${escape(category.id)}" data-assessment-id="${id}" aria-describedby="possible-${id}" aria-errormessage="error-${id}">
      <span class="score-possible" id="possible-${id}"><span aria-hidden="true">/</span> ${possible} <span class="sr-only">${unit} possible</span></span>
    </div>
    <progress class="score-progress" max="${escape(assessment.possible)}" value="${escape(assessment.earned || 0)}" aria-hidden="true"></progress>
    ${actionButton('edit-assessment', `Edit ${name}`, 'edit', 'icon-button score-edit')}
    <span id="error-${id}" class="score-error" hidden>Use 0–${possible}. Last score kept.</span>
  </div>`;
}

function quickAdd(kind, fields, open, label = kind) {
  return `<details class="quick-add ${kind}-add" ${open ? 'open' : ''}>
    <summary class="quick-add-toggle">${icon('plus')} Add ${label}</summary>
    <form class="quick-form ${kind}-form">
      ${fields}
      <button type="submit" class="button button-primary button-small">Add</button>
      <p class="field-error" role="alert" hidden></p>
    </form>
  </details>`;
}

function assessmentForm(open, marks = false) {
  return quickAdd('assessment', `
    <label class="field"><span>${marks ? 'Part name' : 'Assessment'}</span><input name="name" type="text" maxlength="80" placeholder="${marks ? 'e.g. Mid exam' : 'e.g. Quiz 1'}" required></label>
    <label class="field"><span>${marks ? 'Max marks' : 'Max points'}</span><input name="possible" type="number" min="0.01" max="${marks ? '100' : '1000000'}" step="any" inputmode="decimal" ${marks ? 'placeholder="e.g. 25"' : 'value="100"'} required></label>
    <label class="field"><span>Score <span class="sr-only">(optional)</span></span><input name="earned" type="number" min="0" step="any" inputmode="decimal" placeholder="—"></label>
  `, open, marks ? 'part' : 'assessment');
}

function categoryForm(open) {
  return quickAdd('category', `
    <label class="field"><span>Category</span><input name="name" type="text" maxlength="80" placeholder="e.g. Exams" required></label>
    <label class="field"><span>Weight (%)</span><input name="weight" type="number" min="0" max="100" step="any" inputmode="decimal" placeholder="e.g. 40" required></label>
  `, open);
}

function categoryCard(course, category, grade, open = !category.assessments.length) {
  const weighted = course.method === 'weighted';
  return `<div class="category-card" data-category="${escape(category.id)}" id="category-${escape(course.id)}-${escape(category.id)}">
    <div class="category-header">
      <h4>${escape(category.name)}</h4><p class="category-total">${categoryStatus(category, grade, weighted)}</p>
      ${weighted ? actionButton('edit-category', `Edit ${escape(category.name)}`, 'edit', 'icon-button small-icon') : ''}
    </div>
    <div class="score-grid">
      <div class="assessment-list">${category.assessments.map((item) => scoreTile(course, category, item)).join('')}</div>
      ${assessmentForm(open)}
    </div>
  </div>`;
}

function weightNote(course, grade) {
  if (course.method !== 'weighted' || !course.categories.length || Math.abs(100 - grade.weightTotal) < 0.000001) return '';
  return `Category weights total ${formatPercent(grade.weightTotal)}. Set them to 100% to finalize the grade.`;
}

function letterStatus(course, grade) {
  if (grade.graded) return `${Number(grade.points).toFixed(2)} GPA points`;
  if (course.letter) return `${course.letter} is unavailable on this GPA scale.`;
  return '';
}

function manualGrade(course, grade, scale) {
  const letter = grade.letter;
  const labelId = `letter-${escape(course.id)}`;
  const invalidOption = course.letter && !letter ? '<option disabled selected data-unavailable>Unavailable on this scale</option>' : '';
  return `<div class="category-card manual-grade">
    <div class="manual-grade-copy"><h4 id="${labelId}">Final letter grade</h4><p class="manual-grade-status">${escape(letterStatus(course, grade))}</p></div>
    <select class="direct-letter-select" aria-labelledby="${labelId} subject-${escape(course.id)}">
      ${invalidOption}
      ${option('', 'Select grade', letter || course.letter ? null : '')}
      ${getScaleLetters(scale).map(({ letter: value }) => option(value, value, letter)).join('')}
    </select>
  </div>`;
}

function allocationStatus(allocated) {
  if (allocated > MARKS_TOTAL + PERCENT_TOLERANCE) return 'over';
  return Math.abs(allocated - MARKS_TOTAL) <= PERCENT_TOLERANCE ? 'complete' : 'pending';
}

function allocationNote(allocated) {
  const status = allocationStatus(allocated);
  if (status === 'over') return `Reduce the part maximums by ${plural(allocated - MARKS_TOTAL, 'mark')} to fit 100.`;
  if (status === 'complete') return '';
  return allocated > 0 ? `${plural(MARKS_TOTAL - allocated, 'mark')} left to allocate.` : 'Add the parts that make up your 100 marks.';
}

function marksPanel(course, grade) {
  const tiles = course.categories.flatMap((category) => category.assessments.map((part) => scoreTile(course, category, part)));
  return `<div class="marks-panel">
    <h4 class="sr-only">Parts and marks</h4>
    <p class="marks-note" data-status="${allocationStatus(grade.allocatedMarks)}">${allocationNote(grade.allocatedMarks)}</p>
    <div class="score-grid">
      <div class="marks-list">${tiles.join('')}</div>
      ${assessmentForm(!tiles.length, true)}
    </div>
    <button type="button" class="button button-secondary button-small use-standard-parts" data-action="use-standard-parts" ${tiles.length ? 'hidden' : ''}>Use standard parts</button>
  </div>`;
}

function subjectDetails(course, grade, scale) {
  if (course.method === 'letter') return `<div class="subject-detail">${manualGrade(course, grade, scale)}</div>`;
  if (course.method === 'marks') return `<div class="subject-detail">${marksPanel(course, grade)}</div>`;

  const groups = course.categories.length || course.method === 'weighted'
    ? course.categories
    : [{ id: '', name: 'Assessments', weight: 100, assessments: [] }];
  return `<div class="subject-detail">
    <div class="category-list">${groups.map((category) => categoryCard(course, category, grade.categories.find(({ id }) => id === category.id))).join('')}</div>
    ${course.method === 'weighted' ? categoryForm(!course.categories.length) : ''}
    <p class="weight-note">${weightNote(course, grade)}</p>
  </div>`;
}

function subjectCard(course, scale) {
  const grade = getCourseGrade(course, scale);
  const id = escape(course.id);
  return `<article class="subject-card" data-course="${id}" data-method="${escape(course.method)}">
    <header class="subject-row">
      <div class="subject-main"><h3 class="subject-name" id="subject-${id}" tabindex="-1" dir="auto">${escape(course.name)}</h3><p class="subject-meta">${course.code ? `<bdi>${escape(course.code)}</bdi> · ` : ''}${plural(Number(course.credits), 'credit')}</p></div>
      <div class="subject-grade">${subjectGrade(course, grade)}</div>
      <details class="subject-menu">
        <summary class="icon-button" aria-label="Options for ${escape(course.name)}" title="Subject options">${icon('more')}</summary>
        <div class="subject-menu-panel">
          <button type="button" class="subject-menu-item" data-action="edit-subject">${icon('edit')} Subject settings</button>
          <button type="button" class="subject-menu-item" data-action="delete-subject">${icon('trash')} Delete subject</button>
        </div>
      </details>
    </header>
    ${subjectDetails(course, grade, scale)}
  </article>`;
}

function emptySubjects() {
  return `<div class="empty-state">
    <div class="empty-chart" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span></div>
    <h3>No subjects yet</h3>
    <p>Add your first subject, set its grading breakdown, and enter scores as you receive them.</p>
    <div class="empty-actions">
      <button type="button" class="button button-primary" data-action="new-subject">${icon('plus')} Add your first subject</button>
      ${demoWorkspace ? '' : `<button type="button" class="button button-secondary" data-action="start-demo">Try example ${icon('arrow')}</button>`}
    </div>
  </div>`;
}

function dashboard(semester, scale) {
  return `<section class="hero" aria-labelledby="semester-name">
    <div class="hero-title"><h1 id="semester-name" tabindex="-1">${escape(semester.name)}</h1>${actionButton('edit-semester', 'Edit semester', 'edit')}</div>
    ${semester.courses.length ? `<button type="button" class="button button-primary" data-action="new-subject">${icon('plus')} Add subject</button>` : ''}
  </section>
  <section class="overview" id="stats" aria-label="GPA and credits">${statsMarkup(semester, scale)}</section>
  <section class="subjects-section" aria-labelledby="subjects-heading">
    <h2 id="subjects-heading">Subjects <span class="section-count">${semester.courses.length}</span></h2>
    <div class="subject-list">${semester.courses.length ? semester.courses.map((course) => subjectCard(course, scale)).join('') : emptySubjects()}</div>
  </section>`;
}

function pageNotice() {
  if (demoWorkspace) {
    return `<div class="page-notice"><span class="notice-copy"><strong>Example workspace.</strong> Explore with sample grades.</span><button type="button" class="button button-secondary button-small" data-action="exit-demo">Back to my tracker</button></div>`;
  }
  if (unreadableCopy === null) return '';
  return `<div class="page-notice notice-problem"><span class="notice-copy"><strong>Your saved semesters couldn’t be opened.</strong> They were set aside, not deleted. Download the copy to keep it safe.</span>
    <span class="notice-actions"><button type="button" class="button button-secondary button-small" data-action="download-unreadable">Download copy</button><button type="button" class="button button-ghost button-small" data-action="delete-unreadable">Delete copy</button></span></div>`;
}

function render() {
  const { semesters, scale } = workspace();
  const semester = activeSemester();
  app.innerHTML = `<div class="app-shell">
    ${sidebar(semesters, semester, scale)}
    <main class="main"><div class="main-inner">
      ${pageNotice()}
      ${semester ? dashboard(semester, scale) : `<section class="hero"><div><h1 id="semester-name" tabindex="-1">Your semesters</h1><p class="hero-description">Add a semester to start tracking your grades.</p></div><button type="button" class="button button-primary" data-action="new-semester">${icon('plus')} New semester</button></section>`}
    </div></main>
  </div>`;
}

function notify(message) {
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.hidden = false;
  toastTimer = setTimeout(() => { toast.hidden = true; }, 2600);
}

function downloadJson(text, name) {
  const now = new Date();
  const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  link.download = `${name}-${date}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

function findCourse(id) {
  return activeSemester()?.courses.find((course) => course.id === id);
}

function field(label, name, control, options = {}) {
  const description = options.help
    ? `<small class="field-help" id="help-${name}">${options.help}</small>`
    : '';
  return `<div class="field${options.fieldClass ? ` ${options.fieldClass}` : ''}" ${options.hidden ? 'hidden' : ''}><label for="field-${name}">${label}</label>${control}${description}</div>`;
}

function textField(label, name, value, placeholder, required = true) {
  return field(label, name, `<input id="field-${name}" name="${name}" value="${escape(value)}" placeholder="${escape(placeholder)}" maxlength="80" ${required ? 'required' : ''}>`);
}

function numberField(label, name, value, min, max) {
  return field(label, name, `<input type="number" id="field-${name}" name="${name}" value="${escape(value)}" min="${min}" max="${max}" step="any" inputmode="decimal" required>`);
}

function option(value, label, current) {
  return `<option value="${escape(value)}" ${value === current ? 'selected' : ''}>${escape(label)}</option>`;
}

function methodHelp(method) {
  return {
    weighted: 'Assign weights to categories such as exams and homework.',
    marks: 'List your parts with maximum marks that add up to 100.',
    points: 'Add up points earned across your assessments.',
    letter: 'Enter a final grade you already received.',
  }[method];
}

function subjectFields(course) {
  const method = course?.method ?? 'marks';
  const methodOptions = new Set(['marks', 'letter', method]);
  if (course?.legacyMethod) methodOptions.add(course.legacyMethod);
  const letterOptions = getScaleLetters(workspace().scale).map(({ letter, points }) => option(letter, `${letter} · ${points.toFixed(2)} GPA points`)).join('');

  return `${textField('Subject name', 'name', course?.name, 'e.g. Calculus II')}
    <div class="field-row">${textField('Subject code (optional)', 'code', course?.code, 'e.g. MATH 202', false)}
    ${numberField('Credit hours', 'credits', course?.credits ?? 3, 0, 99)}</div>
    ${field('Grading method', 'method', `<select id="field-method" name="method" aria-describedby="help-method">${[...methodOptions].map((key) => option(key, methods[key], method)).join('')}</select>`, { help: methodHelp(method) })}
    ${!course ? field('Final letter grade (optional)', 'letter', `<select id="field-letter" name="letter">${option('', 'Select grade', '')}${letterOptions}</select>`, { fieldClass: 'letter-field', hidden: method !== 'letter' }) : ''}`;
}

function scaleFields() {
  const current = workspace().scale;
  const options = Object.keys(GPA_SCALES).sort().reverse().map((key) => option(key, scaleName(key), current)).join('');
  return `${field('GPA scale', 'scale', `<select id="field-scale" name="scale" aria-describedby="help-scale">${options}</select>`, {
    help: 'This scale applies to every semester. Review recorded letter grades after switching scales.',
  })}`;
}

function backupFields() {
  return `<section class="backup" aria-labelledby="backup-heading">
    <h3 id="backup-heading">Backup</h3>
    <p class="field-help">Your grades are saved only in this browser. Download a backup to keep them safe or move them to another device.</p>
    <div class="backup-actions">
      <button type="button" class="button button-secondary" data-action="download-backup">Download backup</button>
      <button type="button" class="button button-secondary" data-action="choose-backup">Restore backup</button>
      <input type="file" class="backup-file" accept=".json,application/json" aria-label="Backup file" hidden>
    </div>
  </section>`;
}

function workspaceSize({ semesters }) {
  const subjects = semesters.reduce((total, { courses }) => total + courses.length, 0);
  return `<strong>${plural(semesters.length, 'semester')}</strong> (${plural(subjects, 'subject')})`;
}

function dialogContent(type, context) {
  const { semester, course, category, assessment } = context;
  switch (type) {
    case 'new-semester':
    case 'edit-semester':
      return {
        title: semester ? 'Edit semester' : 'New semester',
        body: textField('Semester name', 'name', semester?.name, 'e.g. Fall 2026'),
        submit: semester ? 'Save semester' : 'Add semester',
        deleteLabel: semester ? 'Delete semester' : '',
      };
    case 'new-subject':
    case 'edit-subject':
      return {
        title: course ? 'Edit subject' : 'Add subject',
        body: subjectFields(course),
        submit: course ? 'Save subject' : 'Add subject',
      };
    case 'edit-category':
      return {
        title: 'Edit category',
        body: `${textField('Category name', 'name', category.name, 'e.g. Exams')}
          ${numberField('Weight (%)', 'weight', category.weight, 0, 100)}
          <p class="field-help">Your category weights should add up to 100%.</p>`,
        submit: 'Save category',
        deleteLabel: 'Delete category',
      };
    case 'edit-assessment': {
      const item = course.method === 'marks' ? 'part' : 'assessment';
      const maxLabel = course.method === 'marks' ? 'Max marks' : 'Points possible';
      return {
        title: `Edit ${item}`,
        body: `${textField(`${item === 'part' ? 'Part' : 'Assessment'} name`, 'name', assessment.name, 'e.g. Mid exam')}
          ${numberField(maxLabel, 'possible', assessment.possible, 0.01, 1000000)}`,
        submit: `Save ${item}`,
        deleteLabel: `Delete ${item}`,
      };
    }
    case 'settings':
      return { title: 'Settings', body: `${scaleFields()}${demoWorkspace ? '' : backupFields()}`, submit: 'Save settings' };
    case 'restore-backup':
      return {
        title: 'Restore backup',
        body: `<p class="modal-description">Replace ${workspaceSize(ownWorkspace)} in this browser with ${workspaceSize(context.backup)} from this backup? This cannot be undone.</p>`,
        submit: 'Replace',
        dangerous: true,
      };
    case 'confirm':
      return {
        title: context.deleteLabel,
        body: `<p class="modal-description">Delete <strong>${escape(context.item.name)}</strong>${context.description}? This cannot be undone.</p>`,
        submit: 'Delete',
        dangerous: true,
      };
  }
}

function openDialog(type, context, trigger) {
  const content = dialogContent(type, context);
  dialogState = { type, ...context, deleteLabel: content.deleteLabel };
  if (!editor.open) returnFocus = trigger;

  editor.innerHTML = `<form class="modal-form">
    <header class="modal-header"><h2 id="modal-title">${content.title}</h2>${actionButton('close', 'Close dialog', 'close', 'icon-button modal-close')}</header>
    <div class="modal-body">${content.body}<p class="field-error" role="alert" hidden></p></div>
    <footer class="modal-actions">
      ${content.deleteLabel ? `<button type="button" class="button button-ghost delete-button" data-action="confirm-delete">${icon('trash')}<span>${content.deleteLabel}</span></button>` : ''}
      <span class="modal-spacer"></span>
      <button type="button" class="button button-secondary" data-action="${type === 'confirm' && context.returnToEditor ? 'cancel-delete' : 'close'}">Cancel</button>
      <button type="submit" class="button ${content.dangerous ? 'button-danger' : 'button-primary'}">${content.submit}</button>
    </footer>
  </form>`;

  if (!editor.open) editor.showModal();
  if (content.dangerous) editor.querySelector('.modal-actions .button-secondary').focus();
  else editor.querySelector('input, select')?.focus();
}

function selectSemester(id, focusSelector) {
  if (activeSemester()?.id === id) return;
  workspace().activeId = id;
  save();
  render();
  document.querySelector(focusSelector)?.focus();
}

function focusSubject(id) {
  const title = document.getElementById(`subject-${id}`);
  title?.closest('.subject-card').scrollIntoView({ block: 'start' });
  title?.focus({ preventScroll: true });
}

function handleAppClick(event) {
  const target = event.target;
  app.querySelectorAll('.subject-menu[open]').forEach((menu) => {
    if (!menu.contains(target)) menu.open = false;
  });
  const button = target.closest('button[data-action]');
  if (!button) return;

  const { action, id } = button.dataset;
  const semester = activeSemester();
  const card = button.closest('.subject-card');
  const course = findCourse(card?.dataset.course);
  const category = course?.categories.find((item) => item.id === button.closest('[data-category]')?.dataset.category);
  const assessmentId = button.closest('.score-tile')?.querySelector('.score-input')?.dataset.assessmentId;
  const assessment = category?.assessments.find((item) => item.id === assessmentId);
  const menu = button.closest('.subject-menu');
  const trigger = menu?.querySelector('summary') ?? button;
  if (menu) menu.open = false;

  switch (action) {
    case 'select-semester':
      selectSemester(id, '#semester-name');
      return;
    case 'start-demo': {
      const semesters = exampleSemesters();
      demoWorkspace = { semesters, activeId: semesters[0].id, scale: DEFAULT_GPA_SCALE };
      render();
      document.querySelector('#semester-name').focus();
      return;
    }
    case 'exit-demo':
      demoWorkspace = null;
      render();
      document.querySelector('#semester-name').focus();
      return;
    case 'new-semester':
    case 'new-subject':
    case 'settings':
      openDialog(action, {}, trigger);
      return;
    case 'jump-to-subject':
      focusSubject(id);
      return;
    case 'use-standard-parts':
      addStandardParts(card, course);
      return;
    case 'download-unreadable':
      downloadJson(unreadableCopy, 'gradebook-unreadable');
      return;
    case 'delete-unreadable':
      openDialog('confirm', { item: { name: 'the copy that couldn’t be opened' }, description: '', deleteLabel: 'Delete copy', previous: { unreadable: true } }, trigger);
      return;
    case 'delete-subject':
      openDialog('confirm', { item: course, description: '', deleteLabel: 'Delete subject', previous: { semester, course } }, trigger);
      return;
    default:
      openDialog(action, { semester, course, category, assessment }, trigger);
  }
}

function confirmDelete() {
  const current = dialogState;
  const item = current.assessment ?? current.category ?? current.course ?? current.semester;
  let description = '';
  if (current.type === 'edit-semester' && current.semester.courses.length) description = ' and all of its subjects';
  if (current.type === 'edit-category' && current.category.assessments.length) description = ' and all of its assessments';
  openDialog('confirm', { item, description, deleteLabel: current.deleteLabel, previous: current, returnToEditor: true });
}

function removeItem({ semester, course, category, assessment, unreadable }) {
  if (unreadable) {
    deleteUnreadableCopy();
    return;
  }
  if (assessment) {
    category.assessments = category.assessments.filter(({ id }) => id !== assessment.id);
    return;
  }
  if (category) {
    course.categories = course.categories.filter(({ id }) => id !== category.id);
    return;
  }
  if (course) {
    semester.courses = semester.courses.filter(({ id }) => id !== course.id);
    return;
  }
  const { semesters } = workspace();
  const index = semesters.indexOf(semester);
  semesters.splice(index, 1);
  workspace().activeId = (semesters[index] ?? semesters.at(-1))?.id ?? null;
}

function formError(message, name) {
  const error = editor.querySelector('.field-error');
  error.textContent = message;
  error.hidden = false;
  editor.querySelector(`[name="${name}"]`)?.focus();
}

function handleDialogSubmit(event) {
  event.preventDefault();
  const values = new FormData(event.target);
  const name = values.get('name')?.trim();
  if (values.has('name') && !name) {
    formError('Enter a name to continue.', 'name');
    return;
  }
  const { type, semester, course, category, assessment, previous } = dialogState;
  let message = 'Changes saved';
  let focusId = course ? `subject-${course.id}` : 'semester-name';
  let addedSubject;

  switch (type) {
    case 'new-semester': {
      const added = createSemester(name);
      workspace().semesters.push(added);
      workspace().activeId = added.id;
      message = 'Semester added';
      break;
    }
    case 'edit-semester':
      semester.name = name;
      break;
    case 'new-subject':
    case 'edit-subject': {
      const subject = course ?? createCourse(name);
      const method = values.get('method');
      if (course && method === 'marks' && course.method !== 'marks') {
        const previousMethod = course.method;
        Object.assign(subject, convertCourseToMarks(course));
        if (previousMethod === 'weighted' || previousMethod === 'points') subject.legacyMethod = previousMethod;
      }
      Object.assign(subject, {
        name,
        code: values.get('code').trim(),
        credits: Number(values.get('credits')),
        method,
      });
      if (!course && subject.method === 'letter') subject.letter = values.get('letter');
      if (!course) {
        activeSemester().courses.push(subject);
        message = 'Subject added';
        addedSubject = subject.id;
      }
      focusId = `subject-${subject.id}`;
      break;
    }
    case 'edit-category':
      Object.assign(category, { name, weight: Number(values.get('weight')) });
      break;
    case 'edit-assessment': {
      const possible = Number(values.get('possible'));
      if (assessment.earned !== '' && Number(assessment.earned) > possible) {
        formError('Points possible must cover the score already entered. Change the score first.', 'possible');
        return;
      }
      if (course.method === 'marks' && possible > Number(assessment.possible)) {
        const { allocatedMarks } = getCourseGrade(course, workspace().scale);
        if (allocationStatus(allocatedMarks - Number(assessment.possible) + possible) === 'over') {
          formError('Maximum marks across all parts must fit within 100.', 'possible');
          return;
        }
      }
      Object.assign(assessment, { name, possible });
      break;
    }
    case 'settings':
      workspace().scale = values.get('scale');
      message = 'GPA scale updated';
      break;
    case 'restore-backup':
      ownWorkspace = dialogState.backup;
      message = 'Backup restored';
      break;
    case 'confirm':
      removeItem(previous);
      focusId = previous.category && previous.course ? `subject-${previous.course.id}` : 'semester-name';
      message = 'Deleted';
      break;
  }
  returnFocus = null;
  editor.close();
  save();
  render();
  if (addedSubject) focusSubject(addedSubject);
  else document.getElementById(focusId)?.focus({ preventScroll: true });
  notify(message);
}

async function readBackup(input) {
  const [file] = input.files;
  if (!file) return;
  let backup;
  try {
    backup = parseWorkspace(await file.text());
  } catch {
    if (input.isConnected) formError('This file isn’t a Gradebook backup. Choose a .json file downloaded from Gradebook.');
    input.value = '';
    return;
  }
  if (input.isConnected) openDialog('restore-backup', { backup });
}

function handleDialogClick(event) {
  const action = event.target.closest('button[data-action]')?.dataset.action;
  if (action === 'close') editor.close();
  if (action === 'confirm-delete') confirmDelete();
  if (action === 'download-backup') downloadJson(serializeBackup(ownWorkspace), 'gradebook');
  if (action === 'choose-backup') editor.querySelector('.backup-file').click();
  if (action === 'cancel-delete') {
    const { previous } = dialogState;
    openDialog(previous.type, previous);
  }
}

function refreshGrade(card, course, categoryElement) {
  const scale = workspace().scale;
  const grade = getCourseGrade(course, scale);
  card.querySelector('.subject-grade').innerHTML = subjectGrade(course, grade);
  if (course.method === 'letter') {
    card.querySelector('.manual-grade-status').textContent = letterStatus(course, grade);
  } else if (course.method === 'marks') {
    const note = card.querySelector('.marks-note');
    note.textContent = allocationNote(grade.allocatedMarks);
    note.dataset.status = allocationStatus(grade.allocatedMarks);
  } else {
    card.querySelector('.weight-note').textContent = weightNote(course, grade);
  }
  if (categoryElement) {
    const id = categoryElement.dataset.category;
    const category = course.categories.find((item) => item.id === id);
    const categoryGrade = grade.categories.find((item) => item.id === id);
    categoryElement.querySelector('.category-total').textContent = categoryStatus(category, categoryGrade, course.method === 'weighted');
  }
  const semester = activeSemester();
  document.querySelector('#stats').innerHTML = statsMarkup(semester, scale);
  document.querySelector('.semester-link.is-active .semester-gpa').innerHTML = semesterGpa(semester, scale);
}

function quickFormError(form, message, fieldName) {
  const error = form.querySelector('.field-error');
  error.textContent = message;
  error.hidden = false;
  form.elements.namedItem(fieldName).focus();
}

function appendMarksParts(card, course, parts) {
  if (!course.categories.length) course.categories.push(createCategory('Parts', MARKS_TOTAL));
  const [group] = course.categories;
  group.assessments.push(...parts);
  card.querySelector('.marks-list').insertAdjacentHTML('beforeend', parts.map((part) => scoreTile(course, group, part)).join(''));
  card.querySelector('.use-standard-parts').hidden = true;
}

function addStandardParts(card, course) {
  if (course.categories.some((group) => group.assessments.length)) return;
  const parts = standardParts();
  appendMarksParts(card, course, parts);
  card.querySelector('.quick-add').open = false;
  save();
  refreshGrade(card, course);
  document.getElementById(`score-${parts[0].id}`).focus();
}

function addMarksPart(form, card, course, name, possible, earned) {
  const { allocatedMarks } = getCourseGrade(course, workspace().scale);
  if (allocationStatus(allocatedMarks + possible) === 'over') {
    quickFormError(form, 'Maximum marks across all parts must fit within 100.', 'possible');
    return;
  }
  const part = createAssessment(name, possible);
  part.earned = earned;
  appendMarksParts(card, course, [part]);
  form.reset();
  form.querySelector('.field-error').hidden = true;
  save();
  refreshGrade(card, course);
  form.elements.namedItem('name').focus();
}

function handleQuickSubmit(event) {
  const form = event.target;
  if (!form.matches('.quick-form')) return;
  event.preventDefault();

  const values = new FormData(form);
  const name = values.get('name').trim();
  if (!name) {
    quickFormError(form, 'Enter a name to continue.', 'name');
    return;
  }
  const card = form.closest('.subject-card');
  const course = findCourse(card.dataset.course);
  let categoryElement;

  if (form.matches('.category-form')) {
    const category = createCategory(name, Number(values.get('weight')));
    course.categories.push(category);
    card.querySelector('.category-list').insertAdjacentHTML('beforeend', categoryCard(course, category));
    categoryElement = document.getElementById(`category-${course.id}-${category.id}`);
    form.closest('details').open = false;
  } else {
    const possible = Number(values.get('possible'));
    const earned = values.get('earned') === '' ? '' : Number(values.get('earned'));
    if (earned !== '' && earned > possible) {
      quickFormError(form, `Enter a score from 0 to ${formatNumber(possible, 2)}.`, 'earned');
      return;
    }

    if (course.method === 'marks') {
      addMarksPart(form, card, course, name, possible, earned);
      return;
    }

    categoryElement = form.closest('.category-card');
    const existing = course.categories.find(({ id }) => id === categoryElement.dataset.category);
    const category = existing ?? createCategory('Assessments', 100);
    const assessment = createAssessment(name, possible);
    assessment.earned = earned;
    category.assessments.push(assessment);

    if (existing) {
      categoryElement.querySelector('.assessment-list').insertAdjacentHTML('beforeend', scoreTile(course, category, assessment));
    } else {
      course.categories.push(category);
      categoryElement.outerHTML = categoryCard(course, category, null, true);
      categoryElement = document.getElementById(`category-${course.id}-${category.id}`);
    }
  }

  form.reset();
  form.querySelector('.field-error').hidden = true;
  save();
  refreshGrade(card, course, categoryElement);
  categoryElement.querySelector('input[name="name"]').focus();
}

function updateScore(input) {
  const { courseId, categoryId, assessmentId } = input.dataset;
  const course = findCourse(courseId);
  const category = course?.categories.find(({ id }) => id === categoryId);
  const assessment = category?.assessments.find(({ id }) => id === assessmentId);
  if (!assessment) return;

  if (!scoreEditStart.has(input)) scoreEditStart.set(input, assessment.earned);
  const valid = input.validity.valid;
  document.getElementById(`error-${assessmentId}`).hidden = valid;
  input.setAttribute('aria-invalid', String(!valid));
  let earned = scoreEditStart.get(input);
  if (valid) earned = input.value === '' ? '' : input.valueAsNumber;
  if (earned === assessment.earned) return;

  assessment.earned = earned;
  input.closest('.score-tile').querySelector('progress').value = Number(earned);
  save();
  refreshGrade(input.closest('.subject-card'), course, input.closest('.category-card'));
}

function handleAppChange({ target }) {
  if (target.matches('.semester-select')) {
    selectSemester(target.value, '#semester-select');
  } else if (target.matches('.direct-letter-select')) {
    const card = target.closest('.subject-card');
    const course = findCourse(card.dataset.course);
    course.letter = target.value;
    target.querySelector('[data-unavailable]')?.remove();
    save();
    refreshGrade(card, course);
  }
}

function handleAppKeydown(event) {
  const { target, key } = event;
  const menu = target.closest('.subject-menu[open]');
  if (key === 'Escape' && menu) {
    menu.open = false;
    menu.querySelector('summary').focus();
  }
  if (key === 'Enter' && target.matches('.score-input') && target.validity.valid) {
    event.preventDefault();
    const inputs = [...app.querySelectorAll('.score-input, .direct-letter-select')];
    const next = inputs[inputs.indexOf(target) + 1];
    if (next) next.focus();
    else target.blur();
  }
}

app.addEventListener('click', handleAppClick);
app.addEventListener('change', handleAppChange);
app.addEventListener('submit', handleQuickSubmit);
app.addEventListener('keydown', handleAppKeydown);
app.addEventListener('focusout', ({ target }) => scoreEditStart.delete(target));
app.addEventListener('input', ({ target }) => {
  if (target.matches('.score-input')) updateScore(target);
  if (target.form?.matches('.quick-form')) target.form.querySelector('.field-error').hidden = true;
});
editor.addEventListener('click', handleDialogClick);
editor.addEventListener('submit', handleDialogSubmit);
editor.addEventListener('change', ({ target }) => {
  if (target.matches('.backup-file')) readBackup(target);
  if (target.name === 'method') {
    const letterField = editor.querySelector('.letter-field');
    if (letterField) letterField.hidden = target.value !== 'letter';
    editor.querySelector('#help-method').textContent = methodHelp(target.value);
  }
});
editor.addEventListener('close', () => {
  if (editor.open) return;
  dialogState = null;
  if (returnFocus?.isConnected) returnFocus.focus();
  returnFocus = null;
});

addEventListener('storage', ({ key }) => {
  if (key === STORAGE_KEY) syncFromStorage();
});

save();
render();
