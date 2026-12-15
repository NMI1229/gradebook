import {
  createAssessment, createCategory, createCourse, createSemester, DEFAULT_GPA_SCALE, GPA_SCALES,
  getCourseGrade, getCumulativeStats, getScaleLetters, getSemesterStats,
} from './grading.js';
import { icon } from './icons.js';
import { exampleSemesters } from './demo.js';

const STORAGE_KEY = 'gradebook-semesters-v1';
const app = document.querySelector('#app');
const editor = document.querySelector('#editor');
const toast = document.querySelector('#toast');

const methods = {
  weighted: 'Weighted categories',
  points: 'Total points',
  letter: 'Final letter grade',
};

const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);
const formatNumber = (value, digits = 1) => Number(value).toLocaleString('en', { maximumFractionDigits: digits });
const formatGpa = (value) => value == null ? '—' : Number(value).toFixed(2);
const formatPercent = (value) => `${formatNumber(value)}%`;
const plural = (count, noun) => `${formatNumber(count)} ${noun}${count === 1 ? '' : 's'}`;

let storageAvailable = true;
let ownWorkspace = loadWorkspace();
let demoWorkspace = null;
let expandedId = null;
let dialogState = null;
let returnFocus = null;
let toastTimer;

function loadWorkspace() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const workspace = JSON.parse(saved);
      if (Array.isArray(workspace.semesters) && Object.hasOwn(GPA_SCALES, workspace.scale)) return workspace;
    }
  } catch {
    storageAvailable = false;
  }

  const semester = createSemester('Semester 1');
  return { semesters: [semester], activeId: semester.id, scale: DEFAULT_GPA_SCALE };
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
  if (status) status.textContent = storageLabel();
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

function progressLabel({ gpa, gradedCount, completeCount }) {
  if (gpa == null) return 'No graded credits yet';
  return completeCount < gradedCount ? 'Estimate from grades entered' : `${plural(completeCount, 'final grade')} included`;
}

function actionButton(action, label, glyph, className = 'icon-button') {
  return `<button type="button" class="${className}" data-action="${action}" aria-label="${label}" title="${label}">${icon(glyph)}</button>`;
}

function semesterLink(semester, activeId) {
  const active = semester.id === activeId;
  return `<button type="button" class="semester-link${active ? ' is-active' : ''}" data-action="select-semester" data-id="${escape(semester.id)}" ${active ? 'aria-current="true"' : ''}>
    <span class="semester-dot">${icon('semester')}</span>
    <span class="semester-meta"><strong>${escape(semester.name)}</strong><small>${plural(semester.courses.length, 'subject')}</small></span>
    ${icon('chevron', 'semester-arrow')}
  </button>`;
}

function sidebar(semesters, activeId) {
  return `<aside class="sidebar" aria-label="Gradebook">
    <div class="brand"><span class="brand-mark">${icon('logo')}</span><span class="brand-name">Gradebook</span></div>
    <div class="sidebar-section">
      <p class="sidebar-label" id="semester-label">Semesters</p>
      <nav class="semester-nav" aria-labelledby="semester-label">${semesters.map((semester) => semesterLink(semester, activeId)).join('')}</nav>
      <button type="button" class="new-semester" data-action="new-semester">${icon('plus')} New semester</button>
    </div>
    <div class="sidebar-footer">
      <button type="button" class="settings-button" data-action="settings">${icon('settings')} GPA settings</button>
      <p class="storage-status"><span class="storage-dot"></span><span id="storage-label">${storageLabel()}</span></p>
    </div>
  </aside>`;
}

function statCard(label, glyph, value, unit, note, tone) {
  return `<article class="stat-card" data-tone="${tone}">
    <div class="stat-top"><h2 class="stat-label">${label}</h2><span class="stat-icon">${icon(glyph)}</span></div>
    <p class="stat-value">${value}${unit ? ` <span class="stat-unit">${unit}</span>` : ''}</p>
    <p class="stat-note">${note}</p>
  </article>`;
}

