export const DEFAULT_GPA_SCALE = '5.0';
export const MARKS_TOTAL = 100;

export const GPA_SCALES = {
  '4.0': {
    label: '4.0 scale',
    max: 4,
    bands: [
      { min: 93, letter: 'A', points: 4 },
      { min: 90, letter: 'A−', points: 3.7 },
      { min: 87, letter: 'B+', points: 3.3 },
      { min: 83, letter: 'B', points: 3 },
      { min: 80, letter: 'B−', points: 2.7 },
      { min: 77, letter: 'C+', points: 2.3 },
      { min: 73, letter: 'C', points: 2 },
      { min: 70, letter: 'C−', points: 1.7 },
      { min: 67, letter: 'D+', points: 1.3 },
      { min: 60, letter: 'D', points: 1 },
      { min: 0, letter: 'F', points: 0 },
    ],
  },
  '5.0': {
    label: 'KSU 5.0 scale',
    max: 5,
    bands: [
      { min: 95, letter: 'A+', points: 5 },
      { min: 90, letter: 'A', points: 4.75 },
      { min: 85, letter: 'B+', points: 4.5 },
      { min: 80, letter: 'B', points: 4 },
      { min: 75, letter: 'C+', points: 3.5 },
      { min: 70, letter: 'C', points: 3 },
      { min: 65, letter: 'D+', points: 2.5 },
      { min: 60, letter: 'D', points: 2 },
      { min: 0, letter: 'F', points: 1 },
    ],
    manualBands: [{ letter: 'DN', points: 1 }],
  },
};

export const PERCENT_TOLERANCE = 1e-9;

export function newId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function createAssessment(name = '', possible = 100) {
  return { id: newId(), name, earned: '', possible };
}

export function createCategory(name = '', weight = 0) {
  return { id: newId(), name, weight, assessments: [] };
}

export function createCourse(name = '', credits = 3) {
  return { id: newId(), name, credits, method: 'weighted', letter: '', categories: [] };
}

export function createSemester(name = '') {
  return { id: newId(), name, courses: [] };
}

export function resolveGpaScale(scale) {
  if (scale && Array.isArray(scale.bands)) return scale;
  return Object.hasOwn(GPA_SCALES, scale) ? GPA_SCALES[scale] : GPA_SCALES[DEFAULT_GPA_SCALE];
}

export function getScaleLetters(scale) {
  const { bands, manualBands = [] } = resolveGpaScale(scale);
  return [...bands, ...manualBands].map(({ letter, points }) => ({ letter, points }));
}

