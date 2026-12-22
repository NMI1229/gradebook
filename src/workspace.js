import { GPA_SCALES } from './grading.js';
import { upgradeMarksWorkspace } from './marks-storage.js';

const GRADING_METHODS = ['marks', 'points', 'weighted', 'letter'];

function isRecord(value) {
  return typeof value?.id === 'string' && value.id !== '' && typeof value.name === 'string';
}

function isListOf(items, check) {
  return Array.isArray(items) && items.every(item => isRecord(item) && check(item));
}

function isWorkspace(workspace) {
  return typeof workspace?.scale === 'string'
    && Object.hasOwn(GPA_SCALES, workspace.scale)
    && isListOf(workspace.semesters, semester => isListOf(semester.courses, course => (
      GRADING_METHODS.includes(course.method)
      && isListOf(course.categories, category => isListOf(category.assessments, () => true))
    )));
}

/** Reads saved or backed-up JSON. Throws when the app could not display it. */
export function parseWorkspace(text) {
  const workspace = JSON.parse(text);
  if (!isWorkspace(workspace)) throw new TypeError('Not a Gradebook workspace');
  return upgradeMarksWorkspace(workspace);
}

export function serializeBackup(workspace) {
  return `${JSON.stringify(workspace, null, 2)}\n`;
}

/** Compares grades and settings. Which semester is open differs between tabs. */
export function sameRecords(left, right) {
  return left.scale === right.scale && JSON.stringify(left.semesters) === JSON.stringify(right.semesters);
}
