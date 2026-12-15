import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAssessment, createCategory, createCourse, createSemester } from '../src/grading.js';
import { convertCourseToMarks, upgradeMarksWorkspace } from '../src/marks-storage.js';

function part(name, possible, earned = '') {
  return { ...createAssessment(name, possible), earned };
}

function group(name, weight, ...assessments) {
  return { ...createCategory(name, weight), assessments };
}

function subject(method, ...categories) {
  return { ...createCourse('Physics'), method, letter: 'B+', categories };
}

function savedWorkspace(...courses) {
  const semester = { ...createSemester('Fall'), courses };
  return { semesters: [semester], activeId: semester.id, scale: '5.0' };
}

test('upgrades aligned weighted groups while preserving IDs and existing scores', () => {
  const midterm = part('Midterm', 25, 9.75);
  const homework = group('Homework', 20, part('Homework 1', 10, 0), part('Homework 2', 10));
  const finalExam = group('Final exam', 50);
  const weighted = subject('weighted', group('Midterm', 25, midterm), homework, finalExam);
  const workspace = savedWorkspace(weighted);
  const snapshot = structuredClone(workspace);

  const upgraded = upgradeMarksWorkspace(workspace);
  const [course] = upgraded.semesters[0].courses;
  assert.equal(upgraded.marksUpgrade, 1);
  assert.equal(upgraded.scale, workspace.scale);
  assert.equal(upgraded.activeId, workspace.activeId);
  assert.equal(course.id, weighted.id);
  assert.equal(course.method, 'marks');
  assert.equal(course.letter, weighted.letter);
  assert.equal(course.categories[0].assessments[0], midterm);
  assert.equal(course.categories[1], homework);
  assert.equal(course.categories[2].id, finalExam.id);
  const [newPart] = course.categories[2].assessments;
  assert.deepEqual(newPart, { id: newPart.id, name: 'Final exam', possible: 50, earned: '' });
  assert.deepEqual(workspace, snapshot);
});

test('upgrades points totaling 100 marks across groups and empty point or weighted courses', () => {
  const points = subject('points', group('Small quiz', 0, part('P1', 0.1)), group('Rest', 0, part('P2', '99.89999999999999')));
  const emptyPoints = subject('points', group('Assessments', 0));
  const emptyWeighted = subject('weighted');
  const [converted, blankPoints, blankWeighted] = upgradeMarksWorkspace(
    savedWorkspace(points, emptyPoints, emptyWeighted),
  ).semesters[0].courses;

  assert.equal(converted.method, 'marks');
  assert.equal(converted.categories, points.categories);
  assert.equal(blankPoints.method, 'marks');
  assert.equal(blankPoints.categories, emptyPoints.categories);
  assert.equal(blankWeighted.method, 'marks');
  assert.deepEqual(blankWeighted.categories, []);
});

test('leaves manual grades and incompatible points and weights intact', () => {
  const manual = subject('letter', group('Former work', 40, part('School project', 40)));
  const points = subject('points', group('Assessments', 0, part('Lab', 40)));
  const mismatchedWeights = subject('weighted', group('Lab', 40, part('Lab', 10)));
  const zeroWeight = subject('weighted', group('Midterm', 100, part('Midterm', 100)), group('Participation', 0));
  const excessiveWeights = subject('weighted', group('Lab', 30), group('Final', 80));
  const courses = [manual, points, mismatchedWeights, zeroWeight, excessiveWeights];
  const upgraded = upgradeMarksWorkspace(savedWorkspace(...courses));

  for (const [index, course] of upgraded.semesters[0].courses.entries()) {
    assert.equal(course, courses[index]);
  }
});

test('workspace migration runs once and does not regenerate a materialized part', () => {
  const workspace = savedWorkspace(subject('weighted', group('Final', 100)));
  const once = upgradeMarksWorkspace(workspace);
  const firstPart = once.semesters[0].courses[0].categories[0].assessments[0];
  const twice = upgradeMarksWorkspace(once);

  assert.equal(twice, once);
  assert.equal(twice.semesters[0].courses[0].categories[0].assessments[0], firstPart);
});

test('explicit conversion keeps raw scores and maxima for incompatible courses', () => {
  const essay = part('Essay', '12.5', '7.25');
  const seminar = group('Seminar', 20, essay);
  const priorWeighted = subject('weighted', seminar, group('Final', 30), group('Bonus', 0));
  const marks = convertCourseToMarks(priorWeighted);

  assert.equal(marks.method, 'marks');
  assert.equal(marks.categories[0], seminar);
  assert.equal(marks.categories[0].assessments[0], essay);
  const [final] = marks.categories[1].assessments;
  assert.equal(final.name, 'Final');
  assert.equal(final.possible, 30);
  assert.equal(final.earned, '');
  assert.equal(marks.categories[2], priorWeighted.categories[2]);
  assert.equal(convertCourseToMarks(marks), marks);
});

test('explicit conversion preserves a manual course’s saved letter and existing arrays', () => {
  const manual = subject('letter', group('Former scheme', 50));
  const marks = convertCourseToMarks(manual);

  assert.equal(marks.method, 'marks');
  assert.equal(marks.letter, 'B+');
  assert.equal(marks.categories, manual.categories);
});