function statsMarkup(semester, scale) {
  const term = getSemesterStats(semester, scale);
  const cumulative = getCumulativeStats(workspace().semesters, scale);
  const unit = `/ ${GPA_SCALES[scale].max.toFixed(1)}`;
  return [
    statCard('Semester GPA', 'chart', formatGpa(term.gpa), unit, progressLabel(term), 'blue'),
    statCard('Cumulative GPA', 'target', formatGpa(cumulative.gpa), unit, progressLabel(cumulative), 'violet'),
    statCard('Semester credits', 'layers', formatNumber(term.totalCredits), '', `${plural(term.gradedCredits, 'credit')} counted in GPA`, 'green'),
  ].join('');
}

function subjectGrade(grade) {
  if (!grade.graded) return '<span class="grade-pending">Awaiting grades</span>';
  const percent = grade.percent == null ? '' : `<span class="grade-percent">${formatPercent(grade.percent)}</span>`;
  return `${percent}<span class="grade-letter${grade.complete ? ' is-complete' : ''}">${escape(grade.letter)}</span>`;
}

function categoryStatus(category, grade, weighted) {
  const weight = weighted ? `${formatPercent(category.weight)} of grade` : 'Total points';
  return [weight, grade?.percent == null ? 'Awaiting scores' : formatPercent(grade.percent)].join(' · ');
}

function assessmentRow(course, category, assessment) {
  const id = escape(assessment.id);
  const name = escape(assessment.name);
  return `<div class="assessment-row">
    <span class="assessment-name">${name}</span>
    <div class="score-fields">
      <label class="sr-only" for="score-${id}">Points earned for ${name}</label>
      <input id="score-${id}" class="score-input" type="number" min="0" max="${escape(assessment.possible)}" step="any" inputmode="decimal" placeholder="—" value="${escape(assessment.earned)}" data-course-id="${escape(course.id)}" data-category-id="${escape(category.id)}" data-assessment-id="${id}" aria-describedby="error-${id}">
      <span class="score-divider" aria-hidden="true">/</span>
      <span class="score-possible">${formatNumber(assessment.possible, 2)} <span class="sr-only">points possible</span></span>
    </div>
    <span class="assessment-menu">${actionButton('edit-assessment', `Edit ${name}`, 'edit', 'icon-button small-icon')}</span>
    <span id="error-${id}" class="score-error" hidden>Enter a score from 0 to ${formatNumber(assessment.possible, 2)}.</span>
  </div>`;
}

function categoryCard(course, category, grade) {
  const weighted = course.method === 'weighted';
  return `<div class="category-card" data-category="${escape(category.id)}">
    <div class="category-header">
      <div class="category-heading"><h4>${escape(category.name)}</h4><p class="category-total">${categoryStatus(category, grade, weighted)}</p></div>
      <div class="detail-actions">
        ${weighted ? actionButton('edit-category', `Edit ${escape(category.name)}`, 'edit', 'icon-button small-icon') : ''}
        <button type="button" class="button button-secondary button-small" data-action="new-assessment">${icon('plus')} Assessment</button>
      </div>
    </div>
    <div class="assessment-list">${category.assessments.length ? category.assessments.map((item) => assessmentRow(course, category, item)).join('') : '<p class="placeholder-row">Add an assessment to enter its score.</p>'}</div>
  </div>`;
}

function subjectStatus(grade) {
  if (grade.complete) return 'Final';
  return grade.graded ? 'In progress' : 'Pending';
}

function scoreSummary(course, grade) {
  const ready = grade.graded ? `${Number(grade.points).toFixed(2)} GPA points · ${subjectStatus(grade)}` : 'GPA points appear after the first score';
  if (course.method !== 'weighted') return ready;
  const difference = 100 - grade.weightTotal;
  if (Math.abs(difference) < 0.000001) return ready;
  return `${ready} · Category weights total ${formatPercent(grade.weightTotal)}. Set them to 100% to finalize the grade.`;
}

