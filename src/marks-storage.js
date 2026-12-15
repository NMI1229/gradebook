import { createAssessment, MARKS_TOTAL, PERCENT_TOLERANCE } from './grading.js';

const MARKS_UPGRADE = 1;

function positiveMarks(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return 0;
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function sumPossible(assessments) {
  let total = 0;
  for (const assessment of assessments) {
    const possible = positiveMarks(assessment.possible);
    if (!possible) return null;
    total += possible;
  }
  return total;
}

function equalMarks(left, right) {
  return left !== null && Math.abs(left - right) <= PERCENT_TOLERANCE;
}

function canUpgrade(course) {
  const categories = course.categories ?? [];

  if (course.method === 'points') {
    const assessments = categories.flatMap(category => category.assessments ?? []);
    return !assessments.length || equalMarks(sumPossible(assessments), MARKS_TOTAL);
  }

  if (course.method !== 'weighted') return false;

  let allocation = 0;
  for (const category of categories) {
    const weight = positiveMarks(category.weight);
    if (!weight) return false;

    const assessments = category.assessments ?? [];
    if (assessments.length && !equalMarks(sumPossible(assessments), weight)) return false;
    allocation += weight;
  }

  return allocation <= MARKS_TOTAL + PERCENT_TOLERANCE;
}

export function convertCourseToMarks(course) {
  if (course.method === 'marks') return course;
  if (course.method !== 'weighted') return { ...course, method: 'marks' };

  const categories = (course.categories ?? []).map(category => {
    const weight = positiveMarks(category.weight);
    if (category.assessments?.length || !weight) return category;
    return { ...category, assessments: [createAssessment(category.name, weight)] };
  });

  return { ...course, method: 'marks', categories };
}

export function upgradeMarksWorkspace(workspace) {
  if (workspace.marksUpgrade >= MARKS_UPGRADE) return workspace;

  return {
    ...workspace,
    marksUpgrade: MARKS_UPGRADE,
    semesters: workspace.semesters.map(semester => ({
      ...semester,
      courses: semester.courses.map(course => canUpgrade(course) ? convertCourseToMarks(course) : course),
    })),
  };
}
