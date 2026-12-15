import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createAssessment,
  createCategory,
  createCourse,
  createSemester,
  getCourseGrade,
  getCumulativeStats,
  getScaleLetters,
  getSemesterStats,
} from '../src/grading.js';

function assessment(earned, possible) {
  return { ...createAssessment('Assessment', possible), earned };
}

function category(weight, ...assessments) {
  return { ...createCategory('Category', weight), assessments };
}

function course(categories, { method = 'weighted', credits = 3 } = {}) {
  return { ...createCourse('Subject', credits), method, categories };
}

function semester(...courses) {
  return { ...createSemester('Semester'), courses };
}

test('weighted grades combine points within each category and apply category weights', () => {
  const result = getCourseGrade(course([
    category(40, assessment(20, 20), assessment(64, 80)),
    category(60, assessment(92, 100)),
  ]));

  assert.equal(result.categories[0].percent, 84);
  assert.ok(Math.abs(result.percent - 88.8) < 1e-9);
  assert.equal(result.letter, 'B+');
  assert.equal(result.points, 4.5);
  assert.equal(result.weightTotal, 100);
  assert.equal(result.gradedCount, 3);
  assert.equal(result.assessmentCount, 3);
  assert.equal(result.complete, true);
});

test('blank scores do not count as zeros in weighted estimates', () => {
  const result = getCourseGrade(course([
    category(30, assessment(9, 10), assessment('', 10)),
    category(70, assessment('', 100)),
  ]));

  assert.equal(result.percent, 90);
  assert.equal(result.gradedWeight, 30);
  assert.equal(result.gradedCount, 1);
  assert.equal(result.assessmentCount, 3);
  assert.equal(result.graded, true);
  assert.equal(result.complete, false);
});

test('a weighted grade stays provisional while category weights are being set', () => {
  const result = getCourseGrade(course([
    category(50, assessment(20, 20)),
    category(20, assessment(10, 20)),
    category('', assessment(0, 20)),
  ]));

  assert.ok(Math.abs(result.percent - (60 / 70) * 100) < 1e-9);
  assert.equal(result.weightTotal, 70);
  assert.equal(result.complete, false);
});

test('points method ignores category weights and counts an entered zero', () => {
  const result = getCourseGrade(course([
    category(0, assessment('0', '10')),
    category(100, assessment('90', '100')),
    category(10),
  ], { method: 'points' }));

  assert.ok(Math.abs(result.percent - (90 / 110) * 100) < 1e-9);
  assert.equal(result.gradedCount, 2);
  assert.equal(result.complete, true);
});

test('no grade is shown until a valid score and positive maximum are present', () => {
  const subject = course([category(100,
    assessment('', 50),
    assessment('  ', 100),
    assessment(0, 0),
    assessment(-1, 10),
  )]);

  const grade = getCourseGrade(subject);
  const stats = getSemesterStats(semester(subject));

  assert.equal(grade.percent, null);
  assert.equal(grade.points, null);
  assert.equal(grade.graded, false);
  assert.equal(stats.totalCredits, 3);
  assert.equal(stats.gradedCredits, 0);
  assert.equal(stats.gpa, null);
});

test('KSU grade boundaries are inclusive and DN is available for manual grades', () => {
  const thresholds = [[95, 'A+', 5], [90, 'A', 4.75], [85, 'B+', 4.5], [80, 'B', 4],
    [75, 'C+', 3.5], [70, 'C', 3], [65, 'D+', 2.5], [60, 'D', 2], [59.99, 'F', 1]];

  for (const [score, letter, points] of thresholds) {
    const result = getCourseGrade(course([category(100, assessment(score, 100))]));
    assert.equal(result.letter, letter);
    assert.equal(result.points, points);
  }

  const denied = { ...createCourse('Denied'), method: 'letter', letter: 'DN' };
  const grade = getCourseGrade(denied);
  assert.equal(grade.points, 1);
  assert.equal(grade.percent, null);
  assert.equal(grade.complete, true);
  assert.ok(getScaleLetters().some(option => option.letter === 'DN'));
});

test('GPA weights courses by credits across different semesters and skips pending grades', () => {
  const first = semester(
    course([category(100, assessment(99, 100))], { credits: 2 }),
    course([category(100, assessment(80, 100), assessment('', 100))], { credits: 4 }),
    course([category(100, assessment('', 100))], { credits: 9 }),
  );
  const second = semester({ ...createCourse('Manual result', 3), method: 'letter', letter: 'C' });
  const term = getSemesterStats(first);
  const cumulative = getCumulativeStats([first, second]);

  assert.equal(term.gpa, (2 * 5 + 4 * 4) / 6);
  assert.equal(term.completeCount, 1);
  assert.equal(cumulative.gpa, (2 * 5 + 4 * 4 + 3 * 3) / 9);
  assert.equal(cumulative.gradedCredits, 9);
  assert.equal(cumulative.totalCredits, 18);
  assert.equal(cumulative.courseCount, 4);
  assert.equal(cumulative.gradedCount, 3);
  assert.equal(cumulative.completeCount, 2);
});

test('alternate GPA scales and explicit zero grade points contribute correctly', () => {
  const subject = course([category(100, assessment(0, 100))]);
  assert.equal(getSemesterStats(semester(subject), '4.0').gpa, 0);

  const custom = { max: 2, bands: [
    { min: 0, letter: 'Fail', points: 0 },
    { min: 70, letter: 'Pass', points: 2 },
  ] };
  assert.equal(getCourseGrade(course([category(100, assessment(99, 100))]), custom).letter, 'Pass');
  assert.equal(getCourseGrade({ ...subject, method: 'letter', letter: 'A-' }, '4.0').points, 3.7);
});

test('an in-progress zero-credit subject does not make a finalized GPA provisional', () => {
  const stats = getSemesterStats(semester(
    course([category(100, assessment(91, 100))]),
    course([category(100, assessment(70, 100), assessment('', 100))], { credits: 0 }),
  ));
  assert.equal(stats.gpa, 4.75);
  assert.equal(stats.gradedCount, 1);
  assert.equal(stats.completeCount, 1);
});