function subjectDetails(course, grade) {
  const weighted = course.method === 'weighted';
  const manual = course.method === 'letter';
  let contents;
  if (manual) {
    let recorded = 'Set the final letter in subject settings.';
    if (course.letter && !grade.graded) recorded = `${escape(course.letter)} is unavailable on this GPA scale. Edit the subject to select a supported grade.`;
    if (grade.graded) recorded = `${escape(grade.letter)} · ${Number(grade.points).toFixed(2)} GPA points`;
    contents = `<div class="category-card manual-grade"><h4>Final letter grade</h4><p>${recorded}</p></div>`;
  } else if (course.categories.length) {
    contents = course.categories.map((category) => categoryCard(course, category, grade.categories.find(({ id }) => id === category.id))).join('');
  } else {
    contents = `<p class="placeholder-row">${weighted ? 'Add a grading category, such as Exams or Homework, to set its weight.' : 'Add an assessment to start entering scores.'}</p>`;
  }
  return `<div class="subject-detail" id="detail-${escape(course.id)}">
    <div class="detail-header">
      <h3>${manual ? 'Recorded grade' : 'Grade breakdown'}</h3>
      <div class="detail-actions">
        <button type="button" class="button button-secondary button-small" data-action="edit-subject">${icon('edit')} Edit subject</button>
        ${weighted ? `<button type="button" class="button button-secondary button-small" data-action="new-category">${icon('plus')} Category</button>` : ''}
        ${!weighted && !manual && !course.categories.length ? `<button type="button" class="button button-secondary button-small" data-action="new-assessment">${icon('plus')} Assessment</button>` : ''}
      </div>
    </div>
    <div class="category-list">${contents}</div>
    ${manual ? '' : `<p class="grade-summary">${scoreSummary(course, grade)}</p>`}
  </div>`;
}

function subjectCard(course, index, scale) {
  const grade = getCourseGrade(course, scale);
  const isOpen = expandedId === course.id;
  const id = escape(course.id);
  const label = [course.code, plural(Number(course.credits), 'credit'), methods[course.method]].filter(Boolean).join(' · ');
  return `<article class="subject-card${isOpen ? ' is-open' : ''}" data-course="${id}">
    <button type="button" class="subject-row" id="row-${id}" data-action="toggle-subject" aria-expanded="${isOpen}" ${isOpen ? `aria-controls="detail-${id}"` : ''}>
      <span class="subject-mark" data-tone="${index % 6}">${icon('book')}</span>
      <span class="subject-main"><strong class="subject-name">${escape(course.name)}</strong><span class="subject-meta">${escape(label)}${grade.graded && !grade.complete ? ' · In progress' : ''}</span></span>
      <span class="subject-grade">${subjectGrade(grade)}</span>
      ${icon('down', 'chevron')}
    </button>
    ${isOpen ? subjectDetails(course, grade) : ''}
  </article>`;
}

function emptySubjects() {
  return `<div class="empty-state">
    <div class="empty-icon">${icon('book')}</div>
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
    <div class="hero-copy"><p class="eyebrow">${icon('semester')} Semester overview</p><h1 id="semester-name" tabindex="-1">${escape(semester.name)}</h1>
    <p class="hero-description">GPA is weighted by subject credit hours.</p></div>
    ${semester.courses.length ? `<button type="button" class="button button-primary" data-action="new-subject">${icon('plus')} Add subject</button>` : ''}
  </section>
  <section class="stats-grid" id="stats" aria-label="GPA and credits">${statsMarkup(semester, scale)}</section>
  <section class="subjects-section" aria-labelledby="subjects-heading">
    <div class="section-header">
      <div class="section-heading"><span class="section-icon">${icon('book')}</span><div><h2 id="subjects-heading">Subjects <span class="section-count">${semester.courses.length}</span></h2>${semester.courses.length ? '<p class="section-subtitle">Open a subject to update its grades.</p>' : ''}</div></div>
    </div>
    <div class="subject-list">${semester.courses.length ? semester.courses.map((course, index) => subjectCard(course, index, scale)).join('') : emptySubjects()}</div>
  </section>`;
}

