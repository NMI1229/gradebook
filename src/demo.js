import { createAssessment, createCategory, createCourse, createSemester } from './grading.js';

function assessment(name, earned, possible) {
  return { ...createAssessment(name, possible), earned };
}

function category(name, weight, assessments) {
  return { ...createCategory(name, weight), assessments };
}

function finalSubject(name, code, credits, letter) {
  return { ...createCourse(name, credits), code, method: 'letter', letter };
}

export function exampleSemesters() {
  const fall = createSemester('Fall 2026');
  fall.courses = [
    {
      ...createCourse('Calculus II', 4),
      code: 'MATH 202',
      method: 'weighted',
      categories: [
        category('Homework', 25, [assessment('Problem set 1', 48, 50), assessment('Problem set 2', 46, 50)]),
        category('Midterm', 35, [assessment('Midterm exam', 93, 100)]),
        category('Final', 40, [assessment('Final exam', '', 100)]),
      ],
    },
    {
      ...createCourse('Data Structures', 4),
      code: 'CS 210',
      method: 'points',
      categories: [category('Assessments', 100, [
        assessment('Labs', 29, 30),
        assessment('Project', 37, 40),
        assessment('Final exam', '', 30),
      ])],
    },
    finalSubject('Academic Writing', 'ENG 102', 3, 'A'),
    finalSubject('Linear Algebra', 'MATH 210', 3, 'B+'),
    {
      ...createCourse('Physics I', 3),
      code: 'PHYS 101',
      method: 'points',
      categories: [category('Assessments', 100, [assessment('Quiz 1', '', 20)])],
    },
  ];

  const spring = createSemester('Spring 2026');
  spring.courses = [
    finalSubject('Calculus I', 'MATH 101', 4, 'A'),
    finalSubject('Programming Fundamentals', 'CS 110', 4, 'A+'),
    finalSubject('Academic Writing I', 'ENG 101', 3, 'B+'),
    finalSubject('Discrete Mathematics', 'MATH 151', 3, 'B'),
  ];
  return [fall, spring];
}