function readNumber(value) {
  if (typeof value !== 'number' && (typeof value !== 'string' || value.trim() === '')) {
    return null;
  }

  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function positiveNumber(value) {
  const number = readNumber(value);
  return number > 0 ? number : 0;
}

function summarizeCategory(category) {
  const assessments = category.assessments ?? [];
  let earnedTotal = 0;
  let possibleTotal = 0;
  let gradedCount = 0;

  for (const assessment of assessments) {
    const earned = readNumber(assessment.earned);
    const possible = positiveNumber(assessment.possible);
    if (earned === null || earned < 0 || possible === 0) continue;

    earnedTotal += earned;
    possibleTotal += possible;
    gradedCount += 1;
  }

  return {
    id: category.id,
    weight: positiveNumber(category.weight),
    earnedTotal,
    possibleTotal,
    assessmentCount: assessments.length,
    gradedCount,
    percent: possibleTotal > 0 ? 100 * (earnedTotal / possibleTotal) : null,
    complete: gradedCount > 0 && gradedCount === assessments.length,
  };
}

function gradeBand(percent, scale) {
  const { bands } = resolveGpaScale(scale);
  let match = null;

  for (const band of bands) {
    if (percent + PERCENT_TOLERANCE >= band.min && (!match || band.min > match.min)) {
      match = band;
    }
  }

  return match;
}

function normalizeLetter(letter) {
  return typeof letter === 'string' ? letter.trim().toUpperCase().replace('-', '−') : '';
}

function summarizeMarks(course, scale) {
  const assessments = (course.categories ?? []).flatMap(category => category.assessments ?? []);
  let allocatedMarks = 0;
  let earnedMarks = 0;
  let scoredMarks = 0;
  let gradedCount = 0;

  for (const assessment of assessments) {
    const possible = positiveNumber(assessment.possible);
    const earned = readNumber(assessment.earned);
    allocatedMarks += possible;
    if (!possible || earned === null || earned < 0 || earned > possible + PERCENT_TOLERANCE) continue;

    earnedMarks += Math.min(earned, possible);
    scoredMarks += possible;
    gradedCount += 1;
  }

  const graded = gradedCount > 0 && allocatedMarks <= MARKS_TOTAL + PERCENT_TOLERANCE;
  const complete = graded && gradedCount === assessments.length && Math.abs(allocatedMarks - MARKS_TOTAL) <= PERCENT_TOLERANCE;
  const lostMarks = Math.max(0, scoredMarks - earnedMarks);
  const remainingMarks = Math.max(0, MARKS_TOTAL - scoredMarks);
  const ceiling = Math.max(0, MARKS_TOTAL - lostMarks);
  const percent = graded ? (complete ? earnedMarks : ceiling) : null;
  const band = percent === null ? null : gradeBand(percent, scale);

  return {
    percent,
    letter: band?.letter ?? null,
    points: band?.points ?? null,
    graded,
    complete,
    weightTotal: 0,
    gradedWeight: null,
    gradedCount,
    assessmentCount: assessments.length,
    categories: [],
    allocatedMarks,
    earnedMarks,
    scoredMarks,
    lostMarks,
    remainingMarks,
    ceiling,
  };
}

export function getCourseGrade(course, scale) {
  if (course.method === 'marks') return summarizeMarks(course, scale);

  if (course.method === 'letter') {
    const letter = normalizeLetter(course.letter);
    const band = getScaleLetters(scale).find(option => normalizeLetter(option.letter) === letter);

    return {
      percent: null,
      letter: band?.letter ?? null,
      points: band?.points ?? null,
      graded: Boolean(band),
      complete: Boolean(band),
      weightTotal: 0,
      gradedWeight: null,
      gradedCount: 0,
      assessmentCount: 0,
      categories: [],
    };
  }

  const categories = (course.categories ?? []).map(summarizeCategory);
  const weighted = course.method !== 'points';
  const countedCategories = weighted ? categories.filter(category => category.weight > 0) : categories;
  const weightTotal = categories.reduce((total, category) => total + category.weight, 0);
  let earned = 0;
  let possible = 0;
  let gradedCount = 0;
  let assessmentCount = 0;

  for (const category of countedCategories) {
    assessmentCount += category.assessmentCount;
    gradedCount += category.gradedCount;
    if (category.percent === null) continue;

    if (weighted) {
      earned += (category.earnedTotal / category.possibleTotal) * category.weight;
      possible += category.weight;
    } else {
      earned += category.earnedTotal;
      possible += category.possibleTotal;
    }
  }

  const percent = possible > 0 ? 100 * (earned / possible) : null;
  const band = percent === null ? null : gradeBand(percent, scale);
  const validWeights = !weighted || Math.abs(weightTotal - 100) < PERCENT_TOLERANCE;
  const complete = percent !== null && validWeights && countedCategories.every(category => (
    weighted ? category.complete : category.gradedCount === category.assessmentCount
  ));

  return {
    percent,
    letter: band?.letter ?? null,
    points: band?.points ?? null,
    graded: percent !== null,
    complete,
    weightTotal,
    gradedWeight: weighted ? possible : null,
    gradedCount,
    assessmentCount,
    categories,
  };
}

function summarizeCourses(courses, scale) {
  let totalCredits = 0;
  let gradedCredits = 0;
  let gradedCount = 0;
  let completeCount = 0;
  let projectedMarksCount = 0;
  let qualityPoints = 0;

  for (const course of courses) {
    const credits = positiveNumber(course.credits);
    totalCredits += credits;
    if (credits === 0) continue;

    const grade = getCourseGrade(course, scale);
    if (grade.points === null) continue;

    gradedCount += 1;
    if (grade.complete) completeCount += 1;
    else if (course.method === 'marks') projectedMarksCount += 1;
    gradedCredits += credits;
    qualityPoints += grade.points * credits;
  }

  return {
    gpa: gradedCredits > 0 ? qualityPoints / gradedCredits : null,
    credits: totalCredits,
    gradedCredits,
    totalCredits,
    courseCount: courses.length,
    gradedCount,
    completeCount,
    projectedMarksCount,
  };
}

export function getSemesterStats(semester, scale) {
  return summarizeCourses(semester.courses ?? [], scale);
}

export function getCumulativeStats(semesters, scale) {
  return summarizeCourses(semesters.flatMap(semester => semester.courses ?? []), scale);
}