function render() {
  const { semesters, scale } = workspace();
  const semester = activeSemester();
  app.innerHTML = `<div class="app-shell">
    ${sidebar(semesters, semester?.id)}
    <main class="main"><div class="main-inner">
      <header class="topbar"><div class="breadcrumb">${icon('grid')} <span>Workspace</span>${icon('chevron', 'breadcrumb-divider')}<strong>Semesters</strong></div>
        <div class="topbar-actions">
          <button type="button" class="scale-button" data-action="settings">${icon('target')} <span>${scaleName(scale)}</span></button>
          ${semester ? actionButton('edit-semester', 'Edit semester', 'edit') : ''}
        </div>
      </header>
      ${demoWorkspace ? `<div class="page-notice"><span class="notice-copy"><strong>Example workspace.</strong> Explore with sample grades.</span><button type="button" class="button button-secondary button-small" data-action="exit-demo">Back to my tracker</button></div>` : ''}
      ${semester ? dashboard(semester, scale) : `<section class="hero"><div class="hero-copy"><h1 id="semester-name" tabindex="-1">Your semesters</h1><p class="hero-description">Add a semester to start tracking your grades.</p></div><button type="button" class="button button-primary" data-action="new-semester">${icon('plus')} New semester</button></section>`}
    </div></main>
  </div>`;
}

function notify(message) {
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.hidden = false;
  toastTimer = setTimeout(() => { toast.hidden = true; }, 2600);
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
    points: 'Add up points earned across your assessments.',
    letter: 'Enter a final grade you already received.',
  }[method];
}

function subjectFields(course) {
  const method = course?.method ?? 'weighted';
  const letters = getScaleLetters(workspace().scale);
  const letterOptions = letters.map(({ letter, points }) => option(letter, `${letter} · ${points.toFixed(2)} GPA points`, course?.letter)).join('');

  return `${textField('Subject name', 'name', course?.name, 'e.g. Calculus II')}
    <div class="field-row">${textField('Subject code (optional)', 'code', course?.code, 'e.g. MATH 202', false)}
    ${numberField('Credit hours', 'credits', course?.credits ?? 3, 0, 99)}</div>
    ${field('Grading method', 'method', `<select id="field-method" name="method" aria-describedby="help-method">${Object.entries(methods).map(([key, label]) => option(key, label, method)).join('')}</select>`, { help: methodHelp(method) })}
    ${field('Final letter grade', 'letter', `<select id="field-letter" name="letter">${option('', 'Awaiting final grade', course?.letter)}${letterOptions}</select>`, { fieldClass: 'letter-field', hidden: method !== 'letter' })}`;
}

