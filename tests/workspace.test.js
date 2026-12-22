import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exampleSemesters } from '../src/demo.js';
import { createCategory, createCourse, createSemester } from '../src/grading.js';
import { parseWorkspace, sameRecords, serializeBackup } from '../src/workspace.js';

function exampleWorkspace() {
  const semesters = exampleSemesters();
  return { semesters, activeId: semesters[1].id, scale: '5.0', marksUpgrade: 1 };
}

test('a backup restores every semester, score and setting', () => {
  const workspace = exampleWorkspace();
  assert.deepEqual(parseWorkspace(serializeBackup(workspace)), workspace);
});

test('a workspace with no semesters is still readable', () => {
  const empty = { semesters: [], activeId: null, scale: '4.0', marksUpgrade: 1 };
  assert.deepEqual(parseWorkspace(JSON.stringify(empty)), empty);
});

test('data saved before the marks method is upgraded when read', () => {
  const course = { ...createCourse('Physics'), categories: [createCategory('Final', 100)] };
  const saved = { semesters: [{ ...createSemester('Fall'), courses: [course] }], activeId: null, scale: '5.0' };
  const workspace = parseWorkspace(JSON.stringify(saved));

  assert.equal(workspace.marksUpgrade, 1);
  assert.equal(workspace.semesters[0].courses[0].method, 'marks');
});

test('damaged, foreign and unsupported data is rejected instead of partly read', () => {
  const damage = {
    'unknown scale': workspace => { workspace.scale = '100'; },
    'inherited scale name': workspace => { workspace.scale = 'toString'; },
    'missing semesters': workspace => { delete workspace.semesters; },
    'empty semester': workspace => { workspace.semesters.push(null); },
    'semester without subjects': workspace => { delete workspace.semesters[0].courses; },
    'unknown grading method': workspace => { workspace.semesters[0].courses[0].method = 'curve'; },
    'subject without parts': workspace => { delete workspace.semesters[0].courses[0].categories; },
    'part without an id': workspace => { delete workspace.semesters[0].courses[0].categories[0].assessments[0].id; },
  };
  for (const [label, apply] of Object.entries(damage)) {
    const workspace = exampleWorkspace();
    apply(workspace);
    assert.throws(() => parseWorkspace(JSON.stringify(workspace)), label);
  }
  for (const text of ['', 'null', '[]', '"text"', '{}', serializeBackup(exampleWorkspace()).slice(0, -5)]) {
    assert.throws(() => parseWorkspace(text), text);
  }
});

test('switching semesters is not a change to records, but a new score is', () => {
  const workspace = exampleWorkspace();
  const other = structuredClone(workspace);
  other.activeId = other.semesters[0].id;
  assert.equal(sameRecords(workspace, other), true);

  other.semesters[0].courses[0].categories[0].assessments[0].earned = 41;
  assert.equal(sameRecords(workspace, other), false);
  assert.equal(sameRecords(workspace, { ...workspace, scale: '4.0' }), false);
});