function scaleFields() {
  const current = workspace().scale;
  const options = Object.keys(GPA_SCALES).sort().reverse().map((key) => option(key, scaleName(key), current)).join('');
  return `${field('GPA scale', 'scale', `<select id="field-scale" name="scale" aria-describedby="help-scale">${options}</select>`, {
    help: 'This scale applies to every semester. Review recorded letter grades after switching scales.',
  })}`;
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
        deleteLabel: course ? 'Delete subject' : '',
      };
    case 'new-category':
    case 'edit-category':
      return {
        title: category ? 'Edit category' : 'Add grading category',
        body: `${textField('Category name', 'name', category?.name, 'e.g. Exams')}
          ${numberField('Weight (%)', 'weight', category?.weight ?? 25, 0, 100)}
          <p class="field-help">Your category weights should add up to 100%.</p>`,
        submit: category ? 'Save category' : 'Add category',
        deleteLabel: category ? 'Delete category' : '',
      };
    case 'new-assessment':
    case 'edit-assessment':
      return {
        title: assessment ? 'Edit assessment' : 'Add assessment',
        body: `${textField('Assessment name', 'name', assessment?.name, 'e.g. Midterm exam')}
          ${numberField('Points possible', 'possible', assessment?.possible ?? 100, 0.01, 1000000)}`,
        submit: assessment ? 'Save assessment' : 'Add assessment',
        deleteLabel: assessment ? 'Delete assessment' : '',
      };
    case 'settings':
      return { title: 'GPA settings', body: scaleFields(), submit: 'Save settings' };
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
      <button type="button" class="button button-secondary" data-action="${type === 'confirm' ? 'cancel-delete' : 'close'}">Cancel</button>
      <button type="submit" class="button ${content.dangerous ? 'button-danger' : 'button-primary'}">${content.submit}</button>
    </footer>
  </form>`;

  if (!editor.open) editor.showModal();
  editor.querySelector('input, select, [data-action="cancel-delete"]')?.focus();
}

function handleAppClick(event) {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const { action, id } = button.dataset;
  const semester = activeSemester();
  const course = findCourse(button.closest('[data-course]')?.dataset.course);
  const category = course?.categories.find((item) => item.id === button.closest('[data-category]')?.dataset.category);
  const assessment = category?.assessments.find((item) => item.id === button.closest('.assessment-row')?.querySelector('.score-input').dataset.assessmentId);

  switch (action) {
    case 'select-semester':
      if (semester?.id === id) return;
      workspace().activeId = id;
      expandedId = null;
      save();
      render();
      document.querySelector('#semester-name').focus();
      return;
    case 'toggle-subject':
      expandedId = expandedId === course.id ? null : course.id;
      render();
      document.getElementById(`row-${course.id}`)?.focus({ preventScroll: true });
      return;
    case 'start-demo': {
      const semesters = exampleSemesters();
      demoWorkspace = { semesters, activeId: semesters[0].id, scale: DEFAULT_GPA_SCALE };
      expandedId = null;
      render();
      document.querySelector('#semester-name').focus();
      return;
    }
    case 'exit-demo':
      demoWorkspace = null;
      expandedId = null;
      render();
      document.querySelector('#semester-name').focus();
      return;
    case 'new-semester':
    case 'new-subject':
    case 'settings':
      openDialog(action, {}, button);
      return;
    default:
      openDialog(action, { semester, course, category, assessment }, button);
  }
}

function confirmDelete() {
  const current = dialogState;
  const item = current.assessment ?? current.category ?? current.course ?? current.semester;
  let description = '';
  if (current.type === 'edit-semester' && current.semester.courses.length) description = ' and all of its subjects';
  if (current.type === 'edit-category' && current.category.assessments.length) description = ' and all of its assessments';
  openDialog('confirm', { item, description, deleteLabel: current.deleteLabel, previous: current });
}

function removeItem({ semester, course, category, assessment }) {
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
    expandedId = null;
    return;
  }
  const { semesters } = workspace();
  const index = semesters.indexOf(semester);
  semesters.splice(index, 1);
  workspace().activeId = (semesters[index] ?? semesters.at(-1))?.id ?? null;
  expandedId = null;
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
  let focusId = course ? `row-${course.id}` : 'semester-name';

  switch (type) {
    case 'new-semester': {
      const added = createSemester(name);
      workspace().semesters.push(added);
      workspace().activeId = added.id;
      expandedId = null;
      message = 'Semester added';
      break;
    }
    case 'edit-semester':
      semester.name = name;
      break;
    case 'new-subject':
    case 'edit-subject': {
      const subject = course ?? createCourse(name);
      Object.assign(subject, {
        name,
        code: values.get('code').trim(),
        credits: Number(values.get('credits')),
        method: values.get('method'),
      });
      if (subject.method === 'letter') subject.letter = values.get('letter');
      if (!course) {
        activeSemester().courses.push(subject);
        message = 'Subject added';
      }
      expandedId = subject.id;
      focusId = `row-${subject.id}`;
      break;
    }
    case 'new-category':
      course.categories.push(createCategory(name, Number(values.get('weight'))));
      message = 'Category added';
      break;
    case 'edit-category':
      Object.assign(category, { name, weight: Number(values.get('weight')) });
      break;
    case 'new-assessment': {
      const group = category ?? createCategory('Assessments', 100);
      if (!category) course.categories.push(group);
      const item = createAssessment(name, Number(values.get('possible')));
      group.assessments.push(item);
      focusId = `score-${item.id}`;
      message = 'Assessment added';
      break;
    }
    case 'edit-assessment': {
      const possible = Number(values.get('possible'));
      if (assessment.earned !== '' && Number(assessment.earned) > possible) {
        formError('Points possible must cover the score already entered. Change the score first.', 'possible');
        return;
      }
      Object.assign(assessment, { name, possible });
      break;
    }
    case 'settings':
      workspace().scale = values.get('scale');
      message = 'GPA scale updated';
      break;
    case 'confirm':
      removeItem(previous);
      focusId = previous.category && previous.course ? `row-${previous.course.id}` : 'semester-name';
      message = 'Deleted';
      break;
  }
  returnFocus = null;
  editor.close();
  save();
  render();
  document.getElementById(focusId)?.focus({ preventScroll: true });
  notify(message);
}

function handleDialogClick(event) {
  const action = event.target.closest('button[data-action]')?.dataset.action;
  if (action === 'close') editor.close();
  if (action === 'confirm-delete') confirmDelete();
  if (action === 'cancel-delete') {
    const { previous } = dialogState;
    openDialog(previous.type, previous);
  }
}

function updateScore(input) {
  const { courseId, categoryId, assessmentId } = input.dataset;
  const course = findCourse(courseId);
  const category = course?.categories.find(({ id }) => id === categoryId);
  const assessment = category?.assessments.find(({ id }) => id === assessmentId);
  if (!assessment) return;

  const valid = input.validity.valid;
  document.getElementById(`error-${assessmentId}`).hidden = valid;
  input.setAttribute('aria-invalid', String(!valid));
  if (!valid) return;

  assessment.earned = input.value === '' ? '' : input.valueAsNumber;
  save();

  const scale = workspace().scale;
  const grade = getCourseGrade(course, scale);
  const card = input.closest('.subject-card');
  card.querySelector('.subject-grade').innerHTML = subjectGrade(grade);
  card.querySelector('.subject-meta').textContent = [
    course.code, plural(Number(course.credits), 'credit'), methods[course.method],
    grade.graded && !grade.complete ? 'In progress' : '',
  ].filter(Boolean).join(' · ');
  card.querySelector('.grade-summary').textContent = scoreSummary(course, grade);
  input.closest('.category-card').querySelector('.category-total').textContent = categoryStatus(category, grade.categories.find(({ id }) => id === categoryId), course.method === 'weighted');
  document.querySelector('#stats').innerHTML = statsMarkup(activeSemester(), scale);
}

app.addEventListener('click', handleAppClick);
app.addEventListener('input', ({ target }) => {
  if (target.matches('.score-input')) updateScore(target);
});
editor.addEventListener('click', handleDialogClick);
editor.addEventListener('submit', handleDialogSubmit);
editor.addEventListener('change', ({ target }) => {
  if (target.name === 'method') {
    editor.querySelector('.letter-field').hidden = target.value !== 'letter';
    editor.querySelector('#help-method').textContent = methodHelp(target.value);
  }
});
editor.addEventListener('close', () => {
  if (editor.open) return;
  dialogState = null;
  if (returnFocus?.isConnected) returnFocus.focus();
  returnFocus = null;
});

save();
render();
